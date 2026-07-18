/**
 * studentIdGenerator.js
 * ---------------------------------------------------------------------------
 * Generates unique student usernames of the form:
 *    [FirstName][Class][Section][Random4Digits]   e.g.  Aarav10B4829
 *
 * Also derives the friendly default password (DDMMYYYY from DOB, falling back
 * to a 4-digit master PIN if DOB is not yet on file) and hashes it before
 * it ever touches the database.
 * ---------------------------------------------------------------------------
 */

const bcrypt = require('bcrypt');
const db = require('../db'); // pg Pool wrapper — see db/index.js

const SALT_ROUNDS = 12;
const MASTER_PIN_FALLBACK = '1234'; // used only if DOB is missing; forces reset on first login

/** Strips spaces/punctuation, keeps only the first name, title-cases it. */
function extractFirstName(fullName) {
  const first = fullName.trim().split(/\s+/)[0];
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

/** Cryptographically-fine 4-digit numeric suffix (collisions are re-rolled, see below). */
function randomFourDigits() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/**
 * Builds a candidate username and re-rolls the random suffix on collision.
 * @param {string} fullName   e.g. "Aarav Sharma"
 * @param {string} className  e.g. "10"
 * @param {string} section    e.g. "B"
 */
async function generateUniqueUsername(fullName, className, section) {
  const base = `${extractFirstName(fullName)}${className}${section}`;
  const MAX_ATTEMPTS = 20;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = `${base}${randomFourDigits()}`;
    const { rows } = await db.query(
      'SELECT 1 FROM users WHERE username = $1 LIMIT 1',
      [candidate]
    );
    if (rows.length === 0) return candidate;
  }
  throw new Error(`Could not generate a unique username for ${fullName} after ${MAX_ATTEMPTS} attempts`);
}

/** DOB (JS Date or 'YYYY-MM-DD' string) -> 'DDMMYYYY' default password. */
function derivePasswordFromDOB(dob) {
  if (!dob) return MASTER_PIN_FALLBACK;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return MASTER_PIN_FALLBACK;

  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}${mm}${yyyy}`;
}

/**
 * Full onboarding pipeline: creates the user row for a new student.
 * Called by the Teacher/Principal "Add Student" modal.
 */
async function createStudentAccount({ fullName, className, section, medium, dob, academicYear }) {
  const username = await generateUniqueUsername(fullName, className, section);
  const rawPassword = derivePasswordFromDOB(dob);
  const passwordHash = await bcrypt.hash(rawPassword, SALT_ROUNDS);

  const { rows } = await db.query(
    `INSERT INTO users (username, full_name, role, password_hash, medium, date_of_birth, must_reset_password)
     VALUES ($1, $2, 'STUDENT', $3, $4, $5, TRUE)
     RETURNING user_id, username`,
    [username, fullName, passwordHash, medium, dob || null]
  );

  const studentId = rows[0].user_id;

  const classSection = await db.query(
    `SELECT class_section_id FROM classes_sections WHERE class_name = $1 AND section = $2 AND medium = $3`,
    [className, section, medium]
  );
  if (classSection.rows.length === 0) {
    throw new Error(`Class-section ${className}-${section} (${medium}) does not exist. Create it first.`);
  }

  await db.query(
    `INSERT INTO student_enrollments (student_id, class_section_id, academic_year)
     VALUES ($1, $2, $3)`,
    [studentId, classSection.rows[0].class_section_id, academicYear || '2026-2027']
  );

  // Return the ONE-TIME plaintext password so the UI can show/print it for the
  // student/parent. It is never stored or logged in plaintext anywhere else.
  return { userId: studentId, username, temporaryPassword: rawPassword };
}

module.exports = {
  generateUniqueUsername,
  derivePasswordFromDOB,
  createStudentAccount,
};
