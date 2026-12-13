const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { issueAuthCookie } = require('../middleware/authMiddleware');
const { safeUnlink } = require('../services/fileCleanupService');

exports.getProfile = async (req, res, next) => {
  try {
    if (req.user.role === 'Student') {
      const [rows] = await db.query(
        `SELECT s.StudentRegNumber AS id, s.StudentFirstName AS firstName, s.StudentLastName AS lastName,
                s.StudentEmail AS email, s.StudentPhoneNumber AS phone, s.ProfilePicture AS profilePicture,
                s.OptionCode AS optionCode, o.OptionName AS optionName
         FROM Student s
         JOIN \`Option\` o ON o.OptionCode = s.OptionCode
         WHERE s.StudentRegNumber = ?`,
        [req.user.id]
      );
      if (rows.length === 0) return res.status(404).json({ error: 'Profile not found.' });
      return res.json({ profile: { ...rows[0], role: 'Student' } });
    }

    const [rows] = await db.query(
      `SELECT SupervisorEmail AS id, SupervisorFirstName AS firstName, SupervisorLastName AS lastName,
              SupervisorEmail AS email, SupervisorPhoneNumber AS phone, ProfilePicture AS profilePicture,
              Role AS role, OptionCode AS optionCode
       FROM Supervisor WHERE SupervisorEmail = ?`,
      [req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Profile not found.' });
    return res.json({ profile: rows[0] });
  } catch (err) {
    return next(err);
  }
};

exports.updateProfile = async (req, res, next) => {
  const phone = req.body.phone ? String(req.body.phone).trim() : null;
  const picFile = req.file;

  if (!phone && !picFile) {
    return res.status(400).json({ error: 'Provide a phone number or profile picture to update.' });
  }

  try {
    const newPicRel = picFile ? path.relative(process.cwd(), picFile.path).replace(/\\/g, '/') : null;

    if (req.user.role === 'Student') {
      const [curr] = await db.query(
        'SELECT StudentPhoneNumber, ProfilePicture FROM Student WHERE StudentRegNumber = ?',
        [req.user.id]
      );
      if (curr.length === 0) {
        if (picFile) safeUnlink(picFile.path);
        return res.status(404).json({ error: 'Student not found.' });
      }
      if (phone) {
        const [dup] = await db.query(
          'SELECT StudentRegNumber FROM Student WHERE StudentPhoneNumber = ? AND StudentRegNumber <> ?',
          [phone, req.user.id]
        );
        if (dup.length > 0) {
          if (picFile) safeUnlink(picFile.path);
          return res.status(409).json({ error: 'Phone number is already used by another student.' });
        }
      }

      const finalPhone = phone || curr[0].StudentPhoneNumber;
      const finalPic = newPicRel || curr[0].ProfilePicture;
      if (newPicRel && curr[0].ProfilePicture) safeUnlink(curr[0].ProfilePicture);

      await db.query(
        'UPDATE Student SET StudentPhoneNumber = ?, ProfilePicture = ? WHERE StudentRegNumber = ?',
        [finalPhone, finalPic, req.user.id]
      );

      issueAuthCookie(res, { ...req.user, profilePicture: finalPic });
      return res.json({ message: 'Profile updated successfully.', phone: finalPhone, profilePicture: finalPic });
    }

    const [curr] = await db.query(
      'SELECT SupervisorPhoneNumber, ProfilePicture FROM Supervisor WHERE SupervisorEmail = ?',
      [req.user.id]
    );
    if (curr.length === 0) {
      if (picFile) safeUnlink(picFile.path);
      return res.status(404).json({ error: 'Staff profile not found.' });
    }

    const finalPhone = phone || curr[0].SupervisorPhoneNumber;
    const finalPic = newPicRel || curr[0].ProfilePicture;
    if (newPicRel && curr[0].ProfilePicture) safeUnlink(curr[0].ProfilePicture);

    await db.query(
      'UPDATE Supervisor SET SupervisorPhoneNumber = ?, ProfilePicture = ? WHERE SupervisorEmail = ?',
      [finalPhone, finalPic, req.user.id]
    );

    issueAuthCookie(res, { ...req.user, profilePicture: finalPic });
    return res.json({ message: 'Profile updated successfully.', phone: finalPhone, profilePicture: finalPic });
  } catch (err) {
    if (picFile) safeUnlink(picFile.path);
    return next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  try {
    if (req.user.role === 'Student') {
      const [rows] = await db.query(
        'SELECT PasswordHash FROM Student WHERE StudentRegNumber = ?',
        [req.user.id]
      );
      if (rows.length === 0 || !(await bcrypt.compare(currentPassword, rows[0].PasswordHash))) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }
      const nextHash = await bcrypt.hash(newPassword, 10);
      await db.query('UPDATE Student SET PasswordHash = ? WHERE StudentRegNumber = ?', [nextHash, req.user.id]);
      return res.json({ message: 'Password updated successfully.' });
    }

    const [rows] = await db.query(
      'SELECT PasswordHash FROM Supervisor WHERE SupervisorEmail = ?',
      [req.user.id]
    );
    if (rows.length === 0 || !(await bcrypt.compare(currentPassword, rows[0].PasswordHash))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const nextHash = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE Supervisor SET PasswordHash = ? WHERE SupervisorEmail = ?', [nextHash, req.user.id]);
    return res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    return next(err);
  }
};
