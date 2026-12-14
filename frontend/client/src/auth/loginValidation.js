const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLoginCredentials(email, password) {
  if (typeof email !== 'string' || email.trim().length === 0) {
    return 'Enter your email address.';
  }
  if (!EMAIL_PATTERN.test(email.trim())) {
    return 'Enter a valid email address.';
  }
  if (typeof password !== 'string' || password.length === 0) {
    return 'Enter your password.';
  }
  return null;
}
