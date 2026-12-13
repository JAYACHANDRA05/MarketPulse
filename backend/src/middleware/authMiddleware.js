const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const getJwtConfiguration = require('../utils/jwtConfig');

const UNAUTHORIZED_MESSAGE = 'Authentication required.';

async function authMiddleware(request, response, next) {
  const authorization = request.headers.authorization;
  const bearerMatch = typeof authorization === 'string'
    ? authorization.match(/^Bearer\s+(\S+)$/i)
    : null;

  if (!bearerMatch) {
    return response.status(401).json({ message: UNAUTHORIZED_MESSAGE });
  }

  let jwtConfiguration;

  try {
    jwtConfiguration = getJwtConfiguration();
  } catch (error) {
    console.error(error.message);
    return response.status(500).json({ message: 'Unable to authenticate request at this time.' });
  }

  let decodedToken;

  try {
    decodedToken = jwt.verify(bearerMatch[1], jwtConfiguration.secret);
  } catch (error) {
    return response.status(401).json({ message: UNAUTHORIZED_MESSAGE });
  }

  if (
    !decodedToken
    || typeof decodedToken !== 'object'
    || typeof decodedToken.id !== 'string'
    || !mongoose.isValidObjectId(decodedToken.id)
  ) {
    return response.status(401).json({ message: UNAUTHORIZED_MESSAGE });
  }

  try {
    const user = await User.findById(decodedToken.id).select('name email role isActive');

    if (!user || !user.isActive) {
      return response.status(401).json({ message: UNAUTHORIZED_MESSAGE });
    }

    request.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };

    return next();
  } catch (error) {
    return response.status(500).json({ message: 'Unable to authenticate request at this time.' });
  }
}

module.exports = authMiddleware;
