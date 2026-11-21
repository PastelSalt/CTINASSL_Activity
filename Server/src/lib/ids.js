const { randomBytes } = require('node:crypto');

const newSessionId = () => randomBytes(16).toString('hex'); // 128-bit
const newRecordId = (prefix) => `${prefix}-${randomBytes(5).toString('hex')}`;

module.exports = { newSessionId, newRecordId };
