/**
 * accessCodeGenerator.js
 * ---------------------------------------------------------------------------
 * Generates a fresh, unpredictable "Class Access Code" once per class-section
 * per day. Students must enter this code (given verbally/on the whiteboard by
 * the class teacher each morning) before the HW/CW area unlocks — this is the
 * second layer of protection on top of username+password.
 * ---------------------------------------------------------------------------
 */

const crypto = require('crypto');
const db = require('../db');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no O/0/I/1 to avoid confusion
const CODE_LENGTH = 6;

function generateReadableCode(length = CODE_LENGTH) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Creates (or returns, if already generated) today's access code for a class-section.
 * Only the class teacher (or Principal, as an override) may call this.
 */
async function getOrCreateTodayCode(classSectionId, generatedByUserId) {
  const existing = await db.query(
    `SELECT access_code FROM class_access_codes
     WHERE class_section_id = $1 AND valid_date = CURRENT_DATE`,
    [classSectionId]
  );
  if (existing.rows.length > 0) {
    return existing.rows[0].access_code;
  }

  const code = generateReadableCode();
  await db.query(
    `INSERT INTO class_access_codes (class_section_id, access_code, generated_by)
     VALUES ($1, $2, $3)`,
    [classSectionId, code, generatedByUserId]
  );
  return code;
}

/** Verifies a student-entered code against today's record for their class. */
async function verifyAccessCode(classSectionId, submittedCode) {
  const { rows } = await db.query(
    `SELECT access_code FROM class_access_codes
     WHERE class_section_id = $1 AND valid_date = CURRENT_DATE`,
    [classSectionId]
  );
  if (rows.length === 0) return false;
  // Constant-time compare to avoid timing side-channels on a 6-char code.
  const a = Buffer.from(rows[0].access_code);
  const b = Buffer.from(submittedCode.toUpperCase());
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = { getOrCreateTodayCode, verifyAccessCode };
