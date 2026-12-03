const $ = id => document.getElementById(id);

const sourceLanguage = $("sourceLanguage");
const targetLanguage = $("targetLanguage");
const sourceText = $("sourceText");
const resultText = $("resultText");
const translateButton = $("translateButton");

const HISTORY_KEY = "linguaflow-history-v1";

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

let languages = [...DEFAULT_LANGUAGES];
let activeAudio = null;

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 3000);
}

function getStoredHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStoredHistory(items) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    toast("Could not save history in browser storage.");
  }
}

function fillSelect(select, includeAuto = false) {
  const previous = select.value;
  select.innerHTML = "";
  if (includeAuto) {
    const auto = document.createElement("option");
    auto.value = "auto";
    auto.textContent = "Detect language";
    select.append(auto);
  }
  languages.forEach(language => {
    const option = document.createElement("option");
    option.value = language.code;
    option.textContent = language.name;
    select.append(option);
  });
  if ([...select.options].some(o => o.value === previous)) select.value = previous;
}

function loadLanguages() {
  [sourceLanguage, targetLanguage, $("voiceSource"), $("voiceTarget"), $("imageTarget")]
    .forEach((select, index) => fillSelect(select, index === 0));

  sourceLanguage.value = "auto";
  if (languages.some(l => l.code === "en")) {
    $("voiceSource").value = "en";
    $("voiceTarget").value = "fr";
    $("imageTarget").value = "fr";
    targetLanguage.value = "fr";
  }

  $("serviceStatus").textContent = "Translation service ready";
  $("serviceStatus").classList.add("online");
}

async function translate(text, source, target) {
  const cleanText = text.trim();
  if (cleanText.length > 5000) {
    throw new Error("Please keep each translation under 5,000 characters.");
  }

  const fromLang = !source || source === "auto" ? "autodetect" : source;
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", cleanText);
  url.searchParams.set("langpair", `${fromLang}|${target}`);

  const response = await fetch(url.toString());
  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.responseStatus !== 200) {
    throw new Error(data.responseDetails || "The translation service returned an error.");
  }

  const translatedText = data.responseData?.translatedText;
  if (!translatedText) {
    throw new Error("No translation was returned.");
  }

  const detected = data.responseData?.detectedLanguage || (source !== "auto" ? source : null);

  const history = getStoredHistory();
  history.unshift({
    id: Date.now(),
    source_text: cleanText,
    translated_text: translatedText,
    source_language: detected || "auto",
    target_language: target,
    created_at: new Date().toISOString()
  });
  saveStoredHistory(history);

  return {
    translatedText,
    detectedSourceLanguage: detected
  };
}

async function runTranslation(text, source, target, output, button) {
  if (!text.trim()) return toast("Please enter some text first.");
  if (!target) return toast("Choose a target language.");
  if (source === target) return toast("Choose two different languages.");

  const oldLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Translating…";
  try {
    const data = await translate(text, source, target);
    output.value = data.translatedText;
    if (output === resultText) {
      $("detectedLabel").textContent = data.detectedSourceLanguage
        ? `Detected: ${data.detectedSourceLanguage.toUpperCase()}`
        : "Translation complete";
    }
    toast("Translation complete and saved to history.");
    loadHistory();
  } catch (error) {
    toast(error.message || "Could not contact the translation service.");
  } finally {
    button.disabled = false;
    button.textContent = oldLabel;
  }
}

$("characterCount").textContent = "0 / 5000";
sourceText.addEventListener("input", () => {
  $("characterCount").textContent = `${sourceText.value.length} / 5000`;
});

translateButton.addEventListener("click", () =>
  runTranslation(sourceText.value, sourceLanguage.value, targetLanguage.value, resultText, translateButton)
);

$("swapLanguages").addEventListener("click", () => {
  if (sourceLanguage.value === "auto") return toast("Choose a source language before swapping.");
  const old = sourceLanguage.value;
  sourceLanguage.value = targetLanguage.value;
  targetLanguage.value = old;
  const text = sourceText.value;
  sourceText.value = resultText.value;
  resultText.value = text;
  $("characterCount").textContent = `${sourceText.value.length} / 5000`;
});

$("clearText").addEventListener("click", () => {
  sourceText.value = "";
  resultText.value = "";
  $("characterCount").textContent = "0 / 5000";
  $("detectedLabel").textContent = "Ready when you are";
});

$("copyResult").addEventListener("click", async () => {
  if (!resultText.value) return toast("There is no translation to copy.");
  try {
    await navigator.clipboard.writeText(resultText.value);
    toast("Copied.");
  } catch {
    toast("Clipboard access is unavailable in this browser.");
  }
});

function speak(text, language) {
  if (!text.trim()) return toast("There is no text to read.");

  const langCode = !language || language === "auto" ? "en" : language.toLowerCase();

  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }

  const playFallbackAudio = () => {
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(langCode)}&q=${encodeURIComponent(text.slice(0, 200))}`;
    activeAudio = new Audio(ttsUrl);
    activeAudio.play().catch(() => {
      toast(`No voice available for "${langCode.toUpperCase()}" on this device.`);
    });
  };

  if (!("speechSynthesis" in window)) {
    return playFallbackAudio();
  }

  const voices = speechSynthesis.getVoices();
  const matchedVoice = voices.find(v => v.lang.toLowerCase().startsWith(langCode));

  if (voices.length > 0 && !matchedVoice) {
    return playFallbackAudio();
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = matchedVoice ? matchedVoice.lang : langCode;
  if (matchedVoice) utterance.voice = matchedVoice;
  utterance.onerror = () => playFallbackAudio();
  speechSynthesis.speak(utterance);
}

$("listenSource").addEventListener("click", () => speak(sourceText.value, sourceLanguage.value));
$("listenResult").addEventListener("click", () => speak(resultText.value, targetLanguage.value));

// Tabs
document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(item => item.classList.toggle("active", item === tab));
    document.querySelectorAll(".panel").forEach(panel => panel.classList.toggle("active", panel.id === tab.dataset.panel));
    if (tab.dataset.panel === "historyPanel") loadHistory();
  });
});

// Theme
const savedTheme = localStorage.getItem("linguaflow-theme");
if (savedTheme === "dark") document.documentElement.dataset.theme = "dark";
$("themeToggle").textContent = savedTheme === "dark" ? "☀" : "☾";
$("themeToggle").addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme !== "dark";
  if (dark) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  localStorage.setItem("linguaflow-theme", dark ? "dark" : "light");
  $("themeToggle").textContent = dark ? "☀" : "☾";
});

// Voice input via browser Web Speech API
let recognition = null;
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onresult = event => {
    let transcript = "";
    for (let i = 0; i < event.results.length; i++) transcript += event.results[i][0].transcript;
    $("voiceTranscript").value = transcript;
  };
  recognition.onend = () => {
    $("recordButton").classList.remove("recording");
    $("recordStatus").textContent = "Recording finished";
  };
  recognition.onerror = event => toast(`Speech recognition: ${event.error}`);
} else {
  $("voiceSupport").textContent = "Speech recognition is not available in this browser. Try a supported browser.";
  $("recordButton").disabled = true;
}
$("recordButton").addEventListener("click", () => {
  if (!recognition) return;
  try {
    recognition.lang = $("voiceSource").value;
    recognition.start();
    $("recordButton").classList.add("recording");
    $("recordStatus").textContent = "Listening… speak now";
  } catch {
    toast("The microphone may already be active. Try again in a moment.");
  }
});
$("voiceSwap").addEventListener("click", () => {
  const a = $("voiceSource"), b = $("voiceTarget");
  const old = a.value;
  a.value = b.value;
  b.value = old;
});
$("translateVoice").addEventListener("click", async () => {
  await runTranslation($("voiceTranscript").value, $("voiceSource").value, $("voiceTarget").value, resultText, $("translateVoice"));
  if (resultText.value) {
    document.querySelector('[data-panel="textPanel"]').click();
  }
});

// Image OCR in browser, then translate directly via MyMemory.
let selectedImage = null;
const ocrLangMap = { eng: "eng", fra: "fra", spa: "spa", deu: "deu", ita: "ita", por: "por" };
$("imageFile").addEventListener("change", event => {
  const file = event.target.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return toast("Choose a JPG, PNG or WEBP image.");
  if (file.size > 8 * 1024 * 1024) return toast("Please choose an image smaller than 8 MB.");
  selectedImage = file;
  $("imagePreview").src = URL.createObjectURL(file);
  $("imagePreviewWrap").hidden = false;
  extractImageText(file);
});
$("removeImage").addEventListener("click", () => {
  selectedImage = null;
  $("imageFile").value = "";
  $("imagePreviewWrap").hidden = true;
  $("ocrText").value = "";
});
async function extractImageText(file) {
  if (!window.Tesseract) return toast("Image text reader did not load. Check your internet connection.");
  $("ocrProgress").hidden = false;
  $("ocrStatus").textContent = "Preparing image reader…";
  $("progressBar").style.width = "0%";
  try {
    const lang = ocrLangMap[$("ocrLanguage").value] || "eng";
    const result = await Tesseract.recognize(file, lang, {
      logger: message => {
        if (message.status) $("ocrStatus").textContent = message.status;
        if (message.progress != null) $("progressBar").style.width = `${Math.round(message.progress * 100)}%`;
      }
    });
    $("ocrText").value = result.data.text.trim();
    $("ocrStatus").textContent = $("ocrText").value ? "Text extracted. Review it before translating." : "No readable text found. Try a clearer image.";
  } catch {
    $("ocrStatus").textContent = "Could not read this image.";
    toast("Image text extraction failed. Try another image.");
  }
}
$("translateImage").addEventListener("click", async () => {
  await runTranslation($("ocrText").value, "auto", $("imageTarget").value, resultText, $("translateImage"));
  if (resultText.value) document.querySelector('[data-panel="textPanel"]').click();
});

// History (stored in browser localStorage)
function loadHistory() {
  const history = getStoredHistory();
  const list = $("historyList");
  list.innerHTML = "";
  if (!history.length) {
    list.innerHTML = '<div class="empty-state">No translations yet. Your completed translations will appear here.</div>';
    return;
  }
  history.forEach(item => {
    const article = document.createElement("article");
    article.className = "history-item";

    const meta = document.createElement("div");
    meta.className = "history-meta";
    const pair = document.createElement("span");
    pair.className = "history-languages";
    pair.textContent = `${(item.source_language || "auto").toUpperCase()} → ${item.target_language.toUpperCase()}`;
    const date = document.createElement("span");
    date.textContent = new Date(item.created_at).toLocaleString();
    meta.append(pair, date);

    const original = document.createElement("div");
    original.className = "history-text";
    original.textContent = item.source_text;

    const translated = document.createElement("div");
    translated.className = "history-text history-result";
    translated.textContent = item.translated_text;

    const actions = document.createElement("div");
    actions.className = "history-actions";
    const use = document.createElement("button");
    use.className = "text-action";
    use.textContent = "Use again";
    use.addEventListener("click", () => {
      sourceText.value = item.source_text;
      resultText.value = item.translated_text;
      sourceLanguage.value = [...sourceLanguage.options].some(o => o.value === item.source_language) ? item.source_language : "auto";
      targetLanguage.value = item.target_language;
      $("characterCount").textContent = `${sourceText.value.length} / 5000`;
      document.querySelector('[data-panel="textPanel"]').click();
    });

    const remove = document.createElement("button");
    remove.className = "text-action";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => {
      const updated = getStoredHistory().filter(entry => entry.id !== item.id);
      saveStoredHistory(updated);
      loadHistory();
    });

    actions.append(use, remove);
    article.append(meta, original, translated, actions);
    list.append(article);
  });
}
$("refreshHistory").addEventListener("click", loadHistory);

loadLanguages();
loadHistory();
