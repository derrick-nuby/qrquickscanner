# QR Quick Scanner

![QR Quick Scanner Logo](./qr-quick-scanner-logo.svg)
QR Quick Scanner is a Chrome Manifest V3 extension that scans QR codes from a user-selected rectangle and copies the decoded result.

## Features

- Rectangle-only QR scanning on the current visible page.
- Native `BarcodeDetector` with offline `jsQR` fallback.
- Auto-copy with manual copy button fallback.
- Result popup with link detection and open-in-new-tab action.
- Clean, user-focused scanning flow with lightweight UI feedback.

## Install

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this folder.

## Usage

1. Click the extension icon.
2. Drag over the QR area.
3. Review the result popup and copy/open link as needed.

## Notes

- Works on `http`, `https`, and permitted `file` tabs.

## Attribution

- `jsQR`: <https://unpkg.com/jsqr/dist/jsQR.js> (npm: <https://www.npmjs.com/package/jsqr>, source: <https://github.com/cozmo/jsQR>)
- Logo (`Qr Code Scan`, CC0, SVG Repo): <https://www.svgrepo.com/svg/269009/qr-code-scan>

## Version

`1.5.0` production-ready baseline.
