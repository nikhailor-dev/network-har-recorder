const statusEl = document.getElementById('status');
const errorEl = document.getElementById('error');
const versionEl = document.getElementById('version');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const openBtn = document.getElementById('openBtn');
const settingsBtn = document.getElementById('settingsBtn');
const infoBtn = document.getElementById('infoBtn');
const startConfirmEl = document.getElementById('startConfirm');
const confirmOkBtn = document.getElementById('confirmOk');
const confirmCancelBtn = document.getElementById('confirmCancel');

versionEl.textContent = `v${chrome.runtime.getManifest().version}`;

function send(message) {
  return chrome.runtime.sendMessage(typeof message === 'string' ? { action: message } : message);
}

function setRecordingUi(recording) {
  statusEl.textContent = recording ? 'Recording…' : 'Stopped';
  statusEl.classList.toggle('recording', recording);
  startBtn.disabled = recording;
  stopBtn.disabled = !recording;
  openBtn.disabled = recording;
}

function setUi(recording, message = null) {
  setRecordingUi(recording);
  if (message !== null) {
    errorEl.textContent = message;
  }
}

function showStartConfirm() {
  startConfirmEl.hidden = false;
  confirmOkBtn.focus();
}

function hideStartConfirm() {
  startConfirmEl.hidden = true;
  startBtn.focus();
}

async function refreshState() {
  const state = await send('getState');
  setRecordingUi(Boolean(state.recording));
}

async function beginRecording() {
  errorEl.textContent = '';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    throw new Error('No active tab');
  }
  const result = await send({ action: 'start', tabId: tab.id });
  if (!result.ok) {
    throw new Error(result.error || 'Failed to start recording');
  }
  setUi(true);
}

startBtn.addEventListener('click', () => {
  errorEl.textContent = '';
  showStartConfirm();
});

confirmCancelBtn.addEventListener('click', hideStartConfirm);

confirmOkBtn.addEventListener('click', async () => {
  hideStartConfirm();
  try {
    await beginRecording();
  } catch (e) {
    setUi(false, String(e.message || e));
  }
});

startConfirmEl.addEventListener('click', (event) => {
  if (event.target === startConfirmEl) {
    hideStartConfirm();
  }
});

document.addEventListener('keydown', (event) => {
  if (startConfirmEl.hidden) {
    return;
  }
  if (event.key === 'Escape') {
    hideStartConfirm();
  }
});

stopBtn.addEventListener('click', async () => {
  errorEl.textContent = '';
  try {
    const result = await send('stop');
    if (!result.ok) {
      throw new Error(result.error || 'Failed to stop recording');
    }
    setUi(false, result.downloaded ? `Saved: ${result.filename}` : '');
  } catch (e) {
    setUi(false, String(e.message || e));
  }
});

openBtn.addEventListener('click', () => {
  errorEl.textContent = '';
  chrome.tabs.create({ url: chrome.runtime.getURL('open.html') });
});

settingsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

infoBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('info.html') });
});

refreshState();
