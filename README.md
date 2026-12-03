# LinguaFlow

A beginner-friendly full-stack translation app with:
- Text translation through Google Cloud Translation API
- Light/dark theme
- Browser voice recognition and speech playback
- Image text extraction (OCR) in the browser
- Translation history stored in SQLite
- Responsive desktop/mobile interface

## Requirements
- Node.js 20 or newer
- A Google Cloud project with Cloud Translation API enabled
- An API key restricted to the Cloud Translation API

Google Cloud Translation may require billing to be enabled. Check current pricing and language coverage before publishing. Not every language or language pair is supported equally.

## Run locally

1. Unzip the project.
2. Open a terminal in the `linguaflow` folder.
3. Install dependencies:

   ```bash
   npm install
   ```

4. Copy `.env.example` to `.env`.
5. Put your Google Cloud Translation API key in `.env`:

   ```env
   GOOGLE_TRANSLATE_API_KEY=your_real_key_here
   PORT=3000
   ```

6. Start the app:

   ```bash
   npm start
   ```

7. Open http://localhost:3000

Keep `.env` private. Never paste the API key into browser JavaScript, HTML, screenshots, or public repositories. Restrict the key to the Translation API and use server-side restrictions where available.

## Notes and limitations

- Text translation and supported-language choices use Google Cloud Translation Basic (v2).
- Voice input uses the browser Web Speech API. Speech recognition availability and language support differ by browser/device; some implementations process audio remotely. Ask for microphone permission only when the user chooses to record.
- Spoken playback uses the device/browser speech synthesizer; available voices vary.
- Image translation uses Tesseract.js OCR in the browser, then sends extracted text to the translation backend. The initial OCR language menu includes English, French, Spanish, German, Italian and Portuguese. This is not full scene/image understanding.
- History is stored in a local SQLite database on the server. This starter has no user accounts, so anyone using the same deployed app can potentially see the shared history. Do not deploy it with personal or sensitive content until authentication and per-user history isolation are added.
- Add authentication, HTTPS, backups, stricter upload handling, monitoring, and per-user data controls before public production use.
- The server includes a simple per-IP request limiter. Configure additional quotas and spending alerts with your cloud provider.
