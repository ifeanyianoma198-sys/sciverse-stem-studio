import {
  ComputedRouteOption,
  GpsNavigationPrefs,
  GpsSectionId,
  JourneyRecord,
  QuickPlaceShortcut,
  QuickShortcutSlot,
  RouteEndpoint,
  RoutePriorityChoice,
  SavedLocationPin,
  TravelModeChoice,
} from '../components/gps/gpsTypes';

const JOURNEY_STORAGE_KEY = 'sciverse_gps_journeys_v1';
const SAVED_PINS_STORAGE_KEY = 'sciverse_gps_saved_pins_v1';
const ACTIVE_ROUTE_SESSION_KEY = 'sciverse_gps_active_route_v1';
const QUICK_SHORTCUTS_STORAGE_KEY = 'sciverse_gps_shortcuts_v1';
const GPS_PREFS_STORAGE_KEY = 'sciverse_gps_prefs_v1';

export const DEFAULT_GPS_PREFS: GpsNavigationPrefs = {
  followCamera: false,
  headingUp: false,
  speedLimitKmh: 80,
  speedAlertEnabled: false,
  wakeLockEnabled: true,
  nightHudMode: false,
  showTraffic: true,
};

export interface ActiveRouteSession {
  routeOriginEp: RouteEndpoint | null;
  routeDestEp: RouteEndpoint | null;
  waypoints: Array<RouteEndpoint | null>;
  travelMode: TravelModeChoice;
  routePriority?: RoutePriorityChoice;
  avoidTolls: boolean;
  avoidHighways: boolean;
  routeTriggerSeq: number;
  computedRoutes: ComputedRouteOption[];
  selectedRouteIndex: number;
  activeStepIndex: number;
  customSpeedKmh: number;
  activeSection: GpsSectionId;
  wasLiveTracking: boolean;
  tripStartedAt: number | null;
  tripDistanceKm: number;
  tripDurationSec: number;
  maxSpeedMs: number;
  savedAt: number;
}

export function loadActiveRouteSession(): ActiveRouteSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_ROUTE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as ActiveRouteSession;
  } catch {
    return null;
  }
}

export function saveActiveRouteSession(session: ActiveRouteSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_ROUTE_SESSION_KEY, JSON.stringify(session));
  } catch {
    // If quota exceeded due to large multi-route paths, compact path density and retry
    try {
      const compacted: ActiveRouteSession = {
        ...session,
        computedRoutes: (session.computedRoutes || []).map((rt) => ({
          ...rt,
          path:
            rt.path.length > 350
              ? rt.path.filter((_, idx) => idx % Math.ceil(rt.path.length / 350) === 0 || idx === rt.path.length - 1)
              : rt.path,
        })),
      };
      window.localStorage.setItem(ACTIVE_ROUTE_SESSION_KEY, JSON.stringify(compacted));
    } catch {
      // ignore storage quota errors
    }
  }
}

export function clearActiveRouteSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACTIVE_ROUTE_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function loadQuickShortcuts(): QuickPlaceShortcut[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUICK_SHORTCUTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        (item.slot === 'home' || item.slot === 'work' || item.slot === 'school') &&
        item.location &&
        Number.isFinite(item.location.lat) &&
        Number.isFinite(item.location.lng)
    );
  } catch {
    return [];
  }
}

export function saveQuickShortcut(shortcut: QuickPlaceShortcut): QuickPlaceShortcut[] {
  const existing = loadQuickShortcuts().filter((s) => s.slot !== shortcut.slot);
  const next = [...existing, shortcut];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUICK_SHORTCUTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export function removeQuickShortcut(slot: QuickShortcutSlot): QuickPlaceShortcut[] {
  const next = loadQuickShortcuts().filter((s) => s.slot !== slot);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUICK_SHORTCUTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export function loadGpsPrefs(): GpsNavigationPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_GPS_PREFS };
  try {
    const raw = window.localStorage.getItem(GPS_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GPS_PREFS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_GPS_PREFS };
    return { ...DEFAULT_GPS_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_GPS_PREFS };
  }
}

export function saveGpsPrefs(prefs: GpsNavigationPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GPS_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadJourneyHistory(): JourneyRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(JOURNEY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string');
  } catch {
    return [];
  }
}

export function persistJourneyHistory(items: JourneyRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(JOURNEY_STORAGE_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // ignore quota errors
  }
}

export function saveJourneyRecord(record: JourneyRecord): JourneyRecord[] {
  const existing = loadJourneyHistory().filter((r) => r.id !== record.id);
  const next = [record, ...existing];
  persistJourneyHistory(next);
  return next;
}

export function toggleFavoriteJourney(id: string): JourneyRecord[] {
  const next = loadJourneyHistory().map((item) =>
    item.id === id ? { ...item, isFavorite: !item.isFavorite } : item
  );
  persistJourneyHistory(next);
  return next;
}

export function deleteJourneyRecord(id: string): JourneyRecord[] {
  const next = loadJourneyHistory().filter((item) => item.id !== id);
  persistJourneyHistory(next);
  return next;
}

// Note: Only coordinate/label metadata is ever persisted — never Place Photos or imagery URIs.
export function loadSavedPins(): SavedLocationPin[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_PINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string' && item.location);
  } catch {
    return [];
  }
}

export function persistSavedPins(pins: SavedLocationPin[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVED_PINS_STORAGE_KEY, JSON.stringify(pins.slice(0, 40)));
  } catch {
    // ignore
  }
}

export function addSavedPin(pin: SavedLocationPin): SavedLocationPin[] {
  const filtered = loadSavedPins().filter(
    (p) =>
      p.id !== pin.id &&
      (Math.abs(p.location.lat - pin.location.lat) > 0.0001 ||
        Math.abs(p.location.lng - pin.location.lng) > 0.0001)
  );
  const next = [pin, ...filtered];
  persistSavedPins(next);
  return next;
}

export function removeSavedPin(id: string): SavedLocationPin[] {
  const next = loadSavedPins().filter((p) => p.id !== id);
  persistSavedPins(next);
  return next;
}

