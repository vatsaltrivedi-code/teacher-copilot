const listenBtn = document.getElementById('listenBtn');
const listenLabel = document.getElementById('listenLabel');
const clearBtn = document.getElementById('clearBtn');
const quitBtn = document.getElementById('quitBtn');
const statusDot = document.getElementById('statusDot');
const settingsBtn = document.getElementById('settingsBtn');
const settingsPanel = document.getElementById('settingsPanel');
const noticeBanner = document.getElementById('noticeBanner');
const updateBanner = document.getElementById('updateBanner');
const updateText = document.getElementById('updateText');
const updateActionBtn = document.getElementById('updateActionBtn');

const onboardingView = document.getElementById('onboardingView');
const mainView = document.getElementById('mainView');
const levelChips = document.getElementById('levelChips');
const styleChips = document.getElementById('styleChips');
const onboardSubject = document.getElementById('onboardSubject');
const finishOnboardBtn = document.getElementById('finishOnboardBtn');
const redoOnboardBtn = document.getElementById('redoOnboardBtn');

const subjectInput = document.getElementById('subjectInput');
const styleSelect = document.getElementById('styleSelect');
const proxyUrlInput = document.getElementById('proxyUrlInput');
const accessCodeInput = document.getElementById('accessCodeInput');
const apiKeyInput = document.getElementById('apiKeyInput');
const modelSelect = document.getElementById('modelSelect');
const stealthCheckbox = document.getElementById('stealthCheckbox');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const versionLabel = document.getElementById('versionLabel');

const topicInput = document.getElementById('topicInput');
const levelSelect = document.getElementById('levelSelect');
const cardsContainer = document.getElementById('cardsContainer');
const questionInput = document.getElementById('questionInput');
const askBtn = document.getElementById('askBtn');

let isListening = false;
let isBusy = false;
let discardNextChunk = false;
let mediaStream = null;
let audioOnlyStream = null;
let audioContext = null;
let monitorTimer = null;
let recorder = null;
let speechChunks = [];
let speaking = false;
let speechStartedAt = 0;
let silenceTimer = null;
let maxClipTimer = null;
let panicLabel = 'Cmd+Shift+Space';
let selectedOnboardLevel = 'High School';
let selectedOnboardStyle = 'Everyday analogies';
let pendingUpdate = null;
const cardMap = new Map();

// Audio detection tuning
const VOLUME_THRESHOLD = 18;
const SILENCE_WAIT_MS = 850;
const MIN_SPEECH_MS = 900;
const MAX_CLIP_MS = 15000;
const MIN_BLOB_BYTES = 6000;

function showNotice(msg) {
  if (!msg) {
    noticeBanner.classList.add('hidden');
    noticeBanner.textContent = '';
    return;
  }
  noticeBanner.textContent = msg;
  noticeBanner.classList.remove('hidden');
}

function updateStatusDot() {
  statusDot.classList.remove('live', 'thinking');
  if (isBusy) statusDot.classList.add('thinking');
  else if (isListening) statusDot.classList.add('live');
}

function setChipSelection(container, value) {
  const buttons = container.querySelectorAll('.chip');
  buttons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.value === value);
  });
}

levelChips.addEventListener('click', (e) => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  selectedOnboardLevel = btn.dataset.value;
  setChipSelection(levelChips, selectedOnboardLevel);
});

styleChips.addEventListener('click', (e) => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  selectedOnboardStyle = btn.dataset.value;
  setChipSelection(styleChips, selectedOnboardStyle);
});

function showOnboarding() {
  onboardingView.classList.remove('hidden');
  mainView.classList.add('hidden');
  settingsPanel.classList.add('hidden');
}

function showMain() {
  onboardingView.classList.add('hidden');
  mainView.classList.remove('hidden');
}

finishOnboardBtn.addEventListener('click', async () => {
  const subject = onboardSubject.value.trim() || 'General';
  await window.copilotAPI.saveSettings({
    onboardingDone: true,
    level: selectedOnboardLevel,
    subject,
    style: selectedOnboardStyle,
    lessonTopic: topicInput.value.trim() || subject
  });
  levelSelect.value = selectedOnboardLevel;
  subjectInput.value = subject;
  styleSelect.value = selectedOnboardStyle;
  if (!topicInput.value.trim()) {
    topicInput.value = subject;
  }
  showMain();
  renderEmptyState();
});

redoOnboardBtn.addEventListener('click', () => {
  selectedOnboardLevel = levelSelect.value || 'High School';
  selectedOnboardStyle = styleSelect.value || 'Everyday analogies';
  setChipSelection(levelChips, selectedOnboardLevel);
  setChipSelection(styleChips, selectedOnboardStyle);
  onboardSubject.value = subjectInput.value || '';
  showOnboarding();
});

function renderEmptyState() {
  const subj = subjectInput.value.trim();
  const subline = subj
    ? `Ready for <b>${escapeHtml(subj)}</b>. Click <b>Listen</b> or press <kbd>${escapeHtml(panicLabel)}</kbd> anytime.`
    : `Click <b>Listen</b> for your class or press <kbd>${escapeHtml(panicLabel)}</kbd> anytime you need an instant answer.`;

  cardsContainer.innerHTML = `
    <div class="empty-state" id="emptyState">
      <div class="empty-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
      </div>
      <div class="empty-title">Ready when you are</div>
      <p class="empty-copy">${subline}</p>
      <button id="sampleBtn" class="sample-btn">Try a sample question</button>
    </div>
  `;
  const btn = document.getElementById('sampleBtn');
  if (btn) btn.addEventListener('click', handleSampleQuestion);
}

function handleSampleQuestion() {
  const sampleTopic = 'Newtonian Gravity & Orbits';
  topicInput.value = sampleTopic;
  window.copilotAPI.saveSettings({ lessonTopic: sampleTopic });
  triggerQuestion({
    label: 'Sample curveball',
    questionText: 'If we dug a tunnel straight through the Earth and jumped in, would we fly out the other side?'
  });
}

async function init() {
  const settings = await window.copilotAPI.getSettings();
  selectedOnboardLevel = settings.level || 'High School';
  selectedOnboardStyle = settings.style || 'Everyday analogies';
  setChipSelection(levelChips, selectedOnboardLevel);
  setChipSelection(styleChips, selectedOnboardStyle);
  onboardSubject.value = settings.subject || '';

  subjectInput.value = settings.subject || '';
  styleSelect.value = settings.style || 'Everyday analogies';
  proxyUrlInput.value = settings.proxyUrl || '';
  accessCodeInput.value = settings.accessCode || '';
  apiKeyInput.value = settings.apiKey || '';
  modelSelect.value = settings.model || 'gemini-3.1-flash-lite';
  if (!modelSelect.value) modelSelect.value = 'gemini-3.1-flash-lite';
  stealthCheckbox.checked = settings.stealth !== false;
  topicInput.value = settings.lessonTopic || settings.subject || '';
  levelSelect.value = settings.level || 'High School';

  if (settings.appVersion) {
    versionLabel.textContent = `Teacher Copilot v${settings.appVersion}`;
  }
  if (settings.shortcuts && settings.shortcuts.panic) {
    panicLabel = settings.shortcuts.panic;
  }

  renderEmptyState();

  if (settings.hotkeyWarnings && settings.hotkeyWarnings.length > 0) {
    showNotice(settings.hotkeyWarnings.join(' '));
  }

  if (!settings.onboardingDone) {
    showOnboarding();
  } else {
    showMain();
    if (!settings.proxyUrl && !settings.apiKey) {
      settingsPanel.classList.remove('hidden');
    }
  }
}

window.copilotAPI.onUpdateStatus((status) => {
  pendingUpdate = status;
  if (status.state === 'downloaded') {
    updateText.textContent = `Version ${status.version} is ready.`;
    updateActionBtn.textContent = 'Restart';
    updateBanner.classList.remove('hidden');
  } else if (status.state === 'available' && status.isMac) {
    updateText.textContent = `Update v${status.version} available.`;
    updateActionBtn.textContent = 'Download';
    updateBanner.classList.remove('hidden');
  }
});

updateActionBtn.addEventListener('click', () => {
  if (!pendingUpdate) return;
  if (pendingUpdate.state === 'downloaded') {
    window.copilotAPI.installUpdate();
  } else if (pendingUpdate.releaseUrl) {
    window.copilotAPI.openExternal(pendingUpdate.releaseUrl);
  }
});

window.copilotAPI.onGeminiChunk(({ id, text }) => {
  const bodyEl = cardMap.get(id);
  if (bodyEl) {
    bodyEl.innerHTML = renderAnswerSections(text);
    cardsContainer.scrollTop = cardsContainer.scrollHeight;
  }
});

window.copilotAPI.onHotkeyPanic(() => {
  triggerQuestion({
    label: `Quick rescue · ${panicLabel}`,
    questionText: 'Look at my screen and give me a quick explanation and what to say next to my students.'
  });
});

settingsBtn.addEventListener('click', () => {
  if (!onboardingView.classList.contains('hidden')) {
    showMain();
  }
  settingsPanel.classList.toggle('hidden');
});

clearBtn.addEventListener('click', () => {
  cardMap.clear();
  showNotice('');
  renderEmptyState();
});

quitBtn.addEventListener('click', () => {
  stopListening();
  window.copilotAPI.quitApp();
});

saveSettingsBtn.addEventListener('click', async () => {
  await window.copilotAPI.saveSettings({
    subject: subjectInput.value.trim(),
    style: styleSelect.value,
    proxyUrl: proxyUrlInput.value.trim(),
    accessCode: accessCodeInput.value.trim(),
    apiKey: apiKeyInput.value.trim(),
    model: modelSelect.value || 'gemini-3.1-flash-lite',
    stealth: stealthCheckbox.checked,
    lessonTopic: topicInput.value.trim(),
    level: levelSelect.value
  });
  settingsPanel.classList.add('hidden');
  showNotice('');
  if (cardsContainer.querySelector('.empty-state')) {
    renderEmptyState();
  }
});

topicInput.addEventListener('change', () => {
  window.copilotAPI.saveSettings({ lessonTopic: topicInput.value.trim() });
});

levelSelect.addEventListener('change', () => {
  window.copilotAPI.saveSettings({ level: levelSelect.value });
});

askBtn.addEventListener('click', () => {
  const q = questionInput.value.trim();
  if (!q) return;
  questionInput.value = '';
  triggerQuestion({ label: q, questionText: q });
});

questionInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') askBtn.click();
});

listenBtn.addEventListener('click', () => {
  if (isListening) stopListening();
  else startListening();
});

function pickAudioMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

async function startListening() {
  try {
    mediaStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true
    });

    const audioTracks = mediaStream.getAudioTracks();
    mediaStream.getVideoTracks().forEach((track) => track.stop());

    if (!audioTracks.length) {
      showNotice('No system audio track found. Allow Screen & System Audio Recording, then click Listen again.');
      stopListening();
      return;
    }

    showNotice('');
    discardNextChunk = false;
    audioOnlyStream = new MediaStream(audioTracks);
    audioContext = new AudioContext();
    const source = audioContext.createMediaStreamSource(audioOnlyStream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    isListening = true;
    listenLabel.textContent = 'Stop';
    listenBtn.classList.add('live');
    updateStatusDot();

    const mimeType = pickAudioMimeType();

    const finishRecording = () => {
      speaking = false;
      clearTimeout(silenceTimer);
      clearTimeout(maxClipTimer);
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
      }
    };

    const startChunkRecording = () => {
      if (isBusy) return;
      speechChunks = [];
      speechStartedAt = Date.now();
      const options = mimeType ? { mimeType } : undefined;
      recorder = new MediaRecorder(audioOnlyStream, options);
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) speechChunks.push(e.data);
      };
      recorder.onstop = async () => {
        if (discardNextChunk) return;
        const durationMs = Date.now() - speechStartedAt;
        if (!speechChunks.length || durationMs < MIN_SPEECH_MS) return;
        const type = mimeType || 'audio/webm';
        const blob = new Blob(speechChunks, { type });
        if (blob.size < MIN_BLOB_BYTES || isBusy) return;
        const base64 = await blobToBase64(blob);
        triggerQuestion({
          label: 'Student audio',
          audioBase64: base64,
          audioMimeType: type.split(';')[0]
        });
      };
      recorder.start();
      maxClipTimer = setTimeout(finishRecording, MAX_CLIP_MS);
    };

    monitorTimer = setInterval(() => {
      if (!isListening) return;
      analyser.getByteFrequencyData(dataArray);
      const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;

      if (avg > VOLUME_THRESHOLD) {
        if (!speaking && !isBusy) {
          speaking = true;
          startChunkRecording();
        }
        clearTimeout(silenceTimer);
        silenceTimer = setTimeout(finishRecording, SILENCE_WAIT_MS);
      }
    }, 100);
  } catch (err) {
    showNotice('Could not start audio capture: ' + err.message);
    stopListening();
  }
}

function stopListening() {
  isListening = false;
  speaking = false;
  discardNextChunk = true;
  clearInterval(monitorTimer);
  monitorTimer = null;
  clearTimeout(silenceTimer);
  clearTimeout(maxClipTimer);
  if (recorder && recorder.state === 'recording') {
    try { recorder.stop(); } catch {}
  }
  recorder = null;
  if (audioOnlyStream) {
    audioOnlyStream.getTracks().forEach((t) => t.stop());
    audioOnlyStream = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  if (audioContext) {
    audioContext.close().catch(() => {});
    audioContext = null;
  }
  listenLabel.textContent = 'Listen';
  listenBtn.classList.remove('live');
  updateStatusDot();
}

async function triggerQuestion({ label, questionText, audioBase64, audioMimeType }) {
  if (isBusy) return;
  isBusy = true;
  updateStatusDot();

  const empty = cardsContainer.querySelector('.empty-state');
  if (empty) empty.remove();

  const requestId = String(Date.now());
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `
    <div class="card-meta">${escapeHtml(label)}</div>
    <div class="card-body"><span class="card-loading">Thinking...</span></div>
  `;
  cardsContainer.appendChild(card);
  cardsContainer.scrollTop = cardsContainer.scrollHeight;

  const bodyEl = card.querySelector('.card-body');
  cardMap.set(requestId, bodyEl);

  try {
    const screenResult = await window.copilotAPI.captureScreen();
    if (screenResult && screenResult.permissionDenied && screenResult.message) {
      showNotice(screenResult.message);
    }

    const result = await window.copilotAPI.askGemini({
      requestId,
      questionText,
      audioBase64,
      audioMimeType,
      screenBase64: screenResult ? screenResult.image : null,
      lessonTopic: topicInput.value.trim(),
      subject: subjectInput.value.trim(),
      style: styleSelect.value,
      level: levelSelect.value
    });

    if (result.error) {
      bodyEl.innerHTML = `<div class="card-error">${escapeHtml(result.error)}</div>`;
    } else if (result.text) {
      bodyEl.innerHTML = renderAnswerSections(result.text);
    }
  } finally {
    isBusy = false;
    updateStatusDot();
  }
}

function renderAnswerSections(rawText) {
  const regex = /\*\*(Say this|Example|Bridge back):\*\*\s*/gi;
  const parts = [];
  let match;
  let lastIndex = 0;
  let currentTag = null;

  while ((match = regex.exec(rawText)) !== null) {
    if (currentTag) {
      parts.push({ tag: currentTag, content: rawText.slice(lastIndex, match.index).trim() });
    }
    currentTag = match[1].toLowerCase();
    lastIndex = regex.lastIndex;
  }

  if (currentTag) {
    parts.push({ tag: currentTag, content: rawText.slice(lastIndex).trim() });
  }

  if (!parts.length) {
    return escapeHtml(rawText)
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  const labelMap = {
    'say this': { cls: 'say', title: 'Say this' },
    'example': { cls: 'example', title: 'Example' },
    'bridge back': { cls: 'bridge', title: 'Bridge back' }
  };

  return `<div class="section-stack">${parts
    .map(({ tag, content }) => {
      const meta = labelMap[tag] || { cls: '', title: tag };
      const formatted = escapeHtml(content).replace(/\n/g, '<br>');
      return `
        <div class="answer-section ${meta.cls}">
          <div class="section-tag">${meta.title}</div>
          <div class="section-text">${formatted || '...'}</div>
        </div>
      `;
    })
    .join('')}</div>`;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function blobToBase64(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

init();
