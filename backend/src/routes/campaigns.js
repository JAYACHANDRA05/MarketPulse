const express = require('express');
const {
  getCampaigns,
  getCampaignById,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  assignCompanies,
  removeCompany,
} = require('../controllers/campaignController');
const authMiddleware = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');

const router = express.Router();
const READ_ROLES = ['Admin', 'Marketing Manager', 'Sales Manager', 'Sales Representative'];
const WRITE_ROLES = ['Admin', 'Marketing Manager'];

router.get('/', authMiddleware, authorizeRoles(...READ_ROLES), getCampaigns);
router.get('/:id', authMiddleware, authorizeRoles(...READ_ROLES), getCampaignById);
router.post('/', authMiddleware, authorizeRoles(...WRITE_ROLES), createCampaign);
router.put('/:id', authMiddleware, authorizeRoles(...WRITE_ROLES), updateCampaign);
router.delete('/:id', authMiddleware, authorizeRoles(...WRITE_ROLES), deleteCampaign);
router.post('/:id/companies', authMiddleware, authorizeRoles(...WRITE_ROLES), assignCompanies);
router.delete('/:id/companies/:companyId', authMiddleware, authorizeRoles(...WRITE_ROLES), removeCompany);

module.exports = router;
