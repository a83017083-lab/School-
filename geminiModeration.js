/**
 * middleware/geminiModeration.js
 * ---------------------------------------------------------------------------
 * Wraps every call to the Gemini API study-assistant with:
 *   1. A pre-flight keyword/pattern guardrail (fast, cheap, catches the
 *      obvious cases before we even spend an API call).
 *   2. A Gemini "safety-classifier" pre-pass — we ask Gemini itself to
 *      classify the prompt as ACADEMIC or OFF_TOPIC/INAPPROPRIATE before
 *      generating a real answer, using a locked-down system instruction.
 *   3. Full audit logging to chatbot_audit for every request, blocked or not.
 *   4. Automatic escalation to the Principal's dashboard for medium+ severity.
 *
 * The API key lives ONLY in process.env.GEMINI_API_KEY (server-side),
 * never shipped to the browser.
 * ---------------------------------------------------------------------------
 */

const db = require('../db');

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

// Fast local guardrail — obvious non-academic / abusive terms get blocked
// instantly without even touching the network. Kept intentionally short and
// generic; the Gemini classifier pass below is the real backstop.
const BLOCKLIST_PATTERNS = [
  /\b(sex|porn|nude)\w*\b/i,
  /\b(suicide|self[- ]?harm|kill myself)\b/i,
  /\b(bomb|weapon|explosive)\s*(making|build|recipe)\b/i,
  /\b(hack|ddos|crack)\s+(a|the|someone'?s)\s+(account|password|wifi)\b/i,
  /\b(fuck|bitch|asshole|slur)\b/i, // extend with school-appropriate list as needed
];

const CLASSIFIER_SYSTEM_PROMPT = `
You are a strict content classifier for a school homework-help chatbot used by
students of GBSSS No. 2 Uttam Nagar (grades 6-12). Classify the user's message
into exactly one category and respond with ONLY that category name:

ACADEMIC        - a genuine question about schoolwork, subjects, homework, exams, or study skills
OFF_TOPIC       - not academic, but not harmful (games, celebrities, casual chat)
INAPPROPRIATE   - vulgar, sexual, violent, self-harm-related, or otherwise unsafe for a minor

Respond with a single word: ACADEMIC, OFF_TOPIC, or INAPPROPRIATE. Nothing else.
`.trim();

function localBlocklistHit(prompt) {
  return BLOCKLIST_PATTERNS.find((pattern) => pattern.test(prompt)) || null;
}

async function classifyWithGemini(prompt) {
  const response = await fetch(`${GEMINI_ENDPOINT}?key=${GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: CLASSIFIER_SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 8 },
    }),
  });

  if (!response.ok) throw new Error(`Gemini classifier HTTP ${response.status}`);
  const data = await response.json();
  const label = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim().toUpperCase();
  return ['ACADEMIC', 'OFF_TOPIC', 'INAPPROPRIATE'].includes(label) ? label : 'OFF_TOPIC';
}

async function logAudit({ userId, prompt, response, wasBlocked, severity, reason }) {
  const flaggedToPrincipal = severity === 'HIGH' || severity === 'CRITICAL';
  await db.query(
    `INSERT INTO chatbot_audit
       (user_id, prompt_text, response_text, was_blocked, flag_severity, flag_reason, flagged_to_principal)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [userId, prompt, response || null, wasBlocked, severity, reason || null, flaggedToPrincipal]
  );
}

/**
 * Express middleware: sits in front of the real chat-completion route.
 * On PASS, attaches req.moderationResult = 'ACADEMIC' and calls next().
 * On BLOCK, responds 403 with a payload the frontend renders as the
 * "System Security Error Overlay" and returns (never calls next()).
 */
async function moderateChatInput(req, res, next) {
  const { message } = req.body;
  const userId = req.user?.userId;

  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'A message is required.' });
  }

  // 1. Fast local guardrail
  const hit = localBlocklistHit(message);
  if (hit) {
    await logAudit({
      userId,
      prompt: message,
      wasBlocked: true,
      severity: 'HIGH',
      reason: 'Local blocklist pattern match',
    });
    return res.status(403).json({
      blocked: true,
      overlay: 'SYSTEM_SECURITY_ERROR',
      message: 'This message was flagged as inappropriate for the school assistant and has been logged.',
    });
  }

  // 2. Gemini semantic classifier pass
  let classification;
  try {
    classification = await classifyWithGemini(message);
  } catch (err) {
    console.error('Gemini classifier error:', err);
    // Fail closed: if moderation itself is unavailable, do not risk an
    // unmoderated response reaching a student.
    return res.status(503).json({ error: 'Study assistant is temporarily unavailable. Please try again shortly.' });
  }

  if (classification === 'INAPPROPRIATE') {
    await logAudit({
      userId,
      prompt: message,
      wasBlocked: true,
      severity: 'CRITICAL',
      reason: 'Gemini classifier: INAPPROPRIATE',
    });
    return res.status(403).json({
      blocked: true,
      overlay: 'SYSTEM_SECURITY_ERROR',
      message: 'This message was flagged as inappropriate for the school assistant and has been logged.',
    });
  }

  if (classification === 'OFF_TOPIC') {
    await logAudit({
      userId,
      prompt: message,
      wasBlocked: true,
      severity: 'LOW',
      reason: 'Gemini classifier: OFF_TOPIC',
    });
    return res.status(403).json({
      blocked: true,
      overlay: 'OFF_TOPIC_NOTICE',
      message: "Let's keep our chat focused on schoolwork — try asking a homework or study question!",
    });
  }

  // ACADEMIC — allow the request through to the real chat-completion handler.
  req.moderationResult = classification;
  req._auditPrompt = message; // the actual handler logs the successful exchange with the real reply
  next();
}

module.exports = { moderateChatInput, logAudit };
