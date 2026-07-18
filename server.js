/**
 * server.js
 * ---------------------------------------------------------------------------
 * Entry point. Wires together auth, moderation middleware, and the OCR /
 * document routes referenced by the frontend. This is a scaffold — extend
 * with the assignments/notices/holidays CRUD routes following the same
 * pattern as auth.js.
 * ---------------------------------------------------------------------------
 */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const multer = require('multer');

const { router: authRouter, requireActiveSession } = require('./routes/auth');
const { moderateChatInput } = require('./middleware/geminiModeration');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use('/api/auth', authRouter);

// Example protected chatbot route showing the moderation middleware in place.
app.post('/api/chat', requireActiveSession, moderateChatInput, async (req, res) => {
  // At this point req.body.message has already passed both guardrail layers.
  // Forward to the real Gemini generateContent call here and stream the reply.
  res.json({ reply: 'This is where the real Gemini study-assistant reply is returned.' });
});

// Example scan/upload routes — real implementations would call an OCR
// service (e.g. Vision API / Tesseract) and object storage (S3/GCS).
app.post('/api/ocr/scan', requireActiveSession, upload.single('page'), async (req, res) => {
  res.json({ markdown: '## Scanned Page\n\n_OCR output would appear here._' });
});

app.post('/api/documents/upload-image', requireActiveSession, upload.single('image'), async (req, res) => {
  res.json({ url: 'https://cdn.example.com/uploads/placeholder.png' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Go School Homework API listening on port ${PORT}`));
