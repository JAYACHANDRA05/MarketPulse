const express = require('express');
const {
  createContact,
  getContacts,
  getContactById,
  updateContact,
  deleteContact,
} = require('../controllers/contactController');
const authMiddleware = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');

const router = express.Router();

router.post(
  '/',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  createContact,
);
router.get(
  '/',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'),
  getContacts,
);
router.get(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'),
  getContactById,
);
router.put(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  updateContact,
);
router.delete(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  deleteContact,
);

module.exports = router;
