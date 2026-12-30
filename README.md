# OhmSnap (iPhone app)

Idea from Sergio Ibarra. Built with Claude.

Point the camera at a resistor and it reads the color bands and shows the value. No sign-in, no AI service, nothing leaves the phone.

## What each file does
| File | Job |
|---|---|
| `app/engine.js` | The band reader: finds the resistor, finds the bands, names the colors, picks the most sensible value |
| `app/app.js` | The screens and buttons: Scan, By hand, Saved, Help |
| `app/store.js` | Keeps saved readings on the phone |
| `app/codes.js` | The Plus tools: SMD codes, capacitor codes, series/parallel, nearest value, LED resistor |
| `app/shop.js` | The one-time $1.99 "OhmSnap Plus" unlock. `ios/App/App/ShopPlugin.swift` talks to Apple's StoreKit |
| `app/styles.css` | Colors and sizes |
| `app/demo/bench.jpg` | A drawn resistor for trying the app with no camera: open `app/index.html?demo=demo/bench.jpg` |
| `ios/` | The iPhone app (Capacitor) |
| `ci/` | The build scripts GitHub runs |
| `store/` | The App Store page: words, pictures. `store/setup.py` sends it to Apple |
| `site/` | Copy of the help and privacy pages at sergio-i1.github.io/ohmsnap (they live in the Sergio-I1.github.io repo) |
| `test/` | Checks for the math and the reader. Run with `npm test` |
| `tools/` | `photo-test.mjs` scores the reader on real photos; `learn-colors.mjs` measures how colors look in them |

Run it with `npm start`.

## How good is the reader
Tested on 255 real photos from two public sets (not stored here, see `tools/photo-test.mjs`), one picture each, no retries:

| Photos | Value right | Every band right |
|---|---|---|
| 120 close-up, blurry photos, tan and blue bodies | 88 (73%) | 87 |
| 135 small photos on white paper, any angle | 130 (96%) | 97 (it often misses the faint gold band, which does not change the value) |

The app looks at many frames and waits until several agree, so it should do better than one picture. It has not been tested on a real phone yet.
Hard cases: gold and silver bands on a tan body, red against orange against brown, busy backgrounds.

## Putting it on the App Store
The 4 Apple secrets are `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`. This repo does not have them yet, so the builds run from the Passband repo (workflow "OhmSnap"), which does. Once the secrets are added here, the workflows here do the same thing.
1. **App Store setup**, steps `bundle`: registers `io.github.sergioi1.ohmsnap`.
2. App Store Connect, New App: iOS, "OhmSnap: Resistor Scanner", that ID, SKU `ohmsnap`.
3. **TestFlight**: builds and uploads the app.
4. **App Store setup** with steps blank: page, pictures, price (free), age rating, and the $1.99 Plus unlock.
5. In App Store Connect, App Privacy: "Data Not Collected". This part has no API.
6. **App Store setup**, steps `submit`: sends it to App Review.

## Credits
Color looks were measured on photos from github.com/nichyjt/ResistorPrediction and github.com/tomitomi3/ResistorDataset (MIT). No photos from them are in the app.
