const express = require('express');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { uploadDeliverables } = require('../middleware/uploadMiddleware');
const supCtrl = require('../controllers/supervisionController');

const router = express.Router();
router.use(authenticate);

router.get('/projects', supCtrl.getAssignedProjects);
router.get('/projects/:code/messages', supCtrl.getMessages);
router.post('/projects/:code/messages', supCtrl.postMessage);
router.post(
  '/projects/:code/deliverables',
  authorize('Student'),
  uploadDeliverables,
  supCtrl.uploadProjectDeliverables
);
router.patch('/projects/:code/ready-for-defense', authorize('Supervisor'), supCtrl.markReadyForDefense);

module.exports = router;
