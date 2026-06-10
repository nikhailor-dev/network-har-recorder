// --- HAR / files ---

function parseHarText(text) {
  let har;
  try {
    har = JSON.parse(text);
  } catch {
    throw new Error('Failed to read HAR (invalid JSON)');
  }
  if (!har?.log?.entries || !Array.isArray(har.log.entries)) {
    throw new Error('File is not HAR 1.2 (missing log.entries)');
  }
  return har;
}

function parseHarFile(bytes, fileName = '') {
  const baseName = String(fileName || '').toLowerCase().split(/[/\\]/).pop();

  if (baseName.endsWith('.har')) {
    return { har: parseHarText(new TextDecoder().decode(bytes)), harFileName: fileName };
  }
  if (baseName.endsWith('.zip')) {
    const entry = readZipHarEntry(bytes);
    return { har: parseHarText(entry.text), harFileName: entry.fileName };
  }
  if (baseName.endsWith('.json')) {
    throw new Error('Plain .json cannot be opened. Use .har or .zip with HAR inside.');
  }
  throw new Error('Only .har or .zip with HAR inside is supported');
}

function harFileNameFromSource(sourceName) {
  const base = (sourceName || 'network').replace(/\.(zip|har)$/i, '');
  return `${base}.har`;
}

function getRawRequestBody(entry) {
  const postData = entry.request?.postData;
  if (!postData) return null;
  if (postData.text?.trim()) return String(postData.text);
  const param = postData.params?.find((p) => p?.value);
  return param ? String(param.value) : null;
}

// --- table ---

function formatBytes(size) {
  if (size == null || Number.isNaN(size)) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMs(ms) {
  if (ms == null || Number.isNaN(ms)) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

function entryHost(url) {
  try { return new URL(url).host; } catch { return url; }
}

function entryPath(url) {
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch { return url; }
}

function parseGraphqlPayload(entry) {
  const text = getRawRequestBody(entry);
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function isGraphqlEntry(entry) {
  if (/graphql/i.test(entry.request?.url || '')) return true;
  return typeof parseGraphqlPayload(entry)?.query === 'string';
}

function graphqlOperationLabel(entry) {
  const payload = parseGraphqlPayload(entry);
  if (!payload?.query) return null;
  if (payload.operationName) return payload.operationName;
  const m = payload.query.match(/\b(query|mutation|subscription)\s+([A-Za-z_][A-Za-z0-9_]*)/);
  return m ? m[2] : null;
}

function entryTablePath(entry) {
  return graphqlOperationLabel(entry) || entryPath(entry.request?.url || '');
}

function entryTablePathTitle(entry) {
  const path = entryPath(entry.request?.url || '');
  const op = graphqlOperationLabel(entry);
  return op ? `${op}\n${path}` : path;
}

// --- Postman / GraphQL ---

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatGraphqlQuery(query) {
  const q = String(query || '').trim();
  if (!q || /\n/.test(q)) return q;

  let indent = 0;
  const parts = q.replace(/\s+/g, ' ').split(/(\{|\}|\(|\)|,|:)/);
  const lines = [];
  let line = '';

  const flush = () => {
    const trimmed = line.trim();
    if (trimmed) lines.push('  '.repeat(Math.max(0, indent)) + trimmed);
    line = '';
  };

  for (const part of parts) {
    if (!part) continue;
    if (part === '{') { line += part; flush(); indent++; continue; }
    if (part === '}') { flush(); indent = Math.max(0, indent - 1); line = part; flush(); continue; }
    if (part === ',') { line += part; flush(); continue; }
    line += part;
  }
  flush();
  return lines.join('\n');
}

function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPostmanUrl(entry, config = {}) {
  const sourceUrl = entry?.request?.url || '';
  if (!sourceUrl) return { url: '', sourceUrl: '' };

  let parsed;
  try { parsed = new URL(sourceUrl); } catch { return { url: sourceUrl, sourceUrl }; }

  parsed.search = '';
  parsed.hash = '';

  const workspaceSuffix = (config.workspaceSuffix || '').trim().replace(/^\.|\.$/g, '');
  const apiGatewayPrefix = config.apiGatewayPrefix ?? '/api-gw';
  const apiHostTemplate = (config.apiHostTemplate || '').trim();

  if (workspaceSuffix) {
    const suffixPattern = escapeRegex(workspaceSuffix);
    const stand = parsed.host.match(new RegExp(`^([a-z0-9-]+)\\.(?:api\\.)?${suffixPattern}$`, 'i'));
    if (stand) {
      let path = parsed.pathname;
      if (apiGatewayPrefix && path.startsWith(apiGatewayPrefix)) {
        path = path.slice(apiGatewayPrefix.length) || '/';
      }
      const m = path.match(/(\/[a-z0-9-]+\/graphql)\/?$/i);
      path = m ? m[1] : path.replace(/\/$/, '') || '/graphql';
      const template = apiHostTemplate || `{stand}.api.${workspaceSuffix}`;
      const apiHost = template.replace(/\{stand\}/gi, stand[1].toLowerCase());
      return { url: `https://${apiHost}${path}`, sourceUrl };
    }
  }

  if (apiGatewayPrefix && parsed.pathname.startsWith(apiGatewayPrefix)) {
    parsed.pathname = parsed.pathname.slice(apiGatewayPrefix.length) || '/';
  }
  return { url: parsed.toString(), sourceUrl };
}

function formatPostmanParts(entry, config = {}) {
  const { url, sourceUrl } = buildPostmanUrl(entry, config);
  const method = (entry?.request?.method || 'GET').toUpperCase();
  const text = getRawRequestBody(entry);
  const empty = {
    method,
    postmanUrl: url,
    sourceUrl,
    isGraphql: isGraphqlEntry(entry),
    queryDisplay: null,
    variablesDisplay: null,
    queryCopy: '',
    variablesCopy: '',
  };

  if (!text) return empty;

  try {
    const json = JSON.parse(text);
    if (typeof json.query === 'string') {
      const vars = json.variables !== undefined ? JSON.stringify(json.variables, null, 2) : '{}';
      return {
        ...empty,
        isGraphql: true,
        queryDisplay: formatGraphqlQuery(json.query),
        queryCopy: json.query,
        variablesDisplay: vars,
        variablesCopy: vars,
      };
    }
    return { ...empty, queryDisplay: JSON.stringify(json, null, 2), queryCopy: text };
  } catch {
    return { ...empty, queryDisplay: text, queryCopy: text };
  }
}

function resolveGraphqlSendPayload(entry, postman) {
  const text = getRawRequestBody(entry);
  if (text) {
    try {
      const json = JSON.parse(text);
      if (typeof json.query === 'string') {
        const payload = { query: json.query };
        if (json.variables !== undefined) payload.variables = json.variables;
        if (json.operationName) payload.operationName = json.operationName;
        return payload;
      }
    } catch { /* fall through */ }
  }
  if (!postman?.queryCopy) return null;
  const payload = { query: postman.queryCopy };
  if (postman.variablesCopy && postman.variablesCopy !== '{}') {
    try { payload.variables = JSON.parse(postman.variablesCopy); } catch { /* ignore */ }
  }
  return payload;
}

function formatResponseBody(entry) {
  const text = entry.response?.content?.text;
  if (text == null) return null;
  if (entry.response?.content?.encoding === 'base64') return `[base64, ${text.length} chars]`;
  try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
}

function renderHeadersPanel(entry) {
  const seen = new Map();
  for (const h of entry.request?.headers || []) {
    const key = String(h.name || '').toLowerCase();
    if (key && !seen.has(key)) seen.set(key, h);
  }
  const text = [...seen.values()].map((h) => `${h.name}: ${h.value}`).join('\n');
  return text ? `<pre>${escapeHtml(text)}</pre>` : '<pre>—</pre>';
}
