const db = require('../config/db');
const { normalizeAndStem } = require('../services/duplicationService');
const { createNotification } = require('../services/notificationService');

exports.getReviewQueue = async (req, res, next) => {
  try {
    const optionFilter = req.user.role === 'MIS_Admin' ? null : req.user.optionCode;
    const [proposals] = await db.query(
      `SELECT p.*, s.StudentFirstName, s.StudentLastName, o.OptionName,
              mp.ProjectName AS MatchedProjectName, mp.ProjectProblems AS MatchedProblems,
              mp.ProjectSolutions AS MatchedSolutions, mp.ProjectAbstract AS MatchedAbstract
       FROM Project p
       JOIN Student s ON s.StudentRegNumber = p.StudentRegNumber
       JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       LEFT JOIN Project mp ON mp.ProjectCode = p.MatchedProjectCode
       WHERE p.ProjectStatus = 'Pending'
         AND (? IS NULL OR p.OptionCode = ?)
       ORDER BY p.SimilarityScore DESC, p.SubmittedAt ASC`,
      [optionFilter, optionFilter]
    );

    const enriched = proposals.map((p) => {
      let matchedKeywords = [];
      if (p.MatchedProjectName) {
        const propStems = new Set(
          normalizeAndStem(`${p.ProjectName} ${p.ProjectProblems} ${p.ProjectSolutions} ${p.ProjectAbstract}`)
        );
        const matchStems = normalizeAndStem(
          `${p.MatchedProjectName} ${p.MatchedProblems || ''} ${p.MatchedSolutions || ''} ${p.MatchedAbstract || ''}`
        );
        matchedKeywords = [...new Set(matchStems.filter((stem) => propStems.has(stem)))];
      }
      return { ...p, matchedKeywords };
    });

    const [supervisors] = await db.query(
      `SELECT SupervisorEmail, SupervisorFirstName, SupervisorLastName, OptionCode
       FROM Supervisor
       WHERE Role = 'Supervisor'
       ORDER BY SupervisorFirstName`
    );

    return res.json({ proposals: enriched, supervisors });
  } catch (err) {
    return next(err);
  }
};

exports.decideProposal = async (req, res, next) => {
  const { code } = req.params;
  const { decision, SupervisorEmail, RejectionReason } = req.body;

  if (!['Approved', 'Rejected'].includes(decision)) {
    return res.status(400).json({ error: "Decision must be 'Approved' or 'Rejected'." });
  }

  if (decision === 'Approved' && !SupervisorEmail) {
    return res.status(400).json({ error: 'SupervisorEmail is required when approving a project.' });
  }

  try {
    const [rows] = await db.query(
      'SELECT ProjectStatus, ProjectName, StudentRegNumber FROM Project WHERE ProjectCode = ?',
      [code]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Project not found.' });
    if (rows[0].ProjectStatus !== 'Pending') {
      return res.status(400).json({ error: 'Only Pending proposals can be reviewed.' });
    }

    if (decision === 'Approved') {
      const [supRows] = await db.query(
        "SELECT SupervisorEmail FROM Supervisor WHERE SupervisorEmail = ? AND Role = 'Supervisor'",
        [SupervisorEmail]
      );
      if (supRows.length === 0) {
        return res.status(400).json({ error: 'Selected supervisor does not exist.' });
      }
    }

    await db.query(
      `UPDATE Project
       SET ProjectStatus = ?, SupervisorEmail = ?, RejectionReason = ?
       WHERE ProjectCode = ?`,
      [
        decision,
        decision === 'Approved' ? SupervisorEmail : null,
        decision === 'Rejected' ? (RejectionReason || 'Rejected by HOD / Coordinator.') : null,
        code,
      ]
    );

    if (decision === 'Approved') {
      await createNotification({
        recipientId: rows[0].StudentRegNumber,
        recipientRole: 'Student',
        title: `Proposal Approved: ${code}`,
        message: `Your proposal "${rows[0].ProjectName}" was approved and assigned to ${SupervisorEmail}.`,
        linkUrl: `/supervision?code=${encodeURIComponent(code)}`,
      });
      await createNotification({
        recipientId: SupervisorEmail,
        recipientRole: 'Supervisor',
        title: `New Student Assigned: ${rows[0].StudentRegNumber}`,
        message: `You have been assigned to supervise "${rows[0].ProjectName}" (${code}).`,
        linkUrl: `/supervision?code=${encodeURIComponent(code)}`,
      });
    } else {
      await createNotification({
        recipientId: rows[0].StudentRegNumber,
        recipientRole: 'Student',
        title: `Proposal Rejected: ${code}`,
        message: `Your proposal "${rows[0].ProjectName}" was rejected. Reason: ${RejectionReason || 'Rejected by HOD / Coordinator.'}`,
        linkUrl: '/proposals/mine',
      });
    }

    return res.json({ message: `Project ${code} marked as ${decision}.` });
  } catch (err) {
    return next(err);
  }
};

exports.getDefenseQueue = async (req, res, next) => {
  try {
    const optionFilter = req.user.role === 'MIS_Admin' ? null : req.user.optionCode;
    const [projects] = await db.query(
      `SELECT p.*, s.StudentFirstName, s.StudentLastName, o.OptionName,
              sup.SupervisorFirstName, sup.SupervisorLastName
       FROM Project p
       JOIN Student s ON s.StudentRegNumber = p.StudentRegNumber
       JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       LEFT JOIN Supervisor sup ON sup.SupervisorEmail = p.SupervisorEmail
       WHERE p.ProjectStatus = 'Ready_For_Defense'
         AND (? IS NULL OR p.OptionCode = ?)
       ORDER BY p.UpdatedAt DESC`,
      [optionFilter, optionFilter]
    );
    return res.json({ projects });
  } catch (err) {
    return next(err);
  }
};

exports.publishDefendedProject = async (req, res, next) => {
  const { code } = req.params;
  try {
    const [rows] = await db.query(
      'SELECT ProjectStatus, ProjectName, StudentRegNumber, SupervisorEmail FROM Project WHERE ProjectCode = ?',
      [code]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Project not found.' });
    if (rows[0].ProjectStatus !== 'Ready_For_Defense') {
      return res.status(400).json({ error: 'Only Ready_For_Defense projects can be published.' });
    }

    await db.query("UPDATE Project SET ProjectStatus = 'Completed' WHERE ProjectCode = ?", [code]);

    await createNotification({
      recipientId: rows[0].StudentRegNumber,
      recipientRole: 'Student',
      title: `Project Published: ${code}`,
      message: `Congratulations! "${rows[0].ProjectName}" has been successfully defended and published to the archive.`,
      linkUrl: `/supervision?code=${encodeURIComponent(code)}`,
    });

    if (rows[0].SupervisorEmail) {
      await createNotification({
        recipientId: rows[0].SupervisorEmail,
        recipientRole: 'Supervisor',
        title: `Project Published: ${code}`,
        message: `"${rows[0].ProjectName}" (${rows[0].StudentRegNumber}) has been defended and published by HOD.`,
        linkUrl: `/supervision?code=${encodeURIComponent(code)}`,
      });
    }

    return res.json({ message: `Project ${code} defended and published to finished projects archive.` });
  } catch (err) {
    return next(err);
  }
};
