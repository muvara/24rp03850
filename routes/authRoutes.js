const express = require('express');
const authCtrl = require('../controllers/authController');
const { authenticate } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/register', authCtrl.registerStudent);
router.post('/login', authCtrl.login);
router.post('/logout', authCtrl.logout);
router.get('/me', authenticate, authCtrl.getMe);

module.exports = router;
