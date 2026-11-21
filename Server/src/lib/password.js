const { scryptSync, randomBytes, timingSafeEqual } = require('node:crypto');

// scrypt with a per-user salt. Plain-text passwords are never stored or logged.
function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return { salt, passwordHash: hash };
}

function verifyPassword(password, { salt, passwordHash }) {
  const expected = Buffer.from(passwordHash, 'hex');
  const actual = scryptSync(String(password), salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

module.exports = { hashPassword, verifyPassword };
