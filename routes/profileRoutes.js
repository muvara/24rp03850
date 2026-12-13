const express = require('express');
const { authenticate } = require('../middleware/authMiddleware');
const { uploadProfilePicture } = require('../middleware/uploadMiddleware');
const profileCtrl = require('../controllers/profileController');

const router = express.Router();
router.use(authenticate);

router.get('/', profileCtrl.getProfile);
router.put('/', uploadProfilePicture, profileCtrl.updateProfile);
router.patch('/password', profileCtrl.changePassword);

module.exports = router;
