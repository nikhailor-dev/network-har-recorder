# Privacy Policy — Network HAR Recorder

**Last updated:** 10 June 2026

Public HTML for Chrome Web Store: host [`docs/privacy.html`](privacy.html) at an HTTPS URL.

---

## Summary

The extension does not send data to the developer. HAR and settings stay local. **Send** sends login/password to your Token URL and GraphQL to the HAR URL — only when you click Send.

---

## 1. Data stored locally

In Chrome `storage.local`: Token URL, Client ID, login, optional URL rewrite fields.

Password: `storage.session` by default; `storage.local` only if “Save password” is enabled.

## 2. Data processed locally

- Network traffic while recording (HAR)
- HAR/ZIP files you open or download

HAR may contain cookies, tokens, and personal data from the recorded tab.

## 3. Data transmitted (Send only)

- Login/password → **your** Token URL (OAuth)
- GraphQL body → URL from HAR (with Bearer token + custom headers)

Not sent to the extension developer.

## 4. What we do not do

No analytics, ads, sale of data, or developer-operated collection servers.

## 5. Deletion

Clear extension storage or uninstall. HAR files on disk are your responsibility.

## 6. Contact

**nikhailor@gmail.com**

---

See [privacy.html](privacy.html) for the full policy text.
