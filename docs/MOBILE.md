# Mobile apps

| Folder in `native/mobile` | What it is |
|---|---|
| `android/app` | The Android app. Flavor `play` for Google Play, `direct` for our own download |
| `android/launcher` | Downloader, launcher, and updater in one small APK, for people without Google Play |
| `android/update` | Plain Kotlin: manifest check, update decision, resumable download |
| `android/brand` | Colors, buttons, and the street drawing shared by both |
| `ios` | iPhone and iPad app, generated with XcodeGen |
| `scripts/sign-manifest.mjs` | Makes the signed manifest that the launcher reads |

The apps present the web app at one HTTPS origin. A new web release reaches everyone at once; an app release is needed only when native code changes.

## Decisions

**Android uses a hardened WebView, not a Trusted Web Activity.** We need our own offline screen, share target, theme-matched system bars, and the same page contract on Android and iOS, also on devices without Chrome. The cost is real: web push does not work in a WebView, so push needs Firebase, and Google blocks its sign-in page there. A Trusted Web Activity would give both for free. Reconsider it if push must come before native work.

**The launcher is not for Google Play.** Play does not accept an app that installs other packages. The `play` flavor has no install permission and no update code; CI fails if one appears.

**iPhone and iPad have no launcher.** Apple does not allow it. The App Store updates the app.

**The launcher and the app both have an icon.** Android gives an app without one a system icon that opens its settings. Opening the launcher checks for an update and goes straight to the app if there is none, or after 2.5 seconds.

## How direct updates stay safe

The manifest uses the desktop format: a first line `neighborly-signed-1 <base64 Ed25519 signature>`, then the JSON that was signed. The launcher:

1. checks the signature against the public keys built into it (more than one is allowed, for rotation);
2. refuses an expired manifest, one older than the last it accepted, and a lower `VersionCode`;
3. downloads over HTTPS, resumes after a break, and stops at the signed size;
4. checks size and SHA-256, then package name, version, and signing certificate, which must match its own;
5. hashes the bytes again while it writes them to the Android installer.

It leaves copies from Google Play or another signer alone. It checks every 12 hours and shows a quiet notification.

A manifest expires after 90 days. **Sign a new one before that**, even without a new version, or new installations stop.

## Build and test

```
cd native/mobile/android
./gradlew test lint assembleRelease

cd native/mobile/ios
xcodegen generate && open Neighborly.xcodeproj
```

Android needs JDK 21 and `ANDROID_HOME`. Tests write screens to `build/screenshots` in `app` and `launcher`. For a local site: `./gradlew installDirectDebug -PneighborlyOrigin=http://10.0.2.2:3000`; plain HTTP works only in debug builds. iOS always uses HTTPS; put `SITE_HOST = your.host` in `ios/Local.xcconfig`.

## Release

Push a tag `mobile-v1.2.3` or start the workflow by hand. Signed files appear as workflow artifacts; nothing is published automatically. Upload the two APKs and `stable.signed` to the folder of `NEIGHBORLY_ANDROID_UPDATE_URL`, **the manifest last**. Put the launcher APK on the website.

Settings in the GitHub environment `mobile-release`:

| Name | Kind | Purpose |
|---|---|---|
| `NEIGHBORLY_ORIGIN` | variable | For example `https://neighborly.sk` |
| `NEIGHBORLY_ANDROID_UPDATE_URL` | variable | Address of `stable.signed` |
| `NEIGHBORLY_UPDATE_KEYS` | variable | Ed25519 public keys, base64, separated by commas |
| `NEIGHBORLY_SIGNING_KEY` | secret | Ed25519 private key in base64, the same format as the desktop release tool makes |
| `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | secret | Keystore in base64 and its passwords |
| `APPLE_TEAM_ID` | variable | Apple team |
| `APPLE_API_KEY`, `APPLE_API_ISSUER`, `APPLE_API_KEY_CONTENT` | secret | App Store Connect API key with the Admin role; Xcode manages the certificate |

Keep offline copies of the keystore and the Ed25519 key. If the keystore is lost, direct users must uninstall and start again.

Accounts: Google Play Console, Apple Developer Program, and a domain. Google is also introducing developer verification for apps installed outside Play, country by country. Register the package names and certificate in the Android developer console and check the current dates before launch.

The identifiers `app.neighborly.android`, `app.neighborly.launcher`, and `app.neighborly.ios` cannot change after the first release.

## What the web app must provide

**User agent marker.** Each app adds one of these to the user agent:

```
NeighborlyApp/1.0.0 (ios; NoPurchases)
NeighborlyApp/1.0.0 (android; play; NoPurchases)
NeighborlyApp/1.0.0 (android; direct)
```

If `NoPurchases` is present, hide every price, plan, upgrade button, and link to checkout for digital subscriptions, and refuse to start checkout on the server. Both stores require their own billing for these unless a regional exception applies. Payments between neighbors for physical goods or services are not affected. Anyone can fake a user agent, so never use the marker for permissions.

**`/.well-known/assetlinks.json`**, served as JSON without a redirect. List the certificate of the direct build and, for Play, the one shown under Play App Signing:

```json
[{
	"relation": ["delegate_permission/common.handle_all_urls"],
	"target": {
		"namespace": "android_app",
		"package_name": "app.neighborly.android",
		"sha256_cert_fingerprints": ["DIRECT_CERTIFICATE", "PLAY_CERTIFICATE"]
	}
}]
```

**`/.well-known/apple-app-site-association`**, served as `application/json` without a redirect:

```json
{
	"applinks": { "details": [{ "appIDs": ["TEAMID.app.neighborly.ios"], "components": [{ "/": "/api/*", "exclude": true }, { "/": "/*" }] }] },
	"webcredentials": { "apps": ["TEAMID.app.neighborly.ios"] }
}
```

**`/home`** as the start page; it sends signed-out people to sign-in.

**`/share`** with optional `title`, `text`, and `files` (a count). It opens a new post with the text filled in. If `files` is above zero, show "Add shared photos" with a file input: the first time it is opened, Android returns the shared photos without showing a picker. Leaving the page drops them.

**Sign-in.** Hide Google and Apple buttons when `NeighborlyApp/` is present. Google refuses to work inside an app's web view, and external pages open in the browser, so the session would end up there. Email and password work. To add social sign-in later, finish in the browser with a short-lived single-use code bound to the app that started it, and return through an https app link.

**Page messages.** Optional and only from our origin:

| Page | Android | iOS |
|---|---|---|
| Ask for notification permission | `window.NeighborlyNative.postMessage('{"Type":"RequestNotifications"}')`; the reply arrives in `NeighborlyNative.onmessage` as `{"Type":"Notifications","IsGranted":true}` | `webkit.messageHandlers.Neighborly.postMessage({ Type: "RequestNotifications" })`; the reply is the event `neighborly:notifications` with `detail.IsGranted` |

The apps read `--canvas` and `data-theme` to color the system bars. `navigator.share` works in both. Downloads must be ordinary links on our origin; Android cannot save `blob:` addresses.

## Push notifications

**Push does not work yet.** Ready: permission request, Android channels (messages, urgent notices, activity), and a function that shows a notification and opens a page. Missing:

- Android: a Firebase project, `google-services.json`, and the `firebase-messaging` dependency.
- iOS: the Push Notifications capability, an APNs key, and registration for a device token.
- Server: store device tokens per person, delete them at sign-out, and send through Firebase and APNs next to web push.

Do not show the permission request in the apps before this exists.

## App Store risks

- **Guideline 4.2, minimum functionality.** Apps that only wrap a website are often rejected. This one has an offline screen, universal links, share sheet, downloads, iPad keyboard shortcuts, multiple windows, and system photo and camera access. That may not be enough. Real push, a widget for the next booking or urgent notice, and a share extension would help most; build push first.
- **3.1.1, purchases.** Covered by `NoPurchases`. Showing nothing about plans is the safe choice.
- **1.2, user content.** Reporting, blocking, moderation, and a contact address must be reachable in the app.
- **5.1.1(v).** People must be able to delete their account in the app.
- **4.8.** If Google sign-in is offered in the app, an equivalent private option such as Sign in with Apple is required.
- Give review a demo account with content. The privacy manifest and the App Store privacy answers must match what the site collects.

## Check on real devices before release

- Android 8, 11, 13, and the latest: first installation with the permission step, an update, Stop and resume, a rejected installation, and the launcher updating itself.
- Keyboard over long forms, rotation, split screen, foldables, and gesture and three-button navigation.
- Camera, several photos, a location request that is refused, and a downloaded file.
- App links from email and chat, on both systems.
- Switching between light and dark while the app is open.
- iPhone and iPad with an external keyboard, trackpad, and two windows.
- TalkBack and VoiceOver on the launcher and problem screens.
