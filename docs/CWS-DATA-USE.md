# Chrome Web Store — Data use & privacy checklist

Use when filling the **Privacy** tab in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

## Privacy policy URL

**Requirement:** publicly accessible HTTPS URL (no login).

1. Repo: `https://github.com/nikhailor-dev/network-har-recorder`
2. GitHub → **Settings → Pages** → Source: branch `main` (or `master`), folder **`/docs`**.
3. Privacy policy URL for Chrome Web Store:

   **`https://nikhailor-dev.github.io/network-har-recorder/privacy.html`**

4. Paste that URL into **Privacy policy** in the CWS dashboard.

Contact: **nikhailor@gmail.com**

---

## Single purpose description

Record and inspect browser tab network traffic as HAR files; optionally replay GraphQL requests using user-configured OAuth credentials.

---

## Data use disclosures (typical answers)

| Question | Answer |
|----------|--------|
| Collects personally identifiable information? | **Yes** — user optionally enters login/password in extension settings |
| Collects authentication information? | **Yes** — OAuth credentials stored locally; sent to user-configured Token URL on Send |
| Collects website content / network activity? | **Yes** — when user starts recording (HAR capture) |
| Collects health / financial / location data? | **No** |
| Data sold to third parties? | **No** |
| Data used for unrelated purposes (ads, credit)? | **No** |
| Data encrypted in transit? | **Yes**, when user-configured endpoints use HTTPS |
| User can request deletion? | **Yes** — clear extension storage or uninstall; HAR files are local files user deletes manually |

---

## Permission justifications (copy to dashboard)

**debugger**  
Used only while the user clicks Start recording. Attaches Chrome DevTools Protocol to the active tab to capture Network events and build a HAR file. Detached on Stop.

**downloads**  
Saves the generated HAR ZIP to the user’s device when recording stops.

**tabs**  
Reads the active tab ID when the user starts recording from the popup.

**storage**  
Stores Send settings (Token URL, Client ID, login) locally. Password is stored in session storage by default, or in local storage if the user enables “Save password”.

**host_permissions (`<all_urls>`)**  
Required for Send: OAuth token request goes to the Token URL configured by the user; GraphQL replay goes to URLs from HAR entries. No traffic is sent to the extension developer.

---

## Notes to Reviewer (suggested paragraph)

Network HAR Recorder is a developer tool. Recording uses the `debugger` permission only during explicit Start/Stop on the active tab; Chrome shows a banner that debugging has started (text varies by browser language). All HAR data stays local unless the user saves a file. Send transmits credentials only to endpoints the user configured in Options, not to us. No analytics or remote code. See privacy policy URL above.
