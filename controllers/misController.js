const path = require('path');
const bcrypt = require('bcryptjs');
const { Parser } = require('json2csv');
const db = require('../config/db');
const { extractMeaningfulSourceHashes } = require('../services/codeHashService');
const { safeUnlink } = require('../services/fileCleanupService');

exports.getCompletedProjects = async (req, res, next) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  try {
    const [rows] = await db.query(
      `SELECT p.ProjectCode, p.ProjectName, p.OptionCode, o.OptionName, d.DepartmentName,
              p.StudentRegNumber, p.SupervisorEmail,
              p.ProjectDissertation, p.ProjectSourceCodes, p.UpdatedAt
       FROM Project p
       JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       JOIN Department d ON d.DepartmentCode = o.DepartmentCode
       WHERE p.ProjectStatus = 'Completed'
       ORDER BY p.UpdatedAt DESC
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );
    return res.json({ page, limit, projects: rows });
  } catch (err) {
    return next(err);
  }
};

exports.exportCompletedCsv = async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `SELECT p.ProjectCode, p.ProjectName, o.OptionName, d.DepartmentName,
              p.StudentRegNumber, p.SupervisorEmail, p.ProjectAbstract
       FROM Project p
       JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       JOIN Department d ON d.DepartmentCode = o.DepartmentCode
       WHERE p.ProjectStatus = 'Completed'
       ORDER BY p.UpdatedAt DESC`
    );

    const parser = new Parser();
    const csv = rows.length
      ? parser.parse(rows)
      : 'ProjectCode,ProjectName,OptionName,DepartmentName,StudentRegNumber,SupervisorEmail,ProjectAbstract\n';

    res.header('Content-Type', 'text/csv');
    res.attachment('rp_musanze_completed_projects.csv');
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
};

exports.listStaff = async (req, res, next) => {
  try {
    const [staff] = await db.query(
      `SELECT s.SupervisorEmail, s.SupervisorFirstName, s.SupervisorLastName,
              s.SupervisorPhoneNumber, s.Role, s.OptionCode, o.OptionName, d.DepartmentName, s.CreatedAt
       FROM Supervisor s
       LEFT JOIN \`Option\` o ON o.OptionCode = s.OptionCode
       LEFT JOIN Department d ON d.DepartmentCode = o.DepartmentCode
       ORDER BY s.Role, s.SupervisorFirstName`
    );
    return res.json({ staff });
  } catch (err) {
    return next(err);
  }
};

exports.registerStaff = async (req, res, next) => {
  const {
    SupervisorEmail,
    SupervisorFirstName,
    SupervisorLastName,
    SupervisorPhoneNumber,
    Role,
    OptionCode,
    Password,
  } = req.body;

  if (
    !SupervisorEmail || !SupervisorFirstName || !SupervisorLastName ||
    !SupervisorPhoneNumber || !Role || !Password
  ) {
    return res.status(400).json({ error: 'All staff fields are required.' });
  }

  if (!['Supervisor', 'Coordinator'].includes(Role)) {
    return res.status(400).json({ error: "Staff Role must be 'Coordinator' or 'Supervisor'." });
  }

  if (String(Password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  try {
    const email = String(SupervisorEmail).trim().toLowerCase();
    const phone = String(SupervisorPhoneNumber).trim();

    const [existing] = await db.query(
      'SELECT SupervisorEmail FROM Supervisor WHERE SupervisorEmail = ? OR SupervisorPhoneNumber = ?',
      [email, phone]
    );
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Staff email or phone number already exists.' });
    }

    const passwordHash = await bcrypt.hash(Password, 10);
    await db.query(
      `INSERT INTO Supervisor
       (SupervisorEmail, SupervisorFirstName, SupervisorLastName, SupervisorPhoneNumber, PasswordHash, Role, OptionCode)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        email,
        String(SupervisorFirstName).trim(),
        String(SupervisorLastName).trim(),
        phone,
        passwordHash,
        Role,
        OptionCode || null,
      ]
    );

    return res.status(201).json({
      message: `${Role} account registered successfully.`,
      SupervisorEmail: email,
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateStaff = async (req, res, next) => {
  const targetEmail = String(req.params.email || '').trim().toLowerCase();
  const {
    SupervisorFirstName,
    SupervisorLastName,
    SupervisorPhoneNumber,
    Role,
    OptionCode,
    Password,
  } = req.body;

  if (!SupervisorFirstName || !SupervisorLastName || !SupervisorPhoneNumber || !Role) {
    return res.status(400).json({ error: 'First name, last name, phone number, and role are required.' });
  }

  if (!['Supervisor', 'Coordinator', 'MIS_Admin'].includes(Role)) {
    return res.status(400).json({ error: 'Invalid staff role.' });
  }

  if (Password && String(Password).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  try {
    const [rows] = await db.query(
      'SELECT SupervisorEmail, Role FROM Supervisor WHERE SupervisorEmail = ?',
      [targetEmail]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }

    const phone = String(SupervisorPhoneNumber).trim();
    const [phoneConflict] = await db.query(
      'SELECT SupervisorEmail FROM Supervisor WHERE SupervisorPhoneNumber = ? AND SupervisorEmail <> ?',
      [phone, targetEmail]
    );
    if (phoneConflict.length > 0) {
      return res.status(409).json({ error: 'Phone number already belongs to another staff member.' });
    }

    if (Password) {
      const passwordHash = await bcrypt.hash(String(Password), 10);
      await db.query(
        `UPDATE Supervisor
         SET SupervisorFirstName = ?, SupervisorLastName = ?, SupervisorPhoneNumber = ?,
             Role = ?, OptionCode = ?, PasswordHash = ?
         WHERE SupervisorEmail = ?`,
        [
          String(SupervisorFirstName).trim(),
          String(SupervisorLastName).trim(),
          phone,
          Role,
          OptionCode || null,
          passwordHash,
          targetEmail,
        ]
      );
    } else {
      await db.query(
        `UPDATE Supervisor
         SET SupervisorFirstName = ?, SupervisorLastName = ?, SupervisorPhoneNumber = ?,
             Role = ?, OptionCode = ?
         WHERE SupervisorEmail = ?`,
        [
          String(SupervisorFirstName).trim(),
          String(SupervisorLastName).trim(),
          phone,
          Role,
          OptionCode || null,
          targetEmail,
        ]
      );
    }

    return res.json({ message: 'Staff member updated successfully.' });
  } catch (err) {
    return next(err);
  }
};

exports.deleteStaff = async (req, res, next) => {
  const targetEmail = String(req.params.email || '').trim().toLowerCase();

  if (targetEmail === String(req.user.identifier).toLowerCase()) {
    return res.status(400).json({ error: 'You cannot delete your own active admin account.' });
  }

  try {
    const [rows] = await db.query(
      'SELECT SupervisorEmail, Role FROM Supervisor WHERE SupervisorEmail = ?',
      [targetEmail]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }
    if (rows[0].Role === 'MIS_Admin') {
      return res.status(403).json({ error: 'MIS_Admin accounts cannot be deleted.' });
    }

    await db.query('UPDATE Project SET SupervisorEmail = NULL WHERE SupervisorEmail = ?', [targetEmail]);
    await db.query('DELETE FROM Notification WHERE RecipientIdentifier = ?', [targetEmail]);
    await db.query('DELETE FROM Supervisor WHERE SupervisorEmail = ?', [targetEmail]);

    return res.json({ message: 'Staff member deleted successfully.' });
  } catch (err) {
    return next(err);
  }
};

exports.uploadArchivedProject = async (req, res, next) => {
  const {
    ProjectName,
    ProjectProblems,
    ProjectSolutions,
    ProjectAbstract,
    OptionCode,
    StudentRegNumber,
    SupervisorEmail,
  } = req.body;

  const dissFile = req.files?.dissertation?.[0];
  const zipFile = req.files?.sourceCodes?.[0];

  const cleanup = () => {
    if (dissFile) safeUnlink(dissFile.path);
    if (zipFile) safeUnlink(zipFile.path);
  };

  if (!ProjectName || !ProjectProblems || !ProjectSolutions || !ProjectAbstract || !OptionCode || !StudentRegNumber) {
    cleanup();
    return res.status(400).json({ error: 'All required project fields must be provided.' });
  }

  try {
    const regNo = String(StudentRegNumber).trim().toUpperCase();
    const [stuRows] = await db.query('SELECT StudentRegNumber FROM Student WHERE StudentRegNumber = ?', [regNo]);
    if (stuRows.length === 0) {
      cleanup();
      return res.status(404).json({ error: `Student ${regNo} not found.` });
    }

    const projectCode = `PRJ-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}${Math.floor(100 + Math.random() * 900)}`;
    const dissRel = dissFile ? path.relative(process.cwd(), dissFile.path).replace(/\\/g, '/') : null;
    const zipRel = zipFile ? path.relative(process.cwd(), zipFile.path).replace(/\\/g, '/') : null;

    await db.query(
      `INSERT INTO Project
       (ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract,
        ProjectDissertation, ProjectSourceCodes, ProjectStatus,
        StudentRegNumber, OptionCode, SupervisorEmail)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?)`,
      [
        projectCode,
        String(ProjectName).trim(),
        String(ProjectProblems).trim(),
        String(ProjectSolutions).trim(),
        String(ProjectAbstract).trim(),
        dissRel,
        zipRel,
        regNo,
        OptionCode,
        SupervisorEmail || null,
      ]
    );

    if (zipFile) {
      const hashes = extractMeaningfulSourceHashes(zipFile.path);
      for (const h of hashes) {
        await db.query(
          'INSERT INTO SourceCodeHash (ProjectCode, FileName, FileSHA256) VALUES (?, ?, ?)',
          [projectCode, h.fileName, h.sha256]
        );
      }
    }

    return res.status(201).json({
      message: 'Past project uploaded to archive successfully.',
      projectCode,
    });
  } catch (err) {
    cleanup();
    return next(err);
  }
};
