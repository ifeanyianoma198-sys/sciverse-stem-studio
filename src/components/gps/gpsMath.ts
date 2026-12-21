import {
  DynamicJourneySnapshot,
  LatLngPoint,
  SpeedSample,
  SpeedTrend,
  TravelModeChoice,
} from './gpsTypes';

const EARTH_RADIUS_M = 6371008.8;
const EARTH_RADIUS_KM = 6371.0088;
export const KM_TO_MILES = 1 / 1.609344;

export function haversineDistanceKm(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathDistanceKm(points: LatLngPoint[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineDistanceKm(points[i - 1], points[i]);
  }
  return total;
}

// Geodesic spherical polygon area in square meters (works with or without maps geometry lib)
export function geodesicPolygonAreaSqM(points: LatLngPoint[]): number {
  if (points.length < 3) return 0;
  let total = 0;
  const len = points.length;
  for (let i = 0; i < len; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % len];
    const lat1 = (p1.lat * Math.PI) / 180;
    const lat2 = (p2.lat * Math.PI) / 180;
    const dLng = ((p2.lng - p1.lng) * Math.PI) / 180;
    total += dLng * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

export function polygonPerimeterKm(points: LatLngPoint[]): number {
  if (points.length < 2) return 0;
  let total = pathDistanceKm(points);
  if (points.length >= 3) {
    total += haversineDistanceKm(points[points.length - 1], points[0]);
  }
  return total;
}

export function computeInitialBearingDeg(a: LatLngPoint, b: LatLngPoint): number {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function compassLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function serializePoint(pt: LatLngPoint | null): string {
  if (!pt) return '';
  return `${pt.lat.toFixed(6)},${pt.lng.toFixed(6)}`;
}

export function kmToMiles(km: number): number {
  return km * KM_TO_MILES;
}

export function formatDistanceKmAndMiles(meters: number): { km: string; miles: string } {
  const kmVal = meters / 1000;
  const miVal = kmToMiles(kmVal);
  return {
    km: kmVal >= 10 ? `${kmVal.toFixed(1)} km` : `${kmVal.toFixed(2)} km`,
    miles: miVal >= 10 ? `${miVal.toFixed(1)} mi` : `${miVal.toFixed(2)} mi`,
  };
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 min';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec} sec`;
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.round((totalSec % 3600) / 60);
  if (hours === 0) return `${Math.max(1, mins)} min`;
  if (mins === 60) return `${hours + 1} hr 0 min`;
  return `${hours} hr ${mins} min`;
}

export function formatDurationSeconds(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatClockTime(dateMs: number, referenceNowMs?: number): string {
  const target = new Date(dateMs);
  const timeStr = target.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (referenceNowMs !== undefined && Number.isFinite(referenceNowMs)) {
    const ref = new Date(referenceNowMs);
    const refDayStart = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
    const targetDayStart = new Date(
      target.getFullYear(),
      target.getMonth(),
      target.getDate()
    ).getTime();
    const dayDiff = Math.round((targetDayStart - refDayStart) / 86_400_000);
    if (dayDiff === 1) return `${timeStr} (Tomorrow)`;
    if (dayDiff > 1) return `${timeStr} (+${dayDiff}d)`;
  }
  return timeStr;
}

export interface CustomSpeedCalculation {
  speedKmh: number;
  theoreticalDurationMs: number;
  remainingDurationMs: number;
  theoreticalEtaMs: number;
  realisticDurationMs: number | null;
  realisticEtaMs: number | null;
  timeSavedVsRealisticMs: number | null;
  timeSavedOnRemainingMs: number | null;
  requiredSpeedForTargetKmh: number | null;
  targetHoursFromNow: number | null;
}

/**
 * Computes Time = Distance / Speed cleanly without mutating route geometry.
 * Clearly separates full-route ideal duration from remaining-route ideal duration vs traffic ETA.
 */
export function calculateCustomSpeedMetrics(params: {
  totalDistanceKm: number;
  remainingDistanceKm: number;
  speedKmh: number;
  realisticDurationMs: number | null;
  realisticRemainingDurationMs?: number | null;
  targetArrivalTimeHhMm?: string;
  nowMs?: number;
}): CustomSpeedCalculation {
  const safeSpeed = Math.max(1, Math.min(500, params.speedKmh));
  const theoreticalDurationMs = (params.totalDistanceKm / safeSpeed) * 3600 * 1000;
  const remainingDurationMs = (params.remainingDistanceKm / safeSpeed) * 3600 * 1000;
  const now = params.nowMs ?? Date.now();
  const theoreticalEtaMs = now + remainingDurationMs;

  const realisticDurationMs =
    params.realisticDurationMs && params.realisticDurationMs > 0 ? params.realisticDurationMs : null;
  const realisticRemMs =
    params.realisticRemainingDurationMs && params.realisticRemainingDurationMs > 0
      ? params.realisticRemainingDurationMs
      : realisticDurationMs && params.totalDistanceKm > 0
        ? realisticDurationMs * Math.min(1, Math.max(0, params.remainingDistanceKm / params.totalDistanceKm))
        : realisticDurationMs;
  const realisticEtaMs = realisticRemMs !== null ? now + realisticRemMs : null;
  const timeSavedVsRealisticMs =
    realisticDurationMs !== null ? realisticDurationMs - theoreticalDurationMs : null;
  const timeSavedOnRemainingMs =
    realisticRemMs !== null ? realisticRemMs - remainingDurationMs : null;

  let requiredSpeedForTargetKmh: number | null = null;
  let targetHoursFromNow: number | null = null;

  if (params.targetArrivalTimeHhMm && /^\d{1,2}:\d{2}$/.test(params.targetArrivalTimeHhMm.trim())) {
    const [hh, mm] = params.targetArrivalTimeHhMm.trim().split(':').map(Number);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const targetDate = new Date(now);
      targetDate.setHours(hh, mm, 0, 0);
      if (targetDate.getTime() <= now + 60_000) {
        targetDate.setDate(targetDate.getDate() + 1);
      }
      const diffHours = (targetDate.getTime() - now) / 3600000;
      if (diffHours > 0.01 && params.remainingDistanceKm > 0) {
        targetHoursFromNow = diffHours;
        requiredSpeedForTargetKmh = params.remainingDistanceKm / diffHours;
      }
    }
  }

  return {
    speedKmh: safeSpeed,
    theoreticalDurationMs,
    remainingDurationMs,
    theoreticalEtaMs,
    realisticDurationMs,
    realisticEtaMs,
    timeSavedVsRealisticMs,
    timeSavedOnRemainingMs,
    requiredSpeedForTargetKmh,
    targetHoursFromNow,
  };
}

export function decimalToDms(decimal: number, isLat: boolean): {
  degrees: number;
  minutes: number;
  seconds: number;
  hemisphere: 'N' | 'S' | 'E' | 'W';
  formatted: string;
} {
  const hemisphere: 'N' | 'S' | 'E' | 'W' = isLat
    ? decimal >= 0
      ? 'N'
      : 'S'
    : decimal >= 0
      ? 'E'
      : 'W';
  const abs = Math.abs(decimal);
  let degrees = Math.floor(abs);
  const minFloat = (abs - degrees) * 60;
  let minutes = Math.floor(minFloat);
  let seconds = Math.round((minFloat - minutes) * 60 * 100) / 100;
  if (seconds >= 60) {
    seconds = 0;
    minutes += 1;
  }
  if (minutes >= 60) {
    minutes = 0;
    degrees += 1;
  }
  return {
    degrees,
    minutes,
    seconds,
    hemisphere,
    formatted: `${degrees}° ${minutes}' ${seconds}" ${hemisphere}`,
  };
}

export function dmsToDecimal(
  degrees: number,
  minutes: number,
  seconds: number,
  hemisphere: 'N' | 'S' | 'E' | 'W'
): number {
  const abs = Math.abs(degrees) + Math.abs(minutes) / 60 + Math.abs(seconds) / 3600;
  return hemisphere === 'S' || hemisphere === 'W' ? -abs : abs;
}

export function parseDecimalPair(input: string): LatLngPoint | null {
  const match = input.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  return { lat, lng };
}

export function notifyIfQuotaError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|Quota|429/i.test(msg)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function getModeSpeedBounds(mode: TravelModeChoice): {
  minMovingKmh: number;
  maxValidKmh: number;
  defaultBaselineKmh: number;
} {
  switch (mode) {
    case 'WALKING':
      return { minMovingKmh: 1.2, maxValidKmh: 28, defaultBaselineKmh: 5 };
    case 'BICYCLING':
      return { minMovingKmh: 2.5, maxValidKmh: 75, defaultBaselineKmh: 16 };
    case 'TRANSIT':
      return { minMovingKmh: 3.5, maxValidKmh: 220, defaultBaselineKmh: 35 };
    case 'DRIVING':
    default:
      return { minMovingKmh: 3.5, maxValidKmh: 260, defaultBaselineKmh: 55 };
  }
}

/**
 * WGS-84 ellipsoidal degree-to-kilometre conversion scales at a given latitude.
 */
export function wgs84KmPerDegAtLat(latDeg: number): { kmPerDegLat: number; kmPerDegLng: number } {
  const phi = (latDeg * Math.PI) / 180;
  const kmPerDegLat =
    111.13292 - 0.55982 * Math.cos(2 * phi) + 0.001175 * Math.cos(4 * phi);
  const kmPerDegLng = Math.max(
    0.01,
    111.41284 * Math.cos(phi) - 0.0935 * Math.cos(3 * phi)
  );
  return { kmPerDegLat, kmPerDegLng };
}

/**
 * Projects a GPS point onto the actual road-route polyline using WGS-84 local planar
 * scales and computes exact remaining road distance and travelled road distance.
 */
export function computeRoadRouteProgress(
  point: LatLngPoint,
  routePath: LatLngPoint[],
  totalRouteMeters: number
): {
  remainingRoadKm: number;
  travelledRoadKm: number;
  crossTrackKm: number;
} {
  const totalKm = Math.max(0, totalRouteMeters / 1000);
  if (routePath.length < 2 || totalKm <= 0) {
    return { remainingRoadKm: totalKm, travelledRoadKm: 0, crossTrackKm: 0 };
  }

  // Precompute segment geodesic lengths along polyline
  const segDistKm: number[] = new Array(routePath.length - 1);
  let polyTotalKm = 0;
  for (let i = 0; i < routePath.length - 1; i++) {
    const d = haversineDistanceKm(routePath[i], routePath[i + 1]);
    segDistKm[i] = d;
    polyTotalKm += d;
  }

  if (polyTotalKm <= 0.0001) {
    return { remainingRoadKm: totalKm, travelledRoadKm: 0, crossTrackKm: 0 };
  }

  const { kmPerDegLat, kmPerDegLng } = wgs84KmPerDegAtLat(point.lat);

  let bestSegIdx = 0;
  let bestT = 0;
  let bestCrossKm = Infinity;

  for (let i = 0; i < routePath.length - 1; i++) {
    const a = routePath[i];
    const b = routePath[i + 1];
    const ax = (a.lng - point.lng) * kmPerDegLng;
    const ay = (a.lat - point.lat) * kmPerDegLat;
    const bx = (b.lng - point.lng) * kmPerDegLng;
    const by = (b.lat - point.lat) * kmPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 1e-12) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    }
    const px = ax + t * dx;
    const py = ay + t * dy;
    const distKm = Math.sqrt(px * px + py * py);
    if (distKm < bestCrossKm) {
      bestCrossKm = distKm;
      bestSegIdx = i;
      bestT = t;
    }
  }

  // Remaining distance along polyline from snapped projection point to destination
  let polyRemKm = segDistKm[bestSegIdx] * (1 - bestT);
  for (let k = bestSegIdx + 1; k < segDistKm.length; k++) {
    polyRemKm += segDistKm[k];
  }

  // Scale proportionally so sum aligns cleanly with official Routes API distanceMeters
  const ratioRem = Math.max(0, Math.min(1, polyRemKm / polyTotalKm));
  const remainingRoadKm = totalKm * ratioRem;
  const travelledRoadKm = Math.max(0, totalKm - remainingRoadKm);

  return {
    remainingRoadKm,
    travelledRoadKm,
    crossTrackKm: bestCrossKm,
  };
}

/**
 * Integrates exact step-weighted baseline duration for the remaining distance along the route
 * so mixed city + highway corridors never misestimate remaining time using full-route average speed.
 */
function computeStepWeightedRemainingMs(
  remainingDistanceKm: number,
  totalDistanceKm: number,
  routeDurationMillis: number,
  routeSteps?: Array<{ distanceMeters: number; durationMillis: number }>
): number | null {
  if (routeDurationMillis <= 0 || totalDistanceKm <= 0) return null;
  const remRatio = Math.max(0, Math.min(1, remainingDistanceKm / totalDistanceKm));
  if (!routeSteps || routeSteps.length === 0) {
    return routeDurationMillis * remRatio;
  }

  let sumStepDistM = 0;
  let sumStepDurMs = 0;
  for (const st of routeSteps) {
    if (st.distanceMeters > 0) sumStepDistM += st.distanceMeters;
    if (st.durationMillis > 0) sumStepDurMs += st.durationMillis;
  }

  if (sumStepDistM <= 0 || sumStepDurMs <= 0) {
    return routeDurationMillis * remRatio;
  }

  // Scale step-based target remaining distance cleanly to sumStepDistM and scale output duration to routeDurationMillis
  const targetRemStepM = remRatio * sumStepDistM;
  let walkedM = 0;
  let walkedDurMs = 0;

  for (let i = routeSteps.length - 1; i >= 0; i -= 1) {
    const stDist = Math.max(0, routeSteps[i].distanceMeters);
    const stDur = Math.max(0, routeSteps[i].durationMillis);
    if (walkedM + stDist >= targetRemStepM) {
      const neededM = Math.max(0, targetRemStepM - walkedM);
      const frac = stDist > 0 ? Math.min(1, neededM / stDist) : 0;
      walkedDurMs += stDur * frac;
      break;
    }
    walkedM += stDist;
    walkedDurMs += stDur;
  }

  const trafficScale = routeDurationMillis / sumStepDurMs;
  return Math.max(0, walkedDurMs * trafficScale);
}

/**
 * Computes a smoothed, accuracy-aware rolling average of valid moving GPS speeds,
 * ignoring stationary jitter and wild GPS outlier jumps.
 */
export function computeRollingAverageSpeed(
  samples: SpeedSample[],
  mode: TravelModeChoice,
  nowMs: number = Date.now()
): {
  rollingAvgKmh: number;
  validCount: number;
  speedTrend: SpeedTrend;
} {
  const bounds = getModeSpeedBounds(mode);
  const cutoff = nowMs - 65_000;

  const valid = samples.filter(
    (s) =>
      s.timestamp >= cutoff &&
      s.accuracyM <= 100 &&
      s.speedKmh >= bounds.minMovingKmh &&
      s.speedKmh <= bounds.maxValidKmh
  );

  if (valid.length === 0) {
    return { rollingAvgKmh: 0, validCount: 0, speedTrend: 'steady' };
  }

  let weightedSum = 0;
  let weightTotal = 0;
  for (let i = 0; i < valid.length; i++) {
    const s = valid[i];
    const recencyWeight = 0.6 + (0.8 * (i + 1)) / valid.length;
    const accuracyWeight = s.accuracyM <= 15 ? 1.35 : s.accuracyM <= 35 ? 1.1 : s.accuracyM <= 65 ? 0.85 : 0.55;
    const w = recencyWeight * accuracyWeight;
    weightedSum += s.speedKmh * w;
    weightTotal += w;
  }

  const rollingAvgKmh = weightTotal > 0 ? weightedSum / weightTotal : 0;

  let speedTrend: SpeedTrend = 'steady';
  if (valid.length >= 6) {
    const mid = Math.floor(valid.length / 2);
    const earlySlice = valid.slice(0, mid);
    const lateSlice = valid.slice(mid);
    const earlyAvg = earlySlice.reduce((acc, s) => acc + s.speedKmh, 0) / earlySlice.length;
    const lateAvg = lateSlice.reduce((acc, s) => acc + s.speedKmh, 0) / lateSlice.length;
    const diff = lateAvg - earlyAvg;
    if (diff >= Math.max(3, earlyAvg * 0.12)) {
      speedTrend = 'increasing';
    } else if (diff <= -Math.max(3, earlyAvg * 0.12)) {
      speedTrend = 'decreasing';
    }
  }

  return { rollingAvgKmh, validCount: valid.length, speedTrend };
}

/**
 * Calculates live Dynamic Remaining Time and ETA blending real-time moving GPS speed
 * with step-weighted remaining traffic conditions ahead:
 *   Remaining Time = Remaining Road Distance / Effective Speed
 */
export function calculateDynamicJourneySnapshot(params: {
  totalDistanceMeters: number;
  routeDurationMillis: number;
  routeTrafficDelayMillis: number;
  routePath: LatLngPoint[];
  routeSteps?: Array<{ distanceMeters: number; durationMillis: number }>;
  gpsPoint: LatLngPoint | null;
  gpsAccuracyM: number | null;
  currentSpeedKmh: number;
  rollingAvgSpeedKmh: number;
  lastValidAvgSpeedKmh: number;
  validSpeedSampleCount?: number;
  speedTrend: SpeedTrend;
  travelMode: TravelModeChoice;
  trackedOdometerKm: number;
  nowMs?: number;
}): DynamicJourneySnapshot {
  const now = params.nowMs ?? Date.now();
  const bounds = getModeSpeedBounds(params.travelMode);
  const totalDistanceKm = Math.max(0, params.totalDistanceMeters / 1000);

  let remainingDistanceKm = totalDistanceKm;
  let travelledDistanceKm = 0;
  let crossTrackKm: number | null = null;

  if (params.gpsPoint && params.routePath.length >= 2 && totalDistanceKm > 0) {
    const progress = computeRoadRouteProgress(
      params.gpsPoint,
      params.routePath,
      params.totalDistanceMeters
    );
    crossTrackKm = progress.crossTrackKm;
    // Snap progress cleanly along the polyline when on/near the planned corridor
    if (progress.crossTrackKm <= 2.5) {
      remainingDistanceKm = progress.remainingRoadKm;
      travelledDistanceKm = progress.travelledRoadKm;
    } else {
      remainingDistanceKm = totalDistanceKm;
      travelledDistanceKm = 0;
    }
  }

  const isAccurateForSpeed = (params.gpsAccuracyM ?? 999) <= 100;
  const isActivelyMoving =
    isAccurateForSpeed && params.currentSpeedKmh >= bounds.minMovingKmh;

  const remRatio = totalDistanceKm > 0 ? Math.min(1, remainingDistanceKm / totalDistanceKm) : 1;
  const trafficRemainingMs = computeStepWeightedRemainingMs(
    remainingDistanceKm,
    totalDistanceKm,
    params.routeDurationMillis,
    params.routeSteps
  );

  // Local remaining road baseline speed ahead (not diluted by past slow/fast sections)
  const trafficSpeedKmh =
    remainingDistanceKm > 0.01 && trafficRemainingMs !== null && trafficRemainingMs > 0
      ? remainingDistanceKm / (trafficRemainingMs / 3600_000)
      : totalDistanceKm > 0 && params.routeDurationMillis > 0
        ? totalDistanceKm / (params.routeDurationMillis / 3600_000)
        : bounds.defaultBaselineKmh;

  const trafficArrivalMs =
    trafficRemainingMs !== null ? now + trafficRemainingMs : null;
  const remainingTrafficDelayMs = Math.max(0, params.routeTrafficDelayMillis) * remRatio;
  const trafficDelayMinutes = Math.round(remainingTrafficDelayMs / 60_000);

  const sampleCount =
    params.validSpeedSampleCount ??
    (params.rollingAvgSpeedKmh >= bounds.minMovingKmh ? 5 : 0);

  let effectiveSpeedKmh = trafficSpeedKmh;
  let etaBasis: DynamicJourneySnapshot['etaBasis'] = 'traffic_baseline';

  if (isActivelyMoving) {
    // Responsive live speed blending rolling window with smoothed instantaneous speed
    const livePaceKmh =
      params.rollingAvgSpeedKmh >= bounds.minMovingKmh
        ? 0.65 * params.rollingAvgSpeedKmh + 0.35 * params.currentSpeedKmh
        : params.currentSpeedKmh;

    const hasHeavyTrafficAhead =
      remainingTrafficDelayMs > 90_000 && livePaceKmh > trafficSpeedKmh;

    if (hasHeavyTrafficAhead) {
      // Blend user's live speed with traffic-constrained road pace when congestion lies ahead
      effectiveSpeedKmh = 0.68 * livePaceKmh + 0.32 * trafficSpeedKmh;
    } else if (livePaceKmh < trafficSpeedKmh) {
      // Reflect real-world slowdowns promptly
      effectiveSpeedKmh = 0.94 * livePaceKmh + 0.06 * trafficSpeedKmh;
    } else if (sampleCount < 4) {
      // Early sample ramp-up prevents wild initial spikes
      effectiveSpeedKmh = 0.65 * livePaceKmh + 0.35 * trafficSpeedKmh;
    } else {
      // Steady cruising blends 90% live pace with 10% road traffic expectation ahead
      effectiveSpeedKmh = 0.9 * livePaceKmh + 0.1 * trafficSpeedKmh;
    }
    etaBasis = 'live_rolling';
  } else if (params.rollingAvgSpeedKmh >= bounds.minMovingKmh) {
    effectiveSpeedKmh = 0.72 * params.rollingAvgSpeedKmh + 0.28 * trafficSpeedKmh;
    etaBasis = 'paused_avg';
  } else if (params.lastValidAvgSpeedKmh >= bounds.minMovingKmh) {
    effectiveSpeedKmh = 0.65 * params.lastValidAvgSpeedKmh + 0.35 * trafficSpeedKmh;
    etaBasis = 'paused_avg';
  }

  const safeEffSpeed = Math.max(0.5, effectiveSpeedKmh);
  const estimatedRemainingMs =
    totalDistanceKm > 0
      ? remainingDistanceKm <= 0.005
        ? 0
        : etaBasis === 'traffic_baseline' && trafficRemainingMs !== null
          ? trafficRemainingMs
          : (remainingDistanceKm / safeEffSpeed) * 3600_000
      : null;
  const estimatedArrivalMs =
    estimatedRemainingMs !== null ? now + estimatedRemainingMs : null;

  const progressPercent =
    totalDistanceKm > 0
      ? Math.max(0, Math.min(100, (travelledDistanceKm / totalDistanceKm) * 100))
      : 0;

  return {
    totalDistanceKm,
    travelledDistanceKm,
    remainingDistanceKm,
    currentSpeedKmh: params.currentSpeedKmh,
    rollingAvgSpeedKmh:
      params.rollingAvgSpeedKmh >= bounds.minMovingKmh
        ? params.rollingAvgSpeedKmh
        : params.lastValidAvgSpeedKmh,
    effectiveSpeedKmh: safeEffSpeed,
    estimatedRemainingMs,
    estimatedArrivalMs,
    trafficRemainingMs,
    trafficArrivalMs,
    trafficDelayMinutes,
    etaBasis,
    isStationary: !isActivelyMoving,
    speedTrend: params.speedTrend,
    progressPercent,
    crossTrackKm,
  };
}

