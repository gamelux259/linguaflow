require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GOOGLE_TRANSLATE_API_KEY;

const db = new Database(path.join(__dirname, "linguaflow.db"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS translations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_text TEXT NOT NULL,
    translated_text TEXT NOT NULL,
    source_language TEXT,
    target_language TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`);

const saveTranslation = db.prepare(`
  INSERT INTO translations
  (source_text, translated_text, source_language, target_language)
  VALUES (?, ?, ?, ?)
`);

app.use(helmet({
  // Tesseract and its language data are loaded from jsDelivr in the browser.
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://cdn.jsdelivr.net"],
      workerSrc: ["'self'", "blob:"],
      connectSrc: ["'self'", "https://translation.googleapis.com", "https://cdn.jsdelivr.net"],
      imgSrc: ["'self'", "data:", "blob:"],
      styleSrc: ["'self'", "'unsafe-inline'"]
    }
  }
}));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many requests. Please wait a minute and try again." }
});
app.use("/api", apiLimiter);

function requireApiKey(req, res, next) {
  if (!API_KEY) {
    return res.status(503).json({
      error: "Translation is not configured yet. Add GOOGLE_TRANSLATE_API_KEY to your .env file and restart the server."
    });
  }
  next();
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, configured: Boolean(API_KEY) });
});

// Get the languages currently offered by the configured translation service.
app.get("/api/languages", requireApiKey, async (req, res) => {
  try {
    const url = new URL("https://translation.googleapis.com/language/translate/v2/languages");
    url.searchParams.set("target", "en");
    url.searchParams.set("key", API_KEY);

    const upstream = await fetch(url);
    const data = await upstream.json();

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data.error?.message || "Could not load supported languages."
      });
    }

    res.json({
      languages: (data.data?.languages || []).map(item => ({
        code: item.language,
        name: item.name
      })).sort((a, b) => a.name.localeCompare(b.name))
    });
  } catch (error) {
    res.status(502).json({ error: "Could not contact the language service." });
  }
});

// Translate a text string and store it in local SQLite history.
app.post("/api/translate", requireApiKey, async (req, res) => {
  const { text, source, target } = req.body || {};

  if (typeof text !== "string" || !text.trim()) {
    return res.status(400).json({ error: "Enter some text to translate." });
  }
  if (text.length > 5000) {
    return res.status(413).json({ error: "Please keep each translation under 5,000 characters." });
  }
  if (typeof target !== "string" || !/^[a-zA-Z-]{2,12}$/.test(target)) {
    return res.status(400).json({ error: "Choose a valid target language." });
  }
  if (source && !/^[a-zA-Z-]{2,12}$/.test(source)) {
    return res.status(400).json({ error: "Choose a valid source language." });
  }

  try {
    const upstream = await fetch(
      `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          q: text,
          target,
          ...(source && source !== "auto" ? { source } : {}),
          format: "text"
        })
      }
    );

    const data = await upstream.json();

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data.error?.message || "The translation service returned an error."
      });
    }

    const result = data.data?.translations?.[0];
    if (!result?.translatedText) {
      return res.status(502).json({ error: "No translation was returned." });
    }

    const detected = result.detectedSourceLanguage || source || "auto";
    const info = saveTranslation.run(text, result.translatedText, detected, target);

    res.json({
      id: info.lastInsertRowid,
      translatedText: result.translatedText,
      detectedSourceLanguage: result.detectedSourceLanguage || null
    });
  } catch (error) {
    res.status(502).json({ error: "Could not contact the translation service." });
  }
});

app.get("/api/history", (req, res) => {
  const rows = db.prepare(`
    SELECT id, source_text, translated_text, source_language,
           target_language, created_at
    FROM translations
    ORDER BY id DESC
    LIMIT 100
  `).all();
  res.json({ history: rows });
});

app.delete("/api/history/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "Invalid history item." });
  }
  const result = db.prepare("DELETE FROM translations WHERE id = ?").run(id);
  res.json({ deleted: result.changes > 0 });
});

app.listen(PORT, () => {
  console.log(`LinguaFlow is running at http://localhost:${PORT}`);
  if (!API_KEY) {
    console.log("Add GOOGLE_TRANSLATE_API_KEY to .env to enable translation.");
  }
});
