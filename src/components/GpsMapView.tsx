import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  ColorScheme,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ArrowLeft,
  Settings,
  Car,
  Footprints,
  TrainFront,
  Bike,
  Plus,
  Minus,
  Fuel,
  LayoutGrid,
  Navigation,
  LocateFixed,
  Search,
  MapPin,
  Route as RouteIcon,
  Compass,
  Loader2,
  X,
  AlertCircle,
  Radio,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Gauge,
  Eye,
  ExternalLink,
  History,
  Ruler,
  RotateCcw,
  Bookmark,
  Share2,
  Check,
  Trash2,
  Box,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Moon,
  Sun,
  Crosshair,
  Square,
  AlertTriangle,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import {
  AnnouncementDistancesConfig,
  AnnouncementThresholdKey,
  ComputedRouteOption,
  DestinationWeatherSummary,
  DynamicJourneySnapshot,
  GpsFixSource,
  GpsNavigationPrefs,
  GpsSectionId,
  GpsTelemetry,
  JourneyRecord,
  LatLngPoint,
  MapLayerChoice,
  MapPickTarget,
  MeasurementToolMode,
  PlacePhotoItem,
  QuickPlaceShortcut,
  QuickShortcutSlot,
  RouteEndpoint,
  RoutePriorityChoice,
  RouteStepItem,
  SavedLocationPin,
  SelectedMapPlace,
  SpeedSample,
  SpeedSource,
  SpeedTrend,
  TrafficSpeedIntervalItem,
  TravelModeChoice,
} from './gps/gpsTypes';
import {
  calculateCustomSpeedMetrics,
  calculateDynamicJourneySnapshot,
  compassLabel,
  computeInitialBearingDeg,
  computeRollingAverageSpeed,
  formatClockTime,
  formatDurationMs,
  geodesicPolygonAreaSqM,
  getModeSpeedBounds,
  haversineDistanceKm,
  notifyIfQuotaError,
  pathDistanceKm,
  polygonPerimeterKm,
  serializePoint,
} from './gps/gpsMath';
import {
  ActiveRouteSession,
  addSavedPin,
  clearActiveRouteSession,
  deleteJourneyRecord,
  loadActiveRouteSession,
  loadGpsPrefs,
  loadJourneyHistory,
  loadQuickShortcuts,
  loadSavedPins,
  removeQuickShortcut,
  removeSavedPin,
  saveActiveRouteSession,
  saveGpsPrefs,
  saveJourneyRecord,
  saveQuickShortcut,
  toggleFavoriteJourney,
} from '../services/gpsJourneyStorage';
import { usePlaceAutocomplete } from './gps/usePlaceAutocomplete';
import { parseGpsVoiceCommand, resolveTextQueryToEndpoint } from './gps/gpsVoiceCommandParser';
import { RouteAndSpeedPanel } from './gps/RouteAndSpeedPanel';
import { LiveNavigationDashboard } from './gps/LiveNavigationDashboard';
import {
  GpsJourneyHistoryPanel,
  GpsMapToolsPanel,
  GpsSpeedometerPanel,
  GpsVoiceAssistantPanel,
} from './gps/VoiceSpeedHistoryToolsPanels';
import {
  buildVoicePromptForEvent,
  DEFAULT_ANNOUNCEMENT_DISTANCES,
  evaluateTurnProgress,
  selectThresholdForPosition,
} from './gps/turnByTurnEngine';
import {
  formatCoPilotStepCue,
  formatDistanceSpoken,
  useGpsVoiceAssistant,
} from './gps/useGpsVoiceAssistant';

const DEFAULT_FALLBACK_CENTER: LatLngPoint = { lat: 6.5244, lng: 3.3792 };

const NEARBY_CATEGORIES = [
  { id: 'gas_station', label: 'Filling Stations', types: ['gas_station'] },
  { id: 'hospital', label: 'Hospitals', types: ['hospital'] },
  { id: 'library', label: 'Libraries', types: ['library'] },
  { id: 'university', label: 'Universities', types: ['university', 'school'] },
  { id: 'cafe', label: 'Study Cafes', types: ['cafe'] },
  { id: 'transit_station', label: 'Transit', types: ['transit_station'] },
];

const MAP_LAYERS: Array<{ id: MapLayerChoice; label: string }> = [
  { id: 'roadmap', label: 'Standard' },
  { id: 'terrain', label: 'Terrain' },
  { id: 'satellite', label: 'Satellite' },
  { id: 'hybrid', label: 'Satellite Labels' },
];

const GPS_SECTIONS: Array<{ id: GpsSectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'live', label: 'Live Map', icon: MapPin },
  { id: 'route', label: 'Route Planner', icon: RouteIcon },
  { id: 'voice', label: 'Voice Co-Pilot', icon: Volume2 },
  { id: 'speed', label: 'Speedometer', icon: Gauge },
  { id: 'history', label: 'Journey History', icon: History },
  { id: 'tools', label: 'Map Tools', icon: Ruler },
];

function mapPlacePhotos(photos?: google.maps.places.Photo[] | null): PlacePhotoItem[] {
  if (!photos || photos.length === 0) return [];
  return photos.slice(0, 8).map((p) => ({
    url: p.getURI({ maxWidth: 1000, maxHeight: 720 }),
    thumbUrl: p.getURI({ maxWidth: 420, maxHeight: 300 }),
    attributions: (p.authorAttributions || []).map((a) => ({
      displayName: a.displayName || 'Google Maps Contributor',
      uri: a.uri ?? null,
    })),
    googleMapsUri: p.googleMapsURI ?? null,
  }));
}

function getBrowserPositionAsync(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

interface ApproxNetworkLocation {
  lat: number;
  lng: number;
  label: string;
  accuracyMeters: number;
}

async function fetchApproximateNetworkLocation(): Promise<ApproxNetworkLocation | null> {
  const endpoints = [
    '/api/ip-location',
    'https://get.geojs.io/v1/ip/geo.json',
    'https://ipwho.is/',
  ];
  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!resp.ok) continue;
      const data: any = await resp.json();
      if (data?.success === false || data?.error) continue;
      const lat = Number(data?.lat ?? data?.latitude);
      const lng = Number(data?.lng ?? data?.longitude ?? data?.lon);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        const label = [data?.city, data?.country_name || data?.country].filter(Boolean).join(', ');
        return {
          lat,
          lng,
          label,
          accuracyMeters: Number(data?.accuracyMeters) || 5000,
        };
      }
    } catch {
      // try next
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

interface ReverseGeoResult {
  formattedAddress: string;
  street?: string;
  neighborhood?: string;
  city?: string;
  region?: string;
  country?: string;
}

async function reverseGeocodePoint(pt: LatLngPoint): Promise<ReverseGeoResult | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const resp = await fetch(
      `/api/reverse-geocode?lat=${encodeURIComponent(String(pt.lat))}&lng=${encodeURIComponent(String(pt.lng))}`,
      { cache: 'no-store', signal: controller.signal }
    );
    if (!resp.ok) return null;
    const data: any = await resp.json();
    if (data?.formattedAddress) {
      return {
        formattedAddress: String(data.formattedAddress),
        street: data.street ? String(data.street) : undefined,
        neighborhood: data.neighborhood ? String(data.neighborhood) : undefined,
        city: data.city ? String(data.city) : undefined,
        region: data.region ? String(data.region) : undefined,
        country: data.country ? String(data.country) : undefined,
      };
    }
  } catch {
    // ignore
  } finally {
    clearTimeout(timer);
  }
  return null;
}

function latLngAltToPoint(loc: google.maps.LatLngAltitude | google.maps.LatLng | null | undefined): LatLngPoint | null {
  if (!loc) return null;
  if (typeof (loc as any).lat === 'function') {
    return { lat: (loc as any).lat(), lng: (loc as any).lng() };
  }
  const lat = Number((loc as any).lat);
  const lng = Number((loc as any).lng);
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  return null;
}

function extractComputedRoutes(
  routes: google.maps.routes.Route[],
  hasTrafficData: boolean = true
): ComputedRouteOption[] {
  const mapped: ComputedRouteOption[] = routes.map((route, idx) => {
    const distanceMeters = route.distanceMeters ?? 0;
    const durationMillis = Number(route.durationMillis ?? route.staticDurationMillis ?? 0);
    const staticDurationMillis = Number(route.staticDurationMillis ?? durationMillis);
    const trafficDelayMillis = Math.max(0, durationMillis - staticDurationMillis);

    const path: LatLngPoint[] = (route.path || [])
      .map((p) => latLngAltToPoint(p))
      .filter((p): p is LatLngPoint => Boolean(p));

    const trafficIntervals: TrafficSpeedIntervalItem[] = [];
    const rawIntervals = route.travelAdvisory?.speedReadingIntervals || [];
    for (const iv of rawIntervals) {
      const startIdx = Number(iv.startPolylinePointIndex ?? 0);
      const endIdx = Number(iv.endPolylinePointIndex ?? 0);
      const spd = String(iv.speed || 'NORMAL').toUpperCase();
      if (
        Number.isFinite(startIdx) &&
        Number.isFinite(endIdx) &&
        endIdx > startIdx &&
        (spd === 'NORMAL' || spd === 'SLOW' || spd === 'TRAFFIC_JAM')
      ) {
        trafficIntervals.push({ startIdx, endIdx, speed: spd });
      }
    }

    const steps: RouteStepItem[] = [];
    (route.legs || []).forEach((leg) => {
      (leg.steps || []).forEach((st) => {
        const sMeters = st.distanceMeters ?? 0;
        const sDurMs = Number(st.staticDurationMillis ?? 0);
        steps.push({
          index: steps.length,
          instruction: st.instructions || 'Continue along route',
          distanceMeters: sMeters,
          distanceText:
            st.localizedValues?.distance ||
            (sMeters >= 1000 ? `${(sMeters / 1000).toFixed(1)} km` : `${sMeters} m`),
          durationMillis: sDurMs,
          durationText:
            st.localizedValues?.staticDuration || `${Math.max(1, Math.round(sDurMs / 60000))} min`,
          maneuver: st.maneuver || 'STRAIGHT',
          startLocation: latLngAltToPoint(st.startLocation),
          endLocation: latLngAltToPoint(st.endLocation),
          travelMode: String(st.travelMode || ''),
        });
      });
    });

    const vp = route.viewport;
    let viewportBounds: ComputedRouteOption['viewportBounds'] = null;
    if (vp) {
      const ne = vp.getNorthEast();
      const sw = vp.getSouthWest();
      viewportBounds = {
        north: ne.lat(),
        east: ne.lng(),
        south: sw.lat(),
        west: sw.lng(),
      };
    }

    const mins = Math.max(1, Math.round(durationMillis / 60000));
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    const fallbackDuration = hrs > 0 ? `${hrs} hr ${remM} min` : `${mins} min`;

    return {
      index: idx,
      summaryDescription: route.description || '',
      routeLabels: (route.routeLabels || []).map(String),
      distanceMeters,
      distanceText:
        route.localizedValues?.distance || `${(distanceMeters / 1000).toFixed(1)} km`,
      durationMillis,
      staticDurationMillis,
      durationText: route.localizedValues?.duration || fallbackDuration,
      trafficDelayMillis,
      hasTrafficData,
      ...(trafficIntervals.length > 0 ? { trafficIntervals } : {}),
      warnings: route.warnings || [],
      path,
      steps,
      viewportBounds,
    };
  });

  // Merge essentially identical routes (e.g. when SHORTER_DISTANCE matches DEFAULT_ROUTE)
  const deduped: ComputedRouteOption[] = [];
  for (const rt of mapped) {
    const match = deduped.find(
      (existing) =>
        Math.abs(existing.distanceMeters - rt.distanceMeters) <= 25 &&
        Math.abs(existing.durationMillis - rt.durationMillis) <= 5000 &&
        Math.abs(existing.path.length - rt.path.length) <= 3
    );
    if (match) {
      const mergedLabels = new Set([...match.routeLabels, ...rt.routeLabels]);
      match.routeLabels = Array.from(mergedLabels);
      if ((!match.trafficIntervals || match.trafficIntervals.length === 0) && rt.trafficIntervals?.length) {
        match.trafficIntervals = rt.trafficIntervals;
      }
    } else {
      deduped.push({ ...rt, index: deduped.length });
    }
  }
  return deduped;
}

async function fetchDirectOsrmClientFallback(
  origin: LatLngPoint,
  destination: LatLngPoint,
  travelMode: TravelModeChoice,
  waypoints: LatLngPoint[] = []
): Promise<ComputedRouteOption[]> {
  if (travelMode === 'TRANSIT') return [];
  const allPts = [origin, ...waypoints, destination];
  const coords = allPts.map((p) => `${p.lng},${p.lat}`).join(';');
  const query =
    waypoints.length === 0
      ? 'overview=full&geometries=geojson&steps=true&alternatives=3'
      : 'overview=full&geometries=geojson&steps=true&alternatives=false';
  const urls =
    travelMode === 'BICYCLING'
      ? [
          { url: `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${coords}?${query}`, speedMs: 0 },
          { url: `https://router.project-osrm.org/route/v1/driving/${coords}?${query}`, speedMs: 5.2 },
        ]
      : travelMode === 'WALKING'
        ? [
            { url: `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${coords}?${query}`, speedMs: 0 },
            { url: `https://router.project-osrm.org/route/v1/driving/${coords}?${query}`, speedMs: 1.35 },
          ]
        : [
            { url: `https://router.project-osrm.org/route/v1/driving/${coords}?${query}`, speedMs: 0 },
            { url: `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coords}?${query}`, speedMs: 0 },
          ];

  for (const item of urls) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 8500);
      const resp = await fetch(item.url, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!resp.ok) continue;
      const data: any = await resp.json();
      if (data?.code !== 'Ok' || !Array.isArray(data?.routes) || data.routes.length === 0) continue;

      return data.routes.map((rt: any, idx: number): ComputedRouteOption => {
        const distanceMeters = Math.round(Number(rt.distance || 0));
        const durationMillis =
          item.speedMs > 0
            ? Math.max(60_000, Math.round((distanceMeters / item.speedMs) * 1000))
            : Math.max(1000, Math.round(Number(rt.duration || 0) * 1000));
        const rawCoords: any[] = Array.isArray(rt?.geometry?.coordinates) ? rt.geometry.coordinates : [];
        const path = rawCoords
          .map((c) => ({ lat: Number(c[1]), lng: Number(c[0]) }))
          .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

        let north = -90;
        let south = 90;
        let east = -180;
        let west = 180;
        for (const p of path) {
          if (p.lat > north) north = p.lat;
          if (p.lat < south) south = p.lat;
          if (p.lng > east) east = p.lng;
          if (p.lng < west) west = p.lng;
        }
        const viewportBounds = path.length > 0 ? { north, south, east, west } : null;

        const steps: RouteStepItem[] = [];
        (rt.legs || []).forEach((leg: any) => {
          (leg.steps || []).forEach((st: any) => {
            const sMeters = Math.round(Number(st.distance || 0));
            const sDurMs =
              item.speedMs > 0
                ? Math.max(1000, Math.round((sMeters / item.speedMs) * 1000))
                : Math.max(1000, Math.round(Number(st.duration || 0) * 1000));
            const stCoords: any[] = Array.isArray(st?.geometry?.coordinates) ? st.geometry.coordinates : [];
            const firstCoord = stCoords[0];
            const lastCoord = stCoords[stCoords.length - 1];
            const mLoc = Array.isArray(st?.maneuver?.location) ? st.maneuver.location : null;
            const startLocation = firstCoord
              ? { lat: Number(firstCoord[1]), lng: Number(firstCoord[0]) }
              : mLoc
                ? { lat: Number(mLoc[1]), lng: Number(mLoc[0]) }
                : null;
            const endLocation = lastCoord
              ? { lat: Number(lastCoord[1]), lng: Number(lastCoord[0]) }
              : startLocation;
            const mType = String(st?.maneuver?.type || 'continue').toLowerCase();
            const modifier = String(st?.maneuver?.modifier || '').toLowerCase();
            const road = String(st?.name || '').trim();
            const suffix = road ? ` onto ${road}` : '';
            const instr =
              mType === 'arrive'
                ? 'Arrive at destination'
                : mType === 'depart'
                  ? `Head${modifier ? ` ${modifier}` : ''}${road ? ` on ${road}` : ''}`
                  : modifier.includes('straight')
                    ? `Continue straight${suffix}`
                    : `${mType === 'turn' ? 'Turn' : 'Continue'}${modifier ? ` ${modifier}` : ''}${suffix}`;
            const manv = modifier.includes('left')
              ? 'TURN_LEFT'
              : modifier.includes('right')
                ? 'TURN_RIGHT'
                : 'STRAIGHT';

            steps.push({
              index: steps.length,
              instruction: instr,
              distanceMeters: sMeters,
              distanceText: sMeters >= 1000 ? `${(sMeters / 1000).toFixed(1)} km` : `${sMeters} m`,
              durationMillis: sDurMs,
              durationText: `${Math.max(1, Math.round(sDurMs / 60000))} min`,
              maneuver: manv,
              startLocation,
              endLocation,
              travelMode,
            });
          });
        });

        const mins = Math.max(1, Math.round(durationMillis / 60000));
        const hrs = Math.floor(mins / 60);
        const remM = mins % 60;
        const durationText = hrs > 0 ? `${hrs} hr ${remM} min` : `${mins} min`;

        return {
          index: idx,
          summaryDescription:
            item.speedMs > 0 ? 'Open road network route' : 'Recommended route',
          routeLabels: idx === 0 ? ['DEFAULT_ROUTE'] : ['ROUTE_ALTERNATIVE'],
          distanceMeters,
          distanceText:
            distanceMeters >= 1000 ? `${(distanceMeters / 1000).toFixed(1)} km` : `${distanceMeters} m`,
          durationMillis,
          staticDurationMillis: durationMillis,
          durationText,
          trafficDelayMillis: 0,
          hasTrafficData: false,
          warnings:
            item.speedMs > 0
              ? ['Using connecting road corridors where dedicated lanes were unavailable — verify local access.']
              : [],
          path,
          steps,
          viewportBounds,
        };
      });
    } catch {
      // try next client mirror
    }
  }
  return [];
}

async function fetchRoadRouteFallback(
  origin: LatLngPoint,
  destination: LatLngPoint,
  travelMode: TravelModeChoice,
  waypoints: LatLngPoint[] = []
): Promise<{ routes: ComputedRouteOption[]; error?: string }> {
  try {
    const resp = await fetch('/api/route-road', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin, destination, travelMode, waypoints }),
    });
    const data: any = await resp.json().catch(() => null);
    if (resp.ok && Array.isArray(data?.routes) && data.routes.length > 0) {
      return { routes: data.routes as ComputedRouteOption[] };
    }
    if (resp.status === 422 && data?.error) {
      return { routes: [], error: String(data.error) };
    }
    // Proxy/backend unavailable or upstream error -> try direct browser CORS OSRM fallback
    const clientRoutes = await fetchDirectOsrmClientFallback(origin, destination, travelMode, waypoints);
    if (clientRoutes.length > 0) {
      return { routes: clientRoutes };
    }
    return {
      routes: [],
      error: data?.error ? String(data.error) : undefined,
    };
  } catch {
    const clientRoutes = await fetchDirectOsrmClientFallback(origin, destination, travelMode, waypoints);
    if (clientRoutes.length > 0) {
      return { routes: clientRoutes };
    }
    return { routes: [] };
  }
}

/* ==================== MAP LAYER & OVERLAY CONTROLLERS ==================== */

// Live Traffic Layer + 3D Tilt/Heading Imperative Camera Controller
const MapEnvironmentLayer: React.FC<{
  showTraffic: boolean;
  tiltDeg: number;
  headingDeg: number;
  gps: GpsTelemetry | null;
}> = ({ showTraffic, tiltDeg, headingDeg, gps }) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const accuracyCircleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map || !mapsLib) return;
    if (!trafficLayerRef.current) {
      trafficLayerRef.current = new mapsLib.TrafficLayer();
    }
    trafficLayerRef.current.setMap(showTraffic ? map : null);
    return () => {
      trafficLayerRef.current?.setMap(null);
    };
  }, [map, mapsLib, showTraffic]);

  useEffect(() => {
    if (!map) return;
    if (typeof (map as any).moveCamera === 'function') {
      (map as any).moveCamera({ tilt: tiltDeg, heading: headingDeg });
    } else {
      map.setTilt(tiltDeg);
      map.setHeading(headingDeg);
    }
  }, [map, tiltDeg, headingDeg]);

  useEffect(() => {
    if (!map || !mapsLib || !gps) {
      accuracyCircleRef.current?.setMap(null);
      return;
    }
    const radius = Math.min(Math.max(gps.accuracy ?? 25, 10), 2500);
    if (!accuracyCircleRef.current) {
      accuracyCircleRef.current = new mapsLib.Circle({
        map,
        center: { lat: gps.lat, lng: gps.lng },
        radius,
        strokeColor: '#38BDF8',
        strokeOpacity: 0.45,
        strokeWeight: 1.5,
        fillColor: '#38BDF8',
        fillOpacity: 0.12,
        clickable: false,
      });
    } else {
      accuracyCircleRef.current.setCenter({ lat: gps.lat, lng: gps.lng });
      accuracyCircleRef.current.setRadius(radius);
      accuracyCircleRef.current.setMap(map);
    }
  }, [map, mapsLib, gps]);

  useEffect(() => {
    return () => {
      accuracyCircleRef.current?.setMap(null);
      accuracyCircleRef.current = null;
    };
  }, []);

  return null;
};

// Multi-Route Polyline Renderer + Route Computation Layer
const MultiRouteOverlayLayer: React.FC<{
  origin: LatLngPoint | null;
  destination: LatLngPoint | null;
  waypoints: LatLngPoint[];
  travelMode: TravelModeChoice;
  avoidTolls: boolean;
  avoidHighways: boolean;
  showTraffic: boolean;
  routeTriggerSeq: number;
  routes: ComputedRouteOption[];
  selectedRouteIndex: number;
  onRoutesComputed: (routes: ComputedRouteOption[]) => void;
  onSelectRouteIndex: (idx: number) => void;
  onStatus: (loading: boolean, error: string | null) => void;
}> = ({
  origin,
  destination,
  waypoints,
  travelMode,
  avoidTolls,
  avoidHighways,
  showTraffic,
  routeTriggerSeq,
  routes,
  selectedRouteIndex,
  onRoutesComputed,
  onSelectRouteIndex,
  onStatus,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const mapsLib = useMapsLibrary('maps');

  const originKey = serializePoint(origin);
  const destKey = serializePoint(destination);
  const waypointsKey = waypoints
    .map((w) => serializePoint(w))
    .filter(Boolean)
    .join('|');
  const initialRequestKey =
    routes.length > 0 && originKey && destKey && routeTriggerSeq > 0
      ? `${originKey}|[${waypointsKey}]->${destKey}:${travelMode}:${avoidTolls}:${avoidHighways}:${routeTriggerSeq}`
      : null;

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(initialRequestKey);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<{ parsed: ComputedRouteOption[]; googleViewport: google.maps.LatLngBounds | null }>;
  } | null>(null);
  const didInitialBoundsFitRef = useRef<boolean>(false);

  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const waypointsRef = useRef(waypoints);
  const onRoutesRef = useRef(onRoutesComputed);
  const onStatusRef = useRef(onStatus);
  originRef.current = origin;
  destinationRef.current = destination;
  waypointsRef.current = waypoints;
  onRoutesRef.current = onRoutesComputed;
  onStatusRef.current = onStatus;

  // On mount with a restored active route from storage, smoothly frame the route on map
  useEffect(() => {
    if (!map || didInitialBoundsFitRef.current) return;
    if (routes.length > 0 && routes[selectedRouteIndex]?.viewportBounds) {
      didInitialBoundsFitRef.current = true;
      map.fitBounds(routes[selectedRouteIndex].viewportBounds!);
    }
  }, [map, routes, selectedRouteIndex]);

  useEffect(() => {
    if (!originKey || !destKey || routeTriggerSeq === 0) {
      lastFetchedKeyRef.current = null;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      onRoutesRef.current([]);
      onStatusRef.current(false, null);
      return;
    }

    if (!map) return;

    const requestKey = `${originKey}|[${waypointsKey}]->${destKey}:${travelMode}:${avoidTolls}:${avoidHighways}:${routeTriggerSeq}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    const origPt = originRef.current;
    const destPt = destinationRef.current;
    const wpsPt = waypointsRef.current;
    if (!origPt || !destPt) return;

    if (wpsPt.length === 0 && haversineDistanceKm(origPt, destPt) < 0.015) {
      lastFetchedKeyRef.current = requestKey;
      onRoutesRef.current([]);
      onStatusRef.current(
        false,
        'Starting point and destination are at the same location. Choose a destination farther away.'
      );
      return;
    }

    let cancelled = false;
    onStatusRef.current(true, null);

    const runCompute = async () => {
      let fallbackErrorMsg: string | undefined;

      if (routesLib) {
        const baseFields = [
          'description',
          'distanceMeters',
          'durationMillis',
          'staticDurationMillis',
          'localizedValues',
          'path',
          'legs',
          'viewport',
          'routeLabels',
          'warnings',
          'travelAdvisory',
        ];
        const minimalFields = ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'];
        const allowIntermediates = wpsPt.length > 0 && travelMode !== 'TRANSIT';

        const makeReq = (
          withTraffic: boolean,
          allowAlternatives: boolean,
          withShorterRef: boolean,
          withTrafficPolyline: boolean,
          minimalOnly: boolean
        ): google.maps.routes.ComputeRoutesRequest => ({
          origin: origPt,
          destination: destPt,
          ...(allowIntermediates
            ? { intermediates: wpsPt.map((pt) => ({ location: pt })) }
            : {}),
          travelMode: travelMode as google.maps.TravelMode,
          ...(allowAlternatives && wpsPt.length === 0 ? { computeAlternativeRoutes: true } : {}),
          ...(travelMode === 'DRIVING' && withShorterRef && wpsPt.length === 0 && !minimalOnly
            ? {
                requestedReferenceRoutes: [
                  'SHORTER_DISTANCE' as google.maps.routes.ReferenceRouteString,
                ],
              }
            : {}),
          ...(travelMode === 'DRIVING' && withTraffic && withTrafficPolyline && !minimalOnly
            ? {
                extraComputations: [
                  'TRAFFIC_ON_POLYLINE' as google.maps.routes.ComputeRoutesExtraComputationString,
                ],
              }
            : {}),
          ...(!minimalOnly ? { polylineQuality: 'HIGH_QUALITY' } : {}),
          fields: minimalOnly ? minimalFields : baseFields,
          ...(travelMode === 'DRIVING' && withTraffic ? { routingPreference: 'TRAFFIC_AWARE' } : {}),
          ...(travelMode === 'DRIVING' && !minimalOnly && (avoidTolls || avoidHighways)
            ? {
                routeModifiers: {
                  avoidTolls,
                  avoidHighways,
                },
              }
            : {}),
        });

        try {
          const isDriving = travelMode === 'DRIVING';
          const canAlt = travelMode !== 'TRANSIT' && wpsPt.length === 0;
          const primaryRes = await routesLib.Route.computeRoutes(
            makeReq(isDriving, canAlt, isDriving && canAlt, isDriving, false)
          );
          if (primaryRes.routes && primaryRes.routes.length > 0) {
            return {
              parsed: extractComputedRoutes(primaryRes.routes, isDriving),
              googleViewport: primaryRes.routes[0].viewport ?? null,
            };
          }
        } catch (err) {
          const errStr = err instanceof Error ? err.message : String(err ?? '');
          const isQuotaErr = /OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|Quota|429/i.test(errStr);
          if (isQuotaErr) {
            notifyIfQuotaError(err);
          } else {
            // Retry without reference-route / polyline extras, then minimal fallback
            try {
              const isDriving = travelMode === 'DRIVING';
              const canAlt = travelMode !== 'TRANSIT' && wpsPt.length === 0;
              const stdRes = await routesLib.Route.computeRoutes(
                makeReq(isDriving, canAlt, false, false, false)
              );
              if (stdRes.routes && stdRes.routes.length > 0) {
                return {
                  parsed: extractComputedRoutes(stdRes.routes, isDriving),
                  googleViewport: stdRes.routes[0].viewport ?? null,
                };
              }
            } catch (stdErr) {
              const stdStr = stdErr instanceof Error ? stdErr.message : String(stdErr ?? '');
              if (/OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|Quota|429/i.test(stdStr)) {
                notifyIfQuotaError(stdErr);
              } else {
                try {
                  const simpleRes = await routesLib.Route.computeRoutes(
                    makeReq(false, false, false, false, true)
                  );
                  if (simpleRes.routes && simpleRes.routes.length > 0) {
                    return {
                      parsed: extractComputedRoutes(simpleRes.routes, false),
                      googleViewport: simpleRes.routes[0].viewport ?? null,
                    };
                  }
                } catch (retryErr) {
                  notifyIfQuotaError(retryErr);
                  console.warn('Google ComputeRoutes fallback retry failed:', retryErr);
                }
              }
            }
          }
        }
      }

      // Automatic open-road fallback (handles quota exhaustion, restricted keys, or regional mode gaps)
      const fb = await fetchRoadRouteFallback(origPt, destPt, travelMode, wpsPt);
      if (fb.routes.length > 0) {
        return { parsed: fb.routes, googleViewport: null };
      }
      fallbackErrorMsg = fb.error;

      throw new Error(
        fallbackErrorMsg ||
          'Unable to calculate this route. Try another travel mode or verify road access between both points.'
      );
    };

    if (!inFlightRef.current || inFlightRef.current.key !== requestKey) {
      inFlightRef.current = { key: requestKey, promise: runCompute() };
    }

    inFlightRef.current.promise
      .then(({ parsed, googleViewport }) => {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        onRoutesRef.current(parsed);
        onStatusRef.current(false, null);

        if (googleViewport) {
          map.fitBounds(googleViewport);
        } else if (parsed[0]?.viewportBounds) {
          map.fitBounds(parsed[0].viewportBounds);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        notifyIfQuotaError(err);
        onRoutesRef.current([]);
        onStatusRef.current(
          false,
          err instanceof Error && err.message
            ? err.message
            : 'Unable to calculate this route. Try another travel mode or verify road access between both points.'
        );
        console.error('Route calculation error:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey, waypointsKey, travelMode, avoidTolls, avoidHighways, routeTriggerSeq]);

  // Draw & restyle route polylines whenever routes[], selectedRouteIndex, or showTraffic changes
  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    if (!map || !mapsLib || routes.length === 0) return;

    const created: google.maps.Polyline[] = [];
    // Draw non-selected routes first so selected sits crisply on top
    routes.forEach((rt, idx) => {
      if (idx === selectedRouteIndex || rt.path.length < 2) return;
      const poly = new mapsLib.Polyline({
        path: rt.path,
        strokeColor: '#64748B',
        strokeOpacity: 0.72,
        strokeWeight: 5,
        zIndex: 10 + idx,
        clickable: true,
        map,
      });
      poly.addListener('click', () => onSelectRouteIndex(idx));
      created.push(poly);
    });

    const selectedRt = routes[selectedRouteIndex];
    if (selectedRt && selectedRt.path.length >= 2) {
      const intervals = showTraffic ? selectedRt.trafficIntervals : undefined;
      if (intervals && intervals.length > 0) {
        const casingPoly = new mapsLib.Polyline({
          path: selectedRt.path,
          strokeColor: '#0F172A',
          strokeOpacity: 0.86,
          strokeWeight: 9,
          zIndex: 48,
          clickable: false,
          map,
        });
        created.push(casingPoly);

        const baseGreenPoly = new mapsLib.Polyline({
          path: selectedRt.path,
          strokeColor: '#22C55E',
          strokeOpacity: 0.94,
          strokeWeight: 6,
          zIndex: 49,
          clickable: false,
          map,
        });
        created.push(baseGreenPoly);

        intervals.forEach((iv) => {
          const s = Math.max(0, iv.startIdx);
          const e = Math.min(selectedRt.path.length - 1, iv.endIdx);
          if (e <= s) return;
          const segPath = selectedRt.path.slice(s, e + 1);
          if (segPath.length < 2) return;
          const segColor =
            iv.speed === 'TRAFFIC_JAM'
              ? '#EF4444'
              : iv.speed === 'SLOW'
                ? '#F59E0B'
                : '#22C55E';
          const segPoly = new mapsLib.Polyline({
            path: segPath,
            strokeColor: segColor,
            strokeOpacity: 0.96,
            strokeWeight: 6,
            zIndex: 50,
            clickable: false,
            map,
          });
          created.push(segPoly);
        });
      } else {
        const mainPoly = new mapsLib.Polyline({
          path: selectedRt.path,
          strokeColor: '#22C55E',
          strokeOpacity: 0.94,
          strokeWeight: 7,
          zIndex: 50,
          map,
        });
        created.push(mainPoly);
      }
    }

    polylinesRef.current = created;

    return () => {
      created.forEach((p) => p.setMap(null));
    };
  }, [map, mapsLib, routes, selectedRouteIndex, showTraffic, onSelectRouteIndex]);

  return null;
};

// Journey Recording / Review Trail + Measurement Polylines & Polygons
const TrailsAndMeasurementLayer: React.FC<{
  trailPoints: LatLngPoint[];
  trailColor: string;
  measurePoints: LatLngPoint[];
  measureMode: MeasurementToolMode;
  measureRoadPath: LatLngPoint[];
}> = ({ trailPoints, trailColor, measurePoints, measureMode, measureRoadPath }) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');

  useEffect(() => {
    if (!map || !mapsLib) return;
    const shapes: Array<{ setMap: (m: google.maps.Map | null) => void }> = [];

    if (trailPoints.length >= 2) {
      const trailPoly = new mapsLib.Polyline({
        path: trailPoints,
        strokeColor: trailColor,
        strokeOpacity: 0.9,
        strokeWeight: 4,
        zIndex: 35,
        map,
      });
      shapes.push(trailPoly);
    }

    if (measureMode === 'area' && measurePoints.length >= 3) {
      const poly = new mapsLib.Polygon({
        paths: measurePoints,
        strokeColor: '#38BDF8',
        strokeOpacity: 0.95,
        strokeWeight: 2.5,
        fillColor: '#38BDF8',
        fillOpacity: 0.22,
        zIndex: 45,
        map,
      });
      shapes.push(poly);
    } else if (
      (measureMode === 'distance_line' || measureMode === 'distance_road' || measureMode === 'area') &&
      measurePoints.length >= 2
    ) {
      const line = new mapsLib.Polyline({
        path: measurePoints,
        strokeColor: '#38BDF8',
        strokeOpacity: 0.9,
        strokeWeight: 3,
        zIndex: 45,
        map,
      });
      shapes.push(line);
    }

    if (measureMode === 'distance_road' && measureRoadPath.length >= 2) {
      const roadLine = new mapsLib.Polyline({
        path: measureRoadPath,
        strokeColor: '#F59E0B',
        strokeOpacity: 0.95,
        strokeWeight: 5,
        zIndex: 48,
        map,
      });
      shapes.push(roadLine);
    }

    return () => {
      shapes.forEach((s) => s.setMap(null));
    };
  }, [map, mapsLib, trailPoints, trailColor, measurePoints, measureMode, measureRoadPath]);

  return null;
};

/* ==================== STREET VIEW & PLACE PHOTO MODAL ==================== */

const StreetViewPanoramaPanel: React.FC<{ location: LatLngPoint; isDark: boolean }> = ({
  location,
  isDark,
}) => {
  const streetViewLib = useMapsLibrary('streetView');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panoRef = useRef<google.maps.StreetViewPanorama | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  const locLat = location.lat;
  const locLng = location.lng;

  useEffect(() => {
    if (!streetViewLib || !containerRef.current) return;
    let cancelled = false;
    setStatus('loading');

    const svService = new streetViewLib.StreetViewService();
    svService
      .getPanorama({
        location: { lat: locLat, lng: locLng },
        radius: 150,
        preference: streetViewLib.StreetViewPreference.NEAREST,
      })
      .then(({ data }) => {
        if (cancelled || !containerRef.current) return;
        const panoLoc = data.location?.latLng || { lat: locLat, lng: locLng };
        if (panoRef.current) {
          panoRef.current.setPosition(panoLoc);
        } else {
          panoRef.current = new streetViewLib.StreetViewPanorama(containerRef.current, {
            position: panoLoc,
            pov: { heading: 0, pitch: 5 },
            zoom: 1,
            addressControl: true,
            fullscreenControl: true,
          });
        }
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('unavailable');
      });

    return () => {
      cancelled = true;
    };
  }, [streetViewLib, locLat, locLng]);

  return (
    <div className="relative w-full h-[320px] sm:h-[380px] rounded-xl overflow-hidden border border-slate-700/40">
      <div ref={containerRef} className="w-full h-full" />
      {status === 'loading' && (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs ${
            isDark ? 'bg-[#090D16] text-zinc-300' : 'bg-slate-100 text-slate-700'
          }`}
        >
          <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
          <span>Loading 360° Street View...</span>
        </div>
      )}
      {status === 'unavailable' && (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-xs ${
            isDark ? 'bg-[#090D16] text-zinc-400' : 'bg-slate-100 text-slate-600'
          }`}
        >
          <Eye className="w-6 h-6 text-amber-400" />
          <span className="font-semibold">No 360° Street View imagery available at this exact spot.</span>
          <span>Try switching to Place Photos or tapping a main road nearby.</span>
        </div>
      )}
    </div>
  );
};

const PlaceMediaModal: React.FC<{
  place: SelectedMapPlace;
  initialTab: 'photos' | 'streetview';
  isDark: boolean;
  onClose: () => void;
}> = ({ place, initialTab, isDark, onClose }) => {
  const photos = place.photos || [];
  const [activeTab, setActiveTab] = useState<'photos' | 'streetview'>(
    initialTab === 'photos' && photos.length === 0 ? 'streetview' : initialTab
  );
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const currentPhoto = photos[activePhotoIdx] || null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-2xl rounded-2xl border overflow-hidden shadow-2xl ${
          isDark ? 'bg-[#0D121C] border-[#253044] text-zinc-100' : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-4 py-3 border-b flex items-center justify-between gap-3 ${
            isDark ? 'border-[#1E2736]' : 'border-slate-200'
          }`}
        >
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold truncate">{place.name}</h3>
            {place.address && (
              <p className={`text-[11px] truncate ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                {place.address}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg cursor-pointer ${
              isDark ? 'hover:bg-zinc-800 text-zinc-400' : 'hover:bg-slate-100 text-slate-500'
            }`}
            aria-label="Close place viewer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('photos')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'photos'
                  ? 'bg-emerald-500 text-slate-950'
                  : isDark
                    ? 'bg-[#151D2C] text-zinc-300 border border-[#263042]'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Place Photos ({photos.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('streetview')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'streetview'
                  ? 'bg-sky-500 text-slate-950'
                  : isDark
                    ? 'bg-[#151D2C] text-zinc-300 border border-[#263042]'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>360° Street View</span>
            </button>
          </div>

          {activeTab === 'photos' ? (
            photos.length > 0 && currentPhoto ? (
              <div className="space-y-2.5">
                <div className="relative rounded-xl overflow-hidden bg-black/40 h-[280px] sm:h-[360px] flex items-center justify-center">
                  <img
                    src={currentPhoto.url}
                    alt={`Photo ${activePhotoIdx + 1} of ${place.name}`}
                    className="w-full h-full object-contain"
                  />
                  {photos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActivePhotoIdx((i) => (i - 1 + photos.length) % photos.length)}
                        className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/65 text-white hover:bg-black/85 cursor-pointer"
                        aria-label="Previous photo"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivePhotoIdx((i) => (i + 1) % photos.length)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/65 text-white hover:bg-black/85 cursor-pointer"
                        aria-label="Next photo"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
                    <span className="px-2 py-0.5 rounded-md bg-black/70 text-white text-[11px] font-mono">
                      {activePhotoIdx + 1} / {photos.length}
                    </span>
                    {currentPhoto.attributions[0] && (
                      <span className="pointer-events-auto px-2.5 py-1 rounded-md bg-black/75 text-white text-[11px] truncate max-w-[75%]">
                        Photo by{' '}
                        {currentPhoto.attributions[0].uri ? (
                          <a
                            href={currentPhoto.attributions[0].uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline text-sky-300 inline-flex items-center gap-1"
                          >
                            {currentPhoto.attributions[0].displayName}
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          currentPhoto.attributions[0].displayName
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={`rounded-xl border p-6 text-center text-xs space-y-2 ${
                  isDark ? 'bg-[#121926] border-[#243044] text-zinc-400' : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <Camera className="w-6 h-6 text-zinc-400 mx-auto" />
                <div>No user-submitted photos listed for this pin.</div>
                <button
                  type="button"
                  onClick={() => setActiveTab('streetview')}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold cursor-pointer"
                >
                  Open 360° Street View Instead
                </button>
              </div>
            )
          ) : (
            <StreetViewPanoramaPanel location={place.location} isDark={isDark} />
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== MAIN GPS WORKSPACE ==================== */

const GpsMapWorkspace: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const { isDark, accentPalette } = useTheme();
  const accentPrimary = isDark ? accentPalette.primary : accentPalette.primaryLightMode;
  const accentOnSolid = accentPalette.onSolid;
  const accentText = isDark ? (accentPalette.darkText || accentPalette.light) : accentPalette.primaryLightMode;
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const geometryLib = useMapsLibrary('geometry');
  const elevationLib = useMapsLibrary('elevation');
  const sidePanelRef = useRef<HTMLDivElement | null>(null);
  const [showGpsSettings, setShowGpsSettings] = useState(false);

  // Live synced user local clock (1-second ticker + optional user time offset)
  const [realNowMs, setRealNowMs] = useState<number>(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('sciverse_gps_clock_offset_ms_v1');
      const num = raw ? Number(raw) : 0;
      return Number.isFinite(num) ? num : 0;
    } catch {
      return 0;
    }
  });
  const [showClockAdjust, setShowClockAdjust] = useState(false);
  const [clockInputHhMm, setClockInputHhMm] = useState('');

  const deviceTimeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    } catch {
      return 'Local';
    }
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setRealNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const userNowMs = realNowMs + clockOffsetMs;
  const isCustomClock = Math.abs(clockOffsetMs) >= 30_000;

  const openClockAdjust = useCallback(() => {
    const cur = new Date(Date.now() + clockOffsetMs);
    const hh = String(cur.getHours()).padStart(2, '0');
    const mm = String(cur.getMinutes()).padStart(2, '0');
    setClockInputHhMm(`${hh}:${mm}`);
    setShowClockAdjust((prev) => !prev);
  }, [clockOffsetMs]);

  const applyCustomUserTime = useCallback(() => {
    if (!/^\d{1,2}:\d{2}$/.test(clockInputHhMm.trim())) return;
    const [hh, mm] = clockInputHhMm.trim().split(':').map(Number);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return;
    const nowSys = Date.now();
    const target = new Date(nowSys);
    target.setHours(hh, mm, new Date(nowSys).getSeconds(), 0);
    const offset = target.getTime() - nowSys;
    setClockOffsetMs(offset);
    try {
      localStorage.setItem('sciverse_gps_clock_offset_ms_v1', String(offset));
    } catch {
      // ignore storage failure
    }
    setShowClockAdjust(false);
  }, [clockInputHhMm]);

  const resetToDeviceClock = useCallback(() => {
    setClockOffsetMs(0);
    try {
      localStorage.removeItem('sciverse_gps_clock_offset_ms_v1');
    } catch {
      // ignore
    }
    setShowClockAdjust(false);
  }, []);

  // Restore persistent active route planner session (cleared ONLY when user clicks Stop Route Planner)
  const savedSessionRef = useRef<ActiveRouteSession | null | undefined>(undefined);
  if (savedSessionRef.current === undefined) {
    savedSessionRef.current = loadActiveRouteSession();
  }
  const savedSession = savedSessionRef.current;

  // Navigation section state
  const [activeSection, setActiveSection] = useState<GpsSectionId>(
    () => savedSession?.activeSection || 'live'
  );

  // Live GPS telemetry
  const [gps, setGps] = useState<GpsTelemetry | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isIframeGpsBlocked, setIsIframeGpsBlocked] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isLiveTracking, setIsLiveTracking] = useState(false);
  const [batterySaverMode, setBatterySaverMode] = useState(true);
  const [currentAddressLabel, setCurrentAddressLabel] = useState<string>('');

  // Speedometer & Journey Recording telemetry
  const [maxSpeedMs, setMaxSpeedMs] = useState(() => savedSession?.maxSpeedMs ?? 0);
  const [tripDistanceKm, setTripDistanceKm] = useState(() => savedSession?.tripDistanceKm ?? 0);
  const [tripStartedAt, setTripStartedAt] = useState<number | null>(
    () => savedSession?.tripStartedAt ?? null
  );
  const [tripDurationSec, setTripDurationSec] = useState(() => savedSession?.tripDurationSec ?? 0);
  const [isRecordingJourney, setIsRecordingJourney] = useState(false);
  const [liveRecordingPath, setLiveRecordingPath] = useState<LatLngPoint[]>([]);
  const [recordStartedAt, setRecordStartedAt] = useState<number | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastCommittedGpsRef = useRef<GpsTelemetry | null>(null);
  const isRecordingRef = useRef<boolean>(false);
  isRecordingRef.current = isRecordingJourney;
  const prevRawSampleRef = useRef<{
    lat: number;
    lng: number;
    accuracy: number;
    time: number;
    fixTimestamp: number;
    smoothedSpeedMs: number;
    lastMovedTime: number;
    heading: number | null;
    odometerLat: number;
    odometerLng: number;
    odometerAccuracy: number;
  } | null>(null);

  // Map appearance controls & Full Map Screen state
  const [mapTypeId, setMapTypeId] = useState<MapLayerChoice>('roadmap');
  const [tiltDeg, setTiltDeg] = useState<number>(0);
  const [headingDeg, setHeadingDeg] = useState<number>(0);
  const [isFullScreenMap, setIsFullScreenMap] = useState<boolean>(false);
  const mapStageRef = useRef<HTMLDivElement | null>(null);
  const nativeFsEnteredRef = useRef<boolean>(false);

  const toggleFullScreenMap = useCallback(() => {
    setIsFullScreenMap((prev) => {
      const next = !prev;
      if (typeof document !== 'undefined') {
        if (next) {
          mapStageRef.current
            ?.requestFullscreen?.()
            .then(() => {
              nativeFsEnteredRef.current = true;
            })
            .catch(() => {
              nativeFsEnteredRef.current = false;
            });
        } else if (document.fullscreenElement) {
          nativeFsEnteredRef.current = false;
          document.exitFullscreen?.().catch(() => {});
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && nativeFsEnteredRef.current) {
        nativeFsEnteredRef.current = false;
        setIsFullScreenMap(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && isFullScreenMap) {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
        setIsFullScreenMap(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    if (isFullScreenMap) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    const resizeTimer = window.setTimeout(() => {
      if (map && typeof google !== 'undefined' && google.maps?.event) {
        google.maps.event.trigger(map, 'resize');
      }
    }, 80);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
      window.clearTimeout(resizeTimer);
    };
  }, [isFullScreenMap, map]);

  // Places search & Saved locations
  const [searchText, setSearchText] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchToText, setSearchToText] = useState('');
  const [showToSuggestions, setShowToSuggestions] = useState(false);
  const [quickFromEp, setQuickFromEp] = useState<RouteEndpoint | null>(null);
  const [quickToEp, setQuickToEp] = useState<RouteEndpoint | null>(null);
  const [isQuickSearching, setIsQuickSearching] = useState(false);
  const [nearbyPlaces, setNearbyPlaces] = useState<SelectedMapPlace[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [isSearchingNearby, setIsSearchingNearby] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<SelectedMapPlace | null>(null);
  const [activeInfoPlace, setActiveInfoPlace] = useState<SelectedMapPlace | null>(null);
  const [loadingPlacePhoto, setLoadingPlacePhoto] = useState(false);
  const [mediaModalState, setMediaModalState] = useState<{
    place: SelectedMapPlace;
    tab: 'photos' | 'streetview';
  } | null>(null);
  const [savedPins, setSavedPins] = useState<SavedLocationPin[]>(() => loadSavedPins());
  const [copiedPinId, setCopiedPinId] = useState<string | null>(null);

  // Persistent Navigation Preferences, Quick Shortcuts & Destination Weather
  const [gpsPrefs, setGpsPrefs] = useState<GpsNavigationPrefs>(() => loadGpsPrefs());
  const [shortcuts, setShortcuts] = useState<QuickPlaceShortcut[]>(() => loadQuickShortcuts());
  const [weatherSummary, setWeatherSummary] = useState<DestinationWeatherSummary | null>(null);

  const updateGpsPrefs = useCallback((patch: Partial<GpsNavigationPrefs>) => {
    setGpsPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveGpsPrefs(next);
      return next;
    });
  }, []);

  const showTraffic = gpsPrefs.showTraffic ?? true;
  const setShowTraffic = useCallback(
    (valOrUpdater: boolean | ((prev: boolean) => boolean)) => {
      setGpsPrefs((prev) => {
        const cur = prev.showTraffic ?? true;
        const nextVal = typeof valOrUpdater === 'function' ? valOrUpdater(cur) : valOrUpdater;
        const next = { ...prev, showTraffic: nextVal };
        saveGpsPrefs(next);
        return next;
      });
    },
    []
  );

  // From-To Route Planner & Custom Speed states (hydrated from saved session so reload never resets it)
  const [routeOriginEp, setRouteOriginEp] = useState<RouteEndpoint | null>(
    () => savedSession?.routeOriginEp ?? null
  );
  const [routeDestEp, setRouteDestEp] = useState<RouteEndpoint | null>(
    () => savedSession?.routeDestEp ?? null
  );
  const [waypoints, setWaypoints] = useState<Array<RouteEndpoint | null>>(
    () => savedSession?.waypoints || []
  );
  const [mapPickTarget, setMapPickTarget] = useState<MapPickTarget>(null);
  const [travelMode, setTravelMode] = useState<TravelModeChoice>(
    () => savedSession?.travelMode || 'DRIVING'
  );
  const [routePriority, setRoutePriority] = useState<RoutePriorityChoice>(
    () => savedSession?.routePriority || 'fastest'
  );
  const routePriorityRef = useRef<RoutePriorityChoice>(routePriority);
  routePriorityRef.current = routePriority;
  const [avoidTolls, setAvoidTolls] = useState(() => savedSession?.avoidTolls ?? false);
  const [avoidHighways, setAvoidHighways] = useState(() => savedSession?.avoidHighways ?? false);
  const [routeTriggerSeq, setRouteTriggerSeq] = useState(() => savedSession?.routeTriggerSeq ?? 0);
  const [computedRoutes, setComputedRoutes] = useState<ComputedRouteOption[]>(
    () => savedSession?.computedRoutes || []
  );
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(
    () => savedSession?.selectedRouteIndex ?? 0
  );
  const [activeStepIndex, setActiveStepIndex] = useState(() => savedSession?.activeStepIndex ?? 0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [customSpeedKmh, setCustomSpeedKmh] = useState(() => savedSession?.customSpeedKmh ?? 80);
  const travelModeRef = useRef<TravelModeChoice>(travelMode);
  travelModeRef.current = travelMode;

  const pickRouteIndexForPriority = useCallback(
    (rts: ComputedRouteOption[], priority: RoutePriorityChoice): number => {
      if (rts.length <= 1) return 0;
      let bestIdx = 0;
      for (let i = 1; i < rts.length; i += 1) {
        if (priority === 'shortest') {
          if (rts[i].distanceMeters < rts[bestIdx].distanceMeters) {
            bestIdx = i;
          }
        } else if (rts[i].durationMillis < rts[bestIdx].durationMillis) {
          bestIdx = i;
        }
      }
      return bestIdx;
    },
    []
  );
  const validWaypoints = useMemo(
    () => waypoints.filter((w): w is RouteEndpoint => Boolean(w)),
    [waypoints]
  );
  const hasActiveRouteRef = useRef<boolean>(false);
  hasActiveRouteRef.current =
    routeTriggerSeq > 0 ||
    computedRoutes.length > 0 ||
    Boolean(routeDestEp) ||
    validWaypoints.length > 0;
  const userPausedTrackingRef = useRef<boolean>(false);

  // Rolling GPS speed window (stationary readings kept out of moving average)
  const speedSamplesRef = useRef<SpeedSample[]>([]);
  const lastValidAvgSpeedRef = useRef<number>(0);
  const [rollingSpeedStats, setRollingSpeedStats] = useState<{
    rollingAvgKmh: number;
    validCount: number;
    speedTrend: SpeedTrend;
  }>({ rollingAvgKmh: 0, validCount: 0, speedTrend: 'steady' });

  const [turnWindowArmed, setTurnWindowArmed] = useState<boolean>(false);
  const turnWindowArmedRef = useRef<boolean>(false);
  const [distanceToNextTurnM, setDistanceToNextTurnM] = useState<number | null>(null);
  const [hasArrived, setHasArrived] = useState<boolean>(false);

  const consecutiveOffRouteRef = useRef<number>(0);
  const rerouteInFlightRef = useRef<boolean>(false);
  const offRouteWarnedAtRef = useRef<number>(0);
  const arrivedAnnouncedRef = useRef<boolean>(false);

  // Voice Assistant Co-Pilot (automatically enabled ON by default, controlled cleanly under map)
  const handleVoiceCommandRef = useRef<(cmd: string) => void | Promise<void>>(() => {});
  const dispatchVoiceCommand = useCallback((cmd: string) => {
    void handleVoiceCommandRef.current(cmd);
  }, []);
  const voice = useGpsVoiceAssistant(dispatchVoiceCommand);
  const [announcementDistances, setAnnouncementDistances] = useState<AnnouncementDistancesConfig>(
    () => ({ ...DEFAULT_ANNOUNCEMENT_DISTANCES })
  );
  const [autoJourneyAnnouncements, setAutoJourneyAnnouncements] = useState<boolean>(true);
  const [isProcessingVoiceCmd, setIsProcessingVoiceCmd] = useState<boolean>(false);
  const firedThresholdsRef = useRef<Set<string>>(new Set());
  const lastEtaAnnouncedMsRef = useRef<number>(0);
  const lastEtaAnnouncedKmRef = useRef<number | null>(null);

  const resetTurnByTurnState = useCallback(() => {
    turnWindowArmedRef.current = false;
    setTurnWindowArmed(false);
    setDistanceToNextTurnM(null);
    setHasArrived(false);
    arrivedAnnouncedRef.current = false;
    consecutiveOffRouteRef.current = 0;
    rerouteInFlightRef.current = false;
    firedThresholdsRef.current.clear();
    lastEtaAnnouncedKmRef.current = null;
  }, []);

  // Journey History
  const [journeys, setJourneys] = useState<JourneyRecord[]>(() => loadJourneyHistory());
  const [reviewedJourney, setReviewedJourney] = useState<JourneyRecord | null>(null);

  // Map Measurement & Survey Tools
  const [toolMode, setToolMode] = useState<MeasurementToolMode>('distance_line');
  const [measurePoints, setMeasurePoints] = useState<LatLngPoint[]>([]);
  const [measureRoadResult, setMeasureRoadResult] = useState<{
    meters: number | null;
    durationMs: number | null;
    path: LatLngPoint[];
  }>({ meters: null, durationMs: null, path: [] });
  const [altitudeResult, setAltitudeResult] = useState<{
    lat: number;
    lng: number;
    elevationMeters: number | null;
    resolutionMeters: number | null;
    loading: boolean;
    error: string | null;
  } | null>(null);

  // Update trip duration timer using exact wall-clock elapsed time (immune to background timer throttling)
  useEffect(() => {
    if (!isLiveTracking && !isRecordingJourney) return;
    if (!tripStartedAt) setTripStartedAt(Date.now());
    let lastTickMs = Date.now();
    let carryMs = 0;
    const id = window.setInterval(() => {
      const nowTick = Date.now();
      const deltaMs = Math.max(0, nowTick - lastTickMs);
      lastTickMs = nowTick;
      carryMs += deltaMs;
      const wholeSecs = Math.floor(carryMs / 1000);
      if (wholeSecs >= 1) {
        carryMs -= wholeSecs * 1000;
        setTripDurationSec((prev) => prev + wholeSecs);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [isLiveTracking, isRecordingJourney, tripStartedAt]);

  const searchCenter: LatLngPoint = useMemo(() => {
    if (gps) return { lat: gps.lat, lng: gps.lng };
    if (map) {
      const c = map.getCenter();
      if (c) return { lat: c.lat(), lng: c.lng() };
    }
    return DEFAULT_FALLBACK_CENTER;
  }, [gps, map]);

  const {
    suggestions,
    isLoading: isSuggestLoading,
    error: suggestError,
    resetSession,
  } = usePlaceAutocomplete(searchText, searchCenter);

  const {
    suggestions: toSuggestions,
    isLoading: isToSuggestLoading,
    error: toSuggestError,
    resetSession: resetToSession,
  } = usePlaceAutocomplete(searchToText, searchCenter);

  // Keep origin synced automatically to live GPS before a route is active; avoid mutating routeOriginEp mid-trip so active routes never reset
  const syncGpsEndpoint = useCallback((telemetry: GpsTelemetry, address?: string) => {
    if (hasActiveRouteRef.current) return;
    setRouteOriginEp((prev) => {
      if (prev && prev.source !== 'gps') return prev;
      return {
        label: address || telemetry.locationLabel || 'My GPS Location',
        address: address || '',
        location: { lat: telemetry.lat, lng: telemetry.lng },
        source: 'gps',
      };
    });
  }, []);

  const commitGpsPosition = useCallback(
    (pos: GeolocationPosition, panMap: boolean, fixSource: GpsFixSource) => {
      if (
        batterySaverMode &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden' &&
        !panMap
      ) {
        return;
      }

      const sysNow = Date.now();
      const rawFixTs =
        typeof pos.timestamp === 'number' &&
        Number.isFinite(pos.timestamp) &&
        Math.abs(sysNow - pos.timestamp) <= 120_000
          ? pos.timestamp
          : sysNow;
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracyNum = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 50;
      const accuracy = Math.round(accuracyNum);

      const prevSample = prevRawSampleRef.current;
      // Ignore exact duplicate cached satellite callbacks with identical timestamp & coordinates
      if (
        prevSample &&
        !panMap &&
        rawFixTs <= prevSample.fixTimestamp &&
        Math.abs(lat - prevSample.lat) < 1e-7 &&
        Math.abs(lng - prevSample.lng) < 1e-7
      ) {
        return;
      }

      let effectiveSpeedMs: number | null = null;
      let speedSource: SpeedSource = 'stationary';
      let deltaDistKm = 0;

      if (prevSample) {
        deltaDistKm = haversineDistanceKm(
          { lat: prevSample.lat, lng: prevSample.lng },
          { lat, lng }
        );
      }

      const dtSec = prevSample ? Math.max(0, (rawFixTs - prevSample.fixTimestamp) / 1000) : 0;
      const modeBounds = getModeSpeedBounds(travelModeRef.current);
      const maxValidMs = modeBounds.maxValidKmh / 3.6;

      if (
        pos.coords.speed !== null &&
        Number.isFinite(pos.coords.speed) &&
        pos.coords.speed >= 0 &&
        accuracyNum <= 105
      ) {
        const rawSensorMs = Math.min(pos.coords.speed, maxValidMs);
        if (rawSensorMs < 0.25) {
          effectiveSpeedMs = 0;
          speedSource = 'stationary';
        } else {
          // Adaptive low-lag smoothing preserves real-time hardware Doppler accuracy
          const alpha = dtSec >= 2.2 ? 0.88 : 0.78;
          effectiveSpeedMs =
            prevSample && prevSample.smoothedSpeedMs >= 0.25
              ? alpha * rawSensorMs + (1 - alpha) * prevSample.smoothedSpeedMs
              : rawSensorMs;
          speedSource = 'sensor';
        }
      } else if (prevSample) {
        const deltaMeters = deltaDistKm * 1000;
        const noiseFloorMeters = Math.max(
          4.5,
          Math.min(35, (prevSample.accuracy + accuracyNum) * 0.45)
        );
        if (dtSec >= 0.9 && deltaMeters > noiseFloorMeters && accuracyNum <= 65) {
          const instantSpeed = deltaMeters / dtSec;
          if (instantSpeed <= maxValidMs) {
            const alpha = dtSec >= 2.5 ? 0.72 : 0.58;
            effectiveSpeedMs =
              prevSample.smoothedSpeedMs > 0
                ? alpha * instantSpeed + (1 - alpha) * prevSample.smoothedSpeedMs
                : instantSpeed;
            speedSource = 'computed';
          } else {
            effectiveSpeedMs = prevSample.smoothedSpeedMs;
            speedSource = effectiveSpeedMs >= 0.3 ? 'computed' : 'stationary';
          }
        } else if (rawFixTs - prevSample.lastMovedTime > 3200) {
          effectiveSpeedMs = 0;
          speedSource = 'stationary';
        } else {
          effectiveSpeedMs = prevSample.smoothedSpeedMs;
          speedSource = effectiveSpeedMs >= 0.3 ? 'computed' : 'stationary';
        }
      }

      // Accumulate true odometer distance from verified low-drift GPS anchor points only
      let nextOdometerLat = prevSample?.odometerLat ?? lat;
      let nextOdometerLng = prevSample?.odometerLng ?? lng;
      let nextOdometerAcc = prevSample?.odometerAccuracy ?? accuracyNum;
      if (prevSample && accuracyNum <= 65 && prevSample.odometerAccuracy <= 65) {
        const odomDistKm = haversineDistanceKm(
          { lat: prevSample.odometerLat, lng: prevSample.odometerLng },
          { lat, lng }
        );
        const odomMeters = odomDistKm * 1000;
        const minStepM = Math.max(6, (prevSample.odometerAccuracy + accuracyNum) * 0.45);
        const odomDtSec = Math.max(0.5, (sysNow - prevSample.time) / 1000);
        const impliedMs = odomMeters / odomDtSec;
        if (odomMeters > minStepM && odomDistKm < 1.5 && impliedMs <= maxValidMs) {
          setTripDistanceKm((d) => d + odomDistKm);
          nextOdometerLat = lat;
          nextOdometerLng = lng;
          nextOdometerAcc = accuracyNum;
        }
      } else if (!prevSample || accuracyNum < nextOdometerAcc) {
        nextOdometerLat = lat;
        nextOdometerLng = lng;
        nextOdometerAcc = accuracyNum;
      }

      const movedSignificantly =
        !prevSample ||
        deltaDistKm * 1000 > Math.max(6, Math.min(35, (prevSample.accuracy + accuracyNum) * 0.45));

      const hasValidHardwareHeading =
        pos.coords.heading !== null &&
        Number.isFinite(pos.coords.heading) &&
        (effectiveSpeedMs ?? 0) >= 0.65;
      const computedHeading = hasValidHardwareHeading
        ? Math.round(((pos.coords.heading! % 360) + 360) % 360)
        : prevSample &&
            deltaDistKm * 1000 >= Math.max(12, accuracyNum * 0.7) &&
            (effectiveSpeedMs ?? 0) >= 0.7
          ? Math.round(
              computeInitialBearingDeg(
                { lat: prevSample.lat, lng: prevSample.lng },
                { lat, lng }
              )
            )
          : prevSample?.heading ?? null;

      prevRawSampleRef.current = {
        lat,
        lng,
        accuracy: accuracyNum,
        time: sysNow,
        fixTimestamp: rawFixTs,
        smoothedSpeedMs: effectiveSpeedMs ?? 0,
        lastMovedTime: movedSignificantly ? rawFixTs : prevSample?.lastMovedTime ?? rawFixTs,
        heading: computedHeading,
        odometerLat: nextOdometerLat,
        odometerLng: nextOdometerLng,
        odometerAccuracy: nextOdometerAcc,
      };

      const next: GpsTelemetry = {
        lat,
        lng,
        accuracy,
        altitude:
          pos.coords.altitude !== null && Number.isFinite(pos.coords.altitude)
            ? Math.round(pos.coords.altitude * 10) / 10
            : null,
        speedMs: effectiveSpeedMs,
        speedSource,
        fixSource,
        heading: computedHeading,
        updatedAt: sysNow,
      };

      const minIntervalMs = batterySaverMode ? 1400 : 750;
      const prevCommitted = lastCommittedGpsRef.current;
      if (prevCommitted && !panMap && next.updatedAt - prevCommitted.updatedAt < minIntervalMs) {
        return;
      }

      lastCommittedGpsRef.current = next;
      setGps(next);
      setGpsError(null);
      syncGpsEndpoint(next);

      if (effectiveSpeedMs !== null && accuracyNum <= 55) {
        setMaxSpeedMs((prev) => (effectiveSpeedMs > prev ? effectiveSpeedMs : prev));
      }

      // Feed valid, accurate moving samples into rolling average buffer
      if (effectiveSpeedMs !== null && accuracyNum <= 100) {
        const spdKmh = effectiveSpeedMs * 3.6;
        const modeNow = travelModeRef.current;
        const bounds = getModeSpeedBounds(modeNow);
        if (spdKmh >= bounds.minMovingKmh && spdKmh <= bounds.maxValidKmh) {
          const cutoff = sysNow - 65_000;
          const nextSamples = [
            ...speedSamplesRef.current.filter((s) => s.timestamp >= cutoff),
            { speedKmh: spdKmh, accuracyM: accuracyNum, timestamp: sysNow },
          ].slice(-45);
          speedSamplesRef.current = nextSamples;
          const rolled = computeRollingAverageSpeed(nextSamples, modeNow, sysNow);
          if (rolled.rollingAvgKmh >= bounds.minMovingKmh) {
            lastValidAvgSpeedRef.current = rolled.rollingAvgKmh;
          }
          setRollingSpeedStats({
            rollingAvgKmh: rolled.rollingAvgKmh,
            validCount: rolled.validCount,
            speedTrend: rolled.speedTrend,
          });
        }
      }

      if (isRecordingRef.current && (!prevSample || deltaDistKm * 1000 > 5)) {
        setLiveRecordingPath((pts) => [...pts, { lat, lng }]);
      }

      if (panMap && map && !hasActiveRouteRef.current) {
        map.panTo({ lat: next.lat, lng: next.lng });
        const z = map.getZoom();
        if (!z || z < 15) map.setZoom(fixSource === 'ip' ? 12 : 16);
      }
    },
    [batterySaverMode, map, syncGpsEndpoint]
  );

  const applyApproximateLocation = useCallback(
    (approx: ApproxNetworkLocation, noticeMessage: string | null) => {
      const approxTelemetry: GpsTelemetry = {
        lat: approx.lat,
        lng: approx.lng,
        accuracy: approx.accuracyMeters,
        altitude: null,
        speedMs: 0,
        speedSource: 'stationary',
        fixSource: 'ip',
        heading: null,
        updatedAt: Date.now(),
        locationLabel: approx.label,
      };
      lastCommittedGpsRef.current = approxTelemetry;
      setGps(approxTelemetry);
      syncGpsEndpoint(approxTelemetry, approx.label);
      setGpsError(noticeMessage);
      if (map && !hasActiveRouteRef.current) {
        map.panTo({ lat: approx.lat, lng: approx.lng });
        map.setZoom(13);
      }
    },
    [map, syncGpsEndpoint]
  );

  const handleLocateOnce = useCallback(async () => {
    voice.unlockAudio();
    setIsLocating(true);
    setGpsError(null);
    setIsIframeGpsBlocked(false);

    let blockedByPermission = false;
    let blockedByIframePolicy = false;

    if ('geolocation' in navigator) {
      try {
        const pos = await getBrowserPositionAsync({
          enableHighAccuracy: true,
          timeout: 6500,
          maximumAge: 5000,
        });
        setIsLocating(false);
        commitGpsPosition(pos, true, 'gps');
        void reverseGeocodePoint({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }).then((geo) => {
          if (geo?.formattedAddress) setCurrentAddressLabel(geo.formattedAddress);
        });
        return;
      } catch (highErr: any) {
        if (highErr?.code === 1) {
          blockedByPermission = true;
          blockedByIframePolicy = /permissions?\s*policy|disabled in this document/i.test(
            String(highErr?.message || '')
          );
        } else {
          try {
            const wifiPos = await getBrowserPositionAsync({
              enableHighAccuracy: false,
              timeout: 9000,
              maximumAge: 60000,
            });
            setIsLocating(false);
            commitGpsPosition(wifiPos, true, 'wifi');
            void reverseGeocodePoint({
              lat: wifiPos.coords.latitude,
              lng: wifiPos.coords.longitude,
            }).then((geo) => {
              if (geo?.formattedAddress) setCurrentAddressLabel(geo.formattedAddress);
            });
            return;
          } catch (lowErr: any) {
            if (lowErr?.code === 1) {
              blockedByPermission = true;
              blockedByIframePolicy = /permissions?\s*policy|disabled in this document/i.test(
                String(lowErr?.message || '')
              );
            }
          }
        }
      }
    }

    const approx = await fetchApproximateNetworkLocation();
    if (approx) {
      setIsLocating(false);
      setIsIframeGpsBlocked(blockedByIframePolicy);
      if (approx.label) setCurrentAddressLabel(approx.label);
      const area = approx.label ? ` (${approx.label})` : '';
      const msg = blockedByIframePolicy
        ? `Preview window blocks hardware GPS, so we centered near your network location${area}. Open in a full browser tab for exact GPS, or pick a spot on the map.`
        : blockedByPermission
          ? `Browser location permission was denied, so we centered near your network area${area}. Allow location in site settings or tap the map.`
          : `Hardware GPS signal was unavailable here, so we centered near your network area${area}.`;
      applyApproximateLocation(approx, msg);
      return;
    }

    setIsLocating(false);
    setIsIframeGpsBlocked(blockedByIframePolicy);
    setGpsError(
      blockedByIframePolicy
        ? 'Embedded preview blocks device GPS. Open in a full browser tab for exact GPS & live speed, or tap the map to pick your origin.'
        : 'Could not acquire GPS/network signal. Allow Location Services in browser settings or pick your starting point on the map.'
    );
  }, [commitGpsPosition, applyApproximateLocation]);

  const didAutoCenterRef = useRef(false);
  useEffect(() => {
    if (!map || didAutoCenterRef.current) return;
    didAutoCenterRef.current = true;

    const autoInit = async () => {
      if ('permissions' in navigator && navigator.permissions?.query) {
        try {
          const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
          if (status.state === 'granted') {
            void handleLocateOnce();
            if (!userPausedTrackingRef.current) {
              startLiveTrackingRef.current();
            }
            return;
          }
        } catch {
          // ignore
        }
      }
      const approx = await fetchApproximateNetworkLocation();
      if (approx && !lastCommittedGpsRef.current) {
        if (approx.label) setCurrentAddressLabel(approx.label);
        applyApproximateLocation(approx, null);
      }
    };
    void autoInit();
  }, [map, handleLocateOnce, applyApproximateLocation]);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsLiveTracking(false);
  }, []);

  const startWatchWithMode = useCallback(
    (highAccuracy: boolean) => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      const id = navigator.geolocation.watchPosition(
        (pos) => {
          setIsIframeGpsBlocked(false);
          commitGpsPosition(
            pos,
            lastCommittedGpsRef.current === null,
            highAccuracy ? 'gps' : 'wifi'
          );
        },
        (err) => {
          if (err.code === 1) {
            const iframeBlocked = /permissions?\s*policy|disabled in this document/i.test(
              String(err.message || '')
            );
            setIsIframeGpsBlocked(iframeBlocked);
            setGpsError(
              iframeBlocked
                ? 'Live GPS is restricted inside this embedded preview window. Open the app in a full browser tab to track live movement.'
                : 'Live GPS permission denied. Allow location access in browser site settings.'
            );
            stopWatch();
            return;
          }
          if (highAccuracy && (err.code === 2 || err.code === 3)) {
            startWatchWithMode(false);
            return;
          }
          setGpsError('Live GPS signal unavailable indoors. Move near a window or outdoors.');
          stopWatch();
        },
        highAccuracy
          ? { enableHighAccuracy: true, timeout: 12000, maximumAge: batterySaverMode ? 1500 : 0 }
          : { enableHighAccuracy: false, timeout: 15000, maximumAge: 3000 }
      );
      watchIdRef.current = id;
    },
    [batterySaverMode, commitGpsPosition, stopWatch]
  );

  const startLiveTracking = useCallback(() => {
    voice.unlockAudio();
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    userPausedTrackingRef.current = false;
    setGpsError(null);
    setIsIframeGpsBlocked(false);
    if (watchIdRef.current !== null && isLiveTracking) {
      return;
    }
    setIsLiveTracking(true);
    if (!tripStartedAt) setTripStartedAt(Date.now());
    startWatchWithMode(true);
  }, [isLiveTracking, startWatchWithMode, tripStartedAt, voice]);

  const toggleLiveTracking = useCallback(() => {
    if (isLiveTracking) {
      userPausedTrackingRef.current = true;
      stopWatch();
      return;
    }
    startLiveTracking();
  }, [isLiveTracking, startLiveTracking, stopWatch]);

  // Automatically start live GPS tracking whenever the user enters/uses the Speedometer view
  const prevSectionForSpeedRef = useRef<GpsSectionId | null>(null);
  useEffect(() => {
    const enteredSpeed =
      activeSection === 'speed' && prevSectionForSpeedRef.current !== 'speed';
    prevSectionForSpeedRef.current = activeSection;
    if (!enteredSpeed) return;
    if (
      !isLiveTracking &&
      !userPausedTrackingRef.current &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator &&
      !isIframeGpsBlocked
    ) {
      startLiveTracking();
    }
  }, [activeSection, isIframeGpsBlocked, isLiveTracking, startLiveTracking]);

  // Apply Eco GPS vs High Rate watch cadence immediately when toggled on the Speedometer
  const prevBatterySaverRef = useRef(batterySaverMode);
  useEffect(() => {
    if (prevBatterySaverRef.current === batterySaverMode) return;
    prevBatterySaverRef.current = batterySaverMode;
    if (
      isLiveTracking &&
      !isIframeGpsBlocked &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      startWatchWithMode(true);
    }
  }, [batterySaverMode, isIframeGpsBlocked, isLiveTracking, startWatchWithMode]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // Elevation lookup helper using Maps ElevationService
  const queryTerrainElevation = useCallback(
    async (pt: LatLngPoint) => {
      if (!elevationLib) return;
      setAltitudeResult({
        lat: pt.lat,
        lng: pt.lng,
        elevationMeters: null,
        resolutionMeters: null,
        loading: true,
        error: null,
      });
      try {
        const svc = new elevationLib.ElevationService();
        const res = await svc.getElevationForLocations({ locations: [pt] });
        const first = res.results?.[0];
        if (first) {
          setAltitudeResult({
            lat: pt.lat,
            lng: pt.lng,
            elevationMeters: first.elevation,
            resolutionMeters: first.resolution ?? null,
            loading: false,
            error: null,
          });
        } else {
          setAltitudeResult({
            lat: pt.lat,
            lng: pt.lng,
            elevationMeters: null,
            resolutionMeters: null,
            loading: false,
            error: 'No elevation data returned for this point.',
          });
        }
      } catch (err) {
        notifyIfQuotaError(err);
        setAltitudeResult({
          lat: pt.lat,
          lng: pt.lng,
          elevationMeters: null,
          resolutionMeters: null,
          loading: false,
          error: 'Elevation service unavailable right now.',
        });
      }
    },
    [elevationLib]
  );

  // Active route derived info + Dynamic Remaining Road Distance & Real-Time Arrival Clock
  const activeRoute = computedRoutes[selectedRouteIndex] || null;
  const dynamicSnapshot: DynamicJourneySnapshot | null = useMemo(() => {
    if (!activeRoute) return null;
    return calculateDynamicJourneySnapshot({
      totalDistanceMeters: activeRoute.distanceMeters,
      routeDurationMillis: activeRoute.durationMillis,
      routeTrafficDelayMillis: activeRoute.trafficDelayMillis,
      routePath: activeRoute.path,
      routeSteps: activeRoute.steps,
      gpsPoint: gps ? { lat: gps.lat, lng: gps.lng } : null,
      gpsAccuracyM: gps?.accuracy ?? null,
      currentSpeedKmh: gps?.speedMs ? gps.speedMs * 3.6 : 0,
      rollingAvgSpeedKmh: rollingSpeedStats.rollingAvgKmh,
      lastValidAvgSpeedKmh: lastValidAvgSpeedRef.current,
      validSpeedSampleCount: rollingSpeedStats.validCount,
      speedTrend: rollingSpeedStats.speedTrend,
      travelMode,
      trackedOdometerKm: tripDistanceKm,
      nowMs: userNowMs,
    });
  }, [activeRoute, gps, rollingSpeedStats, travelMode, tripDistanceKm, userNowMs]);

  const remainingDistanceMeters = useMemo(() => {
    if (!activeRoute) return null;
    if (dynamicSnapshot) return Math.round(dynamicSnapshot.remainingDistanceKm * 1000);
    return activeRoute.distanceMeters;
  }, [activeRoute, dynamicSnapshot]);

  const shortestRouteIdx = useMemo(
    () => pickRouteIndexForPriority(computedRoutes, 'shortest'),
    [computedRoutes, pickRouteIndexForPriority]
  );

  const isShortestRouteActive = Boolean(
    activeRoute && computedRoutes.length > 0 && selectedRouteIndex === shortestRouteIdx
  );

  const shorterDiffKm = useMemo(() => {
    if (!activeRoute || computedRoutes.length <= 1 || isShortestRouteActive) return null;
    const shortestRt = computedRoutes[shortestRouteIdx];
    if (!shortestRt) return null;
    const diffKm = (activeRoute.distanceMeters - shortestRt.distanceMeters) / 1000;
    return diffKm >= 0.15 ? diffKm : null;
  }, [activeRoute, computedRoutes, isShortestRouteActive, shortestRouteIdx]);

  const handleChangeRoutePriority = useCallback(
    (priority: RoutePriorityChoice) => {
      setRoutePriority(priority);
      if (computedRoutes.length > 0) {
        const targetIdx = pickRouteIndexForPriority(computedRoutes, priority);
        setSelectedRouteIndex(targetIdx);
        setActiveStepIndex(0);
        resetTurnByTurnState();
      }
    },
    [computedRoutes, pickRouteIndexForPriority, resetTurnByTurnState]
  );

  const startLiveTrackingRef = useRef<() => void>(() => {});
  startLiveTrackingRef.current = startLiveTracking;

  // Position-based turn progression, distance-triggered voice cues, arrival detection, and auto-rerouting
  useEffect(() => {
    if (!activeRoute || activeRoute.steps.length === 0) {
      setDistanceToNextTurnM(null);
      if (turnWindowArmedRef.current) {
        turnWindowArmedRef.current = false;
        setTurnWindowArmed(false);
      }
      return;
    }

    const currentStep = activeRoute.steps[activeStepIndex];
    if (!currentStep || !gps) return;
    const nextStep = activeRoute.steps[activeStepIndex + 1] ?? null;

    const evalRes = evaluateTurnProgress({
      gps,
      currentStep,
      nextStep,
      routePath: activeRoute.path,
      totalRouteMeters: activeRoute.distanceMeters,
      turnWindowArmed: turnWindowArmedRef.current,
      stepsRemainingCount: activeRoute.steps.length - activeStepIndex,
    });
    const distToTurnM = Math.round(evalRes.metrics.distanceToTurnMeters);
    setDistanceToNextTurnM(distToTurnM);

    if (!isLiveTracking || hasArrived || arrivedAnnouncedRef.current) return;

    // 1. Arrival detection
    if (routeDestEp && (gps.accuracy ?? 999) <= 140) {
      const distToDestM = haversineDistanceKm(gps, routeDestEp.location) * 1000;
      const arrivalRadiusM = Math.max(40, Math.min(75, (gps.accuracy ?? 25) * 0.8));
      if (distToDestM <= arrivalRadiusM) {
        arrivedAnnouncedRef.current = true;
        setHasArrived(true);
        turnWindowArmedRef.current = false;
        setTurnWindowArmed(false);
        setDistanceToNextTurnM(0);
        if (!voice.isMuted && voice.autoTurnByTurn) {
          const arrivedMsg = buildVoicePromptForEvent({
            event: 'arrived',
            language: voice.voiceLanguage,
            destinationLabel: routeDestEp.label,
          });
          voice.speak(arrivedMsg, { interrupt: true, isNavInstruction: true });
        }
        return;
      }
    }

    // 2. Missed-turn & off-route detection -> automatic recalculation + spoken reroute alert
    if (evalRes.outcome === 'missed_turn') {
      consecutiveOffRouteRef.current = 2;
    } else if (evalRes.outcome === 'off_route') {
      consecutiveOffRouteRef.current += 1;
    } else {
      consecutiveOffRouteRef.current = 0;
    }

    if (consecutiveOffRouteRef.current >= 2 && routeDestEp) {
      const now = Date.now();
      if (now - offRouteWarnedAtRef.current > 28_000 && !rerouteInFlightRef.current) {
        offRouteWarnedAtRef.current = now;
        rerouteInFlightRef.current = true;
        consecutiveOffRouteRef.current = 0;
        turnWindowArmedRef.current = false;
        setTurnWindowArmed(false);
        firedThresholdsRef.current.clear();

        if (!voice.isMuted && voice.autoTurnByTurn) {
          const rerouteMsg = buildVoicePromptForEvent({
            event: evalRes.outcome === 'missed_turn' ? 'missed_turn' : 'off_route',
            language: voice.voiceLanguage,
          });
          voice.speak(rerouteMsg, { interrupt: true, isNavInstruction: true });
        }

        setRouteOriginEp({
          label: currentAddressLabel || 'My GPS Location',
          location: { lat: gps.lat, lng: gps.lng },
          source: 'gps',
        });
        setRouteTriggerSeq((s) => s + 1);
      }
      return;
    }

    // 3. Turn completion -> advance step index and announce next straight/leg instruction
    if (evalRes.outcome === 'turn_completed' && nextStep) {
      turnWindowArmedRef.current = false;
      setTurnWindowArmed(false);
      const nextIdx = Math.min(activeRoute.steps.length - 1, activeStepIndex + 1);
      setActiveStepIndex(nextIdx);

      if (!voice.isMuted && voice.autoTurnByTurn) {
        const legMsg = buildVoicePromptForEvent({
          event: 'leg_start',
          language: voice.voiceLanguage,
          currentStep: nextStep,
          nextStep: activeRoute.steps[nextIdx + 1] ?? null,
          distanceMeters: nextStep.distanceMeters,
        });
        voice.speak(legMsg, { interrupt: true, isNavInstruction: true });
      }
      return;
    }

    // 4. Arm turning-point zone
    if (evalRes.outcome === 'arm_turn_window' && !turnWindowArmedRef.current) {
      turnWindowArmedRef.current = true;
      setTurnWindowArmed(true);
    }

    // 5. Real-time GPS distance threshold voice prompts (3 km -> 1 km -> 500 m -> 100 m -> Turn Now)
    if (!voice.isMuted && voice.autoTurnByTurn) {
      const threshold = selectThresholdForPosition({
        distanceToTurnMeters: evalRes.metrics.distanceToTurnMeters,
        turnRadiusMeters: evalRes.turnRadiusMeters,
        stepDistanceMeters: currentStep.distanceMeters,
        enabledConfig: announcementDistances,
        alreadyFiredForStep: firedThresholdsRef.current,
        stepIndex: activeStepIndex,
      });

      if (threshold) {
        firedThresholdsRef.current.add(`${activeStepIndex}:${threshold}`);
        // Prevent wider outer thresholds from re-firing later on GPS jitter once inside a closer band
        const bandOrder: AnnouncementThresholdKey[] = ['3km', '1km', '500m', '100m', 'turn_now'];
        const hitIdx = bandOrder.indexOf(threshold);
        for (let i = 0; i < hitIdx; i += 1) {
          firedThresholdsRef.current.add(`${activeStepIndex}:${bandOrder[i]}`);
        }

        const promptText = buildVoicePromptForEvent({
          event: threshold,
          language: voice.voiceLanguage,
          currentStep,
          nextStep,
          distanceMeters: evalRes.metrics.distanceToTurnMeters,
        });
        voice.speak(promptText, {
          interrupt: threshold === 'turn_now' || threshold === '100m',
          isNavInstruction: true,
        });
      }
    }
  }, [
    activeRoute,
    activeStepIndex,
    announcementDistances,
    currentAddressLabel,
    gps,
    hasArrived,
    isLiveTracking,
    routeDestEp,
    voice.autoTurnByTurn,
    voice.isMuted,
    voice.speak,
    voice.voiceLanguage,
  ]);

  // Periodic speed/remaining-distance/ETA journey milestone updates when enabled
  useEffect(() => {
    if (
      !isLiveTracking ||
      !activeRoute ||
      hasArrived ||
      voice.isMuted ||
      !autoJourneyAnnouncements ||
      !dynamicSnapshot
    ) {
      return;
    }
    // Never interrupt close upcoming turns
    if (distanceToNextTurnM !== null && distanceToNextTurnM < 320) return;

    const now = Date.now();
    if (now - lastEtaAnnouncedMsRef.current < 120_000) return;

    const remKm = dynamicSnapshot.remainingDistanceKm;
    const milestones = [50, 25, 15, 10, 5, 2];
    const matched = milestones.find((m) => remKm <= m + 0.15 && remKm >= m - 0.35);
    if (!matched || lastEtaAnnouncedKmRef.current === matched) return;

    lastEtaAnnouncedKmRef.current = matched;
    lastEtaAnnouncedMsRef.current = now;
    const etaStr = dynamicSnapshot.estimatedArrivalMs
      ? formatClockTime(dynamicSnapshot.estimatedArrivalMs, userNowMs)
      : null;
    const msg = etaStr
      ? `${matched} kilometres remaining. Current speed ${Math.round(dynamicSnapshot.currentSpeedKmh)} kilometres per hour. Estimated arrival at ${etaStr}.`
      : `${matched} kilometres remaining at ${Math.round(dynamicSnapshot.currentSpeedKmh)} kilometres per hour.`;
    voice.speak(msg, { interrupt: false });
  }, [
    activeRoute,
    autoJourneyAnnouncements,
    distanceToNextTurnM,
    dynamicSnapshot,
    hasArrived,
    isLiveTracking,
    userNowMs,
    voice.isMuted,
    voice.speak,
  ]);

  // Persist active route planner state across reloads — cleared ONLY when Stop Route Planner is clicked
  useEffect(() => {
    const hasSessionData =
      Boolean(routeDestEp) ||
      routeTriggerSeq > 0 ||
      computedRoutes.length > 0 ||
      validWaypoints.length > 0;
    if (!hasSessionData) return;

    saveActiveRouteSession({
      routeOriginEp,
      routeDestEp,
      waypoints: validWaypoints,
      travelMode,
      routePriority,
      avoidTolls,
      avoidHighways,
      routeTriggerSeq,
      computedRoutes,
      selectedRouteIndex,
      activeStepIndex,
      customSpeedKmh,
      activeSection,
      wasLiveTracking: isLiveTracking,
      tripStartedAt,
      tripDistanceKm,
      tripDurationSec,
      maxSpeedMs,
      savedAt: Date.now(),
    });
  }, [
    activeSection,
    activeStepIndex,
    avoidHighways,
    avoidTolls,
    computedRoutes,
    customSpeedKmh,
    isLiveTracking,
    maxSpeedMs,
    routeDestEp,
    routeOriginEp,
    routePriority,
    routeTriggerSeq,
    selectedRouteIndex,
    travelMode,
    tripDistanceKm,
    tripDurationSec,
    tripStartedAt,
    validWaypoints,
  ]);

  // Follow-Me & Heading-Up Camera Controller
  useEffect(() => {
    if (!map || !gps) return;
    if (gpsPrefs.followCamera) {
      map.panTo({ lat: gps.lat, lng: gps.lng });
    }
    if (gpsPrefs.headingUp && gps.heading !== null && Number.isFinite(gps.heading)) {
      setHeadingDeg(gps.heading);
    }
  }, [map, gps, gpsPrefs.followCamera, gpsPrefs.headingUp]);

  // Speed Limit Warning Alert (chime + optional spoken warning, rate-limited every 25s)
  const lastSpeedAlertAtRef = useRef<number>(0);
  useEffect(() => {
    if (!gpsPrefs.speedAlertEnabled || !isLiveTracking || gps?.speedMs === null || gps?.speedMs === undefined) {
      return;
    }
    const kmh = gps.speedMs * 3.6;
    if (kmh <= gpsPrefs.speedLimitKmh + 0.5) return;

    const now = Date.now();
    if (now - lastSpeedAlertAtRef.current < 25_000) return;
    lastSpeedAlertAtRef.current = now;

    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        const nowT = ctx.currentTime;
        [880, 660].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.08, nowT + i * 0.14);
          gain.gain.exponentialRampToValueAtTime(0.001, nowT + i * 0.14 + 0.12);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(nowT + i * 0.14);
          osc.stop(nowT + i * 0.14 + 0.12);
        });
        window.setTimeout(() => void ctx.close().catch(() => {}), 500);
      }
    } catch {
      // ignore Web Audio block
    }

    if (!voice.isMuted) {
      voice.speak(
        `Speed alert: ${Math.round(kmh)} kilometres per hour, exceeding your ${gpsPrefs.speedLimitKmh} limit.`,
        { interrupt: false }
      );
    }
  }, [gps?.speedMs, gpsPrefs.speedAlertEnabled, gpsPrefs.speedLimitKmh, isLiveTracking, voice.isMuted, voice.speak]);

  // Destination Weather & Sunset Arrival Fetch (auto-syncs if ETA shifts across 30-minute windows)
  const destLat = routeDestEp?.location.lat ?? null;
  const destLng = routeDestEp?.location.lng ?? null;
  const etaForWeatherRef = useRef<number>(userNowMs);
  etaForWeatherRef.current = dynamicSnapshot?.estimatedArrivalMs ?? userNowMs;
  const etaHalfHourBucket = Math.floor((dynamicSnapshot?.estimatedArrivalMs ?? userNowMs) / (30 * 60_000));

  useEffect(() => {
    if (destLat === null || destLng === null) {
      setWeatherSummary(null);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const etaMs = etaForWeatherRef.current;

    fetch(
      `/api/weather-forecast?lat=${encodeURIComponent(String(destLat))}&lng=${encodeURIComponent(
        String(destLng)
      )}&etaMs=${encodeURIComponent(String(etaMs))}`,
      { signal: controller.signal }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || typeof data.temperatureC !== 'number') return;
        setWeatherSummary(data as DestinationWeatherSummary);
      })
      .catch(() => {
        // ignore background weather network failure
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [destLat, destLng, etaHalfHourBucket]);

  // Screen Wake Lock while actively tracking or navigating a route
  const wakeLockSentinelRef = useRef<any>(null);
  useEffect(() => {
    const shouldHold = gpsPrefs.wakeLockEnabled && (isLiveTracking || Boolean(activeRoute));
    if (!shouldHold || typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      if (wakeLockSentinelRef.current) {
        void wakeLockSentinelRef.current.release?.().catch(() => {});
        wakeLockSentinelRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const requestLock = async () => {
      try {
        const sentinel = await (navigator as any).wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release?.().catch(() => {});
          return;
        }
        wakeLockSentinelRef.current = sentinel;
      } catch {
        // Browser may require active gesture or unsupported in iframe
      }
    };

    void requestLock();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (wakeLockSentinelRef.current) {
        void wakeLockSentinelRef.current.release?.().catch(() => {});
        wakeLockSentinelRef.current = null;
      }
    };
  }, [gpsPrefs.wakeLockEnabled, isLiveTracking, activeRoute]);

  // Automatically start Live GPS tracking & initial spoken leg guidance whenever a NEW planned route finishes computing
  const initialSavedRouteObj =
    savedSession?.computedRoutes?.[savedSession.selectedRouteIndex ?? 0] ?? null;
  const initialSavedRouteSig =
    initialSavedRouteObj && savedSession?.routeDestEp
      ? `${savedSession.routeOriginEp?.label}->${savedSession.routeDestEp.label}:${initialSavedRouteObj.distanceMeters}:${savedSession.travelMode || 'DRIVING'}`
      : '';
  const prevRouteSigRef = useRef<string>(initialSavedRouteSig);
  useEffect(() => {
    if (!activeRoute || !routeDestEp) return;
    const sig = `${routeOriginEp?.label}->${routeDestEp.label}:${activeRoute.distanceMeters}:${travelMode}`;
    if (prevRouteSigRef.current === sig) return;
    prevRouteSigRef.current = sig;

    turnWindowArmedRef.current = false;
    setTurnWindowArmed(false);
    setHasArrived(false);
    arrivedAnnouncedRef.current = false;
    consecutiveOffRouteRef.current = 0;
    rerouteInFlightRef.current = false;
    firedThresholdsRef.current.clear();
    lastEtaAnnouncedKmRef.current = null;

    if (
      !isLiveTracking &&
      !userPausedTrackingRef.current &&
      'geolocation' in navigator &&
      !isIframeGpsBlocked
    ) {
      startLiveTrackingRef.current();
    }

    if (!voice.isMuted && voice.autoStartGuidance && activeRoute.steps[0]) {
      const startMsg = buildVoicePromptForEvent({
        event: 'leg_start',
        language: voice.voiceLanguage,
        currentStep: activeRoute.steps[0],
        nextStep: activeRoute.steps[1] ?? null,
        distanceMeters: activeRoute.steps[0].distanceMeters,
      });
      voice.speak(startMsg, { interrupt: true, isNavInstruction: true });
    }
  }, [
    activeRoute,
    isIframeGpsBlocked,
    isLiveTracking,
    routeDestEp,
    routeOriginEp,
    travelMode,
    voice.autoStartGuidance,
    voice.isMuted,
    voice.speak,
    voice.voiceLanguage,
  ]);

  // Re-evaluate buffered GPS speed samples when transport mode switches
  useEffect(() => {
    const rolled = computeRollingAverageSpeed(speedSamplesRef.current, travelMode, Date.now());
    setRollingSpeedStats({
      rollingAvgKmh: rolled.rollingAvgKmh,
      validCount: rolled.validCount,
      speedTrend: rolled.speedTrend,
    });
  }, [travelMode]);

  // Fetch place details + photos on demand
  const fetchPlaceDetailsAndSelect = useCallback(
    async (placeId: string, openModalTab?: 'photos' | 'streetview') => {
      if (!placesLib) return;
      setLoadingPlacePhoto(true);
      try {
        const place = new placesLib.Place({ id: placeId });
        await place.fetchFields({
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport', 'rating', 'editorialSummary', 'photos'],
        });
        const photos = mapPlacePhotos(place.photos);
        const pt: LatLngPoint = place.location
          ? { lat: place.location.lat(), lng: place.location.lng() }
          : selectedPlace?.location || DEFAULT_FALLBACK_CENTER;
        const hydrated: SelectedMapPlace = {
          id: place.id || placeId,
          placeId: place.id || placeId,
          name: place.displayName || selectedPlace?.name || 'Selected Place',
          address: place.formattedAddress || selectedPlace?.address || '',
          location: pt,
          rating: place.rating ?? null,
          summary: place.editorialSummary ?? undefined,
          photos,
          photosLoaded: true,
        };
        setSelectedPlace(hydrated);
        setActiveInfoPlace(hydrated);
        setNearbyPlaces((prev) =>
          prev.map((np) => (np.placeId === hydrated.placeId || np.id === hydrated.id ? hydrated : np))
        );
        if (openModalTab) setMediaModalState({ place: hydrated, tab: openModalTab });
      } catch (err) {
        notifyIfQuotaError(err);
      } finally {
        setLoadingPlacePhoto(false);
      }
    },
    [placesLib, selectedPlace]
  );

  const openPlaceMedia = useCallback(
    async (place: SelectedMapPlace, tab: 'photos' | 'streetview') => {
      if (tab === 'photos' && place.placeId && !place.photosLoaded) {
        await fetchPlaceDetailsAndSelect(place.placeId, 'photos');
        return;
      }
      setMediaModalState({ place, tab });
    },
    [fetchPlaceDetailsAndSelect]
  );

  const handleSelectSearchSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport', 'rating', 'editorialSummary', 'photos'],
      });
      if (place.location) {
        const pt = { lat: place.location.lat(), lng: place.location.lng() };
        const chosen: SelectedMapPlace = {
          id: place.id || `place_${Date.now()}`,
          placeId: place.id || undefined,
          name: place.displayName || suggestion.placePrediction.text.text,
          address: place.formattedAddress || '',
          location: pt,
          rating: place.rating ?? null,
          summary: place.editorialSummary ?? undefined,
          photos: mapPlacePhotos(place.photos),
          photosLoaded: true,
        };
        setSelectedPlace(chosen);
        setActiveInfoPlace(chosen);
        setSearchText(chosen.name);
        setQuickFromEp({
          label: chosen.name,
          address: chosen.address,
          location: chosen.location,
          placeId: chosen.placeId,
          source: 'search',
        });
        setShowSuggestions(false);
        resetSession();
        if (map && !searchToText.trim()) {
          if (place.viewport) map.fitBounds(place.viewport);
          else {
            map.panTo(pt);
            map.setZoom(15);
          }
        }
      }
    } catch (err) {
      notifyIfQuotaError(err);
    }
  };

  const handleSelectToSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
      });
      if (place.location) {
        const pt = { lat: place.location.lat(), lng: place.location.lng() };
        const ep: RouteEndpoint = {
          label: place.displayName || suggestion.placePrediction.text.text,
          address: place.formattedAddress || '',
          location: pt,
          placeId: place.id || undefined,
          source: 'search',
        };
        setQuickToEp(ep);
        setSearchToText(ep.label);
        setShowToSuggestions(false);
        resetToSession();
      }
    } catch (err) {
      notifyIfQuotaError(err);
    }
  };

  const handleQuickSearchSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    voice.unlockAudio();
    if (!placesLib) return;
    const fromTxt = searchText.trim();
    const toTxt = searchToText.trim();
    if (!fromTxt && !toTxt) return;

    setShowSuggestions(false);
    setShowToSuggestions(false);
    setIsQuickSearching(true);
    setNearbyError(null);

    try {
      // Case 1: Both Search Location & To filled OR To filled with GPS available -> Calculate Route
      if (toTxt) {
        let resolvedOrigin: RouteEndpoint | null = null;
        if (fromTxt) {
          resolvedOrigin =
            quickFromEp && quickFromEp.label.toLowerCase() === fromTxt.toLowerCase()
              ? quickFromEp
              : await resolveTextQueryToEndpoint(fromTxt, placesLib, searchCenter, 'search');
        } else if (gps) {
          resolvedOrigin = {
            label: currentAddressLabel || gps.locationLabel || 'My GPS Location',
            location: { lat: gps.lat, lng: gps.lng },
            source: 'gps',
          };
        }

        const resolvedDest =
          quickToEp && quickToEp.label.toLowerCase() === toTxt.toLowerCase()
            ? quickToEp
            : await resolveTextQueryToEndpoint(toTxt, placesLib, resolvedOrigin?.location || searchCenter, 'search');

        if (!resolvedOrigin) {
          setNearbyError(`Could not find starting location "${fromTxt || 'current GPS'}". Try selecting from the list.`);
          return;
        }
        if (!resolvedDest) {
          setNearbyError(`Could not find destination "${toTxt}". Try adding city or country details.`);
          return;
        }

        setRouteOriginEp(resolvedOrigin);
        setRouteDestEp(resolvedDest);
        setSelectedRouteIndex(0);
        setActiveStepIndex(0);
        resetTurnByTurnState();
        userPausedTrackingRef.current = false;
        setActiveSection('route');
        setRouteTriggerSeq((s) => s + 1);
        return;
      }

      // Case 2: Only Search Location filled -> Locate place on map with photos & details
      if (placesLib) {
        try {
          const { places } = await placesLib.Place.searchByText({
            textQuery: fromTxt,
            fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport', 'rating', 'editorialSummary', 'photos'],
            maxResultCount: 1,
            locationBias: { center: searchCenter, radius: 50000 },
          });
          const first = places?.[0];
          if (first && first.location) {
            const pt = { lat: first.location.lat(), lng: first.location.lng() };
            const chosen: SelectedMapPlace = {
              id: first.id || `place_${Date.now()}`,
              placeId: first.id || undefined,
              name: first.displayName || fromTxt,
              address: first.formattedAddress || '',
              location: pt,
              rating: first.rating ?? null,
              summary: first.editorialSummary ?? undefined,
              photos: mapPlacePhotos(first.photos),
              photosLoaded: true,
            };
            setSelectedPlace(chosen);
            setActiveInfoPlace(chosen);
            setSearchText(chosen.name);
            setQuickFromEp({
              label: chosen.name,
              address: chosen.address,
              location: pt,
              placeId: chosen.placeId,
              source: 'search',
            });
            if (map) {
              if (first.viewport) map.fitBounds(first.viewport);
              else {
                map.panTo(pt);
                map.setZoom(15);
              }
            }
            return;
          }
        } catch (placesErr) {
          notifyIfQuotaError(placesErr);
        }
      }

      const fallbackEp = await resolveTextQueryToEndpoint(fromTxt, null, searchCenter, 'search');
      if (!fallbackEp) {
        setNearbyError(`No place found for "${fromTxt}".`);
        return;
      }
      const chosenFb: SelectedMapPlace = {
        id: `place_${Date.now()}`,
        name: fallbackEp.label,
        address: fallbackEp.address || '',
        location: fallbackEp.location,
        photos: [],
        photosLoaded: true,
      };
      setSelectedPlace(chosenFb);
      setActiveInfoPlace(chosenFb);
      setSearchText(chosenFb.name);
      setQuickFromEp(fallbackEp);
      if (map) {
        map.panTo(fallbackEp.location);
        map.setZoom(15);
      }
    } catch (err) {
      notifyIfQuotaError(err);
      setNearbyError('Unable to search this location right now.');
    } finally {
      setIsQuickSearching(false);
    }
  };

  const handleSearchNearby = async (catId: string, types: string[]) => {
    if (!placesLib) return;
    setActiveCategory(catId);
    setIsSearchingNearby(true);
    setNearbyError(null);
    const centerPt = map?.getCenter()
      ? { lat: map.getCenter()!.lat(), lng: map.getCenter()!.lng() }
      : searchCenter;
    try {
      const { places } = await placesLib.Place.searchNearby({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'photos'],
        locationRestriction: { center: centerPt, radius: 7000 },
        includedPrimaryTypes: types,
        rankPreference: 'DISTANCE',
        maxResultCount: 8,
      });
      const mapped: SelectedMapPlace[] = (places || [])
        .filter((p) => Boolean(p.location))
        .map((p) => ({
          id: p.id || `nb_${Math.random()}`,
          placeId: p.id || undefined,
          name: p.displayName || 'Unnamed Place',
          address: p.formattedAddress || '',
          location: { lat: p.location!.lat(), lng: p.location!.lng() },
          rating: p.rating ?? null,
          photos: mapPlacePhotos(p.photos),
          photosLoaded: true,
        }))
        .sort((a, b) => haversineDistanceKm(centerPt, a.location) - haversineDistanceKm(centerPt, b.location));
      setNearbyPlaces(mapped);
      if (mapped.length === 0) {
        setNearbyError('No matching places found within 7 km. Pan the map and try again.');
      } else if (map) {
        const bounds = new google.maps.LatLngBounds();
        mapped.forEach((m) => bounds.extend(m.location));
        if (gps) bounds.extend({ lat: gps.lat, lng: gps.lng });
        map.fitBounds(bounds);
      }
    } catch (err) {
      notifyIfQuotaError(err);
      setNearbyPlaces([]);
      setNearbyError('Unable to fetch nearby places right now.');
    } finally {
      setIsSearchingNearby(false);
    }
  };

  // Pin Save & Share
  const handleSaveLocationPin = (place: SelectedMapPlace) => {
    const next = addSavedPin({
      id: place.id,
      name: place.name,
      address: place.address || `${place.location.lat.toFixed(5)}, ${place.location.lng.toFixed(5)}`,
      location: place.location,
      createdAt: Date.now(),
    });
    setSavedPins(next);
  };

  const handleShareLocation = async (place: { id: string; name: string; location: LatLngPoint }) => {
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${place.location.lat.toFixed(6)},${place.location.lng.toFixed(6)}`;
    const shareText = `${place.name} (${place.location.lat.toFixed(5)}, ${place.location.lng.toFixed(5)}) — ${mapUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: place.name, text: shareText, url: mapUrl });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedPinId(place.id);
      window.setTimeout(() => setCopiedPinId(null), 2200);
    } catch {
      // ignore
    }
  };

  // Journey Recording Start / Stop & Save
  const handleToggleRecordJourney = () => {
    if (!isRecordingJourney) {
      if (!isLiveTracking) toggleLiveTracking();
      setIsRecordingJourney(true);
      setRecordStartedAt(Date.now());
      setTripStartedAt(Date.now());
      setTripDurationSec(0);
      setTripDistanceKm(0);
      setMaxSpeedMs(0);
      setLiveRecordingPath(gps ? [{ lat: gps.lat, lng: gps.lng }] : []);
      return;
    }

    const endedAt = Date.now();
    const started = recordStartedAt || endedAt - tripDurationSec * 1000;
    const durSec = Math.max(1, Math.round((endedAt - started) / 1000));
    const avgKmh = durSec > 0 ? tripDistanceKm / (durSec / 3600) : 0;
    const record: JourneyRecord = {
      id: `jrn_${endedAt}`,
      title: routeDestEp
        ? `${routeOriginEp?.label || 'GPS Start'} → ${routeDestEp.label}`
        : `Live Track (${new Date(endedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
      originLabel: routeOriginEp?.label || currentAddressLabel || 'GPS Origin',
      destinationLabel: routeDestEp?.label || 'Recorded Endpoint',
      startedAt: started,
      endedAt,
      durationSec: durSec,
      distanceKm: tripDistanceKm,
      avgSpeedKmh: avgKmh,
      maxSpeedKmh: maxSpeedMs * 3.6,
      travelMode,
      path: liveRecordingPath,
      isFavorite: false,
    };
    setJourneys(saveJourneyRecord(record));
    setIsRecordingJourney(false);
    setLiveRecordingPath([]);
  };

  const handleSavePlannedRouteToHistory = () => {
    if (!activeRoute || !routeOriginEp || !routeDestEp) return;
    const now = Date.now();
    const distKm = activeRoute.distanceMeters / 1000;
    const durSec = Math.max(60, Math.round(activeRoute.durationMillis / 1000));
    const record: JourneyRecord = {
      id: `rte_${now}`,
      title: `${routeOriginEp.label} → ${routeDestEp.label}`,
      originLabel: routeOriginEp.label,
      destinationLabel: routeDestEp.label,
      startedAt: now,
      endedAt: now,
      durationSec: durSec,
      distanceKm: distKm,
      avgSpeedKmh: durSec > 0 ? distKm / (durSec / 3600) : 0,
      maxSpeedKmh: customSpeedKmh,
      travelMode,
      path: activeRoute.path.filter((_, idx) => idx % Math.max(1, Math.floor(activeRoute.path.length / 80)) === 0),
      isFavorite: false,
    };
    setJourneys(saveJourneyRecord(record));
    setActiveSection('history');
  };

  const handleStopRoutePlanner = useCallback(() => {
    clearActiveRouteSession();
    prevRouteSigRef.current = '';
    setComputedRoutes([]);
    setRouteDestEp(null);
    setWaypoints([]);
    setRouteTriggerSeq(0);
    setActiveStepIndex(0);
    setRouteError(null);
    setWeatherSummary(null);
    setMapPickTarget(null);
    resetTurnByTurnState();
    if (isRecordingJourney) {
      setIsRecordingJourney(false);
      setLiveRecordingPath([]);
    }
  }, [isRecordingJourney, resetTurnByTurnState]);

  const handleEndNavigation = handleStopRoutePlanner;

  // Quick Place Shortcut & Multi-Stop Waypoint Handlers
  const handleNavigateShortcut = useCallback(
    (shortcut: QuickPlaceShortcut) => {
      voice.unlockAudio();
      if (!routeOriginEp && gps) {
        setRouteOriginEp({
          label: currentAddressLabel || gps.locationLabel || 'My GPS Location',
          location: { lat: gps.lat, lng: gps.lng },
          source: 'gps',
        });
      }
      setRouteDestEp({
        label: shortcut.label,
        address: shortcut.address,
        location: shortcut.location,
        source: 'pin',
      });
      setSelectedRouteIndex(0);
      setActiveStepIndex(0);
      resetTurnByTurnState();
      userPausedTrackingRef.current = false;
      setRouteTriggerSeq((s) => s + 1);
      if (!isLiveTracking && 'geolocation' in navigator && !isIframeGpsBlocked) {
        startLiveTrackingRef.current();
      }
    },
    [currentAddressLabel, gps, isIframeGpsBlocked, isLiveTracking, resetTurnByTurnState, routeOriginEp, voice]
  );

  const handleAssignShortcut = useCallback((slot: QuickShortcutSlot, ep: RouteEndpoint) => {
    setShortcuts(
      saveQuickShortcut({
        slot,
        label: ep.label,
        address: ep.address,
        location: ep.location,
        updatedAt: Date.now(),
      })
    );
  }, []);

  const handleRemoveShortcut = useCallback((slot: QuickShortcutSlot) => {
    setShortcuts(removeQuickShortcut(slot));
  }, []);

  const handleSaveAndEndJourney = useCallback(() => {
    if (activeRoute && routeDestEp) {
      const now = Date.now();
      const started =
        tripStartedAt ||
        now - Math.max(60, Math.round(activeRoute.durationMillis / 1000)) * 1000;
      const durSec =
        tripDurationSec > 5
          ? tripDurationSec
          : Math.max(60, Math.round((now - started) / 1000));
      const distKm = tripDistanceKm > 0.05 ? tripDistanceKm : activeRoute.distanceMeters / 1000;
      const avgKmh = durSec > 0 ? distKm / (durSec / 3600) : 0;
      const record: JourneyRecord = {
        id: `arr_${now}`,
        title: `${routeOriginEp?.label || 'Origin'} → ${routeDestEp.label}`,
        originLabel: routeOriginEp?.label || currentAddressLabel || 'GPS Origin',
        destinationLabel: routeDestEp.label,
        startedAt: started,
        endedAt: now,
        durationSec: durSec,
        distanceKm: distKm,
        avgSpeedKmh: avgKmh,
        maxSpeedKmh: Math.max(avgKmh, maxSpeedMs * 3.6),
        travelMode,
        path:
          liveRecordingPath.length >= 2
            ? liveRecordingPath
            : activeRoute.path.filter(
                (_, idx) => idx % Math.max(1, Math.floor(activeRoute.path.length / 80)) === 0
              ),
        isFavorite: false,
      };
      setJourneys(saveJourneyRecord(record));
      setActiveSection('history');
    }
    handleEndNavigation();
  }, [
    activeRoute,
    currentAddressLabel,
    handleEndNavigation,
    liveRecordingPath,
    maxSpeedMs,
    routeDestEp,
    routeOriginEp,
    travelMode,
    tripDistanceKm,
    tripDurationSec,
    tripStartedAt,
  ]);

  // Measurement tool calculations
  const measureLineKm = useMemo(() => {
    if (geometryLib && measurePoints.length >= 2) {
      return geometryLib.spherical.computeLength(measurePoints) / 1000;
    }
    return pathDistanceKm(measurePoints);
  }, [geometryLib, measurePoints]);

  const measureAreaSqM = useMemo(() => {
    if (measurePoints.length < 3) return 0;
    if (geometryLib) {
      return geometryLib.spherical.computeArea(measurePoints);
    }
    return geodesicPolygonAreaSqM(measurePoints);
  }, [geometryLib, measurePoints]);

  const measurePerimeterKm = useMemo(() => {
    if (geometryLib && measurePoints.length >= 2) {
      const closed = measurePoints.length >= 3 ? [...measurePoints, measurePoints[0]] : measurePoints;
      return geometryLib.spherical.computeLength(closed) / 1000;
    }
    return polygonPerimeterKm(measurePoints);
  }, [geometryLib, measurePoints]);

  const handleComputeMeasureRoadDistance = async () => {
    if (measurePoints.length < 2) return;
    const originPt = measurePoints[0];
    const destPt = measurePoints[measurePoints.length - 1];
    if (routesLib) {
      try {
        const res = await routesLib.Route.computeRoutes({
          origin: originPt,
          destination: destPt,
          travelMode: 'DRIVING' as google.maps.TravelMode,
          fields: ['distanceMeters', 'durationMillis', 'path'],
        });
        const first = res.routes?.[0];
        if (first) {
          const p = (first.path || [])
            .map((pt) => latLngAltToPoint(pt))
            .filter((x): x is LatLngPoint => Boolean(x));
          setMeasureRoadResult({
            meters: first.distanceMeters ?? 0,
            durationMs: Number(first.durationMillis ?? 0),
            path: p,
          });
          return;
        }
      } catch (err) {
        notifyIfQuotaError(err);
      }
    }
    const fb = await fetchRoadRouteFallback(originPt, destPt, 'DRIVING');
    if (fb.routes[0]) {
      setMeasureRoadResult({
        meters: fb.routes[0].distanceMeters,
        durationMs: fb.routes[0].durationMillis,
        path: fb.routes[0].path,
      });
    }
  };

  // Avg trip speed
  const avgTripSpeedKmh = tripDurationSec > 2 ? tripDistanceKm / (tripDurationSec / 3600) : 0;

  // Unified Voice Assistant state (automatically ON when muted === false)
  const voiceEnabled = !voice.isMuted;

  const handleSetVoiceEnabled = useCallback(
    (enabled: boolean) => {
      if (!enabled) {
        if (voice.isListening) voice.stopListening();
        if (voice.handsFreeLoop) voice.toggleHandsFreeLoop();
        voice.setIsMuted(true);
      } else {
        voice.unlockAudio();
        voice.setIsMuted(false);
        if (activeRoute && activeRoute.steps[activeStepIndex]) {
          const step = activeRoute.steps[activeStepIndex];
          const next = activeRoute.steps[activeStepIndex + 1] ?? null;
          voice.speak(
            formatCoPilotStepCue(
              step,
              next,
              distanceToNextTurnM ?? step.distanceMeters,
              turnWindowArmed ? 'turn_now' : 'step'
            ),
            { interrupt: true, isNavInstruction: true }
          );
        } else {
          voice.speak('Voice assistant is now active.', { interrupt: true, log: false });
        }
      }
    },
    [activeRoute, activeStepIndex, distanceToNextTurnM, turnWindowArmed, voice]
  );

  const handleToggleDistanceThreshold = useCallback((key: AnnouncementThresholdKey) => {
    setAnnouncementDistances((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleSpeakNextTurn = useCallback(() => {
    voice.unlockAudio();
    if (!activeRoute || activeRoute.steps.length === 0) {
      voice.speak('No active route yet. Plan a destination first.');
      return;
    }
    const step = activeRoute.steps[activeStepIndex] || activeRoute.steps[0];
    const next = activeRoute.steps[activeStepIndex + 1] ?? null;
    const msg = formatCoPilotStepCue(
      step,
      next,
      distanceToNextTurnM ?? step.distanceMeters,
      turnWindowArmed ? 'turn_now' : 'step'
    );
    voice.speak(msg, { interrupt: true, isNavInstruction: true });
  }, [activeRoute, activeStepIndex, distanceToNextTurnM, turnWindowArmed, voice]);

  const handleStartVoiceGuidance = useCallback(() => {
    voice.unlockAudio();
    if (voice.isMuted) voice.setIsMuted(false);
    if (!isLiveTracking && 'geolocation' in navigator && !isIframeGpsBlocked) {
      startLiveTrackingRef.current();
    }
    if (!activeRoute || activeRoute.steps.length === 0) {
      voice.speak('Voice guidance ready. Tell me your destination or pick one on the route planner.');
      return;
    }
    const step = activeRoute.steps[activeStepIndex] || activeRoute.steps[0];
    const next = activeRoute.steps[activeStepIndex + 1] ?? null;
    const remStr = remainingDistanceMeters ? formatDistanceSpoken(remainingDistanceMeters) : activeRoute.distanceText;
    const etaStr = dynamicSnapshot?.estimatedArrivalMs
      ? ` Estimated arrival at ${formatClockTime(dynamicSnapshot.estimatedArrivalMs, userNowMs)}.`
      : '';
    const intro = `Guiding to ${routeDestEp?.label || 'your destination'}, ${remStr} remaining.${etaStr}`;
    const cue = formatCoPilotStepCue(step, next, distanceToNextTurnM ?? step.distanceMeters);
    voice.speakSequence([intro, cue], `${intro} ${cue}`, true);
  }, [
    activeRoute,
    activeStepIndex,
    distanceToNextTurnM,
    dynamicSnapshot,
    isIframeGpsBlocked,
    isLiveTracking,
    remainingDistanceMeters,
    routeDestEp,
    userNowMs,
    voice,
  ]);

  const handleReadWalkthrough = useCallback(() => {
    voice.unlockAudio();
    if (!activeRoute || activeRoute.steps.length === 0) {
      voice.speak('No active route steps available to preview.');
      return;
    }
    const stepPhrases = activeRoute.steps.slice(0, 6).map((st, idx) => {
      const dist = formatDistanceSpoken(st.distanceMeters);
      return `Step ${idx + 1}: ${st.instruction}${dist ? ` for ${dist}` : ''}.`;
    });
    const summary = `Route to ${routeDestEp?.label || 'destination'}, ${activeRoute.distanceText}, about ${activeRoute.durationText}.`;
    voice.speakSequence([summary, ...stepPhrases], `${summary} ${stepPhrases.slice(0, 3).join(' ')}`, true);
  }, [activeRoute, routeDestEp, voice]);

  const handleTestVoice = useCallback(() => {
    voice.unlockAudio();
    if (voice.isMuted) voice.setIsMuted(false);
    voice.speak('SciVerse Voice Navigator audio check. Turn-by-turn guidance is active.', {
      interrupt: true,
    });
  }, [voice]);

  handleVoiceCommandRef.current = async (rawCommand: string) => {
    voice.unlockAudio();
    if (voice.isMuted) voice.setIsMuted(false);
    const intent = parseGpsVoiceCommand(rawCommand);

    switch (intent.type) {
      case 'stop_navigation': {
        handleEndNavigation();
        voice.speak('Navigation stopped.', { interrupt: true });
        return;
      }
      case 'map_layer': {
        setMapTypeId(intent.mode);
        voice.speak(
          `Switched to ${intent.mode === 'roadmap' ? 'standard' : intent.mode} map view.`,
          { interrupt: true }
        );
        return;
      }
      case 'traffic_toggle': {
        if (intent.action === 'show') {
          setShowTraffic(true);
          voice.speak('Live traffic layer enabled.');
        } else if (intent.action === 'hide') {
          setShowTraffic(false);
          voice.speak('Live traffic layer hidden.');
        } else if (activeRoute) {
          if (activeRoute.hasTrafficData === false) {
            voice.speak(
              'Your active route uses an open-road fallback path without live route congestion telemetry, while the map traffic overlay shows road conditions.'
            );
          } else {
            const delayMin = Math.round(activeRoute.trafficDelayMillis / 60000);
            voice.speak(
              delayMin > 0
                ? `Current traffic adds about ${delayMin} minutes along your route.`
                : 'Traffic along your active route looks clear.'
            );
          }
        } else {
          setShowTraffic(true);
          voice.speak('Showing live traffic conditions on the map.');
        }
        return;
      }
      case 'repeat_direction': {
        const fallback = activeRoute?.steps[activeStepIndex]?.instruction;
        voice.repeatLastInstruction(fallback);
        return;
      }
      case 'next_direction': {
        handleSpeakNextTurn();
        return;
      }
      case 'read_walkthrough': {
        handleReadWalkthrough();
        return;
      }
      case 'start_guidance': {
        handleStartVoiceGuidance();
        return;
      }
      case 'save_location': {
        if (selectedPlace) {
          handleSaveLocationPin(selectedPlace);
          voice.speak(`Saved ${selectedPlace.name} to your bookmarks.`);
        } else if (gps) {
          handleSaveLocationPin({
            id: `gps_${Date.now()}`,
            name: currentAddressLabel || 'Pinned GPS Spot',
            address: `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`,
            location: { lat: gps.lat, lng: gps.lng },
            photosLoaded: true,
          });
          voice.speak('Saved your current location to bookmarks.');
        } else {
          voice.speak('Locate your GPS position or tap the map first before saving a pin.');
        }
        return;
      }
      case 'locate_me': {
        void handleLocateOnce();
        voice.speak(
          currentAddressLabel
            ? `Locating you now near ${currentAddressLabel}.`
            : 'Acquiring your current GPS coordinates now.'
        );
        return;
      }
      case 'heading_altitude': {
        if (!gps) {
          voice.speak('GPS telemetry is not active yet. Tap Locate Me first.');
          return;
        }
        const dir = gps.heading !== null ? compassLabel(gps.heading) : 'unknown direction';
        const alt = gps.altitude !== null ? `${gps.altitude} metres` : 'unavailable';
        voice.speak(`Your heading is ${dir} and altitude is ${alt}.`);
        return;
      }
      case 'where_am_i': {
        if (currentAddressLabel) {
          voice.speak(`You are near ${currentAddressLabel}.`);
        } else if (gps) {
          voice.speak(
            `Your coordinates are latitude ${gps.lat.toFixed(3)}, longitude ${gps.lng.toFixed(3)}.`
          );
        } else {
          voice.speak('GPS position is not yet locked. Fetching your location now.');
          void handleLocateOnce();
        }
        return;
      }
      case 'current_speed': {
        const kmh = gps?.speedMs ? Math.round(gps.speedMs * 3.6) : 0;
        voice.speak(`Your current speed is ${kmh} kilometres per hour.`);
        return;
      }
      case 'shortest_route': {
        handleChangeRoutePriority('shortest');
        if (computedRoutes.length === 0) {
          voice.speak(
            'Route preference set to Shortest Way. Plan a destination to use the shortest road route.',
            { interrupt: true }
          );
          return;
        }
        const idx = pickRouteIndexForPriority(computedRoutes, 'shortest');
        const chosen = computedRoutes[idx];
        voice.speak(
          `Switched to the shortest way: ${chosen.distanceText}, estimated ${chosen.durationText}.`,
          { interrupt: true }
        );
        return;
      }
      case 'fastest_route': {
        handleChangeRoutePriority('fastest');
        if (computedRoutes.length === 0) {
          voice.speak('Route preference set to Fastest Traffic Route.', { interrupt: true });
          return;
        }
        const idx = pickRouteIndexForPriority(computedRoutes, 'fastest');
        const chosen = computedRoutes[idx];
        voice.speak(
          `Switched to the fastest route: ${chosen.durationText}, ${chosen.distanceText}.`,
          { interrupt: true }
        );
        return;
      }
      case 'alternate_route': {
        if (computedRoutes.length <= 1) {
          voice.speak('Only one route is available for this trip right now.');
          return;
        }
        const nextIdx = (selectedRouteIndex + 1) % computedRoutes.length;
        setSelectedRouteIndex(nextIdx);
        setActiveStepIndex(0);
        resetTurnByTurnState();
        const chosen = computedRoutes[nextIdx];
        voice.speak(
          `Switched to route ${nextIdx + 1}: ${chosen.summaryDescription || chosen.distanceText}, estimated ${chosen.durationText}.`,
          { interrupt: true }
        );
        return;
      }
      case 'custom_speed_query': {
        setCustomSpeedKmh(intent.speedKmh);
        const distMeters = remainingDistanceMeters ?? activeRoute?.distanceMeters ?? 0;
        if (!distMeters || !activeRoute) {
          voice.speak(`Speed simulator set to ${intent.speedKmh} kilometres per hour. Plan a route to compare times.`);
          return;
        }
        const remKm = distMeters / 1000;
        const totalKm = activeRoute.distanceMeters / 1000;
        const realisticRemMs = dynamicSnapshot?.trafficRemainingMs ?? activeRoute.durationMillis;
        const metrics = calculateCustomSpeedMetrics({
          totalDistanceKm: totalKm,
          remainingDistanceKm: remKm,
          speedKmh: intent.speedKmh,
          realisticDurationMs: activeRoute.durationMillis,
          realisticRemainingDurationMs: realisticRemMs,
          nowMs: userNowMs,
        });
        const etaStr = formatClockTime(metrics.theoreticalEtaMs, userNowMs);
        const diffMs = metrics.timeSavedOnRemainingMs ?? metrics.timeSavedVsRealisticMs ?? 0;
        const diffMin = Math.round(Math.abs(diffMs) / 60000);
        const saveText =
          diffMs > 60000
            ? `saving about ${diffMin} minutes`
            : diffMs < -60000
              ? `adding about ${diffMin} minutes`
              : 'about the same travel time';
        voice.speak(
          `At ${intent.speedKmh} kilometres per hour, remaining travel takes ${formatDurationMs(metrics.remainingDurationMs)}, arriving around ${etaStr}, ${saveText}.`
        );
        return;
      }
      case 'find_nearest': {
        if (!placesLib) {
          voice.speak('Map places library is still loading. Try again in a moment.');
          return;
        }
        try {
          const { places } = await placesLib.Place.searchNearby({
            fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'photos'],
            locationRestriction: { center: searchCenter, radius: 7000 },
            includedPrimaryTypes: intent.placeTypes,
            rankPreference: 'DISTANCE',
            maxResultCount: 6,
          });
          const mapped: SelectedMapPlace[] = (places || [])
            .filter((p) => Boolean(p.location))
            .map((p) => ({
              id: p.id || `vpoi_${Math.random()}`,
              placeId: p.id || undefined,
              name: p.displayName || intent.label,
              address: p.formattedAddress || '',
              location: { lat: p.location!.lat(), lng: p.location!.lng() },
              rating: p.rating ?? null,
              photos: mapPlacePhotos(p.photos),
              photosLoaded: true,
            }))
            .sort((a, b) => haversineDistanceKm(searchCenter, a.location) - haversineDistanceKm(searchCenter, b.location));
          setNearbyPlaces(mapped);
          if (mapped.length === 0) {
            voice.speak(`No ${intent.label} found within 7 kilometres.`);
            return;
          }
          const top = mapped[0];
          const distKm = haversineDistanceKm(searchCenter, top.location);
          setSelectedPlace(top);
          setActiveInfoPlace(top);
          if (map) {
            map.panTo(top.location);
            map.setZoom(15);
          }
          if (intent.autoRoute) {
            setRouteOriginEp({
              label: currentAddressLabel || gps?.locationLabel || 'My GPS Location',
              location: searchCenter,
              source: 'gps',
            });
            setRouteDestEp({
              label: top.name,
              address: top.address,
              location: top.location,
              placeId: top.placeId,
              source: 'voice',
            });
            resetTurnByTurnState();
            userPausedTrackingRef.current = false;
            setRouteTriggerSeq((s) => s + 1);
            voice.speak(
              `Routing to the nearest ${intent.label}, ${top.name}, ${distKm.toFixed(1)} kilometres away.`
            );
          } else {
            voice.speak(
              `The nearest ${intent.label} is ${top.name}, about ${distKm.toFixed(1)} kilometres away.`
            );
          }
        } catch {
          voice.speak(`Could not look up nearby ${intent.label} right now.`);
        }
        return;
      }
      case 'navigate_from_to':
      case 'navigate_to': {
        const originEp: RouteEndpoint | null =
          intent.type === 'navigate_from_to'
            ? await resolveTextQueryToEndpoint(intent.originQuery, placesLib, searchCenter, 'voice')
            : {
                label: currentAddressLabel || gps?.locationLabel || 'My GPS Location',
                location: searchCenter,
                source: 'gps',
              };
        const destEp = await resolveTextQueryToEndpoint(
          intent.destinationQuery,
          placesLib,
          originEp?.location || searchCenter,
          'voice'
        );
        if (!originEp || !destEp) {
          voice.speak(`Could not resolve locations for that route. Try adding city details.`);
          return;
        }
        setRouteOriginEp(originEp);
        setRouteDestEp(destEp);
        setSelectedRouteIndex(0);
        setActiveStepIndex(0);
        resetTurnByTurnState();
        userPausedTrackingRef.current = false;
        setRouteTriggerSeq((s) => s + 1);
        voice.speak(`Calculating route to ${destEp.label}.`, { interrupt: true });
        return;
      }
      case 'distance_query': {
        if (intent.targetQuery) {
          const ep = await resolveTextQueryToEndpoint(intent.targetQuery, placesLib, searchCenter, 'voice');
          if (ep) {
            const distKm = haversineDistanceKm(searchCenter, ep.location);
            voice.speak(`${ep.label} is roughly ${distKm.toFixed(1)} kilometres straight-line away.`);
            return;
          }
        }
        if (remainingDistanceMeters !== null) {
          voice.speak(`Remaining distance is ${formatDistanceSpoken(remainingDistanceMeters)}.`);
        } else {
          voice.speak('No active destination right now. Say navigate to a place to check distance.');
        }
        return;
      }
      case 'duration_query': {
        if (dynamicSnapshot?.estimatedRemainingMs && dynamicSnapshot.estimatedArrivalMs) {
          voice.speak(
            `Estimated remaining time is ${formatDurationMs(dynamicSnapshot.estimatedRemainingMs)}, arriving around ${formatClockTime(dynamicSnapshot.estimatedArrivalMs, userNowMs)}.`
          );
        } else if (activeRoute) {
          voice.speak(`Route duration is ${activeRoute.durationText}.`);
        } else {
          voice.speak('No active route yet.');
        }
        return;
      }
      case 'unknown': {
        setIsProcessingVoiceCmd(true);
        try {
          const resp = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              stream: false,
              message: `Answer this short GPS navigation assistant question concisely in 1-2 plain spoken sentences (no markdown or bullets): "${intent.rawText}"`,
              problemContext: {
                title: 'SciVerse GPS Navigation Co-Pilot',
                subject: 'Navigation',
                problemStatement: `Location: ${currentAddressLabel || `${searchCenter.lat.toFixed(4)}, ${searchCenter.lng.toFixed(4)}`}; Destination: ${routeDestEp?.label || 'none'}; Speed: ${gps?.speedMs ? Math.round(gps.speedMs * 3.6) : 0} km/h`,
              },
            }),
          });
          if (resp.ok) {
            const data: any = await resp.json();
            if (data?.reply) {
              voice.speak(String(data.reply), { interrupt: true });
              return;
            }
          }
          voice.speak('Say navigate to a destination, what is my next turn, or where am I.');
        } catch {
          voice.speak('Unable to reach assistant right now. Try navigate to a destination or next turn.');
        } finally {
          setIsProcessingVoiceCmd(false);
        }
      }
    }
  };

  const cardBg = isDark
    ? 'bg-[#121B2D] border-[#22304A] text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subCardBg = isDark
    ? 'bg-[#0E1626] border-[#1F2C45]'
    : 'bg-slate-50 border-slate-200';
  const hairlineCls = isDark ? 'border-[#22304A]' : 'border-slate-200';

  const openSectionPanel = useCallback(
    (sectionId: GpsSectionId) => {
      setActiveSection(sectionId);
      if (
        sectionId === 'speed' &&
        typeof navigator !== 'undefined' &&
        'geolocation' in navigator &&
        !isIframeGpsBlocked
      ) {
        userPausedTrackingRef.current = false;
        startLiveTrackingRef.current();
      }
      if (typeof window !== 'undefined' && window.innerWidth < 1024 && sidePanelRef.current) {
        sidePanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [isIframeGpsBlocked]
  );

  const travelModeItems: Array<{
    id: TravelModeChoice;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'DRIVING', label: 'Driving', Icon: Car },
    { id: 'WALKING', label: 'Walking', Icon: Footprints },
    { id: 'TRANSIT', label: 'Transit', Icon: TrainFront },
    { id: 'BICYCLING', label: 'Bicycling', Icon: Bike },
  ];

  const handleModeSwitch = useCallback(
    (m: TravelModeChoice) => {
      setTravelMode(m);
      if (routeOriginEp && routeDestEp && (computedRoutes.length > 0 || Boolean(routeError))) {
        setRouteTriggerSeq((s) => s + 1);
      }
    },
    [computedRoutes.length, routeDestEp, routeError, routeOriginEp]
  );

  return (
    <div
      className={`rounded-2xl border p-3 sm:p-4 space-y-3.5 ${
        isDark ? 'bg-[#0B111E] border-[#1B263B] text-slate-100' : 'bg-[#F4F7FB] border-slate-200 text-slate-900'
      }`}
    >
      {/* Top App Bar + 4-Button Transport Strip */}
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={onBack || (() => setActiveSection('live'))}
              className={`min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isDark ? 'text-slate-100 hover:bg-[#172238]' : 'text-slate-800 hover:bg-slate-200'
              }`}
              aria-label="Go back"
              title="Back to Studio"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-base sm:text-lg font-display font-semibold tracking-tight truncate whitespace-nowrap">
                Live GPS Map &amp; Navigator
              </h1>
              <p className={`text-xs truncate whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Navigate &middot; Explore &middot; Study Nearby
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowGpsSettings((s) => !s)}
            style={
              showGpsSettings
                ? {
                    backgroundColor: accentPrimary,
                    borderColor: accentPrimary,
                    color: accentOnSolid,
                  }
                : undefined
            }
            className={`min-h-[42px] min-w-[42px] rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              showGpsSettings
                ? ''
                : isDark
                  ? 'bg-[#121B2D] border-[#22304A] text-slate-300 hover:border-blue-500/45 hover:text-slate-50'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
            }`}
            aria-label="GPS Settings"
            title="GPS Settings & Display Options"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Transport Mode Selector Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {travelModeItems.map(({ id, label, Icon }) => {
            const active = travelMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleModeSwitch(id)}
                style={
                  active
                    ? {
                        backgroundColor: accentPrimary,
                        borderColor: accentPrimary,
                        color: accentOnSolid,
                      }
                    : undefined
                }
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'shadow-lg'
                    : isDark
                      ? 'bg-[#121B2D] border-[#22304A] text-slate-300 hover:text-slate-50'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Collapsible Cockpit Settings Panel (only unique preferences not already on map) */}
        {showGpsSettings && (
          <div className={`rounded-2xl border p-3.5 space-y-3 ${cardBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Navigation &amp; Display Settings</span>
              <button
                type="button"
                onClick={() => setShowGpsSettings(false)}
                className={`text-xs cursor-pointer ${isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'}`}
              >
                Close
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleLiveTracking}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  isLiveTracking
                    ? isDark
                      ? 'bg-emerald-500/18 border-emerald-500/45 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : isDark
                      ? 'bg-[#0E1626] border-[#22304A] text-slate-300'
                      : 'bg-slate-100 border-slate-300 text-slate-700'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{isLiveTracking ? 'Live Tracking On' : 'Start Live Tracking'}</span>
              </button>

              <button
                type="button"
                onClick={() => setTiltDeg((t) => (t === 0 ? 45 : 0))}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  tiltDeg > 0
                    ? isDark
                      ? 'bg-sky-500/20 border-sky-500/45 text-sky-300'
                      : 'bg-sky-50 border-sky-300 text-sky-700'
                    : subCardBg
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                <span>3D Tilt: {tiltDeg}°</span>
              </button>

              <button
                type="button"
                onClick={() => updateGpsPrefs({ followCamera: !gpsPrefs.followCamera })}
                style={
                  gpsPrefs.followCamera
                    ? {
                        backgroundColor: accentPrimary,
                        borderColor: accentPrimary,
                        color: accentOnSolid,
                      }
                    : undefined
                }
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  gpsPrefs.followCamera ? '' : subCardBg
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Follow Camera</span>
              </button>

              <button
                type="button"
                onClick={() => updateGpsPrefs({ nightHudMode: !gpsPrefs.nightHudMode })}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  gpsPrefs.nightHudMode ? 'bg-sky-500/20 border-sky-500/45 text-sky-300' : subCardBg
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Night HUD</span>
              </button>

              <button
                type="button"
                onClick={() => updateGpsPrefs({ wakeLockEnabled: !gpsPrefs.wakeLockEnabled })}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  gpsPrefs.wakeLockEnabled ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : subCardBg
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{gpsPrefs.wakeLockEnabled ? 'Screen Awake On' : 'Auto Sleep'}</span>
              </button>

              <button
                type="button"
                onClick={openClockAdjust}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-mono tabular-nums inline-flex items-center gap-1.5 cursor-pointer ${
                  showClockAdjust || isCustomClock ? 'bg-sky-500/15 border-sky-500/45 text-sky-300' : subCardBg
                }`}
              >
                <Clock className="w-3.5 h-3.5 text-sky-400" />
                <span>
                  {new Date(userNowMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} My Time
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Local Time Sync Bar (opened by tapping ETA or My Time) */}
        {showClockAdjust && (
          <div className={`rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${cardBg}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                Set your current local time ({deviceTimeZone}):
              </span>
              <input
                type="time"
                value={clockInputHhMm}
                onChange={(e) => setClockInputHhMm(e.target.value)}
                className={`px-2.5 py-1 rounded-lg border font-mono text-xs outline-none focus:ring-2 focus:ring-blue-500/40 ${
                  isDark ? 'bg-[#090F1A] border-[#22304A] text-white' : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
              <button
                type="button"
                onClick={applyCustomUserTime}
                className="px-3 py-1.5 rounded-lg bg-[#1677FF] text-slate-50 font-semibold cursor-pointer hover:brightness-110"
              >
                Apply My Time
              </button>
              {isCustomClock && (
                <button
                  type="button"
                  onClick={resetToDeviceClock}
                  className={`px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                    isDark ? 'border-[#22304A] text-slate-300 hover:text-white' : 'border-slate-300 text-slate-700'
                  }`}
                >
                  Reset to Device Clock
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowClockAdjust(false)}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
              aria-label="Close time adjustment"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {(gpsError || nearbyError || mapPickTarget) && (
          <div className="space-y-2">
            {mapPickTarget && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
                <span>
                  Click anywhere on the map to set your{' '}
                  <strong>
                    {mapPickTarget === 'origin'
                      ? 'Starting Point'
                      : mapPickTarget === 'destination'
                        ? 'Destination'
                        : `Stop ${mapPickTarget.index + 1}`}
                  </strong>.
                </span>
                <button
                  type="button"
                  onClick={() => setMapPickTarget(null)}
                  className="text-amber-300 underline cursor-pointer shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}
            {(gpsError || nearbyError) && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>{gpsError || nearbyError}</span>
                </div>
                {isIframeGpsBlocked && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-semibold text-[11px] inline-flex items-center gap-1 shrink-0 hover:brightness-105"
                  >
                    <span>Open Full Tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {/* High-Contrast Night Driving HUD Strip */}
      {gpsPrefs.nightHudMode && (
        <section
          aria-label="Night Driving Heads-Up Display"
          className="rounded-2xl border border-[#1677FF]/45 bg-[#060A12] text-white px-4 py-3.5 shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-5">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Speed
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`text-3xl sm:text-4xl font-mono font-bold tabular-nums ${
                      gpsPrefs.speedAlertEnabled && (gps?.speedMs ?? 0) * 3.6 > gpsPrefs.speedLimitKmh + 0.5
                        ? 'text-rose-400'
                        : 'text-sky-400'
                    }`}
                  >
                    {gps?.speedMs && gps.speedMs * 3.6 >= 0.5 ? Math.round(gps.speedMs * 3.6) : '0'}
                  </span>
                  <span className="text-xs font-mono text-slate-400">km/h</span>
                </div>
                {gpsPrefs.speedAlertEnabled && (
                  <div className="text-[10px] font-mono text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    <span>Limit {gpsPrefs.speedLimitKmh} km/h</span>
                  </div>
                )}
              </div>

              <div className="h-10 w-px bg-[#1E2B44]" />

              <div className="min-w-0 max-w-md">
                <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
                  {activeRoute && distanceToNextTurnM !== null
                    ? turnWindowArmed
                      ? 'TURN NOW'
                      : distanceToNextTurnM >= 1000
                        ? `IN ${(distanceToNextTurnM / 1000).toFixed(1)} KM`
                        : `IN ${distanceToNextTurnM} M`
                    : 'NIGHT CRUISE HUD'}
                </div>
                <div className="text-sm sm:text-base font-semibold truncate">
                  {activeRoute?.steps[activeStepIndex]?.instruction ||
                    (routeDestEp ? `Heading toward ${routeDestEp.label}` : 'Open road cruise — plan route anytime')}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {dynamicSnapshot?.estimatedArrivalMs && (
                <div className="text-right font-mono tabular-nums">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    {dynamicSnapshot.remainingDistanceKm.toFixed(1)} km left
                  </div>
                  <div className="text-lg font-bold text-sky-400">
                    ETA {formatClockTime(dynamicSnapshot.estimatedArrivalMs, userNowMs)}
                  </div>
                </div>
              )}

              {(routeDestEp || computedRoutes.length > 0) && (
                <button
                  type="button"
                  onClick={handleStopRoutePlanner}
                  className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-500/45 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop Route</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => updateGpsPrefs({ nightHudMode: false })}
                className="px-3 py-2 rounded-xl bg-[#121B2D] border border-[#22304A] text-slate-200 text-xs font-medium cursor-pointer hover:text-white"
              >
                Exit Night HUD
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Main Split Grid: Screenshot Cockpit (Left 7 cols on Desktop) | Active Drawer & Tools (Right 5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 space-y-3.5">
          {/* Interactive Google Map Viewport (clean & unobstructed canvas; expands to full viewport in Full Map mode) */}
          <div
            ref={mapStageRef}
            className={
              isFullScreenMap
                ? `fixed inset-0 z-50 flex flex-col ${isDark ? 'bg-[#0B111E] text-slate-100' : 'bg-white text-slate-900'}`
                : `rounded-2xl border overflow-hidden shadow-xl ${cardBg}`
            }
          >
          <div
            className={
              isFullScreenMap
                ? 'w-full flex-1 min-h-0 relative'
                : 'w-full h-[360px] sm:h-[430px] lg:h-[480px] relative'
            }
          >
            <GoogleMap
              defaultCenter={DEFAULT_FALLBACK_CENTER}
              defaultZoom={14}
              mapId="DEMO_MAP_ID"
              colorScheme={isDark ? ColorScheme.DARK : ColorScheme.LIGHT}
              mapTypeId={mapTypeId}
              gestureHandling="greedy"
              zoomControl={false}
              streetViewControl={false}
              fullscreenControl={false}
              rotateControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              onDragstart={() => {
                if (gpsPrefs.followCamera) {
                  updateGpsPrefs({ followCamera: false });
                }
              }}
              onClick={(ev) => {
                setShowSuggestions(false);
                const clickedLatLng = ev.detail.latLng
                  ? { lat: ev.detail.latLng.lat, lng: ev.detail.latLng.lng }
                  : null;

                // 1. Route Planner "Pick on Map" target active (Origin, Destination, or Intermediate Stop)
                if (mapPickTarget && clickedLatLng) {
                  ev.stop?.();
                  const labelPt = `${clickedLatLng.lat.toFixed(4)}, ${clickedLatLng.lng.toFixed(4)}`;
                  const ep: RouteEndpoint = {
                    label: `Pinned Spot (${labelPt})`,
                    location: clickedLatLng,
                    source: 'map',
                  };
                  const applyTarget = (val: RouteEndpoint) => {
                    if (mapPickTarget === 'origin') {
                      setRouteOriginEp(val);
                    } else if (mapPickTarget === 'destination') {
                      setRouteDestEp(val);
                    } else {
                      setWaypoints((prev) =>
                        prev.map((w, i) => (i === mapPickTarget.index ? val : w))
                      );
                    }
                  };
                  applyTarget(ep);
                  const capturedTarget = mapPickTarget;
                  setMapPickTarget(null);
                  void reverseGeocodePoint(clickedLatLng).then((geo) => {
                    if (geo?.formattedAddress) {
                      const shortName = [geo.street, geo.neighborhood, geo.city].filter(Boolean).join(', ') || geo.formattedAddress;
                      const refined: RouteEndpoint = {
                        label: shortName,
                        address: geo.formattedAddress,
                        location: clickedLatLng,
                        source: 'map',
                      };
                      if (capturedTarget === 'origin') {
                        setRouteOriginEp(refined);
                      } else if (capturedTarget === 'destination') {
                        setRouteDestEp(refined);
                      } else {
                        setWaypoints((prev) =>
                          prev.map((w, i) => (i === capturedTarget.index ? refined : w))
                        );
                      }
                    }
                  });
                  return;
                }

                // 2. Map Tools interactive plotting / altitude query
                if (activeSection === 'tools' && clickedLatLng) {
                  ev.stop?.();
                  if (toolMode === 'altitude') {
                    void queryTerrainElevation(clickedLatLng);
                  } else if (toolMode === 'distance_line' || toolMode === 'distance_road' || toolMode === 'area') {
                    setMeasurePoints((pts) => [...pts, clickedLatLng]);
                    setMeasureRoadResult({ meters: null, durationMs: null, path: [] });
                  }
                  return;
                }

                // 3. Normal POI inspect or drop pin
                if (ev.detail.placeId) {
                  ev.stop();
                  void fetchPlaceDetailsAndSelect(ev.detail.placeId);
                  return;
                }
                if (clickedLatLng) {
                  const dropped: SelectedMapPlace = {
                    id: `pin_${Date.now()}`,
                    name: 'Dropped Location Pin',
                    address: `${clickedLatLng.lat.toFixed(5)}, ${clickedLatLng.lng.toFixed(5)}`,
                    location: clickedLatLng,
                    photos: [],
                    photosLoaded: true,
                  };
                  setSelectedPlace(dropped);
                  setActiveInfoPlace(dropped);
                  void reverseGeocodePoint(clickedLatLng).then((geo) => {
                    if (geo?.formattedAddress) {
                      setSelectedPlace((prev) =>
                        prev && prev.id === dropped.id
                          ? { ...prev, address: geo.formattedAddress }
                          : prev
                      );
                      setActiveInfoPlace((prev) =>
                        prev && prev.id === dropped.id
                          ? { ...prev, address: geo.formattedAddress }
                          : prev
                      );
                    }
                  });
                }
              }}
            >
              <MapEnvironmentLayer
                showTraffic={showTraffic}
                tiltDeg={tiltDeg}
                headingDeg={headingDeg}
                gps={gps}
              />

              {/* Live Moving GPS Marker Styled with Active App Theme Accent */}
              {gps && (
                <AdvancedMarker position={{ lat: gps.lat, lng: gps.lng }} title="Your Live Location">
                  <div
                    className="relative w-10 h-10 rounded-full flex items-center justify-center"
                    style={{
                      backgroundColor: `rgba(${accentPalette.rgb}, 0.24)`,
                      transform: gps.heading !== null ? `rotate(${gps.heading}deg)` : undefined,
                    }}
                  >
                    {gps.heading !== null && (
                      <div
                        className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[8px] absolute -top-1.5"
                        style={{ borderBottomColor: accentPrimary }}
                      />
                    )}
                    <div
                      className="w-5 h-5 rounded-full border-[2.5px] border-white shadow-lg"
                      style={{ backgroundColor: accentPrimary }}
                    />
                  </div>
                </AdvancedMarker>
              )}

              {/* Route Origin Marker (A) */}
              {routeOriginEp && routeOriginEp.source !== 'gps' && (
                <AdvancedMarker position={routeOriginEp.location} title={`Start: ${routeOriginEp.label}`}>
                  <Pin background="#10B981" borderColor="#022C22" glyphColor="#FFFFFF" glyph="A" />
                </AdvancedMarker>
              )}

              {/* Intermediate Waypoint Stop Markers */}
              {validWaypoints.map((wp, idx) => (
                <AdvancedMarker
                  key={`wp_pin_${idx}`}
                  position={wp.location}
                  title={`Stop ${idx + 1}: ${wp.label}`}
                >
                  <Pin
                    background="#F59E0B"
                    borderColor="#451A03"
                    glyphColor="#090D16"
                    glyph={String(idx + 1)}
                  />
                </AdvancedMarker>
              ))}

              {/* Route Destination Marker (B) */}
              {routeDestEp && (
                <AdvancedMarker position={routeDestEp.location} title={`Destination: ${routeDestEp.label}`}>
                  <Pin background="#EF4444" borderColor="#450A0A" glyphColor="#FFFFFF" glyph="B" />
                </AdvancedMarker>
              )}

              {/* Active Step Turn Marker */}
              {activeRoute && activeRoute.steps[activeStepIndex]?.startLocation && (
                <AdvancedMarker
                  position={activeRoute.steps[activeStepIndex].startLocation!}
                  title={activeRoute.steps[activeStepIndex].instruction}
                >
                  <div className="w-4 h-4 rounded-full bg-amber-400 border-2 border-slate-950 shadow-md" />
                </AdvancedMarker>
              )}

              {/* Selected Dropped / Inspected Pin */}
              {selectedPlace && (
                <AdvancedMarker
                  position={selectedPlace.location}
                  title={selectedPlace.name}
                  onClick={() => setActiveInfoPlace(selectedPlace)}
                >
                  <Pin background="#22C55E" borderColor="#052E16" glyphColor="#052E16" />
                </AdvancedMarker>
              )}

              {/* Saved User Pins */}
              {savedPins.map((sp) => (
                <AdvancedMarker
                  key={sp.id}
                  position={sp.location}
                  title={sp.name}
                  onClick={() => {
                    const asPlace: SelectedMapPlace = {
                      id: sp.id,
                      name: sp.name,
                      address: sp.address,
                      location: sp.location,
                      photosLoaded: true,
                    };
                    setSelectedPlace(asPlace);
                    setActiveInfoPlace(asPlace);
                  }}
                >
                  <Pin background="#A855F7" borderColor="#3B0764" glyphColor="#FFFFFF" />
                </AdvancedMarker>
              ))}

              {/* Nearby Category Search Pins */}
              {nearbyPlaces.map((np) => (
                <AdvancedMarker
                  key={np.id}
                  position={np.location}
                  title={np.name}
                  onClick={() => {
                    setSelectedPlace(np);
                    setActiveInfoPlace(np);
                  }}
                >
                  <Pin background="#38BDF8" borderColor="#082F49" glyphColor="#082F49" />
                </AdvancedMarker>
              ))}

              {/* Map Measurement Vertex Markers */}
              {activeSection === 'tools' &&
                measurePoints.map((pt, idx) => (
                  <AdvancedMarker key={`m_${idx}`} position={pt} title={`Point ${idx + 1}`}>
                    <div className="w-4 h-4 rounded-full bg-sky-400 text-slate-950 text-[9px] font-bold flex items-center justify-center border border-white">
                      {idx + 1}
                    </div>
                  </AdvancedMarker>
                ))}

              <MultiRouteOverlayLayer
                origin={routeOriginEp?.location ?? null}
                destination={routeDestEp?.location ?? null}
                waypoints={validWaypoints.map((w) => w.location)}
                travelMode={travelMode}
                avoidTolls={avoidTolls}
                avoidHighways={avoidHighways}
                showTraffic={showTraffic}
                routeTriggerSeq={routeTriggerSeq}
                routes={computedRoutes}
                selectedRouteIndex={selectedRouteIndex}
                onRoutesComputed={(rts) => {
                  rerouteInFlightRef.current = false;
                  setComputedRoutes(rts);
                  setSelectedRouteIndex(pickRouteIndexForPriority(rts, routePriorityRef.current));
                  setActiveStepIndex(0);
                }}
                onSelectRouteIndex={setSelectedRouteIndex}
                onStatus={(loading, err) => {
                  setRouteLoading(loading);
                  if (!loading) rerouteInFlightRef.current = false;
                  setRouteError(err);
                }}
              />

              <TrailsAndMeasurementLayer
                trailPoints={reviewedJourney ? reviewedJourney.path : liveRecordingPath}
                trailColor={reviewedJourney ? '#A855F7' : '#38BDF8'}
                measurePoints={activeSection === 'tools' ? measurePoints : []}
                measureMode={toolMode}
                measureRoadPath={measureRoadResult.path}
              />
            </GoogleMap>

            {/* Top-Left Minimal Full Map Screen Toggle Button */}
            <button
              type="button"
              onClick={toggleFullScreenMap}
              style={
                isFullScreenMap
                  ? {
                      backgroundColor: accentPrimary,
                      borderColor: accentPrimary,
                      color: accentOnSolid,
                    }
                  : undefined
              }
              className={`absolute top-3 left-3 z-20 h-10 px-3 rounded-full border shadow-xl inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                isFullScreenMap
                  ? ''
                  : isDark
                    ? 'bg-[#0C1220]/92 border-[#25344E] text-slate-100 hover:border-sky-400'
                    : 'bg-white/95 border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
              title={isFullScreenMap ? 'Exit Full Map Screen' : 'Expand to Full Map Screen'}
              aria-label={isFullScreenMap ? 'Exit Full Map Screen' : 'Expand to Full Map Screen'}
            >
              {isFullScreenMap ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span>{isFullScreenMap ? 'Exit Full' : 'Full Map'}</span>
            </button>

            {/* Top-Right Circular North / Head-Up Compass Button */}
            <button
              type="button"
              onClick={() => {
                const nextHeadUp = !gpsPrefs.headingUp;
                updateGpsPrefs({ headingUp: nextHeadUp, ...(nextHeadUp ? { followCamera: true } : {}) });
                if (!nextHeadUp) setHeadingDeg(0);
              }}
              style={
                gpsPrefs.headingUp
                  ? {
                      backgroundColor: accentPrimary,
                      borderColor: accentPrimary,
                      color: accentOnSolid,
                    }
                  : undefined
              }
              className={`absolute top-3 right-3 z-20 w-11 h-11 rounded-full border shadow-xl flex flex-col items-center justify-center cursor-pointer transition-colors ${
                gpsPrefs.headingUp
                  ? ''
                  : isDark
                    ? 'bg-[#0C1220]/92 border-[#25344E] text-slate-100 hover:border-sky-400'
                    : 'bg-white/95 border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
              title={gpsPrefs.headingUp ? 'Head-Up active (tap for North-Up)' : 'North-Up (tap for Head-Up camera)'}
              aria-label="Compass orientation toggle"
            >
              <svg viewBox="0 0 16 14" className="w-3.5 h-3" aria-hidden="true">
                <polygon points="8,1 12.5,12 8,9.5 3.5,12" fill="#EF4444" />
              </svg>
              <span className="text-[11px] font-bold leading-none mt-0.5">
                {gpsPrefs.headingUp ? 'HDG' : 'N'}
              </span>
            </button>

            {/* Bottom-Right Floating Zoom (+/-) & Locate Me Target Stack */}
            <div className="absolute bottom-3 right-3 z-20 flex flex-col items-center gap-2.5">
              <div
                className={`w-11 rounded-2xl overflow-hidden border shadow-xl divide-y flex flex-col ${
                  isDark
                    ? 'bg-[#0C1220]/92 border-[#25344E] text-slate-100 divide-[#25344E]'
                    : 'bg-white/95 border-slate-200 text-slate-800 divide-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (map) {
                      const z = map.getZoom() ?? 13;
                      map.setZoom(Math.min(20, z + 1));
                    }
                  }}
                  className="h-11 flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Zoom in"
                  title="Zoom in"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (map) {
                      const z = map.getZoom() ?? 13;
                      map.setZoom(Math.max(2, z - 1));
                    }
                  }}
                  className="h-11 flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Zoom out"
                  title="Zoom out"
                >
                  <Minus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  updateGpsPrefs({ followCamera: true });
                  void handleLocateOnce();
                }}
                style={
                  gpsPrefs.followCamera
                    ? {
                        backgroundColor: accentPrimary,
                        borderColor: accentPrimary,
                        color: accentOnSolid,
                      }
                    : undefined
                }
                className={`w-11 h-11 rounded-full border shadow-xl flex items-center justify-center transition-colors cursor-pointer ${
                  gpsPrefs.followCamera
                    ? ''
                    : isDark
                      ? 'bg-[#0C1220]/92 border-[#25344E] text-slate-100 hover:border-sky-400'
                      : 'bg-white/95 border-slate-200 text-slate-800 hover:border-slate-400'
                }`}
                aria-label="Center map on my live GPS location"
                title="Locate & Follow Me"
              >
                <LocateFixed className="w-5 h-5" />
              </button>
            </div>

            {loadingPlacePhoto && (
              <div className="absolute bottom-3 left-3 z-30 px-3 py-1.5 rounded-lg bg-black/80 text-slate-100 text-xs flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                <span>Loading landmark photos &amp; details...</span>
              </div>
            )}
          </div>

          {/* Connected Under-Map Controls Bar (Map Layer Views + Full Screen Mode, zero map obstruction) */}
          <div
            className={`px-3 py-2 border-t flex flex-wrap items-center justify-between gap-2 ${hairlineCls} ${
              isDark ? 'bg-[#0E1626]' : 'bg-slate-50'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Map layer views">
              {MAP_LAYERS.map((layer) => {
                const active = mapTypeId === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setMapTypeId(layer.id)}
                    style={
                      active
                        ? {
                            backgroundColor: accentPrimary,
                            color: accentOnSolid,
                          }
                        : undefined
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'shadow-sm'
                        : isDark
                          ? 'bg-[#121B2D] border border-[#22304A] text-slate-300 hover:text-slate-100'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {layer.label}
                  </button>
                );
              })}
            </div>

            {isFullScreenMap && dynamicSnapshot && (
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                <span style={{ color: accentText }}>
                  {gps?.speedMs ? Math.round(gps.speedMs * 3.6) : 0} km/h
                </span>
                <span>&middot;</span>
                <span>{dynamicSnapshot.remainingDistanceKm.toFixed(1)} km</span>
                {dynamicSnapshot.estimatedArrivalMs && (
                  <>
                    <span>&middot;</span>
                    <span className="text-emerald-400">
                      ETA {formatClockTime(dynamicSnapshot.estimatedArrivalMs, userNowMs)}
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowTraffic((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  showTraffic
                    ? isDark
                      ? 'bg-emerald-500/18 border-emerald-500/45 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : isDark
                      ? 'bg-[#121B2D] border-[#22304A] text-slate-300 hover:border-slate-500'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                }`}
                title="Toggle live traffic overlay and route congestion colors"
              >
                <span
                  className={`w-2 h-2 rounded-full ${showTraffic ? 'bg-emerald-400' : 'bg-slate-400'}`}
                />
                <span>{showTraffic ? 'Traffic On' : 'Traffic'}</span>
              </button>

              <button
                type="button"
                onClick={toggleFullScreenMap}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  isDark
                    ? 'bg-[#121B2D] border-[#22304A] text-slate-200 hover:border-sky-400'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
                }`}
              >
                {isFullScreenMap ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span>{isFullScreenMap ? 'Exit Full Map' : 'Full Map'}</span>
              </button>
            </div>
          </div>
          </div>

          {/* Selected / Dropped Pin Action Card (placed cleanly UNDER the map instead of blocking the map) */}
          {activeInfoPlace && (
            <section
              aria-label="Selected Map Pin Details"
              className={`rounded-2xl border p-3.5 shadow-lg space-y-2.5 ${cardBg}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {activeInfoPlace.photos && activeInfoPlace.photos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void openPlaceMedia(activeInfoPlace, 'photos')}
                      className="w-16 h-16 rounded-xl overflow-hidden relative shrink-0 cursor-pointer group"
                    >
                      <img
                        src={activeInfoPlace.photos[0].thumbUrl}
                        alt={activeInfoPlace.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-slate-100 text-[9px]">
                        {activeInfoPlace.photos.length}
                      </span>
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold truncate">{activeInfoPlace.name}</div>
                    {activeInfoPlace.address && (
                      <div className={`text-xs truncate mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {activeInfoPlace.address}
                      </div>
                    )}
                    <div className={`text-[11px] font-mono tabular-nums mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                      {activeInfoPlace.location.lat.toFixed(5)}, {activeInfoPlace.location.lng.toFixed(5)}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveInfoPlace(null)}
                  className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-slate-400 hover:text-slate-100' : 'text-slate-500 hover:text-slate-800'}`}
                  aria-label="Close pin details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void openPlaceMedia(
                      activeInfoPlace,
                      activeInfoPlace.photos && activeInfoPlace.photos.length > 0 ? 'photos' : 'streetview'
                    )
                  }
                  className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    isDark
                      ? 'bg-[#0E1626] border-[#22304A] text-emerald-300 hover:border-emerald-400'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{activeInfoPlace.photos?.length ? 'Photos' : 'Street View'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRouteDestEp({
                      label: activeInfoPlace.name,
                      address: activeInfoPlace.address,
                      location: activeInfoPlace.location,
                      placeId: activeInfoPlace.placeId,
                      source: 'pin',
                    });
                    if (!routeOriginEp) {
                      setRouteOriginEp({
                        label: currentAddressLabel || 'My GPS Location',
                        location: searchCenter,
                        source: 'gps',
                      });
                    }
                    setSelectedRouteIndex(0);
                    setActiveStepIndex(0);
                    resetTurnByTurnState();
                    userPausedTrackingRef.current = false;
                    setActiveSection('route');
                    setRouteTriggerSeq((s) => s + 1);
                    setActiveInfoPlace(null);
                  }}
                  style={{
                    backgroundColor: accentPrimary,
                    color: accentOnSolid,
                  }}
                  className="py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Navigate Here</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveLocationPin(activeInfoPlace)}
                  className={`py-2 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${subCardBg}`}
                >
                  Save Pin
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareLocation(activeInfoPlace)}
                  className={`py-2 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${subCardBg}`}
                >
                  {copiedPinId === activeInfoPlace.id ? 'Copied!' : 'Share'}
                </button>
              </div>
            </section>
          )}

          {/* Destination Arrival Banner (moved cleanly UNDER the map so map never gets blocked) */}
          {hasArrived && routeDestEp && (
            <section
              aria-label="Destination Reached"
              className={`rounded-2xl border border-emerald-500/70 px-4 py-3 shadow-lg space-y-2.5 ${cardBg}`}
            >
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-500 font-bold">
                  Destination Reached
                </div>
                <div className="text-sm font-bold leading-snug mt-0.5">
                  You have arrived at your destination: {routeDestEp.label}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveAndEndJourney}
                  className="px-3 py-1.5 rounded-lg bg-[#22C55E] text-[#051109] text-xs font-bold hover:brightness-105 cursor-pointer"
                >
                  Save &amp; End Journey
                </button>
                <button
                  type="button"
                  onClick={handleEndNavigation}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${subCardBg}`}
                >
                  End Navigation
                </button>
              </div>
            </section>
          )}

          {/* Active Turn-by-Turn Guidance Card (moved cleanly UNDER the map so directions stay legible without blocking the map) */}
          {!hasArrived && activeRoute && activeRoute.steps[activeStepIndex] && (
            <section
              aria-label="Active Turn Guidance"
              className={`rounded-2xl border overflow-hidden shadow-lg flex items-stretch ${cardBg}`}
            >
              <div
                className={`px-3.5 py-2.5 border-r flex flex-col justify-center shrink-0 min-w-[82px] ${
                  isDark ? 'bg-emerald-500/12 border-[#22304A]' : 'bg-emerald-50 border-slate-200'
                }`}
              >
                <div className="text-base font-mono font-bold tabular-nums text-emerald-500 leading-tight">
                  {distanceToNextTurnM !== null
                    ? turnWindowArmed
                      ? 'TURN'
                      : distanceToNextTurnM >= 1000
                        ? `${(distanceToNextTurnM / 1000).toFixed(1)} km`
                        : `${distanceToNextTurnM} m`
                    : activeRoute.steps[activeStepIndex].distanceText}
                </div>
                <div className={`text-[10px] font-mono uppercase tracking-wider mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Step {activeStepIndex + 1}/{activeRoute.steps.length}
                </div>
              </div>

              <div className="px-3.5 py-2.5 min-w-0 flex-1 flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-sm font-semibold leading-snug">
                    {activeRoute.steps[activeStepIndex].instruction}
                  </div>
                  <div className={`text-[11px] font-mono tabular-nums flex flex-wrap items-center gap-x-2 mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {remainingDistanceMeters !== null && (
                      <span style={{ color: accentText }}>
                        {(remainingDistanceMeters / 1000).toFixed(1)} km left
                      </span>
                    )}
                    {dynamicSnapshot?.estimatedRemainingMs !== null &&
                      dynamicSnapshot?.estimatedRemainingMs !== undefined &&
                      dynamicSnapshot?.estimatedArrivalMs !== null && (
                        <span className="text-emerald-500">
                          &middot; {formatDurationMs(dynamicSnapshot.estimatedRemainingMs)} &middot; ETA{' '}
                          {formatClockTime(dynamicSnapshot.estimatedArrivalMs, userNowMs)}
                        </span>
                      )}
                    {activeRoute.steps[activeStepIndex + 1] && (
                      <span className="truncate max-w-[240px] hidden sm:inline">
                        &middot; Then {activeRoute.steps[activeStepIndex + 1].instruction}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {activeStepIndex > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const prevIdx = activeStepIndex - 1;
                        const st = activeRoute.steps[prevIdx];
                        setActiveStepIndex(prevIdx);
                        turnWindowArmedRef.current = false;
                        setTurnWindowArmed(false);
                        if (st.startLocation && map) map.panTo(st.startLocation);
                      }}
                      className={`p-1.5 rounded-lg border cursor-pointer ${subCardBg}`}
                      title="Previous step"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {activeStepIndex + 1 < activeRoute.steps.length && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx = activeStepIndex + 1;
                        const st = activeRoute.steps[nextIdx];
                        setActiveStepIndex(nextIdx);
                        turnWindowArmedRef.current = false;
                        setTurnWindowArmed(false);
                        if (st.startLocation && map) map.panTo(st.startLocation);
                      }}
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        isDark
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      }`}
                      title="Next step"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Primary Speedometer + Your Location + Speed-Adjusted ETA / Distance / Plan Route Card */}
          <LiveNavigationDashboard
            isDark={isDark}
            cardBg={cardBg}
            subCardBg={subCardBg}
            gps={gps}
            isLiveTracking={isLiveTracking}
            currentTimeMs={userNowMs}
            isCustomClock={isCustomClock}
            timezoneLabel={deviceTimeZone}
            currentAddressLabel={currentAddressLabel}
            destinationLabel={routeDestEp?.label ?? null}
            destinationAddress={routeDestEp?.address}
            travelMode={travelMode}
            snapshot={dynamicSnapshot}
            speedLimitKmh={gpsPrefs.speedLimitKmh}
            speedAlertEnabled={gpsPrefs.speedAlertEnabled}
            weatherSummary={weatherSummary}
            nightHudMode={gpsPrefs.nightHudMode}
            showTraffic={showTraffic}
            activeRouteTrafficDelayMin={
              activeRoute ? Math.round(activeRoute.trafficDelayMillis / 60000) : 0
            }
            activeRouteHasTrafficData={Boolean(activeRoute && activeRoute.hasTrafficData !== false)}
            routePriority={routePriority}
            isShortestRouteActive={isShortestRouteActive}
            shorterDiffKm={shorterDiffKm}
            onToggleTraffic={() => setShowTraffic((v) => !v)}
            onUseShortestWay={
              shorterDiffKm ? () => handleChangeRoutePriority('shortest') : undefined
            }
            onToggleNightHud={() => updateGpsPrefs({ nightHudMode: !gpsPrefs.nightHudMode })}
            onStopRoutePlanner={handleStopRoutePlanner}
            onChangeTravelMode={handleModeSwitch}
            onToggleLiveTracking={toggleLiveTracking}
            onOpenClockAdjust={openClockAdjust}
            onOpenRoutePlanner={() => openSectionPanel('route')}
            onOpenSpeedometer={() => openSectionPanel('speed')}
          />

          {/* Under-Map Voice Assistant Card (strictly BELOW the map viewport, automatically ON by default) */}
          <div
            className={`rounded-2xl border px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 shadow-lg ${cardBg}`}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <button
                type="button"
                disabled={voice.isTranscribing}
                onClick={() => {
                  if (!voiceEnabled) {
                    handleSetVoiceEnabled(true);
                  }
                  voice.toggleListening();
                }}
                style={
                  !voice.isListening && voiceEnabled
                    ? {
                        backgroundColor: accentPrimary,
                        color: accentOnSolid,
                      }
                    : undefined
                }
                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer ${
                  voice.isListening
                    ? 'bg-rose-500 text-slate-50 shadow-lg shadow-rose-500/35'
                    : voiceEnabled
                      ? 'shadow-lg hover:brightness-110'
                      : isDark
                        ? 'bg-[#1A253B] text-slate-400 border border-[#2A3956]'
                        : 'bg-slate-200 text-slate-500'
                }`}
                aria-label={voice.isListening ? 'Stop voice listening' : 'Speak a voice navigation command'}
                title={voice.isListening ? 'Stop Listening' : 'Tap to Speak Command'}
              >
                {voice.isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold tracking-tight">Voice Assistant</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={voiceEnabled}
                    onClick={() => handleSetVoiceEnabled(!voiceEnabled)}
                    style={{ color: voiceEnabled ? accentText : undefined }}
                    className={`inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:underline ${
                      voiceEnabled ? '' : isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                    title="Turn Voice Assistant On or Off"
                  >
                    {voiceEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                    <span>
                      {voiceEnabled
                        ? voice.isSpeaking
                          ? 'Speaking · On'
                          : voice.isListening
                            ? 'Listening'
                            : 'Automatic On'
                        : 'Off (Tap for On)'}
                    </span>
                  </button>
                  {voiceEnabled && activeRoute && distanceToNextTurnM !== null && (
                    <span className="text-[11px] font-mono tabular-nums text-emerald-400">
                      &middot;{' '}
                      {turnWindowArmed
                        ? 'Turn now'
                        : distanceToNextTurnM >= 1000
                          ? `${(distanceToNextTurnM / 1000).toFixed(1)} km`
                          : `${distanceToNextTurnM} m`}
                    </span>
                  )}
                </div>

                <div className={`text-xs truncate mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {!voiceEnabled
                    ? 'Voice guidance off — tap Automatic On or Mic anytime'
                    : voice.interimTranscript
                      ? `"${voice.interimTranscript}"`
                      : voice.lastInstruction
                        ? voice.lastInstruction
                        : activeRoute?.steps[activeStepIndex]?.instruction
                          ? `Next: ${activeRoute.steps[activeStepIndex].instruction}`
                          : 'Say "Navigate to Lagos" or "Find nearby places"'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeRoute && voiceEnabled && (
                <button
                  type="button"
                  onClick={handleSpeakNextTurn}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                    isDark
                      ? 'bg-[#0E1626] border-[#22304A] text-slate-200 hover:border-sky-400'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                  title="Repeat next turn instruction"
                >
                  <RotateCcw className="w-3.5 h-3.5" style={{ color: accentPrimary }} />
                  <span className="hidden sm:inline">Repeat</span>
                </button>
              )}

              {/* Voice Waveform Indicator (clickable to open Voice Settings) */}
              <button
                type="button"
                onClick={() => openSectionPanel('voice')}
                className="min-h-[40px] px-2 flex items-center justify-center gap-1 cursor-pointer group"
                title="Open Voice Co-Pilot settings and transcript"
                aria-label="Open Voice Settings"
              >
                {[12, 20, 28, 18, 11].map((barH, idx) => (
                  <span
                    key={idx}
                    className={`w-[3.5px] rounded-full transition-colors ${
                      voiceEnabled
                        ? ''
                        : isDark
                          ? 'bg-slate-600'
                          : 'bg-slate-300'
                    }`}
                    style={{
                      height: `${barH}px`,
                      ...(voiceEnabled ? { backgroundColor: accentPrimary } : {}),
                    }}
                  />
                ))}
              </button>
            </div>
          </div>

          {/* Bottom 4-Tile Quick Actions Bar (Nearby Fuel · Live Traffic · Share Location · More Tools) */}
          <div className="grid grid-cols-4 gap-2.5">
            <button
              type="button"
              disabled={isSearchingNearby}
              onClick={() => {
                void handleSearchNearby('gas_station', ['gas_station']);
                openSectionPanel('live');
              }}
              style={
                activeCategory === 'gas_station'
                  ? {
                      backgroundColor: accentPrimary,
                      borderColor: accentPrimary,
                      color: accentOnSolid,
                    }
                  : undefined
              }
              className={`min-h-[68px] p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                activeCategory === 'gas_station'
                  ? 'font-semibold'
                  : isDark
                    ? 'bg-[#121B2D] border-[#22304A] text-slate-200 hover:border-slate-500'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
            >
              {isSearchingNearby && activeCategory === 'gas_station' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Fuel className="w-5 h-5" />
              )}
              <span className="text-center leading-tight">Nearby Fuel</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTraffic((v) => !v)}
              style={
                showTraffic
                  ? {
                      backgroundColor: accentPrimary,
                      borderColor: accentPrimary,
                      color: accentOnSolid,
                    }
                  : undefined
              }
              className={`min-h-[68px] p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                showTraffic
                  ? 'font-semibold'
                  : isDark
                    ? 'bg-[#121B2D] border-[#22304A] text-slate-200 hover:border-slate-500'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                <rect x="7" y="2" width="10" height="20" rx="3" fill={showTraffic ? '#0B111E' : '#334155'} />
                <circle cx="12" cy="6.5" r="2" fill="#EF4444" />
                <circle cx="12" cy="12" r="2" fill="#FACC15" />
                <circle cx="12" cy="17.5" r="2" fill="#22C55E" />
              </svg>
              <span className="text-center leading-tight">
                {showTraffic ? 'Traffic On' : 'Live Traffic'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                void handleShareLocation({
                  id: 'current_gps',
                  name: currentAddressLabel || 'My GPS Location',
                  location: gps ? { lat: gps.lat, lng: gps.lng } : searchCenter,
                })
              }
              className={`min-h-[68px] p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                copiedPinId === 'current_gps'
                  ? isDark
                    ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300 font-semibold'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-700 font-semibold'
                  : isDark
                    ? 'bg-[#121B2D] border-[#22304A] text-slate-200 hover:border-slate-500'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
            >
              {copiedPinId === 'current_gps' ? (
                <Check className="w-5 h-5 text-emerald-400" />
              ) : (
                <Share2 className="w-5 h-5" />
              )}
              <span className="text-center leading-tight">
                {copiedPinId === 'current_gps' ? 'Link Copied' : 'Share Location'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openSectionPanel(activeSection === 'tools' ? 'route' : 'tools')}
              style={
                activeSection === 'tools'
                  ? {
                      backgroundColor: accentPrimary,
                      borderColor: accentPrimary,
                      color: accentOnSolid,
                    }
                  : undefined
              }
              className={`min-h-[68px] p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                activeSection === 'tools'
                  ? 'font-semibold'
                  : isDark
                    ? 'bg-[#121B2D] border-[#22304A] text-slate-200 hover:border-slate-500'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
            >
              <LayoutGrid className="w-5 h-5" />
              <span className="text-center leading-tight">More Tools</span>
            </button>
          </div>
        </div>

        {/* Right Side Control Panels (5 cols on Desktop, smoothly scrollable on Mobile) */}
        <div ref={sidePanelRef} className="lg:col-span-5 space-y-3.5">
          {/* Clean Section Switcher Tabs */}
          <nav
            aria-label="GPS Workspace Sections"
            className={`rounded-2xl border p-1.5 flex items-center gap-1 overflow-x-auto scrollbar-none ${cardBg}`}
          >
            {GPS_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(sec.id);
                    if (
                      sec.id === 'speed' &&
                      typeof navigator !== 'undefined' &&
                      'geolocation' in navigator &&
                      !isIframeGpsBlocked
                    ) {
                      userPausedTrackingRef.current = false;
                      startLiveTrackingRef.current();
                    }
                  }}
                  style={
                    active
                      ? {
                          backgroundColor: accentPrimary,
                          color: accentOnSolid,
                        }
                      : undefined
                  }
                  className={`px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'font-semibold'
                      : isDark
                        ? 'text-slate-400 hover:text-slate-100 hover:bg-[#19263E]'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{sec.label}</span>
                </button>
              );
            })}
          </nav>

          {activeSection === 'live' && (
            <>
              {/* Address Search Location -> To & Quick Nearby Discovery */}
              <div className={`rounded-xl border p-4 space-y-3 ${cardBg}`}>
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Search className="w-4 h-4 text-emerald-400" />
                  <span>Search Location &amp; Quick Route</span>
                </h2>

                <form onSubmit={(e) => void handleQuickSearchSubmit(e)} className="space-y-2">
                  {/* Search Location (From) */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchText}
                      onFocus={() => setShowSuggestions(true)}
                      onChange={(e) => {
                        setSearchText(e.target.value);
                        setQuickFromEp(null);
                        setShowSuggestions(true);
                      }}
                      placeholder="Search location (or Starting point)..."
                      className={`w-full pl-9 pr-14 py-2 rounded-lg border text-xs outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                        isDark
                          ? 'bg-[#06090F] border-[#1D2534] text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      {gps && (
                        <button
                          type="button"
                          onClick={() => {
                            const label = currentAddressLabel || gps.locationLabel || 'My GPS Location';
                            setSearchText(label);
                            setQuickFromEp({
                              label,
                              location: { lat: gps.lat, lng: gps.lng },
                              source: 'gps',
                            });
                            setShowSuggestions(false);
                          }}
                          className="p-1 rounded-md text-sky-400 hover:bg-sky-500/15 cursor-pointer"
                          title="Fill with my current GPS location"
                        >
                          <LocateFixed className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {searchText && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchText('');
                            setQuickFromEp(null);
                            resetSession();
                          }}
                          className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                          aria-label="Clear search location"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {showSuggestions && (suggestions.length > 0 || isSuggestLoading || suggestError) && (
                      <div
                        className={`absolute left-0 right-0 mt-1 rounded-lg border shadow-2xl z-30 max-h-56 overflow-y-auto ${
                          isDark ? 'bg-[#0E1420] border-[#1D2534]' : 'bg-white border-slate-200'
                        }`}
                      >
                        {isSuggestLoading && (
                          <div className="px-3 py-2 text-xs text-zinc-400 flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Finding places...</span>
                          </div>
                        )}
                        {suggestError && <div className="px-3 py-2 text-xs text-rose-400">{suggestError}</div>}
                        {suggestions.map((s, idx) => {
                          const pred = s.placePrediction;
                          if (!pred) return null;
                          return (
                            <button
                              key={pred.placeId || idx}
                              type="button"
                              onClick={() => void handleSelectSearchSuggestion(s)}
                              className={`w-full text-left px-3 py-2 text-xs border-b last:border-0 flex items-start gap-2 cursor-pointer ${
                                isDark ? 'border-[#1D2534] hover:bg-[#172033]' : 'border-slate-100 hover:bg-slate-50'
                              }`}
                            >
                              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              <span>{pred.text.text}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Then To (Destination) + Search Button */}
                  <div className="flex items-stretch gap-2">
                    <div className="relative flex-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                        To
                      </span>
                      <input
                        type="text"
                        value={searchToText}
                        onFocus={() => setShowToSuggestions(true)}
                        onChange={(e) => {
                          setSearchToText(e.target.value);
                          setQuickToEp(null);
                          setShowToSuggestions(true);
                        }}
                        placeholder="Then destination (optional)..."
                        className={`w-full pl-9 pr-8 py-2 rounded-lg border text-xs outline-none focus:ring-2 focus:ring-sky-500/40 ${
                          isDark
                            ? 'bg-[#06090F] border-[#1D2534] text-white'
                            : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                      {searchToText && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchToText('');
                            setQuickToEp(null);
                            resetToSession();
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                          aria-label="Clear destination"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {showToSuggestions && (toSuggestions.length > 0 || isToSuggestLoading || toSuggestError) && (
                        <div
                          className={`absolute left-0 right-0 mt-1 rounded-lg border shadow-2xl z-30 max-h-56 overflow-y-auto ${
                            isDark ? 'bg-[#0E1420] border-[#1D2534]' : 'bg-white border-slate-200'
                          }`}
                        >
                          {isToSuggestLoading && (
                            <div className="px-3 py-2 text-xs text-zinc-400 flex items-center gap-2">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Finding destinations...</span>
                            </div>
                          )}
                          {toSuggestError && <div className="px-3 py-2 text-xs text-rose-400">{toSuggestError}</div>}
                          {toSuggestions.map((s, idx) => {
                            const pred = s.placePrediction;
                            if (!pred) return null;
                            return (
                              <button
                                key={pred.placeId || idx}
                                type="button"
                                onClick={() => void handleSelectToSuggestion(s)}
                                className={`w-full text-left px-3 py-2 text-xs border-b last:border-0 flex items-start gap-2 cursor-pointer ${
                                  isDark ? 'border-[#1D2534] hover:bg-[#172033]' : 'border-slate-100 hover:bg-slate-50'
                                }`}
                              >
                                <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                                <span>{pred.text.text}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={isQuickSearching || (!searchText.trim() && !searchToText.trim())}
                      className="px-3.5 py-2 rounded-lg bg-[#22C55E] text-[#041208] text-xs font-semibold flex items-center gap-1.5 hover:brightness-105 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isQuickSearching ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      <span>{searchToText.trim() ? 'Route' : 'Search'}</span>
                    </button>
                  </div>
                </form>

                <div className="flex flex-wrap gap-1.5">
                  {NEARBY_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      disabled={isSearchingNearby}
                      onClick={() => void handleSearchNearby(cat.id, cat.types)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                        activeCategory === cat.id
                          ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                          : isDark
                            ? 'bg-[#0E1420] border-[#1D2534] text-zinc-300 hover:border-sky-500/40'
                            : 'bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                  {nearbyPlaces.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setNearbyPlaces([]);
                        setActiveCategory(null);
                      }}
                      className="px-2 py-1 text-[11px] text-zinc-400 hover:text-rose-400 cursor-pointer"
                    >
                      Clear pins
                    </button>
                  )}
                </div>
              </div>

              {/* Saved & Dropped Locations List */}
              <div className={`rounded-xl border p-4 space-y-3 ${cardBg}`}>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-purple-400" />
                    <span>Saved Locations ({savedPins.length})</span>
                  </h2>
                  {selectedPlace && (
                    <button
                      type="button"
                      onClick={() => handleSaveLocationPin(selectedPlace)}
                      className="text-[11px] font-medium text-emerald-400 hover:underline cursor-pointer"
                    >
                      + Save Selected Pin
                    </button>
                  )}
                </div>

                {savedPins.length === 0 ? (
                  <div className={`rounded-lg border p-3 text-xs ${subCardBg}`}>
                    Drop any pin on the map or click a place and choose <strong>Save Pin</strong> to store it here and share links.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {savedPins.map((pin) => (
                      <div
                        key={pin.id}
                        className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 ${subCardBg}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (map) {
                              map.panTo(pin.location);
                              map.setZoom(16);
                            }
                            setSelectedPlace({
                              id: pin.id,
                              name: pin.name,
                              address: pin.address,
                              location: pin.location,
                              photosLoaded: true,
                            });
                          }}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="text-xs font-semibold truncate">{pin.name}</div>
                          <div className={`text-[10px] font-mono tabular-nums truncate ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                            {pin.location.lat.toFixed(5)}, {pin.location.lng.toFixed(5)}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setRouteDestEp({
                                label: pin.name,
                                address: pin.address,
                                location: pin.location,
                                source: 'pin',
                              });
                              resetTurnByTurnState();
                              userPausedTrackingRef.current = false;
                              setActiveSection('route');
                              setRouteTriggerSeq((s) => s + 1);
                            }}
                            className="p-1.5 rounded-md bg-sky-500/15 text-sky-300 hover:bg-sky-500/30 cursor-pointer"
                            title="Navigate to pin"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleShareLocation(pin)}
                            className="p-1.5 rounded-lg bg-zinc-700/30 text-zinc-300 hover:text-white cursor-pointer"
                            title="Share / copy coordinates"
                          >
                            {copiedPinId === pin.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Share2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSavedPins(removeSavedPin(pin.id))}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 cursor-pointer"
                            title="Delete saved pin"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeSection === 'route' && (
            <RouteAndSpeedPanel
              isDark={isDark}
              cardBg={cardBg}
              subCardBg={subCardBg}
              searchCenter={searchCenter}
              hasGps={Boolean(gps)}
              origin={routeOriginEp}
              destination={routeDestEp}
              waypoints={waypoints}
              mapPickTarget={mapPickTarget}
              onSetOrigin={(ep) => setRouteOriginEp(ep)}
              onSetDestination={(ep) => setRouteDestEp(ep)}
              onAddWaypointSlot={() =>
                setWaypoints((prev) => (prev.length < 4 ? [...prev, null] : prev))
              }
              onUpdateWaypoint={(index, ep) =>
                setWaypoints((prev) => prev.map((w, i) => (i === index ? ep : w)))
              }
              onRemoveWaypoint={(index) => {
                setWaypoints((prev) => prev.filter((_, i) => i !== index));
                setMapPickTarget((cur) =>
                  typeof cur === 'object' && cur !== null && cur.index === index ? null : cur
                );
              }}
              onMoveWaypoint={(index, direction) =>
                setWaypoints((prev) => {
                  const targetIdx = index + direction;
                  if (targetIdx < 0 || targetIdx >= prev.length) return prev;
                  const copy = [...prev];
                  const tmp = copy[index];
                  copy[index] = copy[targetIdx];
                  copy[targetIdx] = tmp;
                  return copy;
                })
              }
              onUseGpsAsOrigin={() => {
                if (!gps) return;
                setRouteOriginEp({
                  label: currentAddressLabel || gps.locationLabel || 'My GPS Location',
                  location: { lat: gps.lat, lng: gps.lng },
                  source: 'gps',
                });
              }}
              onSwapEndpoints={() => {
                const prevO = routeOriginEp;
                const prevD = routeDestEp;
                setRouteOriginEp(prevD);
                setRouteDestEp(prevO);
              }}
              onToggleMapPickTarget={(target) =>
                setMapPickTarget((cur) => {
                  if (
                    typeof cur === 'object' &&
                    cur !== null &&
                    typeof target === 'object' &&
                    target !== null
                  ) {
                    return cur.index === target.index ? null : target;
                  }
                  return cur === target ? null : target;
                })
              }
              shortcuts={shortcuts}
              onNavigateShortcut={handleNavigateShortcut}
              onAssignShortcut={handleAssignShortcut}
              onRemoveShortcut={handleRemoveShortcut}
              travelMode={travelMode}
              onChangeTravelMode={(m) => {
                setTravelMode(m);
                if (routeOriginEp && routeDestEp && (computedRoutes.length > 0 || Boolean(routeError))) {
                  setRouteTriggerSeq((s) => s + 1);
                }
              }}
              routePriority={routePriority}
              onChangeRoutePriority={handleChangeRoutePriority}
              showTraffic={showTraffic}
              onToggleTraffic={() => setShowTraffic((v) => !v)}
              avoidTolls={avoidTolls}
              avoidHighways={avoidHighways}
              onToggleAvoidTolls={() => setAvoidTolls((v) => !v)}
              onToggleAvoidHighways={() => setAvoidHighways((v) => !v)}
              onComputeRoutes={() => {
                resetTurnByTurnState();
                userPausedTrackingRef.current = false;
                setRouteTriggerSeq((s) => s + 1);
                if (!isLiveTracking && 'geolocation' in navigator && !isIframeGpsBlocked) {
                  startLiveTrackingRef.current();
                }
              }}
              onClearRoute={handleStopRoutePlanner}
              routeLoading={routeLoading}
              routeError={routeError}
              routes={computedRoutes}
              selectedRouteIndex={selectedRouteIndex}
              onSelectRouteIndex={(idx) => {
                setSelectedRouteIndex(idx);
                setActiveStepIndex(0);
                resetTurnByTurnState();
              }}
              activeStepIndex={activeStepIndex}
              onSelectStep={(step) => {
                setActiveStepIndex(step.index);
                turnWindowArmedRef.current = false;
                setTurnWindowArmed(false);
                if (step.startLocation && map) {
                  map.panTo(step.startLocation);
                  map.setZoom(16);
                }
              }}
              remainingDistanceMeters={remainingDistanceMeters}
              dynamicSnapshot={dynamicSnapshot}
              currentTimeMs={userNowMs}
              customSpeedKmh={customSpeedKmh}
              onChangeCustomSpeedKmh={setCustomSpeedKmh}
              onSaveRouteToHistory={handleSavePlannedRouteToHistory}
            />
          )}

          {activeSection === 'voice' && (
            <GpsVoiceAssistantPanel
              isDark={isDark}
              cardBg={cardBg}
              subCardBg={subCardBg}
              isListening={voice.isListening}
              isTranscribing={voice.isTranscribing}
              isSpeaking={voice.isSpeaking}
              isThinkingReply={isProcessingVoiceCmd}
              interimTranscript={voice.interimTranscript}
              voiceError={voice.voiceError}
              handsFreeLoop={voice.handsFreeLoop}
              isMuted={voice.isMuted}
              volume={voice.volume}
              speechRate={voice.speechRate}
              autoTurnByTurn={voice.autoTurnByTurn}
              autoStartGuidance={voice.autoStartGuidance}
              autoJourneyAnnouncements={autoJourneyAnnouncements}
              announcementDistances={announcementDistances}
              voiceLanguage={voice.voiceLanguage}
              voiceLanguages={voice.voiceLanguages}
              personaId={voice.personaId}
              personas={voice.personas}
              logs={voice.logs}
              hasActiveRoute={Boolean(activeRoute)}
              activeDestinationLabel={routeDestEp?.label}
              currentStepSummary={activeRoute?.steps[activeStepIndex]?.instruction}
              distanceToNextTurnMeters={distanceToNextTurnM}
              turnWindowArmed={turnWindowArmed}
              lastInstruction={voice.lastInstruction}
              onToggleListening={voice.toggleListening}
              onToggleHandsFree={voice.toggleHandsFreeLoop}
              onToggleMute={() => handleSetVoiceEnabled(!voiceEnabled)}
              onChangeVolume={voice.setVolume}
              onChangeSpeechRate={voice.setSpeechRate}
              onToggleAutoTurnByTurn={() => voice.setAutoTurnByTurn((v) => !v)}
              onToggleAutoStartGuidance={() => voice.setAutoStartGuidance((v) => !v)}
              onToggleAutoJourneyAnnouncements={() => setAutoJourneyAnnouncements((v) => !v)}
              onToggleDistanceThreshold={handleToggleDistanceThreshold}
              onChangeVoiceLanguage={voice.setVoiceLanguage}
              onChangePersona={voice.setPersonaId}
              onSubmitCommand={(txt) => void handleVoiceCommandRef.current(txt)}
              onStopSpeaking={voice.stopSpeaking}
              onStartVoiceGuidance={handleStartVoiceGuidance}
              onRepeatLastInstruction={() =>
                voice.repeatLastInstruction(activeRoute?.steps[activeStepIndex]?.instruction)
              }
              onReadWalkthrough={handleReadWalkthrough}
              onSpeakNextTurn={handleSpeakNextTurn}
              onTestVoice={handleTestVoice}
            />
          )}

          {activeSection === 'speed' && (
            <GpsSpeedometerPanel
              isDark={isDark}
              cardBg={cardBg}
              subCardBg={subCardBg}
              gps={gps}
              isLiveTracking={isLiveTracking}
              batterySaverMode={batterySaverMode}
              maxSpeedMs={maxSpeedMs}
              avgSpeedKmh={avgTripSpeedKmh}
              rollingAvgSpeedKmh={rollingSpeedStats.rollingAvgKmh || lastValidAvgSpeedRef.current}
              tripDistanceKm={tripDistanceKm}
              tripDurationSec={tripDurationSec}
              isRecordingJourney={isRecordingJourney}
              dynamicSnapshot={dynamicSnapshot}
              currentTimeMs={userNowMs}
              destinationLabel={routeDestEp?.label ?? null}
              speedLimitKmh={gpsPrefs.speedLimitKmh}
              speedAlertEnabled={gpsPrefs.speedAlertEnabled}
              onChangeSpeedLimitKmh={(lim) => updateGpsPrefs({ speedLimitKmh: lim })}
              onToggleSpeedAlert={() =>
                updateGpsPrefs({ speedAlertEnabled: !gpsPrefs.speedAlertEnabled })
              }
              onToggleLiveTracking={toggleLiveTracking}
              onToggleBatterySaver={() => setBatterySaverMode((v) => !v)}
              onResetTrip={() => {
                setMaxSpeedMs(0);
                setTripDistanceKm(0);
                setTripDurationSec(0);
                setTripStartedAt(Date.now());
                speedSamplesRef.current = [];
                lastValidAvgSpeedRef.current = 0;
                setRollingSpeedStats({ rollingAvgKmh: 0, validCount: 0, speedTrend: 'steady' });
              }}
              onToggleRecordJourney={handleToggleRecordJourney}
            />
          )}

          {activeSection === 'history' && (
            <GpsJourneyHistoryPanel
              isDark={isDark}
              cardBg={cardBg}
              subCardBg={subCardBg}
              journeys={journeys}
              activeReviewId={reviewedJourney?.id ?? null}
              isRecordingJourney={isRecordingJourney}
              onToggleRecordJourney={handleToggleRecordJourney}
              onReviewJourney={(rec) => {
                setReviewedJourney(rec);
                if (map && rec.path.length > 0) {
                  const bounds = new google.maps.LatLngBounds();
                  rec.path.forEach((p) => bounds.extend(p));
                  map.fitBounds(bounds);
                }
              }}
              onClearReview={() => setReviewedJourney(null)}
              onToggleFavorite={(id) => setJourneys(toggleFavoriteJourney(id))}
              onDeleteJourney={(id) => {
                if (reviewedJourney?.id === id) setReviewedJourney(null);
                setJourneys(deleteJourneyRecord(id));
              }}
            />
          )}

          {activeSection === 'tools' && (
            <GpsMapToolsPanel
              isDark={isDark}
              cardBg={cardBg}
              subCardBg={subCardBg}
              toolMode={toolMode}
              onChangeToolMode={setToolMode}
              measurePoints={measurePoints}
              measureLineKm={measureLineKm}
              measureRoadMeters={measureRoadResult.meters}
              measureRoadDurationMs={measureRoadResult.durationMs}
              measureAreaSqM={measureAreaSqM}
              measurePerimeterKm={measurePerimeterKm}
              altitudeResult={altitudeResult}
              gps={gps}
              onUndoMeasurePoint={() => {
                setMeasurePoints((pts) => pts.slice(0, -1));
                setMeasureRoadResult({ meters: null, durationMs: null, path: [] });
              }}
              onClearMeasurePoints={() => {
                setMeasurePoints([]);
                setMeasureRoadResult({ meters: null, durationMs: null, path: [] });
              }}
              onComputeMeasureRoadDistance={() => void handleComputeMeasureRoadDistance()}
              onLookupGpsAltitude={() => {
                const pt = gps ? { lat: gps.lat, lng: gps.lng } : searchCenter;
                void queryTerrainElevation(pt);
              }}
              onJumpMapToCoord={(pt) => {
                if (map) {
                  map.panTo(pt);
                  map.setZoom(16);
                }
                setSelectedPlace({
                  id: `coord_${Date.now()}`,
                  name: 'Converted Coordinate',
                  address: `${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}`,
                  location: pt,
                  photosLoaded: true,
                });
              }}
            />
          )}
        </div>
      </div>

      {mediaModalState && (
        <PlaceMediaModal
          place={mediaModalState.place}
          initialTab={mediaModalState.tab}
          isDark={isDark}
          onClose={() => setMediaModalState(null)}
        />
      )}
    </div>
  );
};

export const GpsMapView: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const { isDark } = useTheme();
  const buildTimeKey = ((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '').trim();
  const [apiKey, setApiKey] = useState<string>(buildTimeKey);
  const [checkingRuntimeKey, setCheckingRuntimeKey] = useState<boolean>(!buildTimeKey);

  useEffect(() => {
    if (buildTimeKey) {
      setApiKey(buildTimeKey);
      setCheckingRuntimeKey(false);
      return;
    }

    let cancelled = false;
    fetch('/api/public-config', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const runtimeKey = typeof data?.googleMapsApiKey === 'string' ? data.googleMapsApiKey.trim() : '';
        if (runtimeKey) setApiKey(runtimeKey);
      })
      .catch(() => {
        // Ignore when static-only
      })
      .finally(() => {
        if (!cancelled) setCheckingRuntimeKey(false);
      });

    return () => {
      cancelled = true;
    };
  }, [buildTimeKey]);

  if (checkingRuntimeKey) {
    return (
      <div
        className={`rounded-2xl border p-8 text-center space-y-2 ${
          isDark ? 'bg-[#121B2D] border-[#22304A] text-slate-200' : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        <Loader2 className="w-6 h-6 text-sky-400 animate-spin mx-auto" />
        <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          Initializing Live GPS Navigator...
        </p>
      </div>
    );
  }

  if (!apiKey) {
    return (
      <div
        className={`rounded-2xl border p-6 text-center space-y-3 ${
          isDark ? 'bg-[#121B2D] border-[#22304A] text-slate-200' : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        <Navigation className="w-7 h-7 text-sky-400 mx-auto" />
        <h2 className="text-sm font-bold">Google Maps Key Not Configured</h2>
        <p className={`text-xs max-w-lg mx-auto ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          Add <code>VITE_GOOGLE_MAPS_API_KEY</code> in your environment secrets and restart the app to enable the Live GPS Map.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-xl bg-[#1677FF] text-slate-50 text-xs font-bold hover:brightness-105 cursor-pointer"
        >
          Reload App
        </button>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey}>
      <GpsMapWorkspace onBack={onBack} />
    </APIProvider>
  );
};
