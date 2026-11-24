# Spaci

Answers one question: **"why is my storage full?"** An Android storage cleaner built with React Native
(bare, no Expo) plus one small Kotlin native module.

## Build the APK

Requirements: Node 22.11+, Android Studio (with an SDK for API 37 and NDK 27.1), JDK 17.

```powershell
npm install
npm run typecheck
```

Then open the `android/` folder in Android Studio, let Gradle sync, and use
**Build > Build Bundle(s) / APK(s) > Build APK(s)**. A release APK bundles the JS, so no Metro
server is needed. For debug builds on a device run `npm start` and `npm run android`.

## Versioning

Bump `"version"` in `package.json` and note it in `CHANGELOG.md`. Gradle reads it, so
`versionName` and `versionCode` follow automatically (1.0.0 -> code 10000). The version is also shown
in the app header.

Release builds are signed with `android/app/spaci-release.keystore` (alias `spaci`), configured through
`android/keystore.properties`. Both are git-ignored. **Back them up somewhere safe:** if you lose the
keystore you can never ship an update that installs over existing copies of the app. On a fresh checkout
without `keystore.properties`, the release build falls back to the debug key.

## How it works

- `android/app/src/main/java/com/spaci/storage/SpaciStorageModule.kt` walks shared storage once
  (skipping `Android/`), keeps a compact in-memory file index, and answers every screen's query
  (breakdowns, category totals, grouping, paged file lists) from that index. Nothing is uploaded.
- Apps are sized with `StorageStatsManager` (needs **Usage access**); without it only the
  installer size is shown.
- The Android folder is scanned only when you press "Scan Android folder". On Android 11+ the
  `Android/data` and `Android/obb` folders are blocked for all apps, so the app tells you and points
  to the Apps tab for those sizes.
- `INTERNET` is used only to check `https://spaci-mobile.pcstack.top/latest.json` and download updates. File data never leaves the phone.

## Permissions

| Permission | Why |
| --- | --- |
| `MANAGE_EXTERNAL_STORAGE` (Android 11+) / `READ`+`WRITE_EXTERNAL_STORAGE` (10 and below) | Measure and delete files |
| `PACKAGE_USAGE_STATS` | Per-app storage sizes |
| `QUERY_ALL_PACKAGES` | List every installed app |
| `INTERNET` | Check for and download app updates |
| `FOREGROUND_SERVICE` (+ `_DATA_SYNC`), `POST_NOTIFICATIONS`, `WAKE_LOCK` | "Keep awake": background delete with a live notification |
| `REQUEST_INSTALL_PACKAGES` | Hand the downloaded update to Android's installer |

`MANAGE_EXTERNAL_STORAGE` and `QUERY_ALL_PACKAGES` are restricted on Google Play. Fine for sideloading;
a Play release would need a declaration form.

## Download site

`site/` holds the download page. After building a release APK:

```powershell
node scripts/build-site.mjs
git add -A && git commit -m "Release site" && git push   # the VPS dashboard project "spaci-mobile" builds site/ and deploys
```

The page and APK name follow `package.json`'s version. `site/k8s.yaml` is the one-time k3s deployment
(nginx + Traefik ingress + Let's Encrypt) behind https://spaci-mobile.pcstack.top. `site/dist` is committed (including the current APK) and built into an nginx image by `site/Dockerfile`; only the
latest APK is served after a release.

## Self-update

`scripts/build-site.mjs` writes `site/dist/latest.json` (version, APK URL, SHA-256, size, notes from
`CHANGELOG.md`). The app fetches it, compares versions, downloads the APK over HTTPS (only from the
site above), verifies the SHA-256 and opens Android's installer. Android itself enforces that the update is
signed with the same key, which is why the release keystore must never change. Installs from before 1.2.0 have
no updater and need one manual install of 1.2.0.
