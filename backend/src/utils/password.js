const bcrypt = require('bcryptjs');

async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new TypeError('Password must be a non-empty string.');
  }

  const saltRounds = 12;
  return bcrypt.hash(password, saltRounds);
}

async function comparePassword(password, hashedPassword) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new TypeError('Password must be a non-empty string.');
  }

  if (typeof hashedPassword !== 'string' || hashedPassword.length === 0) {
    throw new TypeError('Hashed password must be a non-empty string.');
  }

  return bcrypt.compare(password, hashedPassword);
}

module.exports = { hashPassword, comparePassword };
