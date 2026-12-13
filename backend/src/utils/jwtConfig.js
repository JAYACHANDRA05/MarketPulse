function getJwtConfiguration() {
  const secret = process.env.JWT_SECRET;
  const isPlaceholder = typeof secret === 'string'
    && /^(replace|change|your|example|placeholder)/i.test(secret);
  const hasEnoughVariety = typeof secret === 'string' && new Set(secret).size >= 8;

  if (
    typeof secret !== 'string'
    || secret.length < 32
    || secret.trim() !== secret
    || isPlaceholder
    || !hasEnoughVariety
  ) {
    throw new Error('JWT_SECRET is missing or insecure. Set a unique random value of at least 32 characters.');
  }

  return {
    secret,
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  };
}

module.exports = getJwtConfiguration;
