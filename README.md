# MileCounter

Taxi mileage and fare tracker that runs in a phone's browser. Journeys are stored only on the device.

- **Track:** measure a journey by GPS with Start, Pause, Resume and Stop, or type in meter readings.
- **History:** every saved journey, with a button to delete it.
- **Today:** journeys, miles and earnings for the current day.

## Fares

£3.50 up to 0.80 miles, then £0.10 for each further 0.05 miles or part of it. The rates are at the top of `src/fare.js`.

## Card payments (SumUp Air, iPhone)

1. Log in to the SumUp app and connect the Air reader there.
2. Open MileCounter in a Safari tab, not from a Home Screen icon.
3. In **History**, open **Card payments (SumUp)** and save your affiliate key. It is stored only on that phone; never commit it.
4. Tap **Take card payment** on a journey. The SumUp app opens with the fare filled in and returns to Safari with the result.

"Paid by card" is what the SumUp app reported. The SumUp app is the record of what was actually paid.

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
