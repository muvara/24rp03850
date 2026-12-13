const express = require('express');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { requirePendingOwner } = require('../middleware/stateGuard');
const projCtrl = require('../controllers/projectController');

const router = express.Router();
router.use(authenticate);

router.get('/search', projCtrl.searchProjects);
router.get('/mine', authorize('Student'), projCtrl.getMyProjects);
router.post('/', authorize('Student'), projCtrl.submitProposal);
router.put('/:code', authorize('Student'), requirePendingOwner, projCtrl.updatePendingProposal);
router.delete('/:code', authorize('Student'), requirePendingOwner, projCtrl.deletePendingProposal);

module.exports = router;
