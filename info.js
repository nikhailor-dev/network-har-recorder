document.getElementById('version').textContent = `v${chrome.runtime.getManifest().version}`;

fetch(chrome.runtime.getURL('guide.txt'))
  .then((r) => (r.ok ? r.text() : Promise.reject(new Error('Инструкция не найдена'))))
  .then((text) => {
    document.getElementById('guide').textContent = text.trim();
  })
  .catch((e) => {
    const guideEl = document.getElementById('guide');
    guideEl.className = 'error';
    guideEl.textContent = e.message;
  });
