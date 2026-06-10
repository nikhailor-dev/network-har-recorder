const statusEl = document.getElementById('status');
const errorEl = document.getElementById('error');
const versionEl = document.getElementById('version');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const openBtn = document.getElementById('openBtn');
const infoBtn = document.getElementById('infoBtn');

versionEl.textContent = `v${chrome.runtime.getManifest().version}`;

function send(message) {
  return chrome.runtime.sendMessage(typeof message === 'string' ? { action: message } : message);
}

function setRecordingUi(recording) {
  statusEl.textContent = recording ? 'Запись…' : 'Остановлено';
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

async function refreshState() {
  const state = await send('getState');
  setRecordingUi(Boolean(state.recording));
}

startBtn.addEventListener('click', async () => {
  errorEl.textContent = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      throw new Error('Нет активной вкладки');
    }
    const result = await send({ action: 'start', tabId: tab.id });
    if (!result.ok) {
      throw new Error(result.error || 'Не удалось начать запись');
    }
    setUi(true);
  } catch (e) {
    setUi(false, String(e.message || e));
  }
});

stopBtn.addEventListener('click', async () => {
  errorEl.textContent = '';
  try {
    const result = await send('stop');
    if (!result.ok) {
      throw new Error(result.error || 'Не удалось остановить запись');
    }
    setUi(false, result.downloaded ? `Сохранено: ${result.filename}` : '');
  } catch (e) {
    setUi(false, String(e.message || e));
  }
});

openBtn.addEventListener('click', () => {
  errorEl.textContent = '';
  chrome.tabs.create({ url: chrome.runtime.getURL('open.html') });
});

infoBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('info.html') });
});

refreshState();
