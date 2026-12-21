# GymPulse

A free iPhone workout app for people who are new to the gym. Snap a machine to log it in seconds, ask Max (an AI coach that runs on your iPhone) for a workout, and keep each other going with friends. No account, no ads, no tracking.

<p>
<img src="mobile/appstore/screenshots/01-snap.png" width="160" alt="Log a machine in seconds">
<img src="mobile/appstore/screenshots/02-max.png" width="160" alt="Ask Max for a workout">
<img src="mobile/appstore/screenshots/03-today.png" width="160" alt="Know what to do today">
<img src="mobile/appstore/screenshots/04-howto.png" width="160" alt="Learn every machine">
<img src="mobile/appstore/screenshots/05-progress.png" width="160" alt="See your progress">
<img src="mobile/appstore/screenshots/06-history.png" width="160" alt="Your history, saved">
</p>

## What it does

- **Snap a machine.** Take a photo of a machine's name sticker (or pick it from the list) and answer a couple of quick questions: weight, reps and sets, or time, distance and speed for cardio. Calories are worked out for you.
- **Max, your coach.** Ask things like "put together a 30 minute leg day using just the machines" and Max builds the workout from the machines in the app. Review it and tap Save. Max runs on the iPhone with Apple Intelligence, so chats never leave the phone.
- **Learn every machine.** More than 60 machines and moves, each with an animated how-to, setup steps, the muscles it works and common mistakes. Add your own photo of each machine at your gym.
- **Today.** Your plan for the day, the next step, your rings, and ready-made beginner routines you can change or replace.
- **Workouts.** Tap sets as you finish them and the rest timer starts. "Last time" reminders, automatic personal records, supersets, a plate calculator and suggestions for when to go up in weight.
- **Progress.** A calendar of every workout, weight trend, body measurements, private progress photos, muscles worked this week, badges, and one-tap repeat of past workouts.
- **Friends, through iCloud.** Add friends with a 6-letter code. See each other's workouts this week, streaks, records and badges, cheer posts and send nudges. Friends also swap machine photos, so if a friend already photographed the leg press, you get it. Remove and Report are on every friend.
- **Apple Health.** Reads steps, active calories and walking distance to show how much you moved. Never writes to Health.
- **Light and dark mode**, and a simple mode that hides the extras.

## Privacy

Everything you log is saved on your iPhone and included in its iCloud backup. The only things that leave the phone are what you share on the Friends tab (first name, workouts finished, streak, records, badges, cheers, nudges and machine photos), and they go only to friends you added with a code, through Apple's iCloud. Weights, body stats, progress photos, Apple Health data and chats with Max are never shared.

The privacy policy and help pages are in `static/legal/`. They're built into the app (Me › Settings › About) and published with GitHub Pages from the `docs/` folder for the App Store listing.

## Requirements

- iPhone with iOS 26 or newer
- Max needs Apple Intelligence (iPhone 15 Pro or newer, with Apple Intelligence turned on). Everything else works on any iPhone with iOS 26.
- Friends needs the iPhone to be signed in to iCloud.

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
