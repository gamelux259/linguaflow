const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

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

const DEFAULT_LANGUAGES = [
  { code: "ar", name: "Arabic" },
  { code: "bn", name: "Bengali" },
  { code: "zh", name: "Chinese" },
  { code: "nl", name: "Dutch" },
  { code: "en", name: "English" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "ha", name: "Hausa" },
  { code: "hi", name: "Hindi" },
  { code: "ig", name: "Igbo" },
  { code: "it", name: "Italian" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "pt", name: "Portuguese" },
  { code: "ru", name: "Russian" },
  { code: "es", name: "Spanish" },
  { code: "sw", name: "Swahili" },
  { code: "tr", name: "Turkish" },
  { code: "ur", name: "Urdu" },
  { code: "yo", name: "Yoruba" }
].sort((a, b) => a.name.localeCompare(b.name));

app.use(helmet({
  // Tesseract and its language data are loaded from jsDelivr in the browser.
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://cdn.jsdelivr.net"],
      workerSrc: ["'self'", "blob:"],
      connectSrc: ["'self'", "https://api.mymemory.translated.net", "https://cdn.jsdelivr.net"],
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

app.get("/api/health", (req, res) => {
  res.json({ ok: true, configured: true, provider: "mymemory" });
});

// Return supported languages for the UI dropdowns.
app.get("/api/languages", (req, res) => {
  res.json({ languages: DEFAULT_LANGUAGES });
});

// Translate a text string via MyMemory (free, no API key required) and save to SQLite.
app.post("/api/translate", async (req, res) => {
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

  const fromLang = !source || source === "auto" ? "autodetect" : source;
  const langPair = `${fromLang}|${target}`;

  try {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.searchParams.set("q", text.trim());
    url.searchParams.set("langpair", langPair);

    const upstream = await fetch(url);
    const data = await upstream.json();

    if (!upstream.ok || data.responseStatus !== 200) {
      return res.status(502).json({
        error: data.responseDetails || "The free translation service returned an error."
      });
    }

    const translatedText = data.responseData?.translatedText;
    if (!translatedText) {
      return res.status(502).json({ error: "No translation was returned." });
    }

    const detected = data.responseData?.detectedLanguage || source || "auto";
    const info = saveTranslation.run(text.trim(), translatedText, detected, target);

    res.json({
      id: info.lastInsertRowid,
      translatedText,
      detectedSourceLanguage: data.responseData?.detectedLanguage || null
    });
  } catch (error) {
    res.status(502).json({ error: "Could not contact the free translation service." });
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
  console.log(`LinguaFlow is running at http://localhost:${PORT} (Free MyMemory API active)`);
});
