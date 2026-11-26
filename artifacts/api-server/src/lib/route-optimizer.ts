export type Coordinate = {
  latitude: number;
  longitude: number;
};

export type OptimizableStop<T> = T & Coordinate;

const EARTH_RADIUS_KM = 6371.0088;

export function distanceKm(a: Coordinate, b: Coordinate): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(b.latitude - a.latitude);
  const longitudeDelta = radians(b.longitude - a.longitude);
  const latitudeA = radians(a.latitude);
  const latitudeB = radians(b.latitude);
  const h =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitudeA) *
      Math.cos(latitudeB) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function optimizeByGeographicDistance<T>(
  origin: Coordinate,
  stops: OptimizableStop<T>[],
): { ordered: OptimizableStop<T>[]; distanceKm: number } {
  const remaining = [...stops];
  const ordered: OptimizableStop<T>[] = [];
  let current = origin;

  while (remaining.length) {
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < remaining.length; index += 1) {
      const candidateDistance = distanceKm(current, remaining[index]);
      if (candidateDistance < bestDistance) {
        bestDistance = candidateDistance;
        bestIndex = index;
      }
    }
    const [next] = remaining.splice(bestIndex, 1);
    ordered.push(next);
    current = next;
  }

  let improved = true;
  let passes = 0;
  while (improved && passes < 100) {
    improved = false;
    passes += 1;
    for (let start = 0; start < ordered.length - 1; start += 1) {
      for (let end = start + 1; end < ordered.length; end += 1) {
        const previous = start === 0 ? origin : ordered[start - 1];
        const next = end + 1 < ordered.length ? ordered[end + 1] : null;
        const currentEdges =
          distanceKm(previous, ordered[start]) +
          (next ? distanceKm(ordered[end], next) : 0);
        const reversedEdges =
          distanceKm(previous, ordered[end]) +
          (next ? distanceKm(ordered[start], next) : 0);
        if (reversedEdges + 1e-9 < currentEdges) {
          const reversed = ordered.slice(start, end + 1).reverse();
          ordered.splice(start, reversed.length, ...reversed);
          improved = true;
        }
      }
    }
  }

  let totalDistance = 0;
  let previous = origin;
  for (const stop of ordered) {
    totalDistance += distanceKm(previous, stop);
    previous = stop;
  }

  return {
    ordered,
    distanceKm: Math.round(totalDistance * 100) / 100,
  };
}
