# Changelog

Versions follow `MAJOR.MINOR.PATCH`. The version lives in one place, `package.json`; the Android
`versionName` is read from it and `versionCode = MAJOR*10000 + MINOR*100 + PATCH`
(1.0.0 -> 10000, 1.2.3 -> 10203).

## 1.3.0

- Update download dialog now shows downloaded size, total size and download speed, with a Cancel button.
- Multi-select has "Select all" and "Unselect all", which makes "delete everything except..." easy. In file lists, Select all covers every matching file, not just the loaded page.
- Fixed squished filter/sort buttons on the file and app lists.

## 1.2.0

- Select several folders and files at once (long-press) on the Storage tab and inside folders, then delete them together.
- Delete progress dialog with percentage, file count and current path. Works for huge deletes and can be cancelled. A "Keep awake" button runs the delete in the background with a live progress notification (and a wake lock), so you can leave the app or turn the screen off.
- Self-update: the app checks for new versions, downloads, verifies the checksum and opens Android's installer. Needs the one-time "install unknown apps" switch for Spaci.
- Spaci now has the INTERNET permission, used only for update checks and downloads. Your files are never uploaded.

## 1.1.0

- New Spaci logo: app icon (adaptive, round and themed/monochrome variants) and website favicon/logo.

## 1.0.0

- Storage tab: used/free bar and a root-folder breakdown (Download, Documents, DCIM, ...) with
  drill-down into any folder. The `Android` folder is skipped by default.
- "Scan Android folder" button scans `/Android` on demand.
- Apps tab: installed apps sorted by total size, with app / data / cache split.
- Files tab: filter everything by images, videos, music, PDFs, documents, APKs, archives, other.
- Advanced grouping per filter: by folder (largest first), by size range, by age, by extension.
- Multi-select delete for files, delete folder, open file.
