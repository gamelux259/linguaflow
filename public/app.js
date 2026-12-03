
"use strict";

/* =========================================
   LINGUAFLOW — MAIN APPLICATION
   ========================================= */

const API_BASE = "/api";

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const elements = {
  sourceLanguage: $("#sourceLanguage"),
  targetLanguage: $("#targetLanguage"),
  sourceText: $("#sourceText"),
  resultText: $("#resultText"),
  translateButton: $("#translateButton"),
  characterCount: $("#characterCount"),
  serviceStatus: $("#serviceStatus"),
  detectedLabel: $("#detectedLabel"),
  toast: $("#toast"),

  voiceSource: $("#voiceSource"),
  voiceTarget: $("#voiceTarget"),
  recordButton: $("#recordButton"),
  recordStatus: $("#recordStatus"),
  voiceSupport: $("#voiceSupport"),
  voiceTranscript: $("#voiceTranscript"),
  translateVoice: $("#translateVoice"),

  imageTarget: $("#imageTarget"),
  imageFile: $("#imageFile"),
  imagePreview: $("#imagePreview"),
  imagePreviewWrap: $("#imagePreviewWrap"),
  ocrLanguage: $("#ocrLanguage"),
  ocrProgress: $("#ocrProgress"),
  progressBar: $("#progressBar"),
  ocrStatus: $("#ocrStatus"),
  ocrText: $("#ocrText"),
  removeImage: $("#removeImage"),

  historyList: $("#historyList"),
  refreshHistory: $("#refreshHistory"),
  translateImage: $("#translateImage")
};

let languages = [];
let recognition = null;
let isRecording = false;
let selectedImage = null;
let toastTimer = null;


/* =========================================
   NOTIFICATIONS
   ========================================= */

function showToast(message, type = "success") {
  if (!elements.toast) return;

  elements.toast.textContent = message;
  elements.toast.className = `toast show ${type}`;

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    elements.toast.className = "toast";
  }, 3000);
}


/* =========================================
   API CONNECTION
   ========================================= */

async function apiRequest(endpoint, options = {}) {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error || data.message || "Something went wrong."
    );
  }

  return data;
}

function setServiceStatus(online, message) {
  if (!elements.serviceStatus) return;

  elements.serviceStatus.textContent = message;
  elements.serviceStatus.classList.toggle("online", online);
  elements.serviceStatus.classList.toggle("offline", !online);
}

function setButtonLoading(button, loading, message = "Please wait...") {
  if (!button) return;

  if (loading) {
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.textContent;
    }

    button.disabled = true;
    button.textContent = message;
  } else {
    button.disabled = false;

    if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }
}


/* =========================================
   LANGUAGES
   ========================================= */

function getLanguageName(code) {
  const language = languages.find(item =>
    typeof item === "object" &&
    (item.code === code || item.value === code)
  );

  return language
    ? language.name || language.label || code
    : code;
}

function addLanguageOptions(select, selectedCode = "") {
  if (!select) return;

  select.innerHTML = "";

  // Automatic detection is only for the main text translator.
  if (select === elements.sourceLanguage) {
    const autoOption = document.createElement("option");
    autoOption.value = "auto";
    autoOption.textContent = "Detect language";
    select.appendChild(autoOption);
  }

  languages.forEach(language => {
    const code = typeof language === "string"
      ? language
      : language.code || language.value;

    const name = typeof language === "string"
      ? language
      : language.name || language.label || code;

    if (!code) return;

    const option = document.createElement("option");
    option.value = code;
    option.textContent = name;

    select.appendChild(option);
  });

  select.value = selectedCode;

  if (select.selectedIndex === -1 && select.options.length) {
    select.selectedIndex = 0;
  }
}

async function loadLanguages() {
  try {
    const data = await apiRequest("/languages");

    languages = Array.isArray(data.languages)
      ? data.languages
      : [];

    addLanguageOptions(elements.sourceLanguage, "auto");
    addLanguageOptions(elements.targetLanguage, "es");

    addLanguageOptions(elements.voiceSource, "en");
    addLanguageOptions(elements.voiceTarget, "fr");

    addLanguageOptions(elements.imageTarget, "en");

    setServiceStatus(true, "Translation service connected");

  } catch (error) {
    console.error("Language loading error:", error);

    setServiceStatus(false, "Translation service unavailable");

    showToast(
      error.message || "Could not load languages.",
      "error"
    );
  }
}


/* =========================================
   TEXT TRANSLATION
   ========================================= */

function updateCharacterCount() {
  if (!elements.sourceText || !elements.characterCount) return;

  const count = elements.sourceText.value.length;

  elements.characterCount.textContent =
    `${count.toLocaleString()} characters`;
}

async function translateText(text, source, target) {
  const data = await apiRequest("/translate", {
    method: "POST",
    body: JSON.stringify({
      text,
      source,
      target
    })
  });

  if (!data.translatedText) {
    throw new Error("No translation was returned.");
  }

  return data;
}

async function handleTextTranslation() {
  const text = elements.sourceText?.value.trim();

  if (!text) {
    showToast("Enter some text to translate.", "error");
    return;
  }

  const source = elements.sourceLanguage?.value || "auto";
  const target = elements.targetLanguage?.value || "en";

  if (source === target && source !== "auto") {
    showToast("Choose two different languages.", "error");
    return;
  }

  setButtonLoading(
    elements.translateButton,
    true,
    "Translating..."
  );

  if (elements.resultText) {
    elements.resultText.textContent = "Translating...";
  }

  try {
    const data = await translateText(text, source, target);

    elements.resultText.textContent = data.translatedText;

    if (elements.detectedLabel) {
      elements.detectedLabel.textContent =
        data.detectedSourceLanguage
          ? `Detected language: ${getLanguageName(data.detectedSourceLanguage)}`
          : "";
    }

    showToast("Translation completed successfully.");

    loadHistory();

  } catch (error) {
    console.error("Translation error:", error);

    elements.resultText.textContent =
      "Translation failed. Please try again.";

    showToast(error.message, "error");

  } finally {
    setButtonLoading(elements.translateButton, false);
  }
}

function swapLanguages() {
  if (!elements.sourceLanguage || !elements.targetLanguage) return;

  const source = elements.sourceLanguage.value;
  const target = elements.targetLanguage.value;

  if (source === "auto") {
    showToast(
      "Choose a source language before swapping.",
      "error"
    );
    return;
  }

  elements.sourceLanguage.value = target;
  elements.targetLanguage.value = source;

  const originalText = elements.sourceText.value;
  const translatedText = elements.resultText.textContent;

  if (
    translatedText &&
    translatedText !== "Your translation will appear here."
  ) {
    elements.sourceText.value = translatedText;
    elements.resultText.textContent = originalText;
    updateCharacterCount();
  }
}


/* =========================================
   COPY, CLEAR AND SPEECH
   ========================================= */

async function copyText(text) {
  if (!text || !text.trim()) {
    showToast("There is no text to copy.", "error");
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    showToast("Copied to clipboard.");

  } catch {
    const temporary = document.createElement("textarea");

    temporary.value = text;
    document.body.appendChild(temporary);
    temporary.select();

    try {
      document.execCommand("copy");
      showToast("Copied to clipboard.");
    } catch {
      showToast("Could not copy the text.", "error");
    }

    temporary.remove();
  }
}

function clearText() {
  if (elements.sourceText) {
    elements.sourceText.value = "";
    updateCharacterCount();
  }

  if (elements.resultText) {
    elements.resultText.textContent =
      "Your translation will appear here.";
  }

  if (elements.detectedLabel) {
    elements.detectedLabel.textContent = "";
  }
}

function getSpeechLanguage(code) {
  const map = {
    en: "en-US",
    es: "es-ES",
    fr: "fr-FR",
    de: "de-DE",
    it: "it-IT",
    pt: "pt-PT",
    ar: "ar-SA",
    zh: "zh-CN",
    ja: "ja-JP",
    ko: "ko-KR",
    hi: "hi-IN",
    ru: "ru-RU",
    sw: "sw-KE",
    yo: "yo-NG",
    ha: "ha-NG",
    ig: "ig-NG"
  };

  return map[code] || code || "en-US";
}

function speakText(text, language) {
  if (!("speechSynthesis" in window)) {
    showToast("Speech playback is not supported.", "error");
    return;
  }

  if (!text || !text.trim()) {
    showToast("There is no text to read.", "error");
    return;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = getSpeechLanguage(language);

  window.speechSynthesis.speak(utterance);
}


/* =========================================
   THEME
   ========================================= */

function initializeTheme() {
  const savedTheme =
    localStorage.getItem("linguaflow-theme") || "light";

  document.documentElement.dataset.theme = savedTheme;

  const button = $("#themeToggle");

  if (button) {
    button.textContent =
      savedTheme === "dark" ? "☀️" : "🌙";
  }
}

function toggleTheme() {
  const current =
    document.documentElement.dataset.theme || "light";

  const next = current === "dark" ? "light" : "dark";

  document.documentElement.dataset.theme = next;

  localStorage.setItem("linguaflow-theme", next);

  const button = $("#themeToggle");

  if (button) {
    button.textContent = next === "dark" ? "☀️" : "🌙";
  }
}


/* =========================================
   TAB NAVIGATION
   ========================================= */

function initializeTabs() {
  $$(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
      const panelId = tab.dataset.panel;

      $$(".tab").forEach(item => {
        item.classList.remove("active");
      });

      $$(".panel").forEach(panel => {
        panel.classList.remove("active");
      });

      tab.classList.add("active");

      const panel = document.getElementById(panelId);

      if (panel) {
        panel.classList.add("active");
      }

      if (panelId === "historyPanel") {
        loadHistory();
      }
    });
  });
}


/* =========================================
   VOICE RECOGNITION
   ========================================= */

function initializeVoiceRecognition() {
  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    if (elements.voiceSupport) {
      elements.voiceSupport.textContent =
        "Voice recognition is not supported in this browser. Try Chrome or Edge.";
    }

    if (elements.recordButton) {
      elements.recordButton.disabled = true;
    }

    return;
  }

  recognition = new SpeechRecognition();

  recognition.continuous = false;
  recognition.interimResults = true;

  recognition.onstart = () => {
    isRecording = true;

    elements.recordButton?.classList.add("recording");

    if (elements.recordStatus) {
      elements.recordStatus.textContent = "Listening...";
    }
  };

  recognition.onresult = event => {
    let transcript = "";

    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }

    if (elements.voiceTranscript) {
      elements.voiceTranscript.value = transcript;
    }
  };

  recognition.onerror = event => {
    console.error("Voice recognition error:", event.error);

    showToast("Voice recognition encountered a problem.", "error");
  };

  recognition.onend = () => {
    isRecording = false;

    elements.recordButton?.classList.remove("recording");

    if (elements.recordStatus) {
      elements.recordStatus.textContent = "Recording stopped";
    }
  };

  if (elements.voiceSupport) {
    elements.voiceSupport.textContent =
      "Voice recognition is ready.";
  }
}

function toggleRecording() {
  if (!recognition) {
    showToast("Voice recognition is unavailable.", "error");
    return;
  }

  if (isRecording) {
    recognition.stop();
    return;
  }

  recognition.lang =
    getSpeechLanguage(elements.voiceSource?.value);

  if (elements.voiceTranscript) {
    elements.voiceTranscript.value = "";
  }

  try {
    recognition.start();
  } catch (error) {
    console.error(error);

    showToast(
      "Could not start recording. Please try again.",
      "error"
    );
  }
}

async function translateVoiceTranscript() {
  const text = elements.voiceTranscript?.value.trim();

  if (!text) {
    showToast("Record or enter some speech first.", "error");
    return;
  }

  const source = elements.voiceSource?.value || "en";
  const target = elements.voiceTarget?.value || "fr";

  setButtonLoading(
    elements.translateVoice,
    true,
    "Translating..."
  );

  try {
    const data = await translateText(text, source, target);

    elements.voiceTranscript.value =
      `${text}\n\n${data.translatedText}`;

    showToast("Voice translation completed.");

    loadHistory();

  } catch (error) {
    showToast(error.message, "error");

  } finally {
    setButtonLoading(elements.translateVoice, false);
  }
}

function swapVoiceLanguages() {
  if (!elements.voiceSource || !elements.voiceTarget) return;

  const source = elements.voiceSource.value;
  const target = elements.voiceTarget.value;

  elements.voiceSource.value = target;
  elements.voiceTarget.value = source;
}


/* =========================================
   IMAGE UPLOAD
   ========================================= */

function initializeImageUpload() {
  if (!elements.imageFile) return;

  elements.imageFile.addEventListener("change", event => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      showToast("Please select a valid image.", "error");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      showToast("Image must be smaller than 10 MB.", "error");
      return;
    }

    selectedImage = file;

    const reader = new FileReader();

    reader.onload = () => {
      if (elements.imagePreview) {
        elements.imagePreview.src = reader.result;
      }

      if (elements.imagePreviewWrap) {
        elements.imagePreviewWrap.hidden = false;
      }
    };

    reader.readAsDataURL(file);

    if (elements.ocrText) {
      elements.ocrText.value = "";
    }

    if (elements.ocrStatus) {
      elements.ocrStatus.textContent =
        "Image selected. Ready to scan.";
    }
  });
}

async function recognizeImageText() {
  if (!selectedImage) {
    showToast("Choose an image first.", "error");
    return false;
  }

  if (typeof Tesseract === "undefined") {
    showToast(
      "Image recognition library could not load.",
      "error"
    );
    return false;
  }

  setButtonLoading(
    elements.translateImage,
    true,
    "Scanning image..."
  );

  if (elements.ocrProgress) {
    elements.ocrProgress.hidden = false;
  }

  if (elements.ocrStatus) {
    elements.ocrStatus.textContent =
      "Preparing image recognition...";
  }

  if (elements.progressBar) {
    elements.progressBar.style.width = "0%";
  }

  try {
    const language = elements.ocrLanguage?.value || "eng";

    const result = await Tesseract.recognize(
      selectedImage,
      language,
      {
        logger: message => {
          if (message.status && elements.ocrStatus) {
            elements.ocrStatus.textContent = message.status;
          }

          if (
            message.progress !== undefined &&
            elements.progressBar
          ) {
            elements.progressBar.style.width =
              `${Math.round(message.progress * 100)}%`;
          }
        }
      }
    );

    const extractedText = result.data.text.trim();

    if (!extractedText) {
      throw new Error("No readable text was found in this image.");
    }

    if (elements.ocrText) {
      elements.ocrText.value = extractedText;
    }

    if (elements.ocrStatus) {
      elements.ocrStatus.textContent =
        "Text extraction completed.";
    }

    showToast("Image text extracted successfully.");

    return true;

  } catch (error) {
    console.error("OCR error:", error);

    if (elements.ocrStatus) {
      elements.ocrStatus.textContent =
        "Image scanning failed.";
    }

    showToast(error.message, "error");

    return false;

  } finally {
    setButtonLoading(elements.translateImage, false);
  }
}

async function translateImageText() {
  const text = elements.ocrText?.value.trim();

  if (!text) {
    showToast(
      "Extract text from an image or enter text first.",
      "error"
    );
    return;
  }

  const target = elements.imageTarget?.value || "en";

  setButtonLoading(
    elements.translateImage,
    true,
    "Translating..."
  );

  try {
    const data = await translateText(text, "auto", target);

    elements.ocrText.value =
      `${text}\n\n--- Translation ---\n${data.translatedText}`;

    showToast("Image text translated successfully.");

    loadHistory();

  } catch (error) {
    showToast(error.message, "error");

  } finally {
    setButtonLoading(elements.translateImage, false);
  }
}

async function handleImageButton() {
  if (selectedImage && !elements.ocrText?.value.trim()) {
    const successful = await recognizeImageText();

    if (successful) {
      showToast("Text extracted. Press Translate Image to translate it.");
    }

    return;
  }

  await translateImageText();
}

function removeSelectedImage() {
  selectedImage = null;

  if (elements.imageFile) {
    elements.imageFile.value = "";
  }

  if (elements.imagePreview) {
    elements.imagePreview.src = "";
  }

  if (elements.imagePreviewWrap) {
    elements.imagePreviewWrap.hidden = true;
  }

  if (elements.ocrText) {
    elements.ocrText.value = "";
  }

  if (elements.ocrStatus) {
    elements.ocrStatus.textContent =
      "Upload an image to begin.";
  }

  if (elements.ocrProgress) {
    elements.ocrProgress.hidden = true;
  }

  if (elements.progressBar) {
    elements.progressBar.style.width = "0%";
  }
}


/* =========================================
   TRANSLATION HISTORY
   ========================================= */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[character];
  });
}

function normalizeHistoryItem(item) {
  return {
    ...item,
    id: item.id,
    source: item.source || item.source_language || "auto",
    target: item.target || item.target_language || "",
    originalText:
      item.originalText || item.text || item.source_text || "",
    translatedText:
      item.translatedText || item.translated_text || ""
  };
}

function formatHistoryItem(item) {
  const source = escapeHTML(item.source);
  const target = escapeHTML(item.target);
  const original = escapeHTML(item.originalText);
  const translated = escapeHTML(item.translatedText);
  const id = escapeHTML(item.id);

  return `
    <article class="history-item">
      <div class="history-languages">
        ${source} → ${target}
      </div>

      <div class="history-content">
        <p><strong>Original:</strong> ${original}</p>
        <p><strong>Translation:</strong> ${translated}</p>
      </div>

      <div class="history-actions">
        <button
          type="button"
          class="history-use"
          data-history-id="${id}">
          Use again
        </button>

        <button
          type="button"
          class="history-delete"
          data-delete-id="${id}">
          Delete
        </button>
      </div>
    </article>
  `;
}

async function loadHistory() {
  if (!elements.historyList) return;

  elements.historyList.innerHTML = "<p>Loading history...</p>";

  try {
    const data = await apiRequest("/history");

    const history = (
      Array.isArray(data.history) ? data.history : []
    ).map(normalizeHistoryItem);

    if (!history.length) {
      elements.historyList.innerHTML =
        "<p class='empty-history'>Your translation history will appear here.</p>";

      return;
    }

    elements.historyList.innerHTML =
      history.map(formatHistoryItem).join("");

    elements.historyList
      .querySelectorAll("[data-history-id]")
      .forEach(button => {
        button.addEventListener("click", () => {
          const item = history.find(entry =>
            String(entry.id) === button.dataset.historyId
          );

          if (!item) return;

          if (elements.sourceText) {
            elements.sourceText.value = item.originalText;
          }

          if (elements.sourceLanguage) {
            elements.sourceLanguage.value = item.source;
          }

          if (elements.targetLanguage) {
            elements.targetLanguage.value = item.target;
          }

          updateCharacterCount();

          $$(".tab").forEach(tab => {
            tab.classList.toggle(
              "active",
              tab.dataset.panel === "textPanel"
            );
          });

          $$(".panel").forEach(panel => {
            panel.classList.toggle(
              "active",
              panel.id === "textPanel"
            );
          });

          showToast("Previous translation loaded.");
        });
      });

    elements.historyList
      .querySelectorAll("[data-delete-id]")
      .forEach(button => {
        button.addEventListener("click", async () => {
          await deleteHistoryItem(button.dataset.deleteId);
        });
      });

  } catch (error) {
    console.error("History loading error:", error);

    elements.historyList.innerHTML =
      "<p class='empty-history'>Could not load translation history.</p>";
  }
}

async function deleteHistoryItem(id) {
  try {
    await apiRequest(
      `/history/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );

    showToast("History item deleted.");

    loadHistory();

  } catch (error) {
    showToast(error.message, "error");
  }
}


/* =========================================
   EVENT LISTENERS
   ========================================= */

function initializeEventListeners() {
  $("#translateButton")?.addEventListener(
    "click",
    handleTextTranslation
  );

  $("#swapLanguages")?.addEventListener(
    "click",
    swapLanguages
  );

  $("#clearText")?.addEventListener(
    "click",
    clearText
  );

  $("#copyResult")?.addEventListener("click", () => {
    copyText(elements.resultText?.textContent || "");
  });

  $("#listenSource")?.addEventListener("click", () => {
    speakText(
      elements.sourceText?.value || "",
      elements.sourceLanguage?.value
    );
  });

  $("#listenResult")?.addEventListener("click", () => {
    speakText(
      elements.resultText?.textContent || "",
      elements.targetLanguage?.value
    );
  });

  elements.sourceText?.addEventListener(
    "input",
    updateCharacterCount
  );

  $("#themeToggle")?.addEventListener(
    "click",
    toggleTheme
  );

  $("#recordButton")?.addEventListener(
    "click",
    toggleRecording
  );

  $("#translateVoice")?.addEventListener(
    "click",
    translateVoiceTranscript
  );

  $("#voiceSwap")?.addEventListener(
    "click",
    swapVoiceLanguages
  );

  elements.translateImage?.addEventListener(
    "click",
    handleImageButton
  );

  $("#removeImage")?.addEventListener(
    "click",
    removeSelectedImage
  );

  $("#refreshHistory")?.addEventListener(
    "click",
    loadHistory
  );
}


/* =========================================
   START APPLICATION
   ========================================= */

async function initializeApp() {
  initializeTheme();
  initializeTabs();
  initializeEventListeners();
  initializeVoiceRecognition();
  initializeImageUpload();

  updateCharacterCount();

  await loadLanguages();
  await loadHistory();

  console.log("LinguaFlow initialized successfully.");
}

document.addEventListener(
  "DOMContentLoaded",
  initializeApp
);
