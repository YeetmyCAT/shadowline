# Shadowline

## [▶ Open the app](https://yeetmycat.github.io/shadowline/)

This page only stores the code. The app itself is at **https://yeetmycat.github.io/shadowline/**. Nothing to download: open the link on a phone or computer. To install it, use Share, then Add to Home Screen (iPhone, Safari), or the menu, then Install app (Android, Chrome).

Solar eclipse paths from 1900 to 2200, from sea level to 150,000 feet, with weather-balloon planning and a realistic simulator. It runs in the browser on a phone or computer and works offline once installed.

## What it does

- **Paths:** centre line, limits, times and length for every total, annular and hybrid eclipse, plus partial ones. The edge uses real terrain and the Moon's measured mountains and valleys, so it is slightly ragged.
- **Altitude:** the shadow moves sideways with height because sunlight arrives at an angle. Pick any altitude to see the shifted path.
- **Balloon:** finds a launch site for a chosen altitude, simulates the flight with forecast or past winds, and opens the same launch in the SondeHub predictor.
- **Balloon set-up:** balloon size, payload weight, parachute and gas set the burst height, landing speed and gas needed.
- **Prediction test:** a small tool at the bottom of the Balloon tab flies the model against real weather balloons, on any day.
- **Lengths:** shown the way almanacs publish them, for a perfectly round Moon. The spot page also gives the length with the Moon's real mountains, usually a few seconds shorter.
- **Past weather:** NASA satellite record for the eclipse's own hour and date since 2001: Sun in the clear, dimmed or blocked.
- **Best places:** ranks the path by cloud, length and wind.
- **Simulator:** real imagery and terrain, volumetric air, beads, diamond ring, corona, any altitude, eye view to 1200 mm. Clouds are left out on purpose.

## How accurate it is

| Check | Result |
| --- | --- |
| 687 eclipses in NASA's catalogue, 1901 to 2200 | none missed; time of greatest eclipse within 0.74 s, length within 0.7 s (same constants) |
| NASA path tables for 2026 and 2027 | centre line within about 1 km, lengths within about 0.15 s |
| Path edge against a separate local solver | about 20 m typical, 0.8 km worst |
| Balloon ascent against 12 real soundings | 10 km typical miss at about 105,000 ft after 118 km of drift |

Earth's future rotation is the main unknown. Its effect is under 0.1 km now and grows to a degree or more of longitude late in the 2100s. The app shows it for each eclipse. The corona and prominences are illustrative, because their real shape cannot be predicted. Trees and buildings are not in the terrain. Wind data stops near 103,000 ft.

## Data

JPL DE440, LRO LOLA lunar topography, IERS Earth rotation, NASA POWER and CERES satellite clouds, Iowa State radiosonde archive, ERA5 climatology (WeatherBench 2), Open-Meteo, Terrarium elevation tiles (Mapzen, AWS), Esri World Imagery, OpenStreetMap Nominatim, SondeHub.

## Development

`node tools/serve.cjs` serves the app on port 8145. Checks are in `tests/`. Run `node tools/release.js` before publishing so installed copies update.

Never look at the Sun without a certified filter except during totality.
