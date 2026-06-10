const CDP_VERSION = '1.3';

importScripts('zip.js', 'har-utils.js');

const state = {
  recording: false,
  tabId: null,
  entries: new Map(),
};

const pendingViewerHars = new Map();

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (!state.recording || source.tabId !== state.tabId) {
    return;
  }
  handleNetworkEvent(method, params);
});

chrome.debugger.onDetach.addListener((source, reason) => {
  if (source.tabId === state.tabId && state.recording) {
    console.warn('Debugger detached:', reason);
    state.recording = false;
    state.tabId = null;
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      if (message.action === 'getState') {
        sendResponse({ recording: state.recording, tabId: state.tabId });
        return;
      }
      if (message.action === 'start') {
        sendResponse(await startRecording(message.tabId));
        return;
      }
      if (message.action === 'stop') {
        sendResponse(await stopRecording());
        return;
      }
      if (message.action === 'openHar') {
        sendResponse(await openHarViewer(message.har, message.harFileName));
        return;
      }
      if (message.action === 'getViewerHar') {
        sendResponse(getViewerHar(message.id));
        return;
      }
      if (message.action === 'sendGraphqlAdmin') {
        try {
          sendResponse(await sendGraphqlAsAdmin(message.url, message.payload));
        } catch (e) {
          sendResponse({ ok: false, error: String(e.message || e) });
        }
        return;
      }
      sendResponse({ ok: false, error: 'Unknown action' });
    } catch (e) {
      sendResponse({ ok: false, error: String(e.message || e) });
    }
  })();
  return true;
});

async function startRecording(tabId) {
  if (state.recording) {
    return { ok: false, error: 'Запись уже идёт' };
  }
  if (!tabId) {
    return { ok: false, error: 'Нет активной вкладки' };
  }

  state.entries.clear();
  await attachDebugger(tabId);
  await sendCommand(tabId, 'Network.enable', {});

  state.recording = true;
  state.tabId = tabId;
  return { ok: true };
}

async function stopRecording() {
  if (!state.recording || state.tabId == null) {
    return { ok: false, error: 'Запись не запущена' };
  }

  const tabId = state.tabId;
  state.recording = false;
  state.tabId = null;

  try {
    await finalizeEntries(tabId);
    const filename = await downloadHar(buildHar(Array.from(state.entries.values())));
    state.entries.clear();
    return { ok: true, downloaded: true, filename };
  } finally {
    await safeDetach(tabId);
  }
}

function handleNetworkEvent(method, params) {
  const id = params.requestId;
  if (!id) {
    return;
  }

  if (method === 'Network.requestWillBeSent') {
    state.entries.set(id, {
      requestId: id,
      startedDateTime: new Date(params.wallTime * 1000).toISOString(),
      startedMs: params.timestamp * 1000,
      request: {
        method: params.request.method,
        url: params.request.url,
        httpVersion: params.request.headers?.[':protocol'] || 'HTTP/1.1',
        headers: toHarHeaders(params.request.headers),
        queryString: parseQuery(params.request.url),
        cookies: [],
        headersSize: -1,
        bodySize: params.request.postData ? params.request.postData.length : 0,
        postData: params.request.postData
          ? { mimeType: 'text/plain', text: params.request.postData }
          : undefined,
      },
    });
    return;
  }

  if (method === 'Network.responseReceived') {
    const entry = state.entries.get(id);
    if (!entry) {
      return;
    }
    const res = params.response;
    entry.response = {
      status: res.status,
      statusText: res.statusText || '',
      httpVersion: res.protocol || 'HTTP/1.1',
      headers: toHarHeaders(res.headers),
      cookies: [],
      content: {
        size: res.encodedDataLength || 0,
        mimeType: res.mimeType || 'application/octet-stream',
      },
      redirectURL: res.headers?.location || '',
      headersSize: -1,
      bodySize: res.encodedDataLength || 0,
    };
    entry.finishedMs = params.timestamp * 1000;
    return;
  }

  if (method === 'Network.loadingFinished') {
    const entry = state.entries.get(id);
    if (entry) {
      entry.finishedMs = params.timestamp * 1000;
    }
  }
}

async function finalizeEntries(tabId) {
  const tasks = [];
  for (const [requestId, entry] of state.entries.entries()) {
    if (!entry.response) {
      continue;
    }
    tasks.push(
      getResponseBody(tabId, requestId)
        .then((body) => {
          if (!body) {
            return;
          }
          entry.response.content.text = body.text;
          entry.response.content.encoding = body.encoding;
          if (body.text != null) {
            entry.response.content.size = body.text.length;
            entry.response.bodySize = body.text.length;
          }
        })
        .catch(() => {})
    );
    if (!entry.request.postData?.text && entry.request.method !== 'GET' && entry.request.method !== 'HEAD') {
      tasks.push(
        getRequestPostData(tabId, requestId)
          .then((postData) => {
            if (!postData) {
              return;
            }
            const contentType = entry.request.headers.find((h) => h.name.toLowerCase() === 'content-type');
            entry.request.postData = {
              mimeType: contentType?.value || 'application/json',
              text: postData,
            };
            entry.request.bodySize = postData.length;
          })
          .catch(() => {})
      );
    }
  }
  await Promise.all(tasks);

  for (const entry of state.entries.values()) {
    const duration = Math.max(0, Math.round((entry.finishedMs || entry.startedMs) - entry.startedMs));
    entry.time = duration;
    entry.timings = { send: 0, wait: duration, receive: 0 };
    entry.cache = {};
  }
}

function buildHar(entries) {
  const sorted = entries
    .filter((e) => e.request && e.response)
    .sort((a, b) => a.startedMs - b.startedMs)
    .map(({ requestId, startedMs, finishedMs, ...rest }) => rest);

  return {
    log: {
      version: '1.2',
      creator: { name: 'Network HAR Recorder WS', version: chrome.runtime.getManifest().version },
      pages: [],
      entries: sorted,
    },
  };
}

async function openHarViewer(har, harFileName) {
  if (!har?.log?.entries) {
    return { ok: false, error: 'Пустой HAR' };
  }

  const id = crypto.randomUUID();
  pendingViewerHars.set(id, { har, harFileName: harFileName || 'network.har' });
  setTimeout(() => pendingViewerHars.delete(id), 5 * 60 * 1000);

  await chrome.tabs.create({
    url: `${chrome.runtime.getURL('viewer.html')}?id=${id}`,
  });

  return { ok: true };
}

function getViewerHar(id) {
  const payload = pendingViewerHars.get(id);
  if (!payload) {
    return { ok: false, error: 'HAR не найден или сессия истекла' };
  }
  pendingViewerHars.delete(id);
  return { ok: true, har: payload.har, harFileName: payload.harFileName };
}

async function downloadHar(har) {
  const json = JSON.stringify(har, null, 2);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const harName = `network-${stamp}.har`;
  const zipName = `network-${stamp}.zip`;
  const zipBytes = createZip(harName, json);

  await chrome.downloads.download({
    url: 'data:application/octet-stream;base64,' + bytesToBase64(zipBytes),
    filename: zipName,
    saveAs: true,
  });

  return zipName;
}

async function getRequestPostData(tabId, requestId) {
  const result = await sendCommand(tabId, 'Network.getRequestPostData', { requestId });
  return result?.postData || null;
}

async function getResponseBody(tabId, requestId) {
  const result = await sendCommand(tabId, 'Network.getResponseBody', { requestId });
  if (!result?.body) {
    return null;
  }
  if (result.base64Encoded) {
    return { text: result.body, encoding: 'base64' };
  }
  return { text: result.body };
}

function toHarHeaders(rawHeaders = {}) {
  const seen = new Map();
  for (const [name, value] of Object.entries(rawHeaders)) {
    if (name.startsWith(':')) {
      continue;
    }
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, { name, value: String(value) });
    }
  }
  return [...seen.values()];
}

function parseQuery(url) {
  try {
    return [...new URL(url).searchParams.entries()].map(([name, value]) => ({ name, value }));
  } catch {
    return [];
  }
}

function attachDebugger(tabId) {
  return new Promise((resolve, reject) => {
    chrome.debugger.attach({ tabId }, CDP_VERSION, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}

function safeDetach(tabId) {
  return new Promise((resolve) => {
    chrome.debugger.detach({ tabId }, () => resolve());
  });
}

function sendCommand(tabId, method, params) {
  return new Promise((resolve, reject) => {
    chrome.debugger.sendCommand({ tabId }, method, params, (result) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(result);
    });
  });
}

// --- ISSO / Send admin ---

const ISSO_URL = 'https://isso-dev.mts.ru/auth/realms/mts/protocol/openid-connect/token';
const ISSO_CLIENT = 'cx-platform-dev-front';
const tokenCache = new Map();

async function getAdminBearerToken() {
  const { adminLogin, adminPassword } = await chrome.storage.local.get(['adminLogin', 'adminPassword']);
  const login = adminLogin?.trim();
  const password = adminPassword;
  if (!login || !password) {
    throw new Error('Укажите admin_login и admin_password в viewer (ISSO admin).');
  }

  const cacheKey = `${login}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { token: cached.token, login };
  }

  const response = await fetch(ISSO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: ISSO_CLIENT,
      username: login,
      password,
    }),
  });

  const text = await response.text();
  if (!response.ok) throw new Error(`ISSO ${response.status}: ${text.slice(0, 240)}`);

  const json = JSON.parse(text);
  if (!json.access_token) throw new Error('ISSO: access_token отсутствует');

  const token = `Bearer ${json.access_token}`;
  tokenCache.set(cacheKey, { token, expiresAt: Date.now() + 10 * 60 * 1000 });
  return { token, login };
}

async function sendGraphqlAsAdmin(url, payload) {
  if (!url || url === '—') throw new Error('Нет URL для отправки');
  if (!payload?.query) throw new Error('Нет GraphQL query');

  const startedAt = performance.now();
  const { token, login } = await getAdminBearerToken();
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: token,
      'x-login': login,
    },
    body: JSON.stringify(payload),
  });

  const bodyText = await response.text();
  let body = bodyText;
  try { body = JSON.stringify(JSON.parse(bodyText), null, 2); } catch { /* raw */ }

  return {
    ok: true,
    status: response.status,
    statusText: response.statusText,
    body,
    elapsedMs: Math.round(performance.now() - startedAt),
  };
}
