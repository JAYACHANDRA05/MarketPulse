const express = require('express');
const {
  createCompany,
  getCompanies,
  getCompanyById,
  updateCompany,
} = require('../controllers/companyController');
const authMiddleware = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');

const router = express.Router();

router.post(
  '/',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  createCompany,
);
router.get(
  '/',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'),
  getCompanies,
);
router.get(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'),
  getCompanyById,
);
router.put(
  '/:id',
  authMiddleware,
  authorizeRoles('Admin', 'Sales Manager', 'Sales Representative'),
  updateCompany,
);

module.exports = router;
