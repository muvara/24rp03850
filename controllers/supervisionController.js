const path = require('path');
const db = require('../config/db');
const { verifyZipSourceOriginality } = require('../services/codeHashService');
const { safeUnlink } = require('../services/fileCleanupService');
const { createNotification, notifyOptionCoordinators } = require('../services/notificationService');

async function verifyProjectParticipant(projectCode, user) {
  const [rows] = await db.query(
    `SELECT p.*, s.StudentFirstName, s.StudentLastName, o.OptionName,
            pt.StudentRegNumber AS TeamMember
     FROM Project p
     JOIN Student s ON s.StudentRegNumber = p.StudentRegNumber
     JOIN \`Option\` o ON o.OptionCode = p.OptionCode
     LEFT JOIN ProjectTeam pt ON pt.ProjectCode = p.ProjectCode AND pt.StudentRegNumber = ?
     WHERE p.ProjectCode = ?`,
    [user.id, projectCode]
  );
  if (rows.length === 0) return { errorStatus: 404, errorMsg: 'Project not found.' };

  const project = rows[0];
  const isOwnerOrTeam = project.StudentRegNumber === user.id || project.TeamMember === user.id;
  const isAssignedSup = project.SupervisorEmail === user.id;
  const isAdmin = user.role === 'Coordinator' || user.role === 'MIS_Admin';

  if (!isOwnerOrTeam && !isAssignedSup && !isAdmin) {
    return { errorStatus: 403, errorMsg: 'Forbidden: not assigned to this project.' };
  }
  return { project };
}

exports.getAssignedProjects = async (req, res, next) => {
  try {
    let query = `
      SELECT p.*, s.StudentFirstName, s.StudentLastName, o.OptionName
      FROM Project p
      JOIN Student s ON s.StudentRegNumber = p.StudentRegNumber
      JOIN \`Option\` o ON o.OptionCode = p.OptionCode
    `;
    const params = [];

    if (req.user.role === 'Student') {
      query += ` LEFT JOIN ProjectTeam pt ON pt.ProjectCode = p.ProjectCode
                 WHERE (p.StudentRegNumber = ? OR pt.StudentRegNumber = ?)
                   AND p.ProjectStatus IN ('Approved', 'Ready_For_Defense', 'Completed')`;
      params.push(req.user.id, req.user.id);
    } else if (req.user.role === 'Supervisor') {
      query += ` WHERE p.SupervisorEmail = ? AND p.ProjectStatus IN ('Approved', 'Ready_For_Defense', 'Completed')`;
      params.push(req.user.id);
    } else {
      query += ` WHERE p.ProjectStatus IN ('Approved', 'Ready_For_Defense', 'Completed')`;
    }

    query += ' ORDER BY p.UpdatedAt DESC';
    const [projects] = await db.query(query, params);
    return res.json({ projects });
  } catch (err) {
    return next(err);
  }
};

exports.getMessages = async (req, res, next) => {
  try {
    const check = await verifyProjectParticipant(req.params.code, req.user);
    if (check.errorStatus) return res.status(check.errorStatus).json({ error: check.errorMsg });

    const [messages] = await db.query(
      `SELECT MessageID, ProjectCode, SenderRole, SenderIdentifier, MessageBody, SentAt
       FROM InteractionMessage
       WHERE ProjectCode = ?
       ORDER BY SentAt ASC`,
      [req.params.code]
    );
    return res.json({ project: check.project, messages });
  } catch (err) {
    return next(err);
  }
};

exports.postMessage = async (req, res, next) => {
  const { MessageBody } = req.body;
  if (!MessageBody || !String(MessageBody).trim()) {
    return res.status(400).json({ error: 'MessageBody cannot be empty.' });
  }

  try {
    const check = await verifyProjectParticipant(req.params.code, req.user);
    if (check.errorStatus) return res.status(check.errorStatus).json({ error: check.errorMsg });

    if (!['Approved', 'Ready_For_Defense', 'Completed'].includes(check.project.ProjectStatus)) {
      return res.status(400).json({
        error: 'Supervisor interaction opens once a proposal is Approved.',
      });
    }

    const senderRole = req.user.role === 'Student' ? 'Student' : 'Supervisor';
    await db.query(
      `INSERT INTO InteractionMessage (ProjectCode, SenderRole, SenderIdentifier, MessageBody)
       VALUES (?, ?, ?, ?)`,
      [req.params.code, senderRole, req.user.id, String(MessageBody).trim()]
    );

    if (senderRole === 'Student' && check.project.SupervisorEmail) {
      await createNotification({
        recipientId: check.project.SupervisorEmail,
        recipientRole: 'Supervisor',
        title: `New Message on ${req.params.code}`,
        message: `${req.user.name} (${req.user.id}): "${String(MessageBody).trim().slice(0, 100)}"`,
        linkUrl: `/supervision?code=${encodeURIComponent(req.params.code)}`,
      });
    } else if (senderRole === 'Supervisor') {
      await createNotification({
        recipientId: check.project.StudentRegNumber,
        recipientRole: 'Student',
        title: `Lecturer Feedback on ${req.params.code}`,
        message: `${req.user.name}: "${String(MessageBody).trim().slice(0, 100)}"`,
        linkUrl: `/supervision?code=${encodeURIComponent(req.params.code)}`,
      });
    }

    return res.status(201).json({ message: 'Message sent.' });
  } catch (err) {
    return next(err);
  }
};

exports.uploadProjectDeliverables = async (req, res, next) => {
  const projectCode = req.params.code;
  const dissFile = req.files?.dissertation?.[0];
  const zipFile = req.files?.sourceCodes?.[0];

  const cleanupNewUploads = () => {
    if (dissFile) safeUnlink(dissFile.path);
    if (zipFile) safeUnlink(zipFile.path);
  };

  try {
    const check = await verifyProjectParticipant(projectCode, req.user);
    if (check.errorStatus) {
      cleanupNewUploads();
      return res.status(check.errorStatus).json({ error: check.errorMsg });
    }

    if (check.project.ProjectStatus !== 'Approved') {
      cleanupNewUploads();
      return res.status(403).json({
        error: 'Deliverables can only be uploaded for Approved projects.',
      });
    }

    if (!dissFile && !zipFile) {
      return res.status(400).json({ error: 'Provide dissertation (.pdf) and/or sourceCodes (.zip).' });
    }

    if (dissFile && dissFile.size > 25 * 1024 * 1024) {
      cleanupNewUploads();
      return res.status(400).json({ error: 'Dissertation PDF exceeds the 25 MB limit.' });
    }

    let hashReport = null;
    if (zipFile) {
      hashReport = await verifyZipSourceOriginality(projectCode, zipFile.path);
      if (hashReport.isCloneBlocked) {
        cleanupNewUploads();
        return res.status(409).json({
          error: `Source code plagiarism alert: ${hashReport.matchPercentage}% of source files match project ${hashReport.matchedProjectCode}.`,
          codeCheck: hashReport,
        });
      }
    }

    const newDissRelPath = dissFile
      ? path.relative(process.cwd(), dissFile.path).replace(/\\/g, '/')
      : check.project.ProjectDissertation;
    const newZipRelPath = zipFile
      ? path.relative(process.cwd(), zipFile.path).replace(/\\/g, '/')
      : check.project.ProjectSourceCodes;

    if (dissFile && check.project.ProjectDissertation) safeUnlink(check.project.ProjectDissertation);
    if (zipFile && check.project.ProjectSourceCodes) safeUnlink(check.project.ProjectSourceCodes);

    await db.query(
      'UPDATE Project SET ProjectDissertation = ?, ProjectSourceCodes = ? WHERE ProjectCode = ?',
      [newDissRelPath, newZipRelPath, projectCode]
    );

    if (zipFile && hashReport) {
      await db.query('DELETE FROM SourceCodeHash WHERE ProjectCode = ?', [projectCode]);
      for (const h of hashReport.hashes) {
        await db.query(
          'INSERT INTO SourceCodeHash (ProjectCode, FileName, FileSHA256) VALUES (?, ?, ?)',
          [projectCode, h.fileName, h.sha256]
        );
      }
    }

    if (check.project.SupervisorEmail) {
      await createNotification({
        recipientId: check.project.SupervisorEmail,
        recipientRole: 'Supervisor',
        title: `Deliverables Uploaded: ${projectCode}`,
        message: `${req.user.name} (${req.user.id}) uploaded final deliverables for "${check.project.ProjectName}".`,
        linkUrl: `/supervision?code=${encodeURIComponent(projectCode)}`,
      });
    }

    return res.json({
      message: 'Deliverables uploaded and verified successfully.',
      dissertation: newDissRelPath,
      sourceCodes: newZipRelPath,
      codeCheck: hashReport,
    });
  } catch (err) {
    cleanupNewUploads();
    return next(err);
  }
};

exports.markReadyForDefense = async (req, res, next) => {
  try {
    const [rows] = await db.query(
      'SELECT SupervisorEmail, StudentRegNumber, ProjectName, OptionCode, ProjectStatus, ProjectDissertation, ProjectSourceCodes FROM Project WHERE ProjectCode = ?',
      [req.params.code]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Project not found.' });
    if (rows[0].SupervisorEmail !== req.user.id) {
      return res.status(403).json({ error: 'Only the assigned supervisor can approve for defense.' });
    }
    if (rows[0].ProjectStatus !== 'Approved') {
      return res.status(400).json({ error: 'Only Approved projects can be marked Ready for Defense.' });
    }
    if (!rows[0].ProjectDissertation || !rows[0].ProjectSourceCodes) {
      return res.status(400).json({
        error: 'Both dissertation PDF and source code ZIP must be uploaded before defense approval.',
      });
    }

    await db.query(
      `UPDATE Project SET ProjectStatus = 'Ready_For_Defense' WHERE ProjectCode = ?`,
      [req.params.code]
    );

    await createNotification({
      recipientId: rows[0].StudentRegNumber,
      recipientRole: 'Student',
      title: `Ready for Defense: ${req.params.code}`,
      message: `Your supervisor approved "${rows[0].ProjectName}" for final defense.`,
      linkUrl: `/supervision?code=${encodeURIComponent(req.params.code)}`,
    });

    await notifyOptionCoordinators({
      optionCode: rows[0].OptionCode,
      title: `Ready for Defense: ${req.params.code}`,
      message: `${rows[0].StudentRegNumber} ("${rows[0].ProjectName}") was approved by ${req.user.id} for defense and publishing.`,
      linkUrl: '/coordinator/publish',
    });

    return res.json({ message: 'Project approved and forwarded to HOD for defense & publishing.' });
  } catch (err) {
    return next(err);
  }
};
