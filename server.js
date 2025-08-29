// server.js
require('dotenv').config();
const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// If you have a /public front-end, serve it (optional)
app.use(express.static(path.join(__dirname, 'public')));

// Nodemailer transporter using env vars
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT || 587),
  secure: Number(process.env.SMTP_PORT || 465) === 465, // true for 465
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS, // use Gmail App Password
  },
  // optional: allow disabling strict TLS if your host needs it
  tls: { rejectUnauthorized: false }
});

// verify transporter during startup
transporter.verify((err, success) => {
  if (err) console.error('SMTP verify failed:', err.message || err);
  else console.log('SMTP transporter ready');
});

// Simple dedupe: ignore immediate duplicate submissions
let lastHash = null;
let lastHashAt = 0;
const DEDUPE_WINDOW_MS = 5000; // 5 seconds

app.post('/contact', async (req, res) => {
  try {
    const { name, email, number, address, topic, social, message, interests } = req.body;
    if (!name || !email || !message) return res.status(422).json({ ok: false, error: 'Missing name/email/message' });

    const bodyText = [
      `Name: ${name}`,
      `Email: ${email}`,
      number ? `Phone: ${number}` : '',
      address ? `Address: ${address}` : '',
      topic ? `Topic: ${topic}` : '',
      social ? `Social: ${social}` : '',
      interests && interests.length ? `Interests: ${interests.join(', ')}` : '',
      '',
      'Message:',
      message
    ].filter(Boolean).join('\n');

    // dedupe by hashing the submission
    const hash = crypto.createHash('md5').update(email + '|' + bodyText).digest('hex');
    const now = Date.now();
    if (hash === lastHash && (now - lastHashAt) < DEDUPE_WINDOW_MS) {
      console.log('Duplicate submission blocked');
      return res.json({ ok: true, message: 'Duplicate submission ignored' });
    }
    lastHash = hash;
    lastHashAt = now;

    const mailOptions = {
      from: `"Revotic AI Website" <${process.env.SMTP_USER}>`,
      to: process.env.MAIL_TO || process.env.SMTP_USER,
      replyTo: email,
      subject: `📩 Contact form — ${name}`,
      text: bodyText,
      html: `<pre style="white-space:pre-wrap">${bodyText.replace(/</g,'&lt;')}</pre>`
    };

    await transporter.sendMail(mailOptions);
    console.log('Email sent to', mailOptions.to);
    return res.json({ ok: true, message: 'Message sent' });
  } catch (err) {
    console.error('Send mail error:', err && err.message ? err.message : err);
    return res.status(500).json({ ok: false, error: 'Failed to send email' });
  }
});

// optional: quick health-check
app.get('/_ping', (req, res) => res.send('ok'));

app.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));
