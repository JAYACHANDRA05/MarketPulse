const express = require('express');
const { getUsers, getUserById } = require('../controllers/userController');
const authMiddleware = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');

const router = express.Router();

router.get('/', authMiddleware, authorizeRoles('Admin'), getUsers);
router.get('/:id', authMiddleware, authorizeRoles('Admin'), getUserById);

module.exports = router;
