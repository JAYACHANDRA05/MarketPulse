const User = require('../models/User');
const { hashPassword, comparePassword } = require('../utils/password');
const jwt = require('jsonwebtoken');
const getJwtConfiguration = require('../utils/jwtConfig');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password.';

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

async function loginUser(request, response) {
  const { email, password } = request.body || {};

  if (
    typeof email !== 'string'
    || typeof password !== 'string'
    || email.trim().length === 0
    || password.length === 0
  ) {
    return response.status(400).json({ message: 'Email and password are required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    return response.status(400).json({ message: 'Please provide a valid email address.' });
  }

  let jwtConfiguration;

  try {
    jwtConfiguration = getJwtConfiguration();
  } catch (error) {
    console.error(error.message);
    return response.status(500).json({ message: 'Unable to log in at this time.' });
  }

  try {
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user) {
      return response.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
    }

    const passwordMatches = await comparePassword(password, user.password);

    if (!passwordMatches) {
      return response.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
    }

    if (!user.isActive) {
      return response.status(403).json({ message: 'This account is inactive.' });
    }

    const token = jwt.sign(
      { id: user._id.toString(), role: user.role },
      jwtConfiguration.secret,
      { expiresIn: jwtConfiguration.expiresIn },
    );

    return response.status(200).json({
      message: 'Login successful.',
      token,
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
    return response.status(500).json({ message: 'Unable to log in at this time.' });
  }
}

module.exports = { registerUser, loginUser };
