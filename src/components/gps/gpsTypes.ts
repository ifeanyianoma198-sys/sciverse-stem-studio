export interface LatLngPoint {
  lat: number;
  lng: number;
}

export type GpsFixSource = 'gps' | 'wifi' | 'ip' | 'manual';
export type SpeedSource = 'sensor' | 'computed' | 'stationary';

export interface GpsTelemetry extends LatLngPoint {
  accuracy: number | null;
  altitude: number | null;
  speedMs: number | null;
  speedSource: SpeedSource;
  fixSource: GpsFixSource;
  heading: number | null;
  updatedAt: number;
  locationLabel?: string;
}

export interface PlacePhotoAttribution {
  displayName: string;
  uri: string | null;
}

export interface PlacePhotoItem {
  url: string;
  thumbUrl: string;
  attributions: PlacePhotoAttribution[];
  googleMapsUri: string | null;
}

export interface SelectedMapPlace {
  id: string;
  placeId?: string;
  name: string;
  address: string;
  location: LatLngPoint;
  rating?: number | null;
  summary?: string;
  photos?: PlacePhotoItem[];
  photosLoaded?: boolean;
}

export interface SavedLocationPin {
  id: string;
  name: string;
  address: string;
  location: LatLngPoint;
  createdAt: number;
}

export type TravelModeChoice = 'DRIVING' | 'WALKING' | 'TRANSIT' | 'BICYCLING';
export type MapLayerChoice = 'roadmap' | 'hybrid' | 'terrain' | 'satellite';
export type GpsSectionId = 'live' | 'route' | 'voice' | 'speed' | 'history' | 'tools';

export interface RouteEndpoint {
  label: string;
  address?: string;
  location: LatLngPoint;
  placeId?: string;
  source: 'gps' | 'search' | 'map' | 'pin' | 'voice';
}

export interface RouteStepItem {
  index: number;
  instruction: string;
  distanceMeters: number;
  distanceText: string;
  durationMillis: number;
  durationText: string;
  maneuver: string;
  startLocation: LatLngPoint | null;
  endLocation: LatLngPoint | null;
  travelMode: string;
}

export type RoutePriorityChoice = 'fastest' | 'shortest';

export interface TrafficSpeedIntervalItem {
  startIdx: number;
  endIdx: number;
  speed: 'NORMAL' | 'SLOW' | 'TRAFFIC_JAM';
}

export interface ComputedRouteOption {
  index: number;
  summaryDescription: string;
  routeLabels: string[];
  distanceMeters: number;
  distanceText: string;
  durationMillis: number;
  staticDurationMillis: number;
  durationText: string;
  trafficDelayMillis: number;
  hasTrafficData?: boolean;
  trafficIntervals?: TrafficSpeedIntervalItem[];
  warnings: string[];
  path: LatLngPoint[];
  steps: RouteStepItem[];
  viewportBounds?: {
    north: number;
    south: number;
    east: number;
    west: number;
  } | null;
}

export interface JourneyRecord {
  id: string;
  title: string;
  originLabel: string;
  destinationLabel: string;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  distanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  travelMode: TravelModeChoice;
  path: LatLngPoint[];
  isFavorite: boolean;
}

export type MeasurementToolMode =
  | 'distance_line'
  | 'distance_road'
  | 'area'
  | 'altitude'
  | 'converter'
  | 'compass';

export interface VoiceLogEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
}

export interface SpeedSample {
  speedKmh: number;
  accuracyM: number;
  timestamp: number;
}

export type SpeedTrend = 'increasing' | 'decreasing' | 'steady';
export type EtaCalculationBasis = 'live_rolling' | 'paused_avg' | 'traffic_baseline';

export interface DynamicJourneySnapshot {
  totalDistanceKm: number;
  travelledDistanceKm: number;
  remainingDistanceKm: number;
  currentSpeedKmh: number;
  rollingAvgSpeedKmh: number;
  effectiveSpeedKmh: number;
  estimatedRemainingMs: number | null;
  estimatedArrivalMs: number | null;
  trafficRemainingMs: number | null;
  trafficArrivalMs: number | null;
  trafficDelayMinutes: number;
  etaBasis: EtaCalculationBasis;
  isStationary: boolean;
  speedTrend: SpeedTrend;
  progressPercent: number;
  crossTrackKm: number | null;
}

export type AnnouncementThresholdKey = '3km' | '1km' | '500m' | '100m' | 'turn_now';

export type AnnouncementDistancesConfig = Record<AnnouncementThresholdKey, boolean>;

export type VoiceLanguageChoice =
  | 'en-US'
  | 'en-GB'
  | 'en-NG'
  | 'fr-FR'
  | 'es-ES'
  | 'de-DE'
  | 'pt-BR'
  | 'ar-SA';

export type QuickShortcutSlot = 'home' | 'work' | 'school';

export interface QuickPlaceShortcut {
  slot: QuickShortcutSlot;
  label: string;
  address?: string;
  location: LatLngPoint;
  updatedAt: number;
}

export type MapPickTarget = 'origin' | 'destination' | { type: 'waypoint'; index: number } | null;

export interface DestinationWeatherSummary {
  temperatureC: number;
  conditionLabel: string;
  weatherCode: number;
  precipitationChancePct: number | null;
  windSpeedKmh: number;
  sunriseIso: string | null;
  sunsetIso: string | null;
  arrivesAfterSunset: boolean;
  fetchedAt: number;
}

export interface GpsNavigationPrefs {
  followCamera: boolean;
  headingUp: boolean;
  speedLimitKmh: number;
  speedAlertEnabled: boolean;
  wakeLockEnabled: boolean;
  nightHudMode: boolean;
  showTraffic?: boolean;
}

