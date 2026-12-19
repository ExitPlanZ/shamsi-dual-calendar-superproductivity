# Shamsi Dual Calendar for Super Productivity

A zero-dependency **Gregorian + Shamsi (Jalali)** dual-calendar plugin for [Super Productivity](https://super-productivity.com/) (`manifestVersion: 1`, `minSupVersion: "14.0.0"`).

![Shamsi Dual Calendar Screenshot](docs/screenshot.png)

## Features

- **Native Conversion (`Intl.DateTimeFormat`)**: Converts Gregorian ↔ Shamsi using `fa-IR-u-ca-persian` with no external date libraries.
- **Timezone & Leap Year Aware**: Respects Super Productivity's logical day (`getDayContext()`), device-local timezone (including `Asia/Tehran` `+03:30`), and detects Shamsi leap years (`سال کبیسه`).
- **Month, Week & Day Views**:
  - **Month View**: Saturday-first 35-block minimum grid with dimmed overflow days.
  - **Week & Day Views**: Hourly timeline with sticky headers and all-day task rows.
- **Primary ↔ Secondary Calendar Toggle**: Switch between Gregorian-primary and Shamsi-primary (`شمسی`) at any time.
- **Read-Only Task Overlay**: Displays scheduled/due tasks with their original Super Productivity project/tag colors.
- **Weekly Recurring Time Blocks (Optional, Week View Only)**: Toggleable time-management overlay showing all 7 days in fixed Saturday–Friday order (`Sat → Fri` / `شنبه → جمعه`). Recurring blocks are stored locally in plugin data only and never create or modify Super Productivity tasks.
- **Header Button**: Shows both Gregorian and Shamsi dates in the top bar and updates automatically on `DAY_CHANGE`.

## Installation

1. Download `shamsi-dual-calendar.zip` (from Releases or build it locally with `./package.sh`).
2. Open Super Productivity and go to **Settings → Plugins → Community**.
3. Click **Install from file** and select `shamsi-dual-calendar.zip`.

## Development & Building

```bash
# Run unit tests
npm test

# Run unit tests in Asia/Tehran timezone
npm run test:tehran

# Build and package dist/plugins/shamsi-dual-calendar.zip
./package.sh
```

## Project Structure

```text
├── plugins/
│   └── shamsi-dual-calendar/
│       ├── manifest.json
│       ├── plugin.js
│       ├── shamsi.js
│       ├── timeblocks.js
│       ├── index.html
│       └── styles.css
├── scripts/
│   └── build-plugins.mjs
├── tests/
│   ├── shamsi.test.mjs
│   └── timeblocks.test.mjs
├── package.json
└── package.sh
```
