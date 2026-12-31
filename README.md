# MileCounter

Taxi mileage and fare tracker that runs in a phone's browser. Journeys are stored only on the device.

- **Track:** measure a journey by GPS with Start, Pause, Resume and Stop, or type in meter readings.
- **History:** every saved journey. Mark each one as cash or card, or delete it.
- **Today:** today's journeys, totals for this week and month, and expenses.
- **Settings:** fares, night rate, waiting time, backup and spreadsheet export.

The app can be added to the Home Screen and opens without a signal. The Home Screen app may keep its own records, separate from Safari: use a backup to move them across.

## Fares

By default £3.50 up to 0.80 miles, then £0.10 for each further 0.05 miles or part of it. Drivers can change these in Settings; the defaults are in `src/fare.js`.

- **Night rate** (off by default): used for journeys that start between the chosen times.
- **Waiting time** (off by default): charged per completed minute, using a button during the journey. It ends by itself after 0.1 miles.
- A journey keeps the fares it started with.

## Backup

**Save backup** makes a file with all records and fares. **Restore** adds missing records and never changes or removes existing ones.

## Development

```sh
npm install
npm run dev      # local server
npm test         # automated tests
npm run build    # production files in dist/
```

GPS needs an `https://` address (or `localhost`).

## How GPS tracking behaves

- Positions less accurate than 50 metres are ignored, as is movement smaller than a position's own error margin.
- Distance driven while paused is not charged.
- An unfinished journey is restored when the page reopens. After more than two minutes it comes back paused.
- The screen is kept on during a journey where the browser supports it, because phones stop GPS for web pages when the screen locks.

## Publishing

Every change to `main` is tested and published to GitHub Pages by `.github/workflows/pages.yml`. In the repository's **Settings → Pages**, **Source** must be **GitHub Actions**.
