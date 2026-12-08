# Building Codexus Write

This guide is for developers at Codexus Technologies and partners who want to run, change or ship Codexus Write.

## How the project is organised

Codexus Write is one app written in HTML, CSS and JavaScript (folder `src`). Each platform wraps the same app:

| Platform | Folder | Technology | Output |
| :--- | :--- | :--- | :--- |
| Windows, macOS, Linux | `desktop` | Electron and electron-builder | .exe, .dmg, .AppImage, .deb |
| Android | `android` | Capacitor 8 | .apk and .aab |
| iOS and iPadOS | `ios` | Capacitor 8 with Swift Package Manager | .ipa |
| HarmonyOS NEXT | `harmonyos` | ArkTS Stage model with ArkWeb | .hap / .app |
| Web | `src` | Static files, offline service worker | GitHub Pages |

The app talks to each platform through `src/js/platform.js`, which offers one API for saving, opening and printing.

## Requirements

* Node.js 22 or newer
* For Android: Android Studio with SDK 36 and JDK 21
* For iOS and macOS installers: a Mac with the newest Xcode
* For HarmonyOS: DevEco Studio 5 or newer and a Huawei developer account
* Python 3 with Pillow and Playwright, only to regenerate icons and screenshots

## Run it

```bash
npm install
npm run serve      # web edition at http://localhost:5173
npm start          # desktop app
npm test           # quick health check
```

## Build installers locally

```bash
npm run dist:win      # on Windows
npm run dist:mac      # on macOS
npm run dist:linux    # on Linux

npx cap sync android && cd android && ./gradlew assembleRelease
npx cap sync ios && npx cap open ios          # then Product, Archive in Xcode

npm run harmony:sync  # then open the harmonyos folder in DevEco Studio
```

## Automatic releases

The workflow `.github/workflows/release.yml` builds every installer and publishes a GitHub release.

1. Update `version` in `package.json`, `harmonyos/AppScope/app.json5` and `docs/RELEASE_NOTES.md`.
2. Commit and push to `main`. A change to the version in `package.json` starts the build automatically (pushing a tag such as `v1.0.1` works too).
3. Wait for the **Build installers and publish release** workflow to finish. The files appear on the Releases page.

You can also start the workflow by hand from the Actions tab.

The workflow `.github/workflows/web.yml` publishes the web edition to GitHub Pages on every change to `src`.

## Signing (recommended for public distribution)

Builds work without any secrets, but adding these repository secrets (Settings, Secrets and variables, Actions) gives users a smoother install:

| Secret | Purpose |
| :--- | :--- |
| `WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD` | Code signing certificate (base64 .pfx) so SmartScreen trusts the installer |
| `MAC_CERTIFICATE`, `MAC_CERTIFICATE_PASSWORD` | Developer ID Application certificate (base64 .p12) |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Notarisation for macOS |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Permanent Android release key, needed for updates and Google Play |

Without an Android key the APK is signed with a temporary key, so each new version must be installed fresh. Without Apple certificates the macOS app is ad hoc signed and the iOS app is unsigned, which means sideloading for iOS. For the App Store and TestFlight, archive the `ios` project in Xcode with your Apple developer team.

HarmonyOS packages must be signed with a Huawei certificate. In DevEco Studio open **File, Project Structure, Signing Configs** and choose automatic signing, or add your release certificate for AppGallery.

## Icons and screenshots

```bash
python3 scripts/make_icons.py      # every platform icon and splash from branding/
npm run serve &                     # then
npm run screenshots                 # README screenshots and banner
```

## Tests

`tests/e2e_test.py` drives the real app in Chromium and checks 170 behaviours: every ribbon command, keyboard shortcuts, track changes, footnotes, equations, mail merge, encryption, every import and export format, and Word file validity.

```bash
pip install playwright python-docx && python3 -m playwright install chromium
npm run serve &
python3 tests/e2e_test.py
```

The **Tests** workflow runs the same suite on every push.
