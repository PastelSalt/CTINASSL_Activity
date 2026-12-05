const { scrypt, randomBytes, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const scryptAsync = promisify(scrypt);

// Async scrypt with a per-user salt. Plain-text passwords are never stored or logged.
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scryptAsync(String(password), salt, 64);
  return { salt, passwordHash: derived.toString('hex') };
}

async function verifyPassword(password, { salt, passwordHash }) {
  const expected = Buffer.from(passwordHash, 'hex');
  const actual = await scryptAsync(String(password), salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

module.exports = { hashPassword, verifyPassword };
