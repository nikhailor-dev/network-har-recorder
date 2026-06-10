const pickBtn = document.getElementById('pickBtn');
const fileInput = document.getElementById('fileInput');
const errorEl = document.getElementById('error');
const okEl = document.getElementById('ok');

pickBtn.addEventListener('click', () => {
  errorEl.textContent = '';
  okEl.textContent = '';
  fileInput.value = '';
  fileInput.click();
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) {
    return;
  }

  errorEl.textContent = '';
  okEl.textContent = '';
  pickBtn.disabled = true;

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { har, harFileName } = parseHarFile(bytes, file.name);
    const result = await chrome.runtime.sendMessage({
      action: 'openHar',
      har,
      harFileName: harFileNameFromSource(harFileName || file.name),
    });
    if (!result?.ok) {
      throw new Error(result.error || 'Не удалось открыть HAR');
    }
    okEl.textContent = 'Viewer открыт в новой вкладке.';
    setTimeout(() => window.close(), 600);
  } catch (e) {
    errorEl.textContent = e.message || String(e);
  } finally {
    pickBtn.disabled = false;
    fileInput.value = '';
  }
});
