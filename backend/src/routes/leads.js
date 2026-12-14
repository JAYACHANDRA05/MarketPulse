const express = require('express');
const {
  createLead,
  getLeads,
  getLeadById,
  updateLead,
  addLeadNote,
  getLeadNotes,
  deleteLead,
  convertLead,
} = require('../controllers/leadController');
const authMiddleware = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');

const router = express.Router();

router.post(
  '/',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  createLead,
);
router.get(
  '/',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  getLeads,
);
router.get(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  getLeadById,
);
router.put(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  updateLead,
);
router.post(
  '/:id/notes',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  addLeadNote,
);
router.get(
  '/:id/notes',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  getLeadNotes,
);
router.delete(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  deleteLead,
);
router.post(
  '/:id/convert',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  convertLead,
);

module.exports = router;
