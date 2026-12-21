# Building GymPulse for iPhone

Notes for working on the app.

## Build it

You need a Mac with Xcode 26 or newer, Node.js 24 or newer, and an Apple Developer account to put it on a phone.

```
cd mobile
npm install
npm run sync     # builds the app and copies it into the Xcode project
npm run open     # opens it in Xcode
```

In Xcode, pick your team under Signing & Capabilities, check the iCloud container `iCloud.com.pixlpiratestudio.gympulse` is ticked, choose your iPhone and press Play. Run `npm run sync` again after changing any code.

The support email shown on the help and privacy pages and used by the Report button is set in `mobile/app-info.json`.

Every push to `main` also test-builds the iPhone app on GitHub's Macs (`.github/workflows/ios.yml`).

## How it's put together

GymPulse runs entirely on the phone. The app's screens are a web app (`static/`) inside a native iPhone shell (Capacitor). The workout engine is the Python code in this folder (`app.py` and friends), which runs on the iPhone itself with Pyodide in a background worker, saving to a small database in the app's storage.

| Where | What's there |
| --- | --- |
| `static/` | The app's screens, styles, animations and pictures |
| `*.py` | The workout engine: workouts, routines, the machine guide, progress, badges, Max's instructions |
| `mobile/src/` | The iPhone start-up code, the on-phone engine, Friends over iCloud, small screen tweaks |
| `mobile/ios/App/App/GymPulseNative.swift` | Max (Apple Intelligence), Apple Health and the iCloud store for Friends |
| `mobile/pylib/` | The small Python libraries the engine needs on the phone |
| `mobile/appstore/` | App Store screenshots |
| `static/legal/` and `docs/` | Privacy policy and help pages |
| `tests/` | Tests for the engine (`python -m pytest`) |
