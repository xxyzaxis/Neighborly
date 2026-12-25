# Desktop

People download one small program. It downloads the full app, checks it, starts it, and keeps it updated. The code is in `native/desktop`.

| Folder | What it is |
|---|---|
| `launcher/updater-core` | Rust, no window: manifest, signature, download, extraction, versions, rollback, single instance. Tested on its own |
| `launcher/shell` | Tauri 2 window and system integration |
| `launcher/ui` | The window's page: HTML, CSS, TypeScript, no framework |
| `app` | The full app: Electron, showing the web app at one fixed address |
| `release` | Packaging, signing, tests, and the end-to-end harness |

## Why these tools

- **Launcher: Tauri.** It uses the web view the system already has, so the program is a few megabytes.
- **App: Electron.** The app needs the same map, notifications, tray, and Slovak spell checker on every system. On Linux the system web view differs between distributions and lacks parts of these. The price is about 100 MB, which the launcher downloads once and in the background after that.

## How an update works

1. The launcher fetches one file, `channels/stable.signed`. The first line is an Ed25519 signature; the rest is the exact signed text. One file means the two can never be out of step.
2. It refuses the file if the signature, product, or channel is wrong, if it has expired, or if it is older than one already seen.
3. It picks the newest release this computer may have, downloads it, and continues after interruptions, even in a later session.
4. It checks size and SHA-256, extracts into a new folder, and switches by replacing `state.json` in one step. The previous version stays.
5. The new version must report a healthy start within 60 seconds. If it crashes or hangs, the launcher returns to the previous version and never offers the bad one again.

If a version is installed, it starts at once and updates arrive in the background for the next start. The exception is a version below `Minimum`: that one updates first, but still starts if there is no connection.

The launcher updates itself through the same manifest. It runs the new program with `--self-check` before replacing the old one.

### Agreement between launcher and app

| Argument to the app | Meaning |
|---|---|
| `--health-marker=<file>` `--health-token=<text>` | Write `{"Token","State":"Ready","Version"}` there once a real page has loaded |
| `--updated-from=<version>` | First start after an update |
| `--update-ready=<version>` | An update is installed; the app adds "Restart to update" to its menus |
| `--quit-for-update`, `--quit` | Close. Exit code 75 asks the launcher to start the app again |
| `--launcher=<file>` `--launcher-pid=<number>` | How to reach the launcher |
| `--hidden` | Started at sign-in: stay in the tray |

## Signal from the web app

The desktop app exposes `window.NeighborlyDesktop` to the web app's own address only:

- `SetUnread(Count)` sets the badge and tray. A title starting with `(3)` works too.
- `Notify({ Title, Body, Path })` shows a system notification that opens `Path`.

The web app does not call these yet, and browser push does not work inside Electron. Until `src/ui/shell/unread.tsx` calls `window.NeighborlyDesktop?.SetUnread(Notifications + Messages)` when its counts change, desktop shows no badge or notifications. The window keeps polling while hidden, so nothing else is needed.

## Commands

Run in `native/desktop` after `npm ci`. Linux also needs `libwebkit2gtk-4.1-dev librsvg2-dev xvfb`.

| Command | What it does |
|---|---|
| `npm test` | Rust and release tests |
| `npm run harness` | Real launcher against a local server: updates, interruptions, corruption, wrong key, replay, crash. First run `npm run ui`, then in `launcher` run `cargo build -p neighborly-launcher` and `cargo build -p updater-core --example stub_app` |
| `npm run app:dev` | The app against `http://localhost:3000` |
| `npm run app:package` | Full app for this system, in `dist/app`. Needs `NEIGHBORLY_ORIGIN` |
| `npm run launcher:build` | Release launcher. Needs `NEIGHBORLY_UPDATE_URL` and `NEIGHBORLY_UPDATE_KEYS` |
| `npm run release` | Lists `keygen`, `pack`, `publish`, `rollout`, `resign`, `verify` |

Release launchers accept only https and take no settings from the environment. Debug builds also accept `http://localhost` and read `NEIGHBORLY_ROOT`, `NEIGHBORLY_UPDATE_URL`, `NEIGHBORLY_UPDATE_KEYS`, and `NEIGHBORLY_PREVIEW`.

## First release

1. `npm run release -- keygen --out ~/neighborly-signing.key`. Keep an offline copy. Whoever has this key can install software on every computer with Neighborly; if it is lost, installed launchers can never update again.
2. Better, create two keys and put both public keys in `NEIGHBORLY_UPDATE_KEYS`, separated by a comma. The second stays offline as a spare.
3. Choose a static https host and set the variables and secrets below in the GitHub environment `desktop-release`. Require approval on it.
4. Push a tag such as `desktop-v1.0.0`, or start the workflow by hand.
5. Download the `site` artifact and upload it: `files/` and `download/` first, `channels/` last.

```
channels/stable.signed      Cache-Control: no-cache
files/app/<version>/        Cache-Control: immutable
files/launcher/<version>/   Cache-Control: immutable
download/                   Neighborly.exe, Neighborly.dmg, neighborly.deb, neighborly.rpm
```

The host should support `Range` requests. Without them downloads work but restart after an interruption.

### Afterwards

- **Widen:** `npm run release -- rollout --rollout 50 --site <folder>`, then upload `channels/`.
- **Stop a bad version:** set its rollout to 0. People who have it keep it; publish a higher version to fix them. Versions never go backwards.
- **Expiry:** the manifest is valid for 90 days. Sign it again before then with `resign`. After it expires, installed apps still start but do not update, and new installs fail.

## Accounts, variables, and secrets

| Need | Where | Values |
|---|---|---|
| Update signing key | secret | `NEIGHBORLY_SIGNING_KEY` |
| Addresses and public keys | variables | `NEIGHBORLY_ORIGIN`, `NEIGHBORLY_UPDATE_URL`, `NEIGHBORLY_UPDATE_KEYS` |
| Apple Developer Program: "Developer ID Application" certificate and an App Store Connect API key | secrets | `APPLE_CERTIFICATE` (base64 .p12), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_API_KEY`, `APPLE_API_ISSUER`, `APPLE_API_KEY_CONTENT` |
| Microsoft Azure signing account for Windows | secrets and variables | `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`; variables `AZURE_SIGNING_ENDPOINT`, `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE` |

Without the Apple and Azure secrets the workflow still builds, but macOS blocks the download and Windows warns about an unknown publisher.

## Linux

Ubuntu 23.10 and later block the Chromium sandbox for programs in a home folder. The `.deb` installs an AppArmor profile that allows it for Neighborly only. The launcher explains this if the profile is missing. Never work around it with `--no-sandbox`.

## Known limits

- Signing in with Google or Apple opens the browser and does not sign in the desktop app. It needs a one-time handover link from the web app, such as `neighborly://`.
- Payment pages open in the browser by design.
- Location on Windows and Linux needs a Google location key in Electron; without it, people place themselves on the map by hand.
- The launcher follows proxy settings from environment variables, not from Windows or macOS system settings.
