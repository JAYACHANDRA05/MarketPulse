const User = require('../models/User');

const UNAUTHORIZED_MESSAGE = 'Authentication required.';
const FORBIDDEN_MESSAGE = 'You do not have permission to access this resource.';
const USER_ROLES = User.schema.path('role').enumValues;

function authorizeRoles(...allowedRoles) {
  if (allowedRoles.length === 0) {
    throw new TypeError('Role authorization must allow at least one role.');
  }

  const invalidRoles = allowedRoles.filter((role) => !USER_ROLES.includes(role));

  if (invalidRoles.length > 0) {
    throw new TypeError(
      `Invalid role configuration: ${invalidRoles.map((role) => JSON.stringify(role)).join(', ')} is not a defined User role.`,
    );
  }

  return function roleAuthorizationMiddleware(request, response, next) {
    if (!request.user) {
      return response.status(401).json({ message: UNAUTHORIZED_MESSAGE });
    }

    if (!allowedRoles.includes(request.user.role)) {
      return response.status(403).json({ message: FORBIDDEN_MESSAGE });
    }

    return next();
  };
}

module.exports = authorizeRoles;
