const mongoose = require('mongoose');
const User = require('../models/User');

const SAFE_USER_FIELDS = 'name email role isActive createdAt updatedAt';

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

module.exports = { getUsers, getUserById };
