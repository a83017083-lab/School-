/**
 * routes/auth.js
 * ---------------------------------------------------------------------------
 * Login endpoint shared by all four portals. Enforces:
 *   1. bcrypt password verification
 *   2. Single Concurrent Session Lock — logging in anywhere else immediately
 *      terminates the previous session (its JWT is blacklisted server-side).
 *   3. must_reset_password flag forces a password change on first login.
 * ---------------------------------------------------------------------------
 */

const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../db');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_TTL = '12h';

function fingerprintRequest(req) {
  // Coarse device fingerprint from UA + accept-language; a real deployment
  // would pair this with a client-generated persisted device ID cookie.
  const raw = `${req.headers['user-agent'] || ''}|${req.headers['accept-language'] || ''}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const { rows } = await db.query(
    `SELECT user_id, username, role, password_hash, must_reset_password, is_active
     FROM users WHERE username = $1`,
    [username]
  );

  const user = rows[0];
  // Constant-shape response whether the user exists or not, to avoid username enumeration.
  const genericError = { error: 'Invalid username or password.' };
  if (!user || !user.is_active) return res.status(401).json(genericError);

  const validPassword = await bcrypt.compare(password, user.password_hash);
  if (!validPassword) return res.status(401).json(genericError);

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // --- Single Concurrent Session Lock -------------------------------------
    // Terminate ANY existing active session for this user before issuing a new one.
    // This is what kicks the Principal off their old browser the instant they
    // log in on a new device.
    await client.query(
      `UPDATE user_sessions
         SET state = 'TERMINATED', terminated_at = now()
       WHERE user_id = $1 AND state = 'ACTIVE'`,
      [user.user_id]
    );

    const sessionResult = await client.query(
      `INSERT INTO user_sessions (user_id, device_fingerprint, ip_address, user_agent, state)
       VALUES ($1, $2, $3, $4, 'ACTIVE')
       RETURNING session_id`,
      [user.user_id, fingerprintRequest(req), req.ip, req.headers['user-agent'] || null]
    );

    await client.query('COMMIT');

    const sessionId = sessionResult.rows[0].session_id;
    const token = jwt.sign(
      { userId: user.user_id, role: user.role, sessionId },
      JWT_SECRET,
      { expiresIn: JWT_TTL }
    );

    res.json({
      token,
      role: user.role,
      mustResetPassword: user.must_reset_password,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Login transaction failed:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  } finally {
    client.release();
  }
});

/**
 * Middleware: validates the JWT AND that its sessionId is still the ACTIVE one
 * for that user. If another login has since terminated it, the request is
 * rejected with 401 SESSION_TERMINATED so the frontend can show
 * "You've been signed out because your account was used elsewhere."
 */
async function requireActiveSession(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Not authenticated.' });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const { rows } = await db.query(
      `SELECT state FROM user_sessions WHERE session_id = $1`,
      [payload.sessionId]
    );
    if (rows.length === 0 || rows[0].state !== 'ACTIVE') {
      return res.status(401).json({ error: 'SESSION_TERMINATED' });
    }
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

module.exports = { router, requireActiveSession };
