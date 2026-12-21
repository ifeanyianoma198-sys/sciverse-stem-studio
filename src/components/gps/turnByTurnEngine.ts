import {
  AnnouncementDistancesConfig,
  AnnouncementThresholdKey,
  GpsTelemetry,
  LatLngPoint,
  RouteStepItem,
  VoiceLanguageChoice,
} from './gpsTypes';
import {
  computeInitialBearingDeg,
  computeRoadRouteProgress,
  haversineDistanceKm,
  wgs84KmPerDegAtLat,
} from './gpsMath';
import {
  formatDistanceSpoken,
  normalizeSpokenNavigationText,
} from './useGpsVoiceAssistant';

export const DEFAULT_ANNOUNCEMENT_DISTANCES: AnnouncementDistancesConfig = {
  '3km': true,
  '1km': true,
  '500m': true,
  '100m': true,
  turn_now: true,
};

export interface StepGeometryMetrics {
  /** Road-aligned distance (in metres) remaining from GPS position to the end of the active step (next turning point). */
  distanceToTurnMeters: number;
  /** Orthogonal distance (in metres) from GPS position to the active route polyline. */
  crossTrackRouteMeters: number;
  /** Orthogonal distance (in metres) from GPS position to the current step corridor. */
  crossTrackCurrentStepMeters: number;
  /** Orthogonal distance (in metres) from GPS position to the next step corridor. */
  crossTrackNextStepMeters: number;
  /** Expected compass bearing of the current step (0-360°), or null if endpoints coincide. */
  currentStepBearingDeg: number | null;
  /** Expected compass bearing of the next step (0-360°), or null if unavailable. */
  nextStepBearingDeg: number | null;
}

export type TurnEvaluationOutcome =
  | 'follow_step'
  | 'arm_turn_window'
  | 'turn_completed'
  | 'missed_turn'
  | 'off_route';

export interface TurnEvaluationResult {
  outcome: TurnEvaluationOutcome;
  metrics: StepGeometryMetrics;
  turnRadiusMeters: number;
  headingDeltaToNextDeg: number | null;
}

export function smallestAngleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(((a - b + 540) % 360) - 180);
  return diff;
}

function pointToSegmentMeters(pt: LatLngPoint, a: LatLngPoint, b: LatLngPoint): {
  distMeters: number;
  t: number;
} {
  const { kmPerDegLat, kmPerDegLng } = wgs84KmPerDegAtLat(pt.lat);
  const mPerDegLat = kmPerDegLat * 1000;
  const mPerDegLng = kmPerDegLng * 1000;

  const ax = (a.lng - pt.lng) * mPerDegLng;
  const ay = (a.lat - pt.lat) * mPerDegLat;
  const bx = (b.lng - pt.lng) * mPerDegLng;
  const by = (b.lat - pt.lat) * mPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  let t = 0;
  if (lenSq > 1e-6) {
    t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  }
  const px = ax + t * dx;
  const py = ay + t * dy;
  return { distMeters: Math.sqrt(px * px + py * py), t };
}

/**
 * Computes road-geometry metrics for the active navigation leg & upcoming turn.
 */
export function computeStepGeometryMetrics(
  gps: LatLngPoint,
  currentStep: RouteStepItem,
  nextStep: RouteStepItem | null,
  routePath: LatLngPoint[],
  totalRouteMeters: number
): StepGeometryMetrics {
  const routeProg = computeRoadRouteProgress(gps, routePath, totalRouteMeters);
  const crossTrackRouteMeters = routeProg.crossTrackKm * 1000;

  // Direct distance to end of active step (the upcoming turning point)
  let distanceToTurnMeters = currentStep.endLocation
    ? haversineDistanceKm(gps, currentStep.endLocation) * 1000
    : currentStep.distanceMeters;

  // If step has both endpoints, refine distance-to-turn using road polyline progress when aligned
  if (currentStep.startLocation && currentStep.endLocation && routePath.length >= 2) {
    const endProg = computeRoadRouteProgress(
      currentStep.endLocation,
      routePath,
      totalRouteMeters
    );
    const roadDeltaMeters = (routeProg.remainingRoadKm - endProg.remainingRoadKm) * 1000;
    // Use road-matched distance along the curve whenever valid and sane (prevents curve shortcuts)
    if (
      roadDeltaMeters >= 0 &&
      roadDeltaMeters <= Math.max(currentStep.distanceMeters * 1.4, distanceToTurnMeters * 1.8 + 120)
    ) {
      distanceToTurnMeters = Math.max(roadDeltaMeters, 0);
      // Wait: if user is very close (< 90m) to the junction, take min/blend with direct junction radius
      // so slight polyline quantization never delays the turning-point prompt.
      if (currentStep.endLocation) {
        const directM = haversineDistanceKm(gps, currentStep.endLocation) * 1000;
        if (directM < 120) {
          distanceToTurnMeters = Math.min(distanceToTurnMeters, directM);
        }
      }
    }
  }

  let crossTrackCurrentStepMeters = crossTrackRouteMeters;
  if (currentStep.startLocation && currentStep.endLocation) {
    crossTrackCurrentStepMeters = pointToSegmentMeters(
      gps,
      currentStep.startLocation,
      currentStep.endLocation
    ).distMeters;
  }

  let crossTrackNextStepMeters = Infinity;
  if (nextStep?.startLocation && nextStep?.endLocation) {
    crossTrackNextStepMeters = pointToSegmentMeters(
      gps,
      nextStep.startLocation,
      nextStep.endLocation
    ).distMeters;
  }

  const currentStepBearingDeg =
    currentStep.startLocation && currentStep.endLocation &&
    haversineDistanceKm(currentStep.startLocation, currentStep.endLocation) > 0.008
      ? computeInitialBearingDeg(currentStep.startLocation, currentStep.endLocation)
      : null;

  const nextStepBearingDeg =
    nextStep?.startLocation && nextStep?.endLocation &&
    haversineDistanceKm(nextStep.startLocation, nextStep.endLocation) > 0.008
      ? computeInitialBearingDeg(nextStep.startLocation, nextStep.endLocation)
      : null;

  return {
    distanceToTurnMeters,
    crossTrackRouteMeters,
    crossTrackCurrentStepMeters,
    crossTrackNextStepMeters,
    currentStepBearingDeg,
    nextStepBearingDeg,
  };
}

/**
 * Evaluates whether the user is approaching the turn, inside the junction turn window,
 * has physically completed the turn onto the next leg, missed the turn, or drifted off-route.
 */
export function evaluateTurnProgress(params: {
  gps: GpsTelemetry;
  currentStep: RouteStepItem;
  nextStep: RouteStepItem | null;
  routePath: LatLngPoint[];
  totalRouteMeters: number;
  turnWindowArmed: boolean;
  stepsRemainingCount: number;
}): TurnEvaluationResult {
  const { gps, currentStep, nextStep, routePath, totalRouteMeters, turnWindowArmed } = params;
  const metrics = computeStepGeometryMetrics(
    gps,
    currentStep,
    nextStep,
    routePath,
    totalRouteMeters
  );

  const accuracyM = gps.accuracy ?? 45;
  const turnRadiusMeters = Math.min(68, Math.max(38, accuracyM * 0.75));
  const headingDeltaToNextDeg =
    gps.heading !== null &&
    gps.heading !== undefined &&
    metrics.nextStepBearingDeg !== null
      ? smallestAngleDiffDeg(gps.heading, metrics.nextStepBearingDeg)
      : null;

  // Reject turn state transitions if GPS fix is too coarse (poor indoor/IP accuracy)
  if (accuracyM > 140) {
    return {
      outcome: 'follow_step',
      metrics,
      turnRadiusMeters,
      headingDeltaToNextDeg,
    };
  }

  const distToTurnM = metrics.distanceToTurnMeters;
  const speedMs = gps.speedMs ?? 0;

  // 1. If we haven't entered the junction turn window yet
  if (!turnWindowArmed) {
    if (nextStep && distToTurnM <= turnRadiusMeters) {
      return {
        outcome: 'arm_turn_window',
        metrics,
        turnRadiusMeters,
        headingDeltaToNextDeg,
      };
    }

    // Check if user already crossed cleanly onto the next leg right near a wide intersection
    if (
      nextStep &&
      distToTurnM <= Math.max(85, turnRadiusMeters * 1.4) &&
      metrics.crossTrackNextStepMeters <= 32 &&
      metrics.crossTrackCurrentStepMeters > 42 &&
      (headingDeltaToNextDeg === null || headingDeltaToNextDeg <= 48)
    ) {
      return {
        outcome: 'turn_completed',
        metrics,
        turnRadiusMeters,
        headingDeltaToNextDeg,
      };
    }

    // Off-route check while cruising mid-leg
    const offRouteLimitM = Math.max(135, Math.min(260, accuracyM * 1.7 + 70));
    if (routePath.length >= 2 && metrics.crossTrackRouteMeters > offRouteLimitM) {
      return {
        outcome: 'off_route',
        metrics,
        turnRadiusMeters,
        headingDeltaToNextDeg,
      };
    }

    return {
      outcome: 'follow_step',
      metrics,
      turnRadiusMeters,
      headingDeltaToNextDeg,
    };
  }

  // 2. Turn window IS armed (user reached the turning point — verify actual turn completion vs missed turn)
  if (!nextStep) {
    return {
      outcome: 'follow_step',
      metrics,
      turnRadiusMeters,
      headingDeltaToNextDeg,
    };
  }

  const directDistFromJunctionM = currentStep.endLocation
    ? haversineDistanceKm(gps, currentStep.endLocation) * 1000
    : distToTurnM;

  // Confirm turn completed once user clears the junction AND aligns with the next road segment
  const clearedJunction = directDistFromJunctionM > Math.max(32, turnRadiusMeters * 0.72);
  const alignedWithNextCorridor =
    metrics.crossTrackNextStepMeters <= Math.max(48, accuracyM * 0.7) &&
    metrics.crossTrackNextStepMeters < metrics.crossTrackCurrentStepMeters + 8;
  const headingMatchesNext =
    headingDeltaToNextDeg === null || speedMs < 1.2 || headingDeltaToNextDeg <= 58;

  if (clearedJunction && alignedWithNextCorridor && headingMatchesNext) {
    return {
      outcome: 'turn_completed',
      metrics,
      turnRadiusMeters,
      headingDeltaToNextDeg,
    };
  }

  // Detect missed turn: user travelled significantly past junction away from next leg & off route
  const missedDistLimit = Math.max(80, Math.min(180, accuracyM * 1.35 + 45));
  const headingDiverged =
    headingDeltaToNextDeg !== null && speedMs >= 1.5 && headingDeltaToNextDeg > 65;

  if (
    directDistFromJunctionM > missedDistLimit &&
    (metrics.crossTrackRouteMeters > missedDistLimit * 0.85 ||
      (metrics.crossTrackNextStepMeters > missedDistLimit && headingDiverged))
  ) {
    return {
      outcome: 'missed_turn',
      metrics,
      turnRadiusMeters,
      headingDeltaToNextDeg,
    };
  }

  return {
    outcome: 'follow_step',
    metrics,
    turnRadiusMeters,
    headingDeltaToNextDeg,
  };
}

/**
 * Automatically skips announcement thresholds that exceed the step's actual length
 * so close turns never trigger late or out-of-order distance cues.
 */
export function shouldSkipDistanceThreshold(
  stepDistanceMeters: number,
  threshold: AnnouncementThresholdKey
): boolean {
  switch (threshold) {
    case '3km':
      return stepDistanceMeters < 3400;
    case '1km':
      return stepDistanceMeters < 1200;
    case '500m':
      return stepDistanceMeters < 600;
    case '100m':
      return stepDistanceMeters < 145;
    case 'turn_now':
    default:
      return false;
  }
}

export interface ThresholdTriggerCandidate {
  key: AnnouncementThresholdKey;
  triggerDistanceMeters: number;
}

const ORDERED_THRESHOLDS: Array<{
  key: AnnouncementThresholdKey;
  minDistM: number;
  maxDistM: number;
}> = [
  // Ordered closest-first so if user starts mid-step, only the nearest valid threshold triggers
  { key: 'turn_now', minDistM: 0, maxDistM: 68 },
  { key: '100m', minDistM: 68.1, maxDistM: 140 },
  { key: '500m', minDistM: 320, maxDistM: 560 },
  { key: '1km', minDistM: 760, maxDistM: 1150 },
  { key: '3km', minDistM: 2550, maxDistM: 3350 },
];

export function selectThresholdForPosition(params: {
  distanceToTurnMeters: number;
  turnRadiusMeters: number;
  stepDistanceMeters: number;
  enabledConfig: AnnouncementDistancesConfig;
  alreadyFiredForStep: Set<string>;
  stepIndex: number;
}): AnnouncementThresholdKey | null {
  const {
    distanceToTurnMeters,
    turnRadiusMeters,
    stepDistanceMeters,
    enabledConfig,
    alreadyFiredForStep,
    stepIndex,
  } = params;

  for (const item of ORDERED_THRESHOLDS) {
    if (!enabledConfig[item.key]) continue;
    const token = `${stepIndex}:${item.key}`;
    if (alreadyFiredForStep.has(token)) continue;

    if (item.key === 'turn_now') {
      if (distanceToTurnMeters <= turnRadiusMeters) {
        return 'turn_now';
      }
      continue;
    }

    if (shouldSkipDistanceThreshold(stepDistanceMeters, item.key)) continue;

    if (distanceToTurnMeters >= item.minDistM && distanceToTurnMeters <= item.maxDistM) {
      return item.key;
    }
  }

  return null;
}

function extractConciseActionPhrase(step: RouteStepItem): string {
  const maneuver = String(step.maneuver || '').toUpperCase();
  const clean = normalizeSpokenNavigationText(step.instruction);
  const lower = clean.toLowerCase();

  if (maneuver.includes('UTURN')) return 'make a U-turn';
  if (maneuver === 'TURN_SLIGHT_LEFT') return 'keep slight left';
  if (maneuver === 'TURN_SHARP_LEFT') return 'make a sharp left turn';
  if (maneuver.includes('LEFT')) return 'turn left';
  if (maneuver === 'TURN_SLIGHT_RIGHT') return 'keep slight right';
  if (maneuver === 'TURN_SHARP_RIGHT') return 'make a sharp right turn';
  if (maneuver.includes('RIGHT')) return 'turn right';
  if (maneuver.includes('ROUNDABOUT')) return 'enter the roundabout';
  if (maneuver.includes('RAMP')) return 'take the exit ramp';
  if (maneuver.includes('MERGE')) return 'merge ahead';
  if (maneuver.includes('FERRY')) return 'take the ferry';

  if (/\bturn left\b/.test(lower)) return 'turn left';
  if (/\bturn right\b/.test(lower)) return 'turn right';
  if (/\bkeep left\b/.test(lower)) return 'keep left';
  if (/\bkeep right\b/.test(lower)) return 'keep right';
  if (/\bexit\b/.test(lower)) return 'take the exit';
  if (/\broundabout\b/.test(lower)) return 'enter the roundabout';
  if (/\bu-turn\b/.test(lower)) return 'make a U-turn';

  if (!clean) return 'continue straight';
  return clean.charAt(0).toLowerCase() + clean.slice(1);
}

function capitalize(s: string): string {
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatRoundedMetersOrKm(meters: number): {
  value: string;
  unit: 'km' | 'm';
  spokenEn: string;
} {
  if (meters >= 900) {
    const km = meters / 1000;
    const rounded = km >= 5 ? String(Math.round(km)) : km.toFixed(1).replace(/\.0$/, '');
    const plural = rounded === '1' ? 'kilometre' : 'kilometres';
    return { value: rounded, unit: 'km', spokenEn: `${rounded} ${plural}` };
  }
  const mRounded = Math.max(50, Math.round(meters / 50) * 50);
  return { value: String(mRounded), unit: 'm', spokenEn: `${mRounded} metres` };
}

export function buildVoicePromptForEvent(params: {
  event:
    | 'leg_start'
    | '3km'
    | '1km'
    | '500m'
    | '100m'
    | 'turn_now'
    | 'missed_turn'
    | 'off_route'
    | 'arrived';
  language: VoiceLanguageChoice;
  currentStep?: RouteStepItem | null;
  nextStep?: RouteStepItem | null;
  distanceMeters?: number;
  destinationLabel?: string;
}): string {
  const { event, language, currentStep, nextStep, distanceMeters, destinationLabel } = params;
  const langPrefix = language.split('-')[0];

  if (event === 'missed_turn') {
    switch (langPrefix) {
      case 'fr':
        return 'Vous avez manqué le virage. Calcul d’un nouvel itinéraire.';
      case 'es':
        return 'Te pasaste el giro. Buscando una nueva ruta.';
      case 'de':
        return 'Sie haben die Abbiegung verpasst. Neue Route wird berechnet.';
      case 'pt':
        return 'Você perdeu a curva. Calculando uma nova rota.';
      case 'ar':
        return 'لقد فاتك المنعطف. جاري البحث عن مسار جديد.';
      default:
        return 'You missed the turn. Finding a new route.';
    }
  }

  if (event === 'off_route') {
    switch (langPrefix) {
      case 'fr':
        return 'Vous êtes hors de l’itinéraire. Calcul d’un nouvel itinéraire.';
      case 'es':
        return 'Estás fuera de la ruta. Buscando una nueva ruta.';
      case 'de':
        return 'Sie haben die Route verlassen. Neue Route wird berechnet.';
      case 'pt':
        return 'Você saiu da rota. Calculando uma nova rota.';
      case 'ar':
        return 'أنت خارج المسار. جاري البحث عن مسار جديد.';
      default:
        return 'You are off the route. Finding a new route.';
    }
  }

  if (event === 'arrived') {
    switch (langPrefix) {
      case 'fr':
        return destinationLabel
          ? `Vous êtes arrivé à votre destination, ${destinationLabel}.`
          : 'Vous êtes arrivé à votre destination.';
      case 'es':
        return destinationLabel
          ? `Has llegado a tu destino, ${destinationLabel}.`
          : 'Has llegado a tu destino.';
      case 'de':
        return destinationLabel
          ? `Sie haben Ihr Ziel erreicht, ${destinationLabel}.`
          : 'Sie haben Ihr Ziel erreicht.';
      case 'pt':
        return destinationLabel
          ? `Você chegou ao seu destino, ${destinationLabel}.`
          : 'Você chegou ao seu destino.';
      case 'ar':
        return 'لقد وصلت إلى وجهتك.';
      default:
        return 'You have arrived at your destination.';
    }
  }

  const upcomingStep = nextStep || currentStep;
  const actionEn = upcomingStep ? extractConciseActionPhrase(upcomingStep) : 'continue straight';

  if (event === 'turn_now') {
    switch (langPrefix) {
      case 'fr':
        return `Maintenant, ${actionEn}.`;
      case 'es':
        return `Ahora, ${actionEn}.`;
      case 'de':
        return `Jetzt ${actionEn}.`;
      case 'pt':
        return `Agora, ${actionEn}.`;
      case 'ar':
        return `الآن، ${actionEn}.`;
      default:
        return `Now ${actionEn}.`;
    }
  }

  if (event === '100m' || event === '500m') {
    const metersText = event === '100m' ? '100' : '500';
    switch (langPrefix) {
      case 'fr':
        return `Dans ${metersText} mètres, ${actionEn}.`;
      case 'es':
        return `En ${metersText} metros, ${actionEn}.`;
      case 'de':
        return `In ${metersText} Metern ${actionEn}.`;
      case 'pt':
        return `Em ${metersText} metros, ${actionEn}.`;
      case 'ar':
        return `بعد ${metersText} متر، ${actionEn}.`;
      default:
        return `${capitalize(actionEn)} in ${metersText} metres.`;
    }
  }

  if (event === '1km') {
    switch (langPrefix) {
      case 'fr':
        return `Dans 1 kilomètre, préparez-vous à ${actionEn}.`;
      case 'es':
        return `En 1 kilómetro, prepárate para ${actionEn}.`;
      case 'de':
        return `In 1 Kilometer vorbereiten auf: ${actionEn}.`;
      case 'pt':
        return `Em 1 quilômetro, prepare-se para ${actionEn}.`;
      case 'ar':
        return `بعد كيلومتر واحد، استعد لـ ${actionEn}.`;
      default:
        return `In 1 kilometre, prepare to ${actionEn}.`;
    }
  }

  // event === '3km' or 'leg_start'
  const rawMeters = distanceMeters ?? currentStep?.distanceMeters ?? 1000;
  const distFmt = formatRoundedMetersOrKm(event === '3km' ? 3000 : rawMeters);
  const legDistSpoken =
    event === '3km' ? '3 kilometres' : formatDistanceSpoken(rawMeters) || distFmt.spokenEn;

  const isStraightLike =
    !currentStep ||
    /\b(continue|head|go straight|straight)\b/i.test(currentStep.instruction) ||
    currentStep.maneuver === 'DEPART' ||
    currentStep.maneuver === 'STRAIGHT';

  if (event === '3km' || isStraightLike) {
    switch (langPrefix) {
      case 'fr':
        return `Continuez tout droit sur ${distFmt.value} ${distFmt.unit === 'km' ? 'kilomètres' : 'mètres'}.`;
      case 'es':
        return `Continúa recto durante ${distFmt.value} ${distFmt.unit === 'km' ? 'kilómetros' : 'metros'}.`;
      case 'de':
        return `Fahren Sie ${distFmt.value} ${distFmt.unit === 'km' ? 'Kilometer' : 'Meter'} geradeaus weiter.`;
      case 'pt':
        return `Siga em frente por ${distFmt.value} ${distFmt.unit === 'km' ? 'quilômetros' : 'metros'}.`;
      case 'ar':
        return `استمر مباشرة لمسافة ${distFmt.value} ${distFmt.unit === 'km' ? 'كيلومترات' : 'متر'}.`;
      default:
        return `Continue straight for ${legDistSpoken}.`;
    }
  }

  const cleanInst = normalizeSpokenNavigationText(currentStep.instruction);
  return `${cleanInst} for ${legDistSpoken}.`;
}
