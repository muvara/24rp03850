const express = require('express');
const { authenticate } = require('../middleware/authMiddleware');
const notifCtrl = require('../controllers/notificationController');

const router = express.Router();
router.use(authenticate);

router.get('/', notifCtrl.getMyNotifications);
router.patch('/read-all', notifCtrl.markAllRead);
router.patch('/:id/read', notifCtrl.markAsRead);

module.exports = router;
