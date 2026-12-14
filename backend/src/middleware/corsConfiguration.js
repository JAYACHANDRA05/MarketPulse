const DEVELOPMENT_ORIGINS = ['http://localhost:5173', 'http://localhost:5174'];

function getAllowedOrigins(environment = process.env) {
  const configuredOrigins = typeof environment.CORS_ALLOWED_ORIGINS === 'string'
    ? environment.CORS_ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)
    : [];
  const developmentOrigins = environment.NODE_ENV === 'production' ? [] : DEVELOPMENT_ORIGINS;
  return new Set([...developmentOrigins, ...configuredOrigins]);
}

function corsMiddleware(request, response, next) {
  const origin = request.headers.origin;
  const allowedOrigins = getAllowedOrigins();

  if (origin && allowedOrigins.has(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

    if (request.method === 'OPTIONS') return response.status(204).end();
  }

  return next();
}

function getSocketCorsOptions() {
  const allowedOrigins = getAllowedOrigins();
  return {
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error('Origin is not allowed by CORS.'));
    },
    methods: ['GET', 'POST'],
  };
}

module.exports = { corsMiddleware, getAllowedOrigins, getSocketCorsOptions };
