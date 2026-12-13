const db = require('../config/db');
const { checkProposalDuplication } = require('../services/duplicationService');
const { safeUnlink } = require('../services/fileCleanupService');
const { notifyOptionCoordinators } = require('../services/notificationService');

function parseTeamMembers(input) {
  if (Array.isArray(input)) {
    return input.map((r) => String(r).trim().toUpperCase()).filter(Boolean);
  }
  if (typeof input === 'string' && input.trim()) {
    return input.split(',').map((r) => r.trim().toUpperCase()).filter(Boolean);
  }
  return [];
}

exports.searchProjects = async (req, res, next) => {
  const q = (req.query.q || '').trim();
  const option = (req.query.option || '').trim();
  const dept = (req.query.dept || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
  const offset = (page - 1) * limit;

  try {
    // Student search only returns finished/published projects
    const conditions = ["p.ProjectStatus = 'Completed'"];
    const params = [];

    if (q) {
      conditions.push(
        `(MATCH(p.ProjectName, p.ProjectProblems, p.ProjectSolutions, p.ProjectAbstract) AGAINST(? IN NATURAL LANGUAGE MODE)
          OR p.ProjectName LIKE ? OR p.ProjectProblems LIKE ? OR p.ProjectSolutions LIKE ? OR p.ProjectAbstract LIKE ?)`
      );
      const likeQ = `%${q}%`;
      params.push(q, likeQ, likeQ, likeQ, likeQ);
    }
    if (option) {
      conditions.push('p.OptionCode = ?');
      params.push(option);
    }
    if (dept) {
      conditions.push('o.DepartmentCode = ?');
      params.push(dept);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const [rows] = await db.query(
      `SELECT p.ProjectCode, p.ProjectName, p.ProjectProblems, p.ProjectSolutions, p.ProjectAbstract,
              p.ProjectStatus, p.OptionCode, o.OptionName,
              o.DepartmentCode, YEAR(p.SubmittedAt) AS ProjectYear,
              p.StudentRegNumber, CONCAT(s.StudentFirstName, ' ', s.StudentLastName) AS StudentName,
              p.SupervisorEmail, CONCAT(sup.SupervisorFirstName, ' ', sup.SupervisorLastName) AS SupervisorName,
              p.SubmittedAt
       FROM Project p
       JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       JOIN Student s ON s.StudentRegNumber = p.StudentRegNumber
       LEFT JOIN Supervisor sup ON sup.SupervisorEmail = p.SupervisorEmail
       ${whereClause}
       ORDER BY p.SubmittedAt DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return res.json({ page, limit, results: rows });
  } catch (err) {
    return next(err);
  }
};

exports.getMyProjects = async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `SELECT DISTINCT p.*, o.OptionName
       FROM Project p
       JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       LEFT JOIN ProjectTeam pt ON pt.ProjectCode = p.ProjectCode
       WHERE p.StudentRegNumber = ? OR pt.StudentRegNumber = ?
       ORDER BY p.SubmittedAt DESC`,
      [req.user.id, req.user.id]
    );
    return res.json({ projects: rows });
  } catch (err) {
    return next(err);
  }
};

exports.submitProposal = async (req, res, next) => {
  const { ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, teamMembers } = req.body;
  const OptionCode = req.body.OptionCode || req.user.optionCode;

  if (!ProjectName || !ProjectProblems || !ProjectSolutions || !ProjectAbstract || !OptionCode) {
    return res.status(400).json({ error: 'All proposal fields are required.' });
  }

  try {
    const checkResult = await checkProposalDuplication({
      ProjectName,
      ProjectProblems,
      ProjectSolutions,
      ProjectAbstract,
    });

    // All proposals (even >= 80% similarity) are saved as Pending for HOD review & decision
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const projectCode = `PRJ-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}${randomSuffix}`;

    await db.query(
      `INSERT INTO Project
       (ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, OptionCode,
        StudentRegNumber, SimilarityScore, MatchedProjectCode, ProjectStatus)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
      [
        projectCode,
        String(ProjectName).trim(),
        String(ProjectProblems).trim(),
        String(ProjectSolutions).trim(),
        String(ProjectAbstract).trim(),
        OptionCode,
        req.user.id,
        checkResult.similarityPercentage,
        checkResult.matchedProject ? checkResult.matchedProject.code : null,
      ]
    );

    const parsedMembers = parseTeamMembers(teamMembers);
    for (const memberReg of parsedMembers) {
      if (memberReg !== req.user.id) {
        const [studentExists] = await db.query(
          'SELECT StudentRegNumber FROM Student WHERE StudentRegNumber = ?',
          [memberReg]
        );
        if (studentExists.length > 0) {
          await db.query(
            'INSERT IGNORE INTO ProjectTeam (ProjectCode, StudentRegNumber) VALUES (?, ?)',
            [projectCode, memberReg]
          );
        }
      }
    }

    await notifyOptionCoordinators({
      optionCode: OptionCode,
      title: `New Proposal: ${projectCode}`,
      message: `${req.user.name} (${req.user.id}) submitted "${String(ProjectName).trim()}" (${checkResult.similarityPercentage}% similarity).`,
      linkUrl: '/coordinator',
    });

    return res.status(201).json({
      message:
        checkResult.similarityPercentage >= 70
          ? 'Proposal submitted for HOD review (high similarity detected; HOD will compare side-by-side).'
          : checkResult.similarityPercentage >= 35
            ? 'Proposal submitted for HOD review with partial overlap warning.'
            : 'Proposal submitted for HOD review.',
      projectCode,
      duplicationCheck: checkResult,
    });
  } catch (err) {
    return next(err);
  }
};

exports.updatePendingProposal = async (req, res, next) => {
  const { ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract } = req.body;
  const projectCode = req.params.code;

  if (!ProjectName || !ProjectProblems || !ProjectSolutions || !ProjectAbstract) {
    return res.status(400).json({ error: 'All proposal fields are required for update.' });
  }

  try {
    const checkResult = await checkProposalDuplication(
      { ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract },
      projectCode
    );

    await db.query(
      `UPDATE Project
       SET ProjectName = ?, ProjectProblems = ?, ProjectSolutions = ?, ProjectAbstract = ?,
           SimilarityScore = ?, MatchedProjectCode = ?
       WHERE ProjectCode = ?`,
      [
        String(ProjectName).trim(),
        String(ProjectProblems).trim(),
        String(ProjectSolutions).trim(),
        String(ProjectAbstract).trim(),
        checkResult.similarityPercentage,
        checkResult.matchedProject ? checkResult.matchedProject.code : null,
        projectCode,
      ]
    );

    return res.json({
      message: 'Proposal updated successfully.',
      duplicationCheck: checkResult,
    });
  } catch (err) {
    return next(err);
  }
};

exports.deletePendingProposal = async (req, res, next) => {
  try {
    safeUnlink(req.project.ProjectDissertation);
    safeUnlink(req.project.ProjectSourceCodes);
    await db.query('DELETE FROM Project WHERE ProjectCode = ?', [req.params.code]);
    return res.json({ message: 'Pending proposal deleted successfully.' });
  } catch (err) {
    return next(err);
  }
};
