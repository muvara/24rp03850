const express = require('express');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const coordCtrl = require('../controllers/coordinatorController');

const router = express.Router();
router.use(authenticate, authorize('Coordinator', 'MIS_Admin'));

router.get('/queue', coordCtrl.getReviewQueue);
router.patch('/projects/:code/decision', coordCtrl.decideProposal);
router.get('/defense-queue', coordCtrl.getDefenseQueue);
router.patch('/projects/:code/publish', coordCtrl.publishDefendedProject);

module.exports = router;
