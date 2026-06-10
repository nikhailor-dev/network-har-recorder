const HEADER_SLOT_COUNT = 4;

const DEFAULT_CUSTOM_HEADERS = [
  { name: 'x-login', value: '{login}' },
  { name: '', value: '' },
  { name: '', value: '' },
  { name: '', value: '' },
];

const LOCAL_KEYS = [
  'tokenUrl',
  'clientId',
  'authLogin',
  'authPassword',
  'savePassword',
  'customHeaders',
  'workspaceSuffix',
  'apiHostTemplate',
  'apiGatewayPrefix',
];

document.getElementById('version').textContent = `v${chrome.runtime.getManifest().version}`;

function normalizeCustomHeaders(list) {
  const rows = Array.isArray(list) ? list.slice(0, HEADER_SLOT_COUNT) : [];
  while (rows.length < HEADER_SLOT_COUNT) {
    rows.push({ name: '', value: '' });
  }
  return rows.map((row) => ({
    name: String(row?.name || '').trim(),
    value: String(row?.value ?? ''),
  }));
}

function loadCustomHeaderFields(headers) {
  const rows = document.querySelectorAll('#customHeadersBody tr');
  const normalized = normalizeCustomHeaders(headers);
  rows.forEach((row, index) => {
    const nameEl = row.querySelector('.header-name');
    const valueEl = row.querySelector('.header-value');
    if (!nameEl || !valueEl) {
      return;
    }
    nameEl.value = normalized[index]?.name || '';
    valueEl.value = normalized[index]?.value || '';
  });
}

function readCustomHeaderFields() {
  const rows = document.querySelectorAll('#customHeadersBody tr');
  return normalizeCustomHeaders(
    [...rows].map((row) => ({
      name: row.querySelector('.header-name')?.value || '',
      value: row.querySelector('.header-value')?.value || '',
    })),
  );
}

async function loadFields() {
  const [local, session] = await Promise.all([
    chrome.storage.local.get(LOCAL_KEYS),
    chrome.storage.session.get(['authPassword']),
  ]);

  document.getElementById('tokenUrl').value = local.tokenUrl || '';
  document.getElementById('clientId').value = local.clientId || '';
  document.getElementById('authLogin').value = local.authLogin || '';
  document.getElementById('workspaceSuffix').value = local.workspaceSuffix || '';
  document.getElementById('apiHostTemplate').value = local.apiHostTemplate || '';
  document.getElementById('apiGatewayPrefix').value =
    local.apiGatewayPrefix !== undefined ? local.apiGatewayPrefix : '/api-gw';

  const headers = local.customHeaders?.length
    ? local.customHeaders
    : DEFAULT_CUSTOM_HEADERS;
  loadCustomHeaderFields(headers);

  const savePassword =
    local.savePassword === true ||
    (local.savePassword === undefined && Boolean(local.authPassword));
  document.getElementById('savePassword').checked = savePassword;

  let password = session.authPassword || '';
  if (!password && savePassword) {
    password = local.authPassword || '';
  }
  document.getElementById('authPassword').value = password;
}

function readFields() {
  return {
    tokenUrl: document.getElementById('tokenUrl').value.trim(),
    clientId: document.getElementById('clientId').value.trim(),
    authLogin: document.getElementById('authLogin').value.trim(),
    authPassword: document.getElementById('authPassword').value,
    savePassword: document.getElementById('savePassword').checked,
    customHeaders: readCustomHeaderFields(),
    workspaceSuffix: document.getElementById('workspaceSuffix').value.trim(),
    apiHostTemplate: document.getElementById('apiHostTemplate').value.trim(),
    apiGatewayPrefix: document.getElementById('apiGatewayPrefix').value.trim(),
  };
}

async function persistPassword(authPassword, savePassword) {
  if (savePassword) {
    await chrome.storage.local.set({ authPassword, savePassword: true });
    await chrome.storage.session.remove(['authPassword']);
    return;
  }

  await chrome.storage.local.set({ savePassword: false });
  await chrome.storage.local.remove(['authPassword']);
  if (authPassword) {
    await chrome.storage.session.set({ authPassword });
  } else {
    await chrome.storage.session.remove(['authPassword']);
  }
}

document.getElementById('saveBtn').addEventListener('click', async () => {
  const statusEl = document.getElementById('status');
  statusEl.textContent = '';
  statusEl.className = '';

  const values = readFields();
  const authPartial =
    values.tokenUrl || values.clientId || values.authLogin || values.authPassword;
  const authComplete =
    values.tokenUrl && values.clientId && values.authLogin && values.authPassword;

  if (authPartial && !authComplete) {
    statusEl.textContent = 'Fill in all auth fields or leave them all empty';
    statusEl.className = 'error';
    return;
  }

  const { authPassword, savePassword, ...localValues } = values;
  await chrome.storage.local.set(localValues);

  if (authComplete) {
    await persistPassword(authPassword, savePassword);
  } else if (!authPartial) {
    await chrome.storage.local.remove(['authPassword', 'savePassword']);
    await chrome.storage.session.remove(['authPassword']);
  }

  statusEl.textContent = 'Saved';
  setTimeout(() => {
    if (statusEl.textContent === 'Saved') {
      statusEl.textContent = '';
    }
  }, 2000);
});

loadFields();
