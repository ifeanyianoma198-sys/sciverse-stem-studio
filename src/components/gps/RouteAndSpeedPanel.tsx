import React, { useState, useMemo } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  MapPin,
  LocateFixed,
  ArrowUpDown,
  Car,
  Footprints,
  Bike,
  TrainFront,
  Route as RouteIcon,
  Loader2,
  Clock,
  Gauge,
  ChevronRight,
  Crosshair,
  AlertTriangle,
  Bookmark,
  Navigation2,
  X,
  Plus,
  ChevronUp,
  ChevronDown,
  Download,
  Home,
  Briefcase,
  GraduationCap,
  Square,
} from 'lucide-react';
import {
  ComputedRouteOption,
  DynamicJourneySnapshot,
  LatLngPoint,
  MapPickTarget,
  QuickPlaceShortcut,
  QuickShortcutSlot,
  RouteEndpoint,
  RoutePriorityChoice,
  RouteStepItem,
  TravelModeChoice,
} from './gpsTypes';
import { usePlaceAutocomplete } from './usePlaceAutocomplete';
import {
  calculateCustomSpeedMetrics,
  formatClockTime,
  formatDistanceKmAndMiles,
  formatDurationMs,
  notifyIfQuotaError,
} from './gpsMath';
import { downloadActiveRouteAsGpx } from './gpsExport';
import { resolveTextQueryToEndpoint } from './gpsVoiceCommandParser';

const PRESET_SPEEDS_KMH = [40, 60, 80, 100, 120];

interface EndpointSearchFieldProps {
  label: string;
  placeholder: string;
  endpoint: RouteEndpoint | null;
  searchCenter: LatLngPoint | null;
  isPickingOnMap: boolean;
  isDark: boolean;
  onSelectEndpoint: (ep: RouteEndpoint) => void;
  onTogglePickOnMap: () => void;
  onUseGps?: () => void;
  hasGps?: boolean;
  accentColor: 'emerald' | 'rose';
}

const EndpointSearchField: React.FC<EndpointSearchFieldProps> = ({
  label,
  placeholder,
  endpoint,
  searchCenter,
  isPickingOnMap,
  isDark,
  onSelectEndpoint,
  onTogglePickOnMap,
  onUseGps,
  hasGps,
  accentColor,
}) => {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  const displayValue = isEditing ? query : endpoint?.label || query;
  const { suggestions, isLoading, error, resetSession } = usePlaceAutocomplete(
    query,
    searchCenter,
    isEditing
  );

  const pickSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
      });
      if (place.location) {
        const nextEp: RouteEndpoint = {
          label: place.displayName || suggestion.placePrediction.text.text,
          address: place.formattedAddress || '',
          location: { lat: place.location.lat(), lng: place.location.lng() },
          placeId: place.id || undefined,
          source: 'search',
        };
        setQuery(nextEp.label);
        setIsEditing(false);
        resetSession();
        onSelectEndpoint(nextEp);
      }
    } catch (err) {
      notifyIfQuotaError(err);
      console.error('Route endpoint lookup failed:', err);
    }
  };

  const [isResolvingDirect, setIsResolvingDirect] = useState(false);

  const handleDirectResolve = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setIsResolvingDirect(true);
    try {
      const nextEp = await resolveTextQueryToEndpoint(trimmed, placesLib ?? null, searchCenter, 'search');
      if (nextEp) {
        setQuery(nextEp.label);
        setIsEditing(false);
        resetSession();
        onSelectEndpoint(nextEp);
      }
    } catch (err) {
      notifyIfQuotaError(err);
    } finally {
      setIsResolvingDirect(false);
    }
  };

  return (
    <div className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className={`text-[11px] font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          {onUseGps && (
            <button
              type="button"
              disabled={!hasGps}
              onClick={() => {
                setIsEditing(false);
                onUseGps();
              }}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                isDark
                  ? 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                  : 'bg-sky-50 text-sky-700 hover:bg-sky-100'
              }`}
            >
              <LocateFixed className="w-3 h-3" />
              <span>Use GPS</span>
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePickOnMap}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              isPickingOnMap
                ? 'bg-amber-500 text-slate-950 font-bold'
                : isDark
                  ? 'bg-[#172030] text-zinc-300 hover:bg-[#1E2A3E]'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            <span>{isPickingOnMap ? 'Tap Map Now' : 'Pick Map'}</span>
          </button>
        </div>
      </div>

      <div className="relative flex items-center gap-1.5">
        <div className="relative flex-1">
          <span
            className={`w-2.5 h-2.5 rounded-full absolute left-3 top-1/2 -translate-y-1/2 ${
              accentColor === 'emerald' ? 'bg-emerald-400' : 'bg-rose-400'
            }`}
          />
          <input
            type="text"
            value={displayValue}
            onFocus={() => {
              setQuery(endpoint?.label || '');
              setIsEditing(true);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsEditing(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleDirectResolve();
              }
            }}
            placeholder={placeholder}
            className={`w-full pl-8 pr-8 py-2.5 rounded-xl border text-xs outline-none focus:ring-2 focus:ring-emerald-500/40 ${
              isDark
                ? 'bg-[#070A10] border-[#263042] text-white placeholder:text-zinc-500'
                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400'
            }`}
          />
          {(displayValue || isEditing) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setIsEditing(true);
                resetSession();
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              aria-label={`Clear ${label}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          disabled={isResolvingDirect || !(query.trim() || displayValue.trim())}
          onClick={() => void handleDirectResolve()}
          className={`px-2.5 py-2.5 rounded-xl border text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-40 ${
            isDark
              ? 'bg-[#141D2D] border-[#263042] text-sky-300 hover:border-sky-400'
              : 'bg-slate-100 border-slate-300 text-sky-700 hover:bg-slate-200'
          }`}
          title="Search & select this place"
        >
          {isResolvingDirect ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Find'}
        </button>
      </div>

      {isEditing && (suggestions.length > 0 || isLoading || error) && (
        <div
          className={`absolute left-0 right-0 z-30 mt-1 rounded-xl border shadow-2xl max-h-56 overflow-y-auto ${
            isDark ? 'bg-[#0E1420] border-[#263042]' : 'bg-white border-slate-200'
          }`}
        >
          {isLoading && (
            <div className="px-3 py-2 text-xs text-zinc-400 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Searching places...</span>
            </div>
          )}
          {error && <div className="px-3 py-2 text-xs text-rose-400">{error}</div>}
          {suggestions.map((s, idx) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <button
                key={pred.placeId || idx}
                type="button"
                onClick={() => void pickSuggestion(s)}
                className={`w-full text-left px-3 py-2 text-xs border-b last:border-0 flex items-start gap-2 cursor-pointer ${
                  isDark
                    ? 'border-[#1E2736] hover:bg-[#172033]'
                    : 'border-slate-100 hover:bg-slate-50'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span className="truncate">{pred.text.text}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface RouteAndSpeedPanelProps {
  isDark: boolean;
  cardBg: string;
  subCardBg: string;
  searchCenter: LatLngPoint | null;
  hasGps: boolean;
  origin: RouteEndpoint | null;
  destination: RouteEndpoint | null;
  waypoints: Array<RouteEndpoint | null>;
  mapPickTarget: MapPickTarget;
  onSetOrigin: (ep: RouteEndpoint) => void;
  onSetDestination: (ep: RouteEndpoint) => void;
  onAddWaypointSlot: () => void;
  onUpdateWaypoint: (index: number, ep: RouteEndpoint) => void;
  onRemoveWaypoint: (index: number) => void;
  onMoveWaypoint: (index: number, direction: -1 | 1) => void;
  onUseGpsAsOrigin: () => void;
  onSwapEndpoints: () => void;
  onToggleMapPickTarget: (target: Exclude<MapPickTarget, null>) => void;
  shortcuts: QuickPlaceShortcut[];
  onNavigateShortcut: (shortcut: QuickPlaceShortcut) => void;
  onAssignShortcut: (slot: QuickShortcutSlot, ep: RouteEndpoint) => void;
  onRemoveShortcut: (slot: QuickShortcutSlot) => void;
  travelMode: TravelModeChoice;
  onChangeTravelMode: (mode: TravelModeChoice) => void;
  routePriority: RoutePriorityChoice;
  onChangeRoutePriority: (priority: RoutePriorityChoice) => void;
  showTraffic?: boolean;
  onToggleTraffic?: () => void;
  avoidTolls: boolean;
  avoidHighways: boolean;
  onToggleAvoidTolls: () => void;
  onToggleAvoidHighways: () => void;
  onComputeRoutes: () => void;
  onClearRoute: () => void;
  routeLoading: boolean;
  routeError: string | null;
  routes: ComputedRouteOption[];
  selectedRouteIndex: number;
  onSelectRouteIndex: (idx: number) => void;
  activeStepIndex: number;
  onSelectStep: (step: RouteStepItem) => void;
  remainingDistanceMeters: number | null;
  dynamicSnapshot?: DynamicJourneySnapshot | null;
  currentTimeMs: number;
  customSpeedKmh: number;
  onChangeCustomSpeedKmh: (kmh: number) => void;
  onSaveRouteToHistory: () => void;
}

const SHORTCUT_SLOTS: Array<{
  slot: QuickShortcutSlot;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { slot: 'home', label: 'Home', Icon: Home },
  { slot: 'work', label: 'Work', Icon: Briefcase },
  { slot: 'school', label: 'School', Icon: GraduationCap },
];

export const RouteAndSpeedPanel: React.FC<RouteAndSpeedPanelProps> = ({
  isDark,
  cardBg,
  subCardBg,
  searchCenter,
  hasGps,
  origin,
  destination,
  waypoints,
  mapPickTarget,
  onSetOrigin,
  onSetDestination,
  onAddWaypointSlot,
  onUpdateWaypoint,
  onRemoveWaypoint,
  onMoveWaypoint,
  onUseGpsAsOrigin,
  onSwapEndpoints,
  onToggleMapPickTarget,
  shortcuts,
  onNavigateShortcut,
  onAssignShortcut,
  onRemoveShortcut,
  travelMode,
  onChangeTravelMode,
  routePriority,
  onChangeRoutePriority,
  showTraffic = true,
  onToggleTraffic,
  avoidTolls,
  avoidHighways,
  onToggleAvoidTolls,
  onToggleAvoidHighways,
  onComputeRoutes,
  onClearRoute,
  routeLoading,
  routeError,
  routes,
  selectedRouteIndex,
  onSelectRouteIndex,
  activeStepIndex,
  onSelectStep,
  remainingDistanceMeters,
  dynamicSnapshot,
  currentTimeMs,
  customSpeedKmh,
  onChangeCustomSpeedKmh,
  onSaveRouteToHistory,
}) => {
  const [targetArrivalTime, setTargetArrivalTime] = useState<string>('');
  const [customSpeedInput, setCustomSpeedInput] = useState<string>(String(customSpeedKmh));
  const [showAllSteps, setShowAllSteps] = useState<boolean>(false);

  const { fastestIdx, shortestIdx } = useMemo(() => {
    if (routes.length === 0) return { fastestIdx: -1, shortestIdx: -1 };
    let fIdx = 0;
    let sIdx = 0;
    for (let i = 1; i < routes.length; i += 1) {
      if (routes[i].durationMillis < routes[fIdx].durationMillis) {
        fIdx = i;
      }
      if (routes[i].distanceMeters < routes[sIdx].distanceMeters) {
        sIdx = i;
      }
    }
    return { fastestIdx: fIdx, shortestIdx: sIdx };
  }, [routes]);

  const activeRoute = routes[selectedRouteIndex] || null;
  const totalKm = activeRoute ? activeRoute.distanceMeters / 1000 : 0;
  const remKm = dynamicSnapshot
    ? dynamicSnapshot.remainingDistanceKm
    : remainingDistanceMeters !== null
      ? remainingDistanceMeters / 1000
      : totalKm;

  const speedCalc = useMemo(() => {
    if (!activeRoute) return null;
    return calculateCustomSpeedMetrics({
      totalDistanceKm: totalKm,
      remainingDistanceKm: remKm,
      speedKmh: customSpeedKmh,
      realisticDurationMs: activeRoute.durationMillis,
      realisticRemainingDurationMs: dynamicSnapshot?.trafficRemainingMs ?? null,
      targetArrivalTimeHhMm: targetArrivalTime,
      nowMs: currentTimeMs,
    });
  }, [activeRoute, totalKm, remKm, customSpeedKmh, dynamicSnapshot?.trafficRemainingMs, targetArrivalTime, currentTimeMs]);

  const handleSpeedChange = (val: number) => {
    const clamped = Math.max(1, Math.min(400, val));
    onChangeCustomSpeedKmh(clamped);
    setCustomSpeedInput(String(clamped));
  };

  return (
    <div className="space-y-4">
      {/* From-To Route Planner */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <RouteIcon className="w-4 h-4 text-emerald-400" />
            <span>From &rarr; To Route Planner</span>
          </h2>
          <div className="flex items-center gap-1.5">
            {origin && destination && (
              <button
                type="button"
                onClick={onSwapEndpoints}
                className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                  isDark
                    ? 'bg-[#131B29] border-[#263042] text-zinc-300 hover:text-white'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
                title="Swap starting point and destination"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>
            )}
            {(routes.length > 0 || destination || waypoints.length > 0) && (
              <button
                type="button"
                onClick={onClearRoute}
                className="text-[11px] font-semibold text-rose-300 bg-rose-500/15 border border-rose-500/35 hover:bg-rose-500/25 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                title="Stop active route planner and clear saved route state"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Stop Route Planner</span>
              </button>
            )}
          </div>
        </div>

        {/* One-Tap Saved Destination Shortcuts (Home / Work / School) */}
        <div className={`rounded-xl border p-2.5 space-y-1.5 ${subCardBg}`}>
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Quick Place Shortcuts</span>
            {(destination || origin) && (
              <span className="font-normal normal-case text-sky-400">
                Save {destination ? 'Destination' : 'Origin'} or tap to go
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {SHORTCUT_SLOTS.map(({ slot, label, Icon }) => {
              const saved = shortcuts.find((s) => s.slot === slot) || null;
              const targetToSave = destination || origin;
              return (
                <div
                  key={slot}
                  className={`rounded-lg border px-2 py-1.5 flex items-center justify-between gap-1 text-[11px] ${
                    saved
                      ? isDark
                        ? 'bg-[#0C1422] border-sky-500/35 text-sky-200'
                        : 'bg-sky-50 border-sky-200 text-sky-800'
                      : isDark
                        ? 'bg-[#090D16] border-[#1E2736] text-zinc-400'
                        : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (saved) {
                        onNavigateShortcut(saved);
                      } else if (targetToSave) {
                        onAssignShortcut(slot, targetToSave);
                      }
                    }}
                    disabled={!saved && !targetToSave}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-45"
                    title={
                      saved
                        ? `Route to ${label}: ${saved.label}`
                        : targetToSave
                          ? `Save "${targetToSave.label}" as ${label}`
                          : `Pick a place first to save as ${label}`
                    }
                  >
                    <Icon className="w-3 h-3 shrink-0 text-sky-400" />
                    <span className="truncate font-semibold">{label}</span>
                  </button>
                  {saved ? (
                    <button
                      type="button"
                      onClick={() => onRemoveShortcut(slot)}
                      className="text-zinc-500 hover:text-rose-400 p-0.5 cursor-pointer shrink-0"
                      title={`Clear ${label} shortcut`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  ) : (
                    targetToSave && (
                      <button
                        type="button"
                        onClick={() => onAssignShortcut(slot, targetToSave)}
                        className="text-emerald-400 hover:text-emerald-300 text-[10px] font-bold px-1 cursor-pointer shrink-0"
                        title={`Save current place to ${label}`}
                      >
                        Save
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <EndpointSearchField
          label="Starting Point (Where am I starting from?)"
          placeholder="Search city, street, or tap Pick Map..."
          endpoint={origin}
          searchCenter={searchCenter}
          isPickingOnMap={mapPickTarget === 'origin'}
          isDark={isDark}
          onSelectEndpoint={onSetOrigin}
          onTogglePickOnMap={() => onToggleMapPickTarget('origin')}
          onUseGps={onUseGpsAsOrigin}
          hasGps={hasGps}
          accentColor="emerald"
        />

        {/* Intermediate Multi-Stop Waypoints */}
        {waypoints.map((wp, idx) => {
          const isPickingThis =
            typeof mapPickTarget === 'object' &&
            mapPickTarget !== null &&
            mapPickTarget.index === idx;
          return (
            <div key={idx} className={`rounded-xl border p-2.5 space-y-1.5 ${subCardBg}`}>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-amber-400">Stop {idx + 1}</span>
                <div className="flex items-center gap-1">
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => onMoveWaypoint(idx, -1)}
                      className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
                      title="Move stop up"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                  )}
                  {idx + 1 < waypoints.length && (
                    <button
                      type="button"
                      onClick={() => onMoveWaypoint(idx, 1)}
                      className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
                      title="Move stop down"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveWaypoint(idx)}
                    className="p-1 rounded hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 cursor-pointer"
                    title="Remove stop"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <EndpointSearchField
                label={`Intermediate Stop ${idx + 1}`}
                placeholder={`Search stop ${idx + 1} or Pick Map...`}
                endpoint={wp}
                searchCenter={searchCenter}
                isPickingOnMap={isPickingThis}
                isDark={isDark}
                onSelectEndpoint={(ep) => onUpdateWaypoint(idx, ep)}
                onTogglePickOnMap={() => onToggleMapPickTarget({ type: 'waypoint', index: idx })}
                accentColor="emerald"
              />
            </div>
          );
        })}

        {waypoints.length < 4 && travelMode !== 'TRANSIT' && (
          <button
            type="button"
            onClick={onAddWaypointSlot}
            className={`w-full py-1.5 px-3 rounded-xl border border-dashed text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              isDark
                ? 'border-[#2B374E] text-amber-300 hover:border-amber-400/60 hover:bg-amber-500/10'
                : 'border-slate-300 text-amber-700 hover:bg-amber-50'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Stop / Waypoint ({waypoints.length}/4)</span>
          </button>
        )}

        <EndpointSearchField
          label="Destination (Where am I going?)"
          placeholder="Search destination address, landmark, or city..."
          endpoint={destination}
          searchCenter={searchCenter}
          isPickingOnMap={mapPickTarget === 'destination'}
          isDark={isDark}
          onSelectEndpoint={onSetDestination}
          onTogglePickOnMap={() => onToggleMapPickTarget('destination')}
          accentColor="rose"
        />

        {/* Travel Mode Switcher */}
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: 'DRIVING' as TravelModeChoice, label: 'Drive', icon: Car },
            { id: 'WALKING' as TravelModeChoice, label: 'Walk', icon: Footprints },
            { id: 'BICYCLING' as TravelModeChoice, label: 'Bike', icon: Bike },
            { id: 'TRANSIT' as TravelModeChoice, label: 'Transit', icon: TrainFront },
          ].map((tm) => {
            const Icon = tm.icon;
            const active = travelMode === tm.id;
            return (
              <button
                key={tm.id}
                type="button"
                onClick={() => onChangeTravelMode(tm.id)}
                className={`py-2 px-1.5 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                    : isDark
                      ? 'bg-[#121722] border-[#263042] text-zinc-300 hover:border-sky-500/40'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tm.label}</span>
              </button>
            );
          })}
        </div>

        {/* Route Priority: Fastest (Live Traffic) vs Short Way (Shortest Distance) */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onChangeRoutePriority('fastest')}
            className={`py-2 px-2.5 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              routePriority === 'fastest'
                ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                : isDark
                  ? 'bg-[#121722] border-[#263042] text-zinc-300 hover:border-emerald-500/40'
                  : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Fastest (Traffic)</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeRoutePriority('shortest')}
            className={`py-2 px-2.5 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              routePriority === 'shortest'
                ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                : isDark
                  ? 'bg-[#121722] border-[#263042] text-zinc-300 hover:border-sky-500/40'
                  : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <RouteIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Short Way (Shortest)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {onToggleTraffic && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showTraffic}
                onChange={onToggleTraffic}
                className="rounded border-zinc-600 text-emerald-500 focus:ring-0"
              />
              <span>Show live traffic</span>
            </label>
          )}
          {travelMode === 'DRIVING' && (
            <>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={avoidTolls}
                  onChange={onToggleAvoidTolls}
                  className="rounded border-zinc-600 text-emerald-500 focus:ring-0"
                />
                <span>Avoid tolls</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={avoidHighways}
                  onChange={onToggleAvoidHighways}
                  className="rounded border-zinc-600 text-emerald-500 focus:ring-0"
                />
                <span>Avoid highways</span>
              </label>
            </>
          )}
        </div>

        <button
          type="button"
          disabled={routeLoading || !origin || !destination}
          onClick={onComputeRoutes}
          className="w-full py-2.5 px-4 rounded-xl bg-[#22C55E] text-[#051109] text-xs font-bold flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-50 cursor-pointer"
        >
          {routeLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Calculating Road Routes...</span>
            </>
          ) : (
            <>
              <Navigation2 className="w-3.5 h-3.5" />
              <span>Calculate Route &amp; Alternatives</span>
            </>
          )}
        </button>

        {routeError && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{routeError}</span>
          </div>
        )}

        {/* Active Route + Alternative Route Cards */}
        {routes.length > 0 && activeRoute && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className={`font-semibold ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                Available Routes ({routes.length})
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    downloadActiveRouteAsGpx(
                      activeRoute,
                      origin?.label || 'Origin',
                      destination?.label || 'Destination'
                    )
                  }
                  className="text-sky-400 hover:text-sky-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                  title="Download active route track as GPX file"
                >
                  <Download className="w-3 h-3" />
                  <span>GPX</span>
                </button>
                <button
                  type="button"
                  onClick={onSaveRouteToHistory}
                  className="text-emerald-400 hover:text-emerald-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Bookmark className="w-3 h-3" />
                  <span>Save Trip</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {routes.map((rt, idx) => {
                const selected = idx === selectedRouteIndex;
                const dist = formatDistanceKmAndMiles(rt.distanceMeters);
                const delayMins = Math.round(rt.trafficDelayMillis / 60000);
                const isFastest = idx === fastestIdx;
                const isShortest = idx === shortestIdx;
                const isMarkedShorter =
                  isShortest || rt.routeLabels.includes('SHORTER_DISTANCE');
                const fastestRoute = fastestIdx >= 0 ? routes[fastestIdx] : null;
                const savedKmVsFastest =
                  isMarkedShorter && fastestRoute && fastestRoute.distanceMeters > rt.distanceMeters + 150
                    ? (fastestRoute.distanceMeters - rt.distanceMeters) / 1000
                    : 0;

                const primaryTitle =
                  isFastest && isMarkedShorter
                    ? 'Fastest & Shortest Way'
                    : isMarkedShorter
                      ? 'Short Way (Shortest)'
                      : isFastest
                        ? 'Fastest Route'
                        : `Alternative ${idx}`;

                const trafficNote =
                  travelMode === 'DRIVING' && rt.hasTrafficData !== false
                    ? delayMins > 1
                      ? ` · +${delayMins} min traffic`
                      : ' · Clear traffic'
                    : rt.hasTrafficData === false
                      ? ' · Open-road route'
                      : '';

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectRouteIndex(idx)}
                    className={`w-full text-left rounded-xl border p-2.5 transition-all cursor-pointer ${
                      selected
                        ? isMarkedShorter && routePriority === 'shortest'
                          ? 'border-sky-500 bg-sky-500/10'
                          : 'border-emerald-500 bg-emerald-500/10'
                        : isDark
                          ? 'bg-[#121825] border-[#232D3F] hover:border-sky-500/40'
                          : 'bg-slate-50 border-slate-200 hover:border-sky-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate flex items-center gap-1.5">
                        <span className="truncate">
                          {primaryTitle}
                          {rt.summaryDescription ? ` · ${rt.summaryDescription}` : ''}
                        </span>
                        {savedKmVsFastest >= 0.15 && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 text-[10px] font-mono shrink-0">
                            -{savedKmVsFastest.toFixed(1)} km
                          </span>
                        )}
                      </span>
                      <span
                        className={`text-xs font-mono font-bold shrink-0 tabular-nums ${
                          delayMins >= 5 ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      >
                        {rt.durationText}
                      </span>
                    </div>
                    <div
                      className={`mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums ${
                        isDark ? 'text-zinc-400' : 'text-slate-600'
                      }`}
                    >
                      <span>
                        {dist.km} ({dist.miles})
                      </span>
                      <span>
                        ETA {formatClockTime(currentTimeMs + rt.durationMillis, currentTimeMs)}
                        {trafficNote}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live Dynamic Progress / Remaining */}
            <div className={`rounded-xl border p-3 grid grid-cols-3 gap-2 text-center ${subCardBg}`}>
              <div>
                <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>Remaining Road</div>
                <div className="text-xs font-mono font-bold text-sky-400 tabular-nums mt-0.5">
                  {remKm.toFixed(1)} km
                </div>
              </div>
              <div>
                <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  {dynamicSnapshot?.etaBasis === 'live_rolling' ? 'Live Time Left' : 'Est. Time Left'}
                </div>
                <div className="text-xs font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                  {formatDurationMs(
                    dynamicSnapshot?.estimatedRemainingMs ??
                      (totalKm > 0
                        ? activeRoute.durationMillis * Math.min(1, remKm / totalKm)
                        : activeRoute.durationMillis)
                  )}
                </div>
              </div>
              <div>
                <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  {dynamicSnapshot?.etaBasis === 'live_rolling' ? 'Dynamic ETA' : 'Arrival'}
                </div>
                <div className="text-xs font-mono font-bold tabular-nums mt-0.5">
                  {formatClockTime(
                    dynamicSnapshot?.estimatedArrivalMs ??
                      currentTimeMs +
                        (totalKm > 0
                          ? activeRoute.durationMillis * Math.min(1, remKm / totalKm)
                          : activeRoute.durationMillis),
                    currentTimeMs
                  )}
                </div>
              </div>
            </div>

            {/* Road-by-Road Turn-by-Turn Steps */}
            {activeRoute.steps.length > 0 && (
              <div className={`rounded-xl border p-3 space-y-2 ${subCardBg}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">
                    Road-by-Road Directions ({activeRoute.steps.length} steps)
                  </span>
                  {activeRoute.steps.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setShowAllSteps((s) => !s)}
                      className="text-[11px] font-semibold text-sky-400 hover:underline cursor-pointer"
                    >
                      {showAllSteps ? 'Collapse' : 'Show All'}
                    </button>
                  )}
                </div>

                <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                  {(showAllSteps ? activeRoute.steps : activeRoute.steps.slice(0, 4)).map((st) => {
                    const isActive = st.index === activeStepIndex;
                    return (
                      <button
                        key={st.index}
                        type="button"
                        onClick={() => onSelectStep(st)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-start justify-between gap-2 cursor-pointer ${
                          isActive
                            ? 'bg-sky-500/15 text-sky-300 border border-sky-500/35'
                            : isDark
                              ? 'hover:bg-[#192336] text-zinc-200'
                              : 'hover:bg-slate-100 text-slate-800'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <span className="font-mono text-[10px] text-zinc-500 mt-0.5 shrink-0">
                            {st.index + 1}.
                          </span>
                          <span className="leading-snug">{st.instruction}</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400 shrink-0 inline-flex items-center gap-0.5 tabular-nums">
                          {st.distanceText}
                          <ChevronRight className="w-3 h-3" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Custom Speed & Journey Time Calculator */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Gauge className="w-4 h-4 text-sky-400" />
            <span>Custom Speed &amp; Time Calculator</span>
          </h2>
          <span className={`text-[11px] font-mono ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
            Time = Distance &divide; Speed
          </span>
        </div>

        {/* Speed Presets + Custom Input */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_SPEEDS_KMH.map((spd) => {
              const active = Math.round(customSpeedKmh) === spd;
              return (
                <button
                  key={spd}
                  type="button"
                  onClick={() => handleSpeedChange(spd)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-emerald-500 text-slate-950'
                      : isDark
                        ? 'bg-[#121825] border border-[#263042] text-zinc-300 hover:border-emerald-500/40'
                        : 'bg-slate-100 border border-slate-200 text-slate-700'
                  }`}
                >
                  {spd} km/h
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={`block text-[11px] mb-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                Desired Speed (km/h)
              </label>
              <input
                type="number"
                min={1}
                max={400}
                value={customSpeedInput}
                onChange={(e) => {
                  setCustomSpeedInput(e.target.value);
                  const num = Number(e.target.value);
                  if (Number.isFinite(num) && num >= 1 && num <= 400) {
                    onChangeCustomSpeedKmh(num);
                  }
                }}
                className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-sky-500/40 ${
                  isDark
                    ? 'bg-[#070A10] border-[#263042] text-white'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className={`block text-[11px] mb-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                Target Arrival Time (Optional)
              </label>
              <input
                type="time"
                value={targetArrivalTime}
                onChange={(e) => setTargetArrivalTime(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-sky-500/40 ${
                  isDark
                    ? 'bg-[#070A10] border-[#263042] text-white'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>
          </div>
        </div>

        {!speedCalc || !activeRoute ? (
          <div className={`rounded-xl border p-3 text-xs ${subCardBg}`}>
            Select a Starting Point and Destination above to calculate instant journey times at{' '}
            <strong className="font-mono">{customSpeedKmh} km/h</strong> and compare against live road conditions.
          </div>
        ) : (
          <div className="space-y-2">
            {/* Formula Transparency Row */}
            <div className={`rounded-xl border p-3 space-y-2 ${subCardBg}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-sky-400">
                  {remKm < totalKm - 0.1
                    ? `Remaining at ${speedCalc.speedKmh} km/h`
                    : `Theoretical Constant Speed (${speedCalc.speedKmh} km/h)`}
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {formatDurationMs(
                    remKm < totalKm - 0.1 ? speedCalc.remainingDurationMs : speedCalc.theoreticalDurationMs
                  )}
                </span>
              </div>
              <div className={`text-[11px] font-mono tabular-nums ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                {(remKm < totalKm - 0.1 ? remKm : totalKm).toFixed(1)} km &divide; {speedCalc.speedKmh} km/h ={' '}
                {((remKm < totalKm - 0.1 ? remKm : totalKm) / speedCalc.speedKmh).toFixed(2)} hrs · Ideal ETA{' '}
                {formatClockTime(speedCalc.theoreticalEtaMs, currentTimeMs)}
              </div>

              {speedCalc.realisticDurationMs !== null && (
                <div className="pt-2 border-t border-slate-700/30 flex items-center justify-between text-xs">
                  <span className={isDark ? 'text-zinc-300' : 'text-slate-700'}>
                    {remKm < totalKm - 0.1
                      ? 'Remaining Road ETA (Traffic & Stops)'
                      : 'Realistic Road ETA (Traffic & Stops)'}
                  </span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    {formatDurationMs(
                      remKm < totalKm - 0.1 && dynamicSnapshot?.trafficRemainingMs != null
                        ? dynamicSnapshot.trafficRemainingMs
                        : speedCalc.realisticDurationMs
                    )}{' '}
                    · {speedCalc.realisticEtaMs ? formatClockTime(speedCalc.realisticEtaMs, currentTimeMs) : '--'}
                  </span>
                </div>
              )}

              {(() => {
                const savedMs =
                  remKm < totalKm - 0.1
                    ? speedCalc.timeSavedOnRemainingMs
                    : speedCalc.timeSavedVsRealisticMs;
                if (savedMs === null) return null;
                return (
                  <div className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                    {savedMs >= 0
                      ? `Theoretical speed saves ${formatDurationMs(savedMs)} vs realistic traffic estimate (actual road speeds, intersections, and traffic delays apply).`
                      : `Realistic road routing is ${formatDurationMs(Math.abs(savedMs))} faster than cruising at ${speedCalc.speedKmh} km/h.`}
                  </div>
                );
              })()}
            </div>

            {speedCalc.requiredSpeedForTargetKmh !== null && (
              <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 p-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Required average speed for {targetArrivalTime} arrival</span>
                </div>
                <strong className="font-mono text-sky-300 tabular-nums shrink-0">
                  {speedCalc.requiredSpeedForTargetKmh.toFixed(1)} km/h
                </strong>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
