const mongoose = require('mongoose');
const User = require('../models/User');
const { hashPassword } = require('../utils/password');

const SAFE_USER_FIELDS = 'name email role isActive createdAt updatedAt';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toSafeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function getUsers(request, response) {
  try {
    const users = await User.find().select(SAFE_USER_FIELDS);

    return response.status(200).json({ users: users.map(toSafeUser) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve users at this time.' });
  }
}

async function getUserById(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid user ID is required.' });
  }

  try {
    const user = await User.findById(id).select(SAFE_USER_FIELDS);

    if (!user) {
      return response.status(404).json({ message: 'User not found.' });
    }

    return response.status(200).json({ user: toSafeUser(user) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve user at this time.' });
  }
}

async function createUser(request, response) {
  const { name, email, password, role } = request.body || {};

  if (
    typeof name !== 'string'
    || typeof email !== 'string'
    || typeof password !== 'string'
    || typeof role !== 'string'
    || name.trim().length === 0
    || email.trim().length === 0
    || password.length === 0
    || role.trim().length === 0
  ) {
    return response.status(400).json({ message: 'Name, email, password, and role are required.' });
  }

  const normalizedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedRole = role.trim();
  const allowedRoles = User.schema.path('role').enumValues;

  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    return response.status(400).json({ message: 'Please provide a valid email address.' });
  }

  if (password.length < 8) {
    return response.status(400).json({ message: 'Password must be at least 8 characters long.' });
  }

  if (!allowedRoles.includes(normalizedRole)) {
    return response.status(400).json({ message: 'Please provide a valid role.' });
  }

  try {
    const existingUser = await User.findOne({ email: normalizedEmail }).select('_id');

    if (existingUser) {
      return response.status(409).json({ message: 'An account with this email already exists.' });
    }

    const hashedPassword = await hashPassword(password);
    const user = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
      role: normalizedRole,
      isActive: true,
    });

    return response.status(201).json({
      message: 'User created successfully.',
      user: toSafeUser(user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({ message: 'An account with this email already exists.' });
    }

    return response.status(500).json({ message: 'Unable to create user at this time.' });
  }
}

module.exports = { getUsers, getUserById, createUser };
