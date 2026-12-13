const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { issueAuthCookie, clearAuthCookie } = require('../middleware/authMiddleware');

function buildInitials(firstName, lastName) {
  const f = (firstName || '').trim().charAt(0).toUpperCase();
  const l = (lastName || '').trim().charAt(0).toUpperCase();
  return `${f}${l}` || 'RP';
}

function getRedirectForRole(role) {
  if (role === 'MIS_Admin') return '/mis';
  if (role === 'Coordinator') return '/coordinator';
  if (role === 'Supervisor') return '/supervision';
  return '/dashboard';
}

exports.registerStudent = async (req, res, next) => {
  const {
    StudentRegNumber,
    StudentFirstName,
    StudentLastName,
    StudentGender,
    StudentEmail,
    StudentPhoneNumber,
    OptionCode,
    Password,
  } = req.body;

  if (
    !StudentRegNumber || !StudentFirstName || !StudentLastName ||
    !StudentGender || !StudentEmail || !StudentPhoneNumber || !OptionCode || !Password
  ) {
    return res.status(400).json({ error: 'All registration fields are required.' });
  }

  if (String(Password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const regNo = String(StudentRegNumber).trim().toUpperCase();
  const email = String(StudentEmail).trim().toLowerCase();
  if (!email.endsWith('@stud.rp.ac.rw')) {
    return res.status(400).json({
      error: 'Student email must use the format regnumber@stud.rp.ac.rw.',
    });
  }

  try {
    const phone = String(StudentPhoneNumber).trim();

    const [existing] = await db.query(
      `SELECT StudentRegNumber FROM Student
       WHERE StudentRegNumber = ? OR StudentEmail = ? OR StudentPhoneNumber = ?`,
      [regNo, email, phone]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        error: 'Registration number, email, or phone number is already registered.',
      });
    }

    const passwordHash = await bcrypt.hash(Password, 10);
    await db.query(
      `INSERT INTO Student
       (StudentRegNumber, StudentFirstName, StudentLastName, StudentGender, StudentEmail, StudentPhoneNumber, PasswordHash, OptionCode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        regNo,
        String(StudentFirstName).trim(),
        String(StudentLastName).trim(),
        StudentGender,
        email,
        phone,
        passwordHash,
        OptionCode,
      ]
    );

    return res.status(201).json({
      message: 'Student account created successfully.',
      StudentRegNumber: regNo,
      StudentEmail: email,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * Unified email-based login: resolves staff/admin (Supervisor table) or student (StudentEmail)
 * and redirects to the role-appropriate dashboard.
 */
exports.login = async (req, res, next) => {
  const email = String(req.body.email || req.body.identifier || '').trim().toLowerCase();
  const password = req.body.password;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    // 1. Check staff/admin accounts (Supervisor, Coordinator/HOD, MIS_Admin)
    const [staffRows] = await db.query(
      `SELECT SupervisorEmail, SupervisorFirstName, SupervisorLastName, PasswordHash, ProfilePicture, Role, OptionCode
       FROM Supervisor WHERE SupervisorEmail = ?`,
      [email]
    );

    if (staffRows.length > 0) {
      const staff = staffRows[0];
      if (!(await bcrypt.compare(password, staff.PasswordHash))) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      const userPayload = {
        id: staff.SupervisorEmail,
        email: staff.SupervisorEmail,
        name: `${staff.SupervisorFirstName} ${staff.SupervisorLastName}`,
        initials: buildInitials(staff.SupervisorFirstName, staff.SupervisorLastName),
        profilePicture: staff.ProfilePicture || null,
        role: staff.Role,
        optionCode: staff.OptionCode,
      };
      issueAuthCookie(res, userPayload);
      return res.json({
        message: 'Login successful.',
        user: userPayload,
        redirectTo: getRedirectForRole(staff.Role),
      });
    }

    // 2. Check student accounts by StudentEmail
    const [studentRows] = await db.query(
      `SELECT StudentRegNumber, StudentFirstName, StudentLastName, StudentEmail, PasswordHash, ProfilePicture, OptionCode
       FROM Student WHERE StudentEmail = ?`,
      [email]
    );

    if (studentRows.length === 0 || !(await bcrypt.compare(password, studentRows[0].PasswordHash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const student = studentRows[0];
    const userPayload = {
      id: student.StudentRegNumber,
      email: student.StudentEmail,
      name: `${student.StudentFirstName} ${student.StudentLastName}`,
      initials: buildInitials(student.StudentFirstName, student.StudentLastName),
      profilePicture: student.ProfilePicture || null,
      role: 'Student',
      optionCode: student.OptionCode,
    };
    issueAuthCookie(res, userPayload);
    return res.json({
      message: 'Login successful.',
      user: userPayload,
      redirectTo: getRedirectForRole('Student'),
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMe = (req, res) => {
  return res.json({ user: req.user });
};

exports.logout = (req, res) => {
  clearAuthCookie(res);
  if (req.accepts('html') && !req.originalUrl.startsWith('/api/')) {
    return res.redirect('/login');
  }
  return res.json({ message: 'Logged out successfully.' });
};
