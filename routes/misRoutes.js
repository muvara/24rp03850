const express = require('express');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { uploadDeliverables } = require('../middleware/uploadMiddleware');
const misCtrl = require('../controllers/misController');

const router = express.Router();
router.use(authenticate, authorize('MIS_Admin'));

router.get('/completed', misCtrl.getCompletedProjects);
router.get('/export-completed', misCtrl.exportCompletedCsv);
router.get('/staff', misCtrl.listStaff);
router.post('/staff', misCtrl.registerStaff);
router.put('/staff/:email', misCtrl.updateStaff);
router.delete('/staff/:email', misCtrl.deleteStaff);
router.post('/projects', uploadDeliverables, misCtrl.uploadArchivedProject);

module.exports = router;
