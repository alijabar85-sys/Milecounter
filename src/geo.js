const EARTH_RADIUS_MILES = 3958.7613;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineMiles(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

// Ignore movements smaller than this between fixes: stationary GPS scatter
// would otherwise accumulate phantom miles while the vehicle is parked.
const MIN_STEP_MILES = 0.0031; // ~5 metres

export function makeDistanceTracker() {
  let total = 0;
  let last = null;

  return {
    add(point) {
      if (
        Number.isFinite(point?.lat) &&
        Number.isFinite(point?.lon) &&
        Math.abs(point.lat) <= 90 &&
        Math.abs(point.lon) <= 180
      ) {
        if (last) {
          const step = haversineMiles(last, point);
          if (step >= MIN_STEP_MILES) {
            total += step;
            last = point;
          }
        } else {
          last = point;
        }
      }
      return total;
    },
    getTotal() {
      return total;
    },
  };
}
