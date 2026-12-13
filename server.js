require('dotenv').config();
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const db = require('./config/db');
const { authenticate, optionalAuthenticate, authorize } = require('./middleware/authMiddleware');
const authRoutes = require('./routes/authRoutes');
const projectRoutes = require('./routes/projectRoutes');
const coordinatorRoutes = require('./routes/coordinatorRoutes');
const supervisionRoutes = require('./routes/supervisionRoutes');
const misRoutes = require('./routes/misRoutes');
const profileRoutes = require('./routes/profileRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use('/public', express.static(path.join(__dirname, 'public')));
app.use('/uploads', authenticate, express.static(path.join(__dirname, 'uploads')));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/coordinator', coordinatorRoutes);
app.use('/api/supervision', supervisionRoutes);
app.use('/api/mis', misRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/notifications', notificationRoutes);

async function fetchOptionsAndDepartments() {
  const [options] = await db.query(
    `SELECT o.OptionCode, o.OptionName, o.Levels, d.DepartmentName
     FROM \`Option\` o
     JOIN Department d ON d.DepartmentCode = o.DepartmentCode
     ORDER BY d.DepartmentName, o.OptionName`
  );
  const [departments] = await db.query(
    'SELECT DepartmentCode, DepartmentName FROM Department ORDER BY DepartmentName'
  );
  return { options, departments };
}

// Simple Public Landing Page (No Repository Table)
app.get('/', optionalAuthenticate, (req, res) => {
  return res.render('landing', {
    user: req.user || null,
    page: 'landing',
  });
});

// Unified Email Login & Student-Only Registration
app.get('/login', (req, res) => {
  return res.render('login', { page: 'login' });
});

app.get('/register', async (req, res, next) => {
  try {
    const { options } = await fetchOptionsAndDepartments();
    return res.render('register', { options, page: 'register' });
  } catch (err) {
    return next(err);
  }
});

// Student Dedicated Single-Function Pages
app.get('/dashboard', authenticate, async (req, res, next) => {
  try {
    if (req.user.role === 'Coordinator') return res.redirect('/coordinator');
    if (req.user.role === 'MIS_Admin') return res.redirect('/mis');
    if (req.user.role === 'Supervisor') return res.redirect('/supervision');

    const { options, departments } = await fetchOptionsAndDepartments();
    return res.render('dashboard', { user: req.user, options, departments, page: 'dashboard' });
  } catch (err) {
    return next(err);
  }
});

app.get('/proposals/new', authenticate, authorize('Student'), async (req, res, next) => {
  try {
    const { options } = await fetchOptionsAndDepartments();
    return res.render('proposal-new', { user: req.user, options, page: 'proposal-new' });
  } catch (err) {
    return next(err);
  }
});

app.get('/proposals/mine', authenticate, authorize('Student'), (req, res) => {
  return res.render('proposal-mine', { user: req.user, page: 'proposal-mine' });
});

app.get('/profile', authenticate, (req, res) => {
  return res.render('profile', { user: req.user, page: 'profile' });
});

app.get('/notifications', authenticate, (req, res) => {
  return res.render('notifications', { user: req.user, page: 'notifications' });
});

// Supervision (Student & Lecturer/Supervisor)
app.get('/supervision', authenticate, async (req, res, next) => {
  try {
    const { options } = await fetchOptionsAndDepartments();
    return res.render('supervision', {
      user: req.user,
      options,
      page: 'supervision',
      initialProjectCode: req.query.code || '',
    });
  } catch (err) {
    return next(err);
  }
});

// Coordinator / HOD Review Queue
app.get('/coordinator', authenticate, authorize('Coordinator', 'MIS_Admin'), async (req, res, next) => {
  try {
    const { options } = await fetchOptionsAndDepartments();
    return res.render('coordinator', { user: req.user, options, page: 'coordinator' });
  } catch (err) {
    return next(err);
  }
});

app.get('/coordinator/publish', authenticate, authorize('Coordinator', 'MIS_Admin'), (req, res) => {
  return res.render('coordinator-publish', { user: req.user, page: 'coordinator-publish' });
});

// MIS Admin Dedicated Single-Function Pages
app.get('/mis', authenticate, authorize('MIS_Admin'), (req, res) => {
  return res.render('mis', { user: req.user, page: 'mis' });
});

app.get('/admin/staff/new', authenticate, authorize('MIS_Admin'), async (req, res, next) => {
  try {
    const { options } = await fetchOptionsAndDepartments();
    return res.render('admin-staff-new', { user: req.user, options, page: 'admin-staff-new' });
  } catch (err) {
    return next(err);
  }
});

app.get('/admin/staff', authenticate, authorize('MIS_Admin'), async (req, res, next) => {
  try {
    const { options } = await fetchOptionsAndDepartments();
    return res.render('admin-staff-list', { user: req.user, options, page: 'admin-staff-list' });
  } catch (err) {
    return next(err);
  }
});

app.get('/admin/projects/upload', authenticate, authorize('MIS_Admin'), async (req, res, next) => {
  try {
    const { options } = await fetchOptionsAndDepartments();
    const [students] = await db.query(
      'SELECT StudentRegNumber, StudentFirstName, StudentLastName FROM Student ORDER BY StudentRegNumber'
    );
    const [supervisors] = await db.query(
      "SELECT SupervisorEmail, SupervisorFirstName, SupervisorLastName FROM Supervisor WHERE Role = 'Supervisor' ORDER BY SupervisorFirstName"
    );
    return res.render('admin-project-upload', {
      user: req.user,
      options,
      students,
      supervisors,
      page: 'admin-project-upload',
    });
  } catch (err) {
    return next(err);
  }
});

// Central Error Handler
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.name === 'MulterError' ? 400 : err.status || 500;
  return res.status(status).json({ error: err.message || 'Internal Server Error' });
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`RP Musanze FYP Portal running at http://localhost:${PORT}`);
  });
}

module.exports = app;
