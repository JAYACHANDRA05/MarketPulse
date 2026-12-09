const User = require('../models/User');
const { hashPassword } = require('../utils/password');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function registerUser(request, response) {
  const { name, email, password } = request.body || {};

  if (
    typeof name !== 'string'
    || typeof email !== 'string'
    || typeof password !== 'string'
    || name.trim().length === 0
    || email.trim().length === 0
    || password.length === 0
  ) {
    return response.status(400).json({ message: 'Name, email, and password are required.' });
  }

  const normalizedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();

  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    return response.status(400).json({ message: 'Please provide a valid email address.' });
  }

  if (password.length < 8) {
    return response.status(400).json({ message: 'Password must be at least 8 characters long.' });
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
      role: 'Sales Representative',
    });

    return response.status(201).json({
      message: 'User registered successfully.',
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({ message: 'An account with this email already exists.' });
    }

    return response.status(500).json({ message: 'Unable to register user at this time.' });
  }
}

module.exports = { registerUser };
