const db = require('../config/db');

/**
 * Ensures only the owning student can modify/delete a project, and only while ProjectStatus === 'Pending'.
 */
async function requirePendingOwner(req, res, next) {
  const projectCode = req.params.code;
  const studentRegNo = req.user.id;

  try {
    const [rows] = await db.query(
      `SELECT ProjectCode, StudentRegNumber, ProjectStatus, ProjectDissertation, ProjectSourceCodes
       FROM Project
       WHERE ProjectCode = ?`,
      [projectCode]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    const project = rows[0];
    if (project.StudentRegNumber !== studentRegNo) {
      return res.status(403).json({ error: 'Forbidden: you do not own this proposal.' });
    }

    if (project.ProjectStatus !== 'Pending') {
      return res.status(403).json({
        error: `Action blocked: project is already '${project.ProjectStatus}' and cannot be modified or deleted after approval/review.`,
      });
    }

    req.project = project;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { requirePendingOwner };
