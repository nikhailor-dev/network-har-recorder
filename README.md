# Network HAR Recorder

Chrome extension (MV3): record tab network traffic → HAR in ZIP, viewer, Send (OAuth from settings).

**GitHub:** https://github.com/nikhailor-dev/network-har-recorder
## Installation (users)

Chrome Web Store → find **Network HAR Recorder** → **Install**.

In-extension help: popup → **Info** (`guide.txt`).

## Development and build

```bat
build.bat
```

Before first build (or after icon changes): `powershell -File scripts/generate-icons.ps1`

Artifact: `dist/network-har-recorder-v<version>.zip` (extension files only, no README).

Load unpacked from repo root → `chrome://extensions` → **Reload** after changes.

## Privacy policy (Chrome Web Store)

Contact: **nikhailor@gmail.com**  
URL: **`https://nikhailor-dev.github.io/network-har-recorder/privacy.html`**  
Data use / justifications: `docs/CWS-DATA-USE.md`

## Repository contents

`manifest.json`, `background.js`, `viewer.js`, `popup.*`, `options.*`, `har-utils.js`, `zip.js`, `open.*`, `info.*`, `guide.txt`, build scripts.
