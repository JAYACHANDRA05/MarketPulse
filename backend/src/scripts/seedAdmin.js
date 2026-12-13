const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const mongoose = require('mongoose');
const User = require('../models/User');
const connectDB = require('../config/db');
const { hashPassword } = require('../utils/password');

const REQUIRED_ENVIRONMENT_VARIABLES = ['ADMIN_NAME', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'];

function configurationError(message) {
  const error = new Error(message);
  error.code = 'SEED_CONFIGURATION_ERROR';
  return error;
}

async function seedAdmin({
  environment = process.env,
  userModel = User,
  connect = connectDB,
  disconnect = () => mongoose.disconnect(),
  hash = hashPassword,
  logger = console,
} = {}) {
  if (environment.NODE_ENV !== 'development') {
    throw configurationError('Admin seeding is allowed only when NODE_ENV=development.');
  }

  const missingVariables = REQUIRED_ENVIRONMENT_VARIABLES.filter((variable) => (
    typeof environment[variable] !== 'string' || environment[variable].trim().length === 0
  ));

  if (missingVariables.length > 0) {
    throw configurationError(`Missing required environment variables: ${missingVariables.join(', ')}.`);
  }

  const name = environment.ADMIN_NAME.trim();
  const email = environment.ADMIN_EMAIL.trim().toLowerCase();
  const password = environment.ADMIN_PASSWORD;
  let connectionAttempted = false;

  try {
    connectionAttempted = true;
    await connect();

    const existingUser = await userModel.findOne({ email }).select('_id');

    if (existingUser) {
      logger.log('An account with the configured Admin email already exists. No changes were made.');
      return { created: false };
    }

    const hashedPassword = await hash(password);
    await userModel.create({
      name,
      email,
      password: hashedPassword,
      role: 'Admin',
      isActive: true,
    });

    logger.log('Development Admin account created. You can now log in with the configured email.');
    return { created: true };
  } finally {
    if (connectionAttempted) {
      await disconnect();
    }
  }
}

if (require.main === module) {
  seedAdmin().catch((error) => {
    if (error.code === 'SEED_CONFIGURATION_ERROR') {
      console.error(error.message);
    } else {
      console.error('Admin seeding failed due to a database or hashing error. No credentials were logged.');
    }
    process.exitCode = 1;
  });
}

module.exports = seedAdmin;
