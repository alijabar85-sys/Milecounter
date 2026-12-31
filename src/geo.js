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

// Fixes vaguer than this are ignored: they can sit miles from the vehicle.
// The next good fix is measured from the last good one, so no distance is lost.
export const MAX_ACCURACY_METRES = 50;
const METRES_PER_MILE = 1609.344;

export function isAccurateEnough(accuracy) {
  return !Number.isFinite(accuracy) || accuracy <= MAX_ACCURACY_METRES;
}

export function makeDistanceTracker(initialTotal = 0, initialPoint = null) {
  let total = initialTotal;
  let last = initialPoint;

  return {
    add(point) {
      if (
        Number.isFinite(point?.lat) &&
        Number.isFinite(point?.lon) &&
        Math.abs(point.lat) <= 90 &&
        Math.abs(point.lon) <= 180 &&
        isAccurateEnough(point.accuracy)
      ) {
        if (last) {
          const step = haversineMiles(last, point);
          // A move smaller than the fix's own error margin may just be scatter.
          const margin = Number.isFinite(point.accuracy)
            ? point.accuracy / METRES_PER_MILE
            : 0;
          if (step >= Math.max(MIN_STEP_MILES, margin)) {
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
    getLastPoint() {
      return last;
    },
    // Forget the last position so the next fix starts a new segment, leaving
    // out anything driven in between (e.g. while the journey was paused).
    breakSegment() {
      last = null;
    },
  };
}
