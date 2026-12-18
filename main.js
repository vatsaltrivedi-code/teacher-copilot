const {
  app,
  BrowserWindow,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  screen,
  session,
  shell,
  systemPreferences
} = require('electron');
const fs = require('fs');
const path = require('path');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

let overlayWindow = null;
let stealthEnabled = true;
const hotkeyWarnings = [];

const DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const PANIC_SHORTCUT = 'CommandOrControl+Shift+Space';
const TOGGLE_SHORTCUT = 'CommandOrControl+Shift+H';

const settingsPath = path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    if (fs.existsSync(settingsPath)) {
      const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      return {
        onboardingDone: Boolean(parsed.onboardingDone),
        level: parsed.level || 'High School',
        subject: parsed.subject || '',
        style: parsed.style || 'Everyday analogies',
        lessonTopic: parsed.lessonTopic || '',
        proxyUrl: parsed.proxyUrl || '',
        accessCode: parsed.accessCode || '',
        apiKey: parsed.apiKey || '',
        model: parsed.model || DEFAULT_MODEL,
        stealth: parsed.stealth !== false
      };
    }
  } catch (err) {
    console.error('Failed to load settings:', err);
  }
  return {
    onboardingDone: false,
    level: 'High School',
    subject: '',
    style: 'Everyday analogies',
    lessonTopic: '',
    proxyUrl: '',
    accessCode: '',
    apiKey: '',
    model: DEFAULT_MODEL,
    stealth: true
  };
}

function saveSettings(newSettings) {
  const merged = { ...loadSettings(), ...newSettings };
  fs.writeFileSync(settingsPath, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

function applyProtection(enable) {
  stealthEnabled = enable;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setContentProtection(enable);
    if (process.platform === 'win32') {
      overlayWindow.setSkipTaskbar(enable);
    }
  }
}

function createOverlayWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const panelWidth = 390;
  const panelHeight = Math.min(720, height - 40);

  overlayWindow = new BrowserWindow({
    width: panelWidth,
    height: panelHeight,
    x: width - panelWidth - 16,
    y: 24,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: true,
    hasShadow: true,
    skipTaskbar: stealthEnabled,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  applyProtection(stealthEnabled);
  overlayWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function registerShortcuts() {
  hotkeyWarnings.length = 0;

  const panicOk = globalShortcut.register(PANIC_SHORTCUT, () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('hotkey-panic');
    }
  });
  if (!panicOk) {
    hotkeyWarnings.push(`Could not register ${PANIC_SHORTCUT} (already in use by another app).`);
  }

  const toggleOk = globalShortcut.register(TOGGLE_SHORTCUT, () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    if (overlayWindow.isVisible()) {
      overlayWindow.hide();
    } else {
      overlayWindow.showInactive();
      applyProtection(stealthEnabled);
    }
  });
  if (!toggleOk) {
    hotkeyWarnings.push(`Could not register ${TOGGLE_SHORTCUT} (already in use by another app).`);
  }
}

function setupAutoUpdates() {
  if (!autoUpdater || !app.isPackaged) return;
  try {
    const pkg = require(path.join(__dirname, 'package.json'));
    const publishCfg = pkg?.build?.publish?.[0];
    if (!publishCfg || !publishCfg.owner || publishCfg.owner === 'YOUR_GITHUB_USERNAME') {
      return;
    }

    autoUpdater.autoDownload = process.platform === 'win32';
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-available', (info) => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('update-status', {
          state: 'available',
          version: info.version,
          isMac: process.platform === 'darwin',
          releaseUrl: `https://github.com/${publishCfg.owner}/${publishCfg.repo}/releases/latest`
        });
      }
    });

    autoUpdater.on('update-downloaded', (info) => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('update-status', {
          state: 'downloaded',
          version: info.version
        });
      }
    });

    autoUpdater.checkForUpdates().catch(() => {});
  } catch {
    // Keep app running normally if update check fails
  }
}

app.whenReady().then(() => {
  const saved = loadSettings();
  stealthEnabled = saved.stealth !== false;

  if (process.platform === 'darwin' && stealthEnabled && app.dock) {
    app.dock.hide();
  }

  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((sources) => {
      if (sources.length > 0) {
        callback({ video: sources[0], audio: 'loopback' });
      } else {
        callback({});
      }
    }).catch(() => callback({}));
  });

  createOverlayWindow();

  if (process.platform === 'darwin') {
    setTimeout(() => applyProtection(stealthEnabled), 300);
  }

  registerShortcuts();
  setupAutoUpdates();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

// IPC handlers
ipcMain.handle('get-settings', () => ({
  ...loadSettings(),
  appVersion: app.getVersion(),
  platform: process.platform,
  shortcuts: {
    panic: process.platform === 'darwin' ? 'Cmd+Shift+Space' : 'Ctrl+Shift+Space',
    toggle: process.platform === 'darwin' ? 'Cmd+Shift+H' : 'Ctrl+Shift+H'
  },
  hotkeyWarnings
}));

ipcMain.handle('save-settings', (_event, data) => {
  const updated = saveSettings(data);
  if (typeof data.stealth === 'boolean') {
    applyProtection(data.stealth);
    if (process.platform === 'darwin' && app.dock) {
      if (data.stealth) app.dock.hide();
      else app.dock.show();
      setTimeout(() => applyProtection(data.stealth), 150);
    }
  }
  return updated;
});

ipcMain.handle('install-update', () => {
  if (autoUpdater) {
    autoUpdater.quitAndInstall();
  }
});

ipcMain.handle('open-external', (_event, url) => {
  if (typeof url === 'string' && url.startsWith('https://')) {
    shell.openExternal(url);
  }
});

ipcMain.handle('set-click-through', (_event, enable) => {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setIgnoreMouseEvents(enable, { forward: true });
  }
  return enable;
});

ipcMain.handle('quit-app', () => {
  app.quit();
});

ipcMain.handle('capture-screen', async () => {
  try {
    if (process.platform === 'darwin') {
      const status = systemPreferences.getMediaAccessStatus('screen');
      if (status !== 'granted') {
        return {
          image: null,
          permissionDenied: true,
          message: 'Screen Recording permission is off. Enable it in System Settings → Privacy & Security → Screen & System Audio Recording so the AI can see your slides.'
        };
      }
    }
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1024, height: 640 }
    });
    if (!sources.length) {
      return { image: null, permissionDenied: false };
    }
    return {
      image: sources[0].thumbnail.toJPEG(70).toString('base64'),
      permissionDenied: false
    };
  } catch (err) {
    console.error('Screen capture error:', err);
    return { image: null, permissionDenied: false, message: err.message };
  }
});

async function streamSSE(response, event, requestId) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const jsonStr = line.slice(6).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const chunk = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (chunk) {
          fullText += chunk;
          event.sender.send('gemini-chunk', { id: requestId, text: fullText });
        }
      } catch {
        // Ignore partial SSE JSON lines
      }
    }
  }
  return fullText;
}

ipcMain.handle('ask-gemini', async (event, payload) => {
  const settings = loadSettings();
  const model = payload.model || settings.model || DEFAULT_MODEL;
  const level = payload.level || settings.level || 'High School';
  const subject = payload.subject || settings.subject || 'General';
  const style = payload.style || settings.style || 'Everyday analogies';
  const lessonTopic = payload.lessonTopic || settings.lessonTopic || subject || 'General class';
  const proxyUrl = (payload.proxyUrl || settings.proxyUrl || '').trim();
  const accessCode = (payload.accessCode || settings.accessCode || '').trim();
  const apiKey = (payload.apiKey || settings.apiKey || '').trim();

  try {
    let response;

    if (proxyUrl) {
      // Hosted Proxy mode: no Gemini API key needed on the teacher's laptop
      response = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessCode ? { 'x-access-code': accessCode } : {})
        },
        body: JSON.stringify({
          model,
          level,
          subject,
          style,
          lessonTopic,
          questionText: payload.questionText,
          audioBase64: payload.audioBase64,
          audioMimeType: payload.audioMimeType,
          screenBase64: payload.screenBase64
        })
      });
    } else if (apiKey) {
      // Direct API Key fallback mode for personal testing
      const systemPrompt = `You are a real-time, invisible teaching copilot helping a live online teacher.
Profile:
- Student level: ${level}
- Subject/course: ${subject}
- Current topic: ${lessonTopic}
- Preferred explanation style: ${style}

Respond FAST in under 65 words total, formatted EXACTLY with these 3 headings so the teacher can scan in 0.5 seconds while speaking:

**Say this:** (1 natural, warm sentence answering directly at the ${level} level using a "${style}" approach—no robotic textbook tone)
**Example:** (1 short, vivid everyday analogy or 1-line formula)
**Bridge back:** (1 short sentence connecting this back to "${lessonTopic}", especially if the question was off-topic or a weird curveball)`;

      const parts = [];
      if (payload.questionText) {
        parts.push({ text: `Student question / context: ${payload.questionText}` });
      } else {
        parts.push({
          text: 'Listen to the attached student audio clip and answer their question using the screen context if helpful. If the audio is only silence, background noise, or a brief filler like "okay", reply briefly asking the teacher to continue.'
        });
      }

      if (payload.audioBase64) {
        parts.push({
          inlineData: {
            mimeType: payload.audioMimeType || 'audio/webm',
            data: payload.audioBase64
          }
        });
      }

      if (payload.screenBase64) {
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: payload.screenBase64
          }
        });
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 220
          }
        })
      });
    } else {
      return {
        error: 'Open Settings (gear icon) and add your cloud URL (or your Gemini API key for local testing).'
      };
    }

    if (!response.ok) {
      const errText = await response.text();
      return { error: `API error (${response.status}): ${errText.slice(0, 220)}` };
    }

    const fullText = await streamSSE(response, event, payload.requestId);
    return { text: fullText };
  } catch (err) {
    return { error: `Network error: ${err.message}` };
  }
});
