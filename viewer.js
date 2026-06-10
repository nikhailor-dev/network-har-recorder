const params = new URLSearchParams(location.search);
const viewId = params.get('id');

let harData = null;
let harFileName = 'network.har';
let selectedIndex = -1;
let filteredEntries = [];
let layoutReady = false;
let adminConfigured = false;
let sendInFlight = false;

const metaEl = document.getElementById('meta');
const contentEl = document.getElementById('content');
const filterEl = document.getElementById('filter');
const graphqlOnlyEl = document.getElementById('graphqlOnly');

const DEFAULT_COL_WIDTHS = [56, 52, 180, 320, 120, 56, 56];

function statusClass(status) {
  if (status >= 500) return 'status-5xx';
  if (status >= 400) return 'status-4xx';
  if (status >= 300) return 'status-3xx';
  if (status >= 200) return 'status-2xx';
  return '';
}

function entrySize(entry) {
  return entry.response?.content?.size ?? entry.response?.bodySize ?? null;
}

function entryMime(entry) {
  return entry.response?.content?.mimeType || '—';
}

function matchesFilters(entry) {
  if (graphqlOnlyEl.checked && !isGraphqlEntry(entry)) {
    return false;
  }
  const query = filterEl.value.trim().toLowerCase();
  if (!query) {
    return true;
  }
  const hay = [
    entry.request?.method,
    entry.request?.url,
    entry.response?.status,
    entryMime(entry),
    entry.request?.postData?.text,
  ].join(' ').toLowerCase();
  return hay.includes(query);
}

function renderSelection(index) {
  const requestEl = document.getElementById('requestBody');
  const variablesEl = document.getElementById('variablesBody');
  const responseEl = document.getElementById('responseBody');
  const headersEl = document.getElementById('headersBody');
  const variablesPane = document.getElementById('variablesPane');
  const postmanMethodEl = document.getElementById('postmanMethod');
  const postmanUrlEl = document.getElementById('postmanUrl');
  const copyRequestBtn = document.getElementById('copyRequestBtn');
  const copyVariablesBtn = document.getElementById('copyVariablesBtn');
  const copyResponseBtn = document.getElementById('copyResponseBtn');
  const copyUrlBtn = document.getElementById('copyUrlBtn');
  const sendAdminBtn = document.getElementById('sendAdminBtn');
  const responseStatusEl = document.getElementById('responseStatus');

  if (index < 0 || !harData?.log?.entries[index]) {
    requestEl.textContent = '—';
    variablesEl.textContent = '—';
    responseEl.textContent = '—';
    requestEl.dataset.fullText = '';
    variablesEl.dataset.fullText = '';
    responseEl.dataset.fullText = '';
    headersEl.innerHTML = '<pre>—</pre>';
    if (postmanMethodEl) postmanMethodEl.textContent = 'POST';
    if (postmanUrlEl) {
      postmanUrlEl.value = '—';
      postmanUrlEl.title = '';
      postmanUrlEl.dataset.fullText = '';
    }
    if (variablesPane) variablesPane.hidden = false;
    if (copyRequestBtn) copyRequestBtn.disabled = true;
    if (copyVariablesBtn) copyVariablesBtn.disabled = true;
    if (copyResponseBtn) copyResponseBtn.disabled = true;
    if (copyUrlBtn) copyUrlBtn.disabled = true;
    if (sendAdminBtn) sendAdminBtn.disabled = true;
    if (responseStatusEl) responseStatusEl.textContent = '';
    return;
  }

  const entry = harData.log.entries[index];
  const postman = formatPostmanParts(entry);
  const responseText = formatResponseBody(entry);

  requestEl.textContent = postman.queryDisplay ?? '—';
  variablesEl.textContent = postman.isGraphql ? (postman.variablesDisplay ?? '{}') : '—';
  responseEl.textContent = responseText ?? '—';
  requestEl.dataset.fullText = postman.queryDisplay ?? postman.queryCopy ?? '';
  variablesEl.dataset.fullText = postman.variablesDisplay ?? postman.variablesCopy ?? '';
  responseEl.dataset.fullText = entry.response?.content?.text ?? responseText ?? '';
  headersEl.innerHTML = renderHeadersPanel(entry);

  if (postmanMethodEl) {
    postmanMethodEl.textContent = postman.method || 'POST';
  }
  if (postmanUrlEl) {
    postmanUrlEl.value = postman.postmanUrl || '—';
    postmanUrlEl.dataset.fullText = postman.postmanUrl || '';
    postmanUrlEl.title = postman.sourceUrl && postman.sourceUrl !== postman.postmanUrl
      ? `HAR: ${postman.sourceUrl}`
      : '';
  }

  if (variablesPane) {
    variablesPane.hidden = !postman.isGraphql;
    if (!postman.isGraphql) {
      document.getElementById('requestPane').style.flex = '1 1 100%';
    } else {
      document.getElementById('requestPane').style.flex = '0 0 80%';
    }
  }

  if (copyRequestBtn) {
    copyRequestBtn.disabled = !(postman.queryDisplay ?? postman.queryCopy);
  }
  if (copyVariablesBtn) {
    copyVariablesBtn.disabled = !postman.isGraphql || !(postman.variablesDisplay ?? postman.variablesCopy);
  }
  if (copyResponseBtn) {
    copyResponseBtn.disabled = !(entry.response?.content?.text ?? responseText);
  }
  if (copyUrlBtn) {
    copyUrlBtn.disabled = !postman.postmanUrl;
  }
  if (responseStatusEl) {
    responseStatusEl.textContent = '';
    responseStatusEl.className = 'response-status';
  }
  updateSendAdminButton(entry, postman);
}

function sendAdminDisabledReason(entry, postman, payload) {
  if (!postman?.postmanUrl) {
    return 'Нет URL';
  }
  if (!payload?.query) {
    if (isGraphqlEntry(entry)) {
      return 'Нет query в HAR — перезапишите лог (тело POST не сохранилось)';
    }
    return 'Не GraphQL запрос';
  }
  return '';
}

function updateSendAdminButton(entry, postman) {
  const sendAdminBtn = document.getElementById('sendAdminBtn');
  if (!sendAdminBtn) {
    return;
  }
  const payload = resolveGraphqlSendPayload(entry, postman);
  const canSend = Boolean(postman.postmanUrl && payload?.query && !sendInFlight);
  sendAdminBtn.disabled = !canSend;
  if (canSend) {
    sendAdminBtn.title = adminConfigured
      ? 'POST через ISSO (admin_login) + x-login, как GraphQLRequest в автотестах'
      : 'Заполните admin_login / admin_password выше и нажмите Сохранить';
  } else {
    sendAdminBtn.title = sendAdminDisabledReason(entry, postman, payload) || 'Send недоступен';
  }
}

function setResponseStatus(status, statusText, elapsedMs) {
  const responseStatusEl = document.getElementById('responseStatus');
  if (!responseStatusEl) {
    return;
  }
  if (status == null) {
    responseStatusEl.textContent = statusText || '';
    responseStatusEl.className = 'response-status';
    return;
  }
  let text = `${status} ${statusText || ''}`.trim();
  if (elapsedMs != null && !Number.isNaN(elapsedMs)) {
    text += ` · ${formatMs(elapsedMs)}`;
  }
  responseStatusEl.textContent = text;
  responseStatusEl.className = `response-status ${statusClass(status)}`;
}

function clearResponseForSend() {
  const responseEl = document.getElementById('responseBody');
  const copyResponseBtn = document.getElementById('copyResponseBtn');
  if (responseEl) {
    responseEl.textContent = '';
    responseEl.dataset.fullText = '';
  }
  setResponseStatus(null, 'Sending…');
  if (copyResponseBtn) {
    copyResponseBtn.disabled = true;
  }
}

function showLiveResponse(bodyText, status, statusText, elapsedMs) {
  const responseEl = document.getElementById('responseBody');
  const copyResponseBtn = document.getElementById('copyResponseBtn');
  if (!responseEl) {
    return;
  }
  responseEl.textContent = bodyText ?? '—';
  responseEl.dataset.fullText = bodyText ?? '';
  setResponseStatus(status, statusText, elapsedMs);
  if (copyResponseBtn) {
    copyResponseBtn.disabled = !bodyText;
  }
}

async function readAdminConfigured() {
  const loginEl = document.getElementById('adminLogin');
  const passwordEl = document.getElementById('adminPassword');
  const login = loginEl?.value?.trim() || '';
  const password = passwordEl?.value || '';
  if (login && password) {
    return true;
  }
  const data = await chrome.storage.local.get(['adminLogin', 'adminPassword']);
  return Boolean(data.adminLogin?.trim() && data.adminPassword);
}

async function loadAdminFields() {
  const data = await chrome.storage.local.get(['adminLogin', 'adminPassword', 'adminPanelCollapsed']);
  const loginEl = document.getElementById('adminLogin');
  const passwordEl = document.getElementById('adminPassword');
  if (loginEl && data.adminLogin) {
    loginEl.value = data.adminLogin;
  }
  if (passwordEl && data.adminPassword) {
    passwordEl.value = data.adminPassword;
  }
  adminConfigured = await readAdminConfigured();
  const collapsed = data.adminPanelCollapsed !== false;
  setAdminPanelCollapsed(collapsed, false);
  updateAdminCollapsedHint();
}

function updateAdminCollapsedHint() {
  const hintEl = document.getElementById('adminCollapsedHint');
  if (!hintEl) {
    return;
  }
  if (!adminConfigured) {
    hintEl.textContent = 'не задано';
    return;
  }
  const login = document.getElementById('adminLogin')?.value?.trim() || '';
  if (login) {
    hintEl.textContent = `${login.slice(0, 2)}*** · сохранено`;
  } else {
    hintEl.textContent = 'сохранено';
  }
}

async function setAdminPanelCollapsed(collapsed, persist = true) {
  const panel = document.getElementById('adminPanel');
  const toggleBtn = document.getElementById('adminToggleBtn');
  const iconEl = document.getElementById('adminToggleIcon');
  if (!panel) {
    return;
  }
  panel.classList.toggle('collapsed', collapsed);
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }
  if (iconEl) {
    iconEl.textContent = collapsed ? '▶' : '▼';
  }
  if (persist) {
    await chrome.storage.local.set({ adminPanelCollapsed: collapsed });
  }
}

async function toggleAdminPanel() {
  const panel = document.getElementById('adminPanel');
  const collapsed = panel?.classList.contains('collapsed');
  await setAdminPanelCollapsed(!collapsed);
}

async function saveAdminFields(showStatus = true) {
  const loginEl = document.getElementById('adminLogin');
  const passwordEl = document.getElementById('adminPassword');
  const statusEl = document.getElementById('adminSaveStatus');
  let login = loginEl?.value?.trim() || '';
  let password = passwordEl?.value || '';

  if (!login || !password) {
    const stored = await chrome.storage.local.get(['adminLogin', 'adminPassword']);
    login = login || stored.adminLogin?.trim() || '';
    password = password || stored.adminPassword || '';
  }

  if (!login || !password) {
    if (showStatus && statusEl) {
      statusEl.textContent = 'Укажите логин и пароль';
      statusEl.className = 'error';
    }
    adminConfigured = false;
    return false;
  }

  await chrome.storage.local.set({ adminLogin: login, adminPassword: password });
  adminConfigured = true;
  updateAdminCollapsedHint();

  if (showStatus && statusEl) {
    statusEl.textContent = 'Сохранено';
    statusEl.className = '';
    setTimeout(() => {
      if (statusEl.textContent === 'Сохранено') {
        statusEl.textContent = '';
      }
    }, 2000);
    await setAdminPanelCollapsed(true);
  }

  if (harData?.log?.entries?.[selectedIndex]) {
    updateSendAdminButton(
      harData.log.entries[selectedIndex],
      formatPostmanParts(harData.log.entries[selectedIndex]),
    );
  }
  return true;
}

function initAdminFields() {
  document.getElementById('adminToggleBtn')?.addEventListener('click', toggleAdminPanel);
  document.getElementById('saveAdminBtn')?.addEventListener('click', () => saveAdminFields(true));
  for (const id of ['adminLogin', 'adminPassword']) {
    document.getElementById(id)?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') saveAdminFields(true);
    });
  }
}

function initSendAdminButton() {
  document.getElementById('sendAdminBtn')?.addEventListener('click', sendSelectedAsAdmin);
}

async function sendSelectedAsAdmin() {
  if (sendInFlight || selectedIndex < 0 || !harData?.log?.entries[selectedIndex]) {
    return;
  }

  const entry = harData.log.entries[selectedIndex];
  const postman = formatPostmanParts(entry);
  const payload = resolveGraphqlSendPayload(entry, postman);
  const url = postman.postmanUrl;

  if (!url || !payload?.query) {
    return;
  }

  const saved = await saveAdminFields(false);
  if (!saved) {
    await setAdminPanelCollapsed(false);
    const statusEl = document.getElementById('adminSaveStatus');
    if (statusEl) {
      statusEl.textContent = 'Сначала admin_login и admin_password';
      statusEl.className = 'error';
    }
    document.getElementById('adminLogin')?.focus();
    return;
  }

  const sendAdminBtn = document.getElementById('sendAdminBtn');
  const label = sendAdminBtn?.dataset.label || 'Send admin';
  sendInFlight = true;
  clearResponseForSend();
  if (sendAdminBtn) {
    sendAdminBtn.disabled = true;
    sendAdminBtn.textContent = 'Sending…';
  }

  try {
    const result = await chrome.runtime.sendMessage({
      action: 'sendGraphqlAdmin',
      url,
      payload,
    });

    if (!result?.ok) {
      showLiveResponse(result?.error || 'Send failed', null, '');
      return;
    }

    showLiveResponse(result.body, result.status, result.statusText, result.elapsedMs);
  } catch (error) {
    showLiveResponse(String(error.message || error), null, 'Error');
  } finally {
    sendInFlight = false;
    if (sendAdminBtn) {
      sendAdminBtn.textContent = label;
    }
    updateSendAdminButton(entry, postman);
  }
}

async function copyText(text, button, options = {}) {
  if (!text) {
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
  }

  if (!button) {
    return;
  }
  const label = button.dataset.label || button.textContent;
  button.textContent = 'Copied';
  button.disabled = true;
  setTimeout(() => {
    button.textContent = label;
    if (typeof options.keepDisabled === 'function') {
      button.disabled = options.keepDisabled();
    } else {
      button.disabled = !text;
    }
  }, 1200);
}

function getPostmanUrlText() {
  const urlEl = document.getElementById('postmanUrl');
  if (!urlEl) {
    return '';
  }
  const value = (urlEl.value || '').trim();
  if (value && value !== '—') {
    return value;
  }
  return urlEl.dataset.fullText || '';
}

function initCopyButtons() {
  const urlEl = document.getElementById('postmanUrl');
  urlEl?.addEventListener('click', () => urlEl.select());
  urlEl?.addEventListener('focus', () => urlEl.select());

  document.getElementById('copyUrlBtn')?.addEventListener('click', (event) => {
    copyText(getPostmanUrlText(), event.currentTarget, {
      keepDisabled: () => !getPostmanUrlText(),
    });
  });
  document.getElementById('copyRequestBtn')?.addEventListener('click', (event) => {
    copyText(document.getElementById('requestBody')?.dataset.fullText || '', event.currentTarget);
  });
  document.getElementById('copyVariablesBtn')?.addEventListener('click', (event) => {
    copyText(document.getElementById('variablesBody')?.dataset.fullText || '', event.currentTarget);
  });
  document.getElementById('copyResponseBtn')?.addEventListener('click', (event) => {
    copyText(document.getElementById('responseBody')?.dataset.fullText || '', event.currentTarget);
  });
}

function colgroupHtml() {
  return DEFAULT_COL_WIDTHS
    .map((w) => `<col style="width:${w}px">`)
    .join('');
}

function renderLayout() {
  contentEl.className = 'page';
  contentEl.innerHTML = `
    <div class="middle-pane" id="middlePane">
      <div class="table-pane" id="tablePane">
        <table id="requestsTable">
          <colgroup>${colgroupHtml()}</colgroup>
          <thead>
            <tr>
              <th><span class="th-label">Method</span><div class="col-resizer" data-col="0"></div></th>
              <th><span class="th-label">Status</span><div class="col-resizer" data-col="1"></div></th>
              <th><span class="th-label">Host</span><div class="col-resizer" data-col="2"></div></th>
              <th><span class="th-label">Path</span><div class="col-resizer" data-col="3"></div></th>
              <th><span class="th-label">Type</span><div class="col-resizer" data-col="4"></div></th>
              <th><span class="th-label">Size</span><div class="col-resizer" data-col="5"></div></th>
              <th><span class="th-label">Time</span></th>
            </tr>
          </thead>
          <tbody id="rows"></tbody>
        </table>
      </div>
      <div class="splitter splitter-v" id="splitMiddle"></div>
      <div class="panel headers-sidebar" id="headersPane">
        <div class="panel-head"><h3>Headers</h3></div>
        <div class="panel-body" id="headersBody"><pre>—</pre></div>
      </div>
    </div>
    <div class="splitter splitter-h" id="splitBottom"></div>
    <div class="bottom-pane" id="bottomPane">
      <div id="requestColumn">
        <div class="panel postman-url-panel" id="postmanUrlPane">
          <div class="panel-head">
            <h3>URL</h3>
            <div class="panel-head-actions">
              <button id="sendAdminBtn" class="copy-btn send-btn" type="button" data-label="Send admin" title="POST через ISSO (admin_login)" disabled>Send admin</button>
              <button id="copyUrlBtn" class="copy-btn" type="button" data-label="Copy Postman" title="Postman request URL" disabled>Copy Postman</button>
            </div>
          </div>
          <div class="postman-url-bar">
            <span class="postman-method" id="postmanMethod">POST</span>
            <input id="postmanUrl" class="postman-url-input" type="text" readonly spellcheck="false" value="—" title="">
          </div>
        </div>
        <div id="postmanBody" class="postman-body">
        <div class="panel" id="requestPane">
          <div class="panel-head">
            <h3>Request</h3>
            <button id="copyRequestBtn" class="copy-btn" type="button" data-label="Copy Postman" title="GraphQL query for Postman" disabled>Copy Postman</button>
          </div>
          <div class="panel-body"><pre id="requestBody">—</pre></div>
        </div>
        <div class="panel" id="variablesPane">
          <div class="panel-head">
            <h3>Variables</h3>
            <button id="copyVariablesBtn" class="copy-btn" type="button" data-label="Copy Postman" title="GraphQL variables JSON for Postman" disabled>Copy Postman</button>
          </div>
          <div class="panel-body"><pre id="variablesBody">—</pre></div>
        </div>
        </div>
      </div>
      <div class="splitter splitter-v" id="splitRequestResponse"></div>
      <div class="panel" id="responsePane">
        <div class="panel-head">
          <div class="panel-head-left">
            <h3>Response</h3>
            <span id="responseStatus" class="response-status"></span>
          </div>
          <div class="panel-head-actions">
            <button id="copyResponseBtn" class="copy-btn" type="button" data-label="Copy" title="Full response body" disabled>Copy</button>
          </div>
        </div>
        <div class="panel-body"><pre id="responseBody">—</pre></div>
      </div>
    </div>`;

  if (!layoutReady) {
    initColumnResizers();
    initPanelSplitters();
    initCopyButtons();
    initSendAdminButton();
    layoutReady = true;
  }
}

function initColumnResizers() {
  const table = document.getElementById('requestsTable');
  if (!table) {
    return;
  }

  table.querySelectorAll('.col-resizer').forEach((resizer) => {
    resizer.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();

      const colIndex = Number(resizer.dataset.col);
      const cols = table.querySelectorAll('colgroup col');
      const col = cols[colIndex];
      if (!col) {
        return;
      }

      const startX = event.clientX;
      const startWidth = col.getBoundingClientRect().width;

      document.body.classList.add('col-resizing');

      function onMove(moveEvent) {
        const width = Math.max(48, Math.round(startWidth + moveEvent.clientX - startX));
        col.style.width = `${width}px`;
      }

      function onUp() {
        document.body.classList.remove('col-resizing');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  });
}

function initPanelSplitters() {
  setupVerticalSplitter(
    document.getElementById('splitMiddle'),
    document.getElementById('tablePane'),
    document.getElementById('headersPane'),
    { minLeft: 160, minRight: 160 }
  );

  setupHorizontalSplitter(
    document.getElementById('splitBottom'),
    document.getElementById('middlePane'),
    document.getElementById('bottomPane'),
    { minTop: 120, minBottom: 120 }
  );

  setupVerticalSplitter(
    document.getElementById('splitRequestResponse'),
    document.getElementById('requestColumn'),
    document.getElementById('responsePane'),
    { minLeft: 120, minRight: 120, container: document.getElementById('bottomPane') }
  );
}

function setupVerticalSplitter(splitter, leftEl, rightEl, options = {}) {
  if (!splitter || !leftEl || !rightEl) {
    return;
  }

  const container = options.container || leftEl.parentElement;
  const minLeft = options.minLeft ?? 120;
  const minRight = options.minRight ?? 120;

  splitter.addEventListener('mousedown', (event) => {
    event.preventDefault();

    const startX = event.clientX;
    const containerRect = container.getBoundingClientRect();
    const startRightWidth = rightEl.getBoundingClientRect().width;

    document.body.classList.add('split-resizing');

    function onMove(moveEvent) {
      const delta = moveEvent.clientX - startX;
      let nextRight = startRightWidth - delta;
      const maxRight = containerRect.width - minLeft - splitter.offsetWidth;
      nextRight = Math.max(minRight, Math.min(maxRight, nextRight));
      rightEl.style.flex = `0 0 ${Math.round(nextRight)}px`;
      leftEl.style.flex = '1 1 auto';
    }

    function onUp() {
      document.body.classList.remove('split-resizing');
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

function setupHorizontalSplitter(splitter, topEl, bottomEl, options = {}) {
  if (!splitter || !topEl || !bottomEl) {
    return;
  }

  const container = topEl.parentElement;
  const minTop = options.minTop ?? 120;
  const minBottom = options.minBottom ?? 120;

  splitter.addEventListener('mousedown', (event) => {
    event.preventDefault();

    const startY = event.clientY;
    const containerRect = container.getBoundingClientRect();
    const startBottomHeight = bottomEl.getBoundingClientRect().height;

    document.body.classList.add('split-resizing', 'row');

    function onMove(moveEvent) {
      const delta = moveEvent.clientY - startY;
      let nextBottom = startBottomHeight - delta;
      const maxBottom = containerRect.height - minTop - splitter.offsetHeight;
      nextBottom = Math.max(minBottom, Math.min(maxBottom, nextBottom));
      bottomEl.style.flex = `0 0 ${Math.round(nextBottom)}px`;
      topEl.style.flex = '1 1 auto';
    }

    function onUp() {
      document.body.classList.remove('split-resizing', 'row');
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

function renderRows() {
  const rowsEl = document.getElementById('rows');
  if (!rowsEl) {
    return;
  }

  const entries = harData.log.entries;
  filteredEntries = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => matchesFilters(entry));

  if (filteredEntries.length === 0) {
    rowsEl.innerHTML = '<tr><td colspan="7" class="empty">No matching requests</td></tr>';
    renderSelection(-1);
    return;
  }

  if (selectedIndex < 0 || !entries[selectedIndex]) {
    selectedIndex = filteredEntries[0].index;
  } else if (!filteredEntries.some(({ index }) => index === selectedIndex)) {
    selectedIndex = filteredEntries[0].index;
  }

  rowsEl.innerHTML = filteredEntries.map(({ entry, index }) => {
    const status = entry.response?.status ?? '—';
    const cls = typeof status === 'number' ? statusClass(status) : '';
    const selected = index === selectedIndex ? 'selected' : '';
    return `
      <tr class="${selected}" data-index="${index}">
        <td>${escapeHtml(entry.request?.method || '—')}</td>
        <td class="${cls}">${status}</td>
        <td>${escapeHtml(entryHost(entry.request?.url || ''))}</td>
        <td class="col-path" title="${escapeHtml(entryTablePathTitle(entry))}">${escapeHtml(entryTablePath(entry))}</td>
        <td>${escapeHtml(entryMime(entry))}</td>
        <td>${formatBytes(entrySize(entry))}</td>
        <td>${formatMs(entry.time)}</td>
      </tr>`;
  }).join('');

  rowsEl.querySelectorAll('tr[data-index]').forEach((row) => {
    row.addEventListener('click', () => {
      selectedIndex = Number(row.dataset.index);
      renderRows();
    });
  });

  renderSelection(selectedIndex);
}

function renderTable() {
  if (!document.getElementById('rows')) {
    renderLayout();
  }
  renderRows();
}

async function loadHar() {
  if (!viewId) {
    contentEl.className = 'error';
    contentEl.textContent = 'No HAR data';
    return;
  }

  const response = await chrome.runtime.sendMessage({ action: 'getViewerHar', id: viewId });
  if (!response?.ok) {
    contentEl.className = 'error';
    contentEl.textContent = response?.error || 'Failed to load HAR';
    return;
  }

  harData = response.har;
  harFileName = response.harFileName || 'network.har';
  metaEl.textContent = `${harData.log.entries.length} requests · ${harFileName}`;
  selectedIndex = harData.log.entries.length > 0 ? 0 : -1;
  adminConfigured = await readAdminConfigured();
  renderTable();
}

filterEl.addEventListener('input', renderTable);
graphqlOnlyEl.addEventListener('change', renderTable);

initAdminFields();
loadAdminFields().then(() => loadHar());
