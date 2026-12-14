const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const getJwtConfiguration = require('../utils/jwtConfig');

function createSocketAuthMiddleware({ userModel = User, verify = jwt.verify, getConfiguration = getJwtConfiguration } = {}) {
  return async function authenticateSocket(socket, next) {
    try {
      const token = socket.handshake?.auth?.token;
      if (typeof token !== 'string' || !token) return next(new Error('Authentication required.'));
      const decoded = verify(token, getConfiguration().secret);
      if (!decoded || typeof decoded.id !== 'string' || !mongoose.isObjectIdOrHexString(decoded.id)) {
        return next(new Error('Authentication required.'));
      }
      const user = await userModel.findById(decoded.id).select('_id isActive');
      if (!user || !user.isActive) return next(new Error('Authentication required.'));
      socket.data.userId = user._id.toString();
      if (Number.isFinite(decoded.exp)) socket.data.authExpiresAt = decoded.exp * 1000;
      return next();
    } catch {
      return next(new Error('Authentication required.'));
    }
  };
}

module.exports = createSocketAuthMiddleware();
module.exports.createSocketAuthMiddleware = createSocketAuthMiddleware;
