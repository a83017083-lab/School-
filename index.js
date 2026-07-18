/**
 * db/index.js
 * ---------------------------------------------------------------------------
 * Thin pg.Pool wrapper shared by every backend module. Connection string and
 * credentials come from environment variables only — never hard-coded.
 * ---------------------------------------------------------------------------
 */
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  connect: () => pool.connect(),
};
