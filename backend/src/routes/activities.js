const express = require('express');
const {
  createActivity,
  getActivities,
  getActivityById,
} = require('../controllers/activityController');
const authMiddleware = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');

const router = express.Router();

router.post('/', createActivity);
router.get(
  '/',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'),
  getActivities,
);
router.get(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'),
  getActivityById,
);

module.exports = router;
