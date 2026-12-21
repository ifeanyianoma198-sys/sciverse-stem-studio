import React from 'react';
import {
  MapPin,
  Clock,
  Route as RouteIcon,
  AlertTriangle,
  CloudRain,
  Wind,
  Square,
  Sunset,
  Sunrise,
  Sun,
  Gauge,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import {
  DestinationWeatherSummary,
  DynamicJourneySnapshot,
  GpsTelemetry,
  RoutePriorityChoice,
  TravelModeChoice,
} from './gpsTypes';
import {
  KM_TO_MILES,
  formatClockTime,
  formatDurationMs,
} from './gpsMath';

interface LiveNavigationDashboardProps {
  isDark: boolean;
  cardBg: string;
  subCardBg: string;
  gps: GpsTelemetry | null;
  isLiveTracking: boolean;
  currentTimeMs: number;
  isCustomClock: boolean;
  timezoneLabel: string;
  currentAddressLabel: string;
  destinationLabel: string | null;
  destinationAddress?: string;
  travelMode: TravelModeChoice;
  snapshot: DynamicJourneySnapshot | null;
  speedLimitKmh?: number;
  speedAlertEnabled?: boolean;
  weatherSummary?: DestinationWeatherSummary | null;
  nightHudMode?: boolean;
  showTraffic?: boolean;
  activeRouteTrafficDelayMin?: number;
  activeRouteHasTrafficData?: boolean;
  routePriority?: RoutePriorityChoice;
  isShortestRouteActive?: boolean;
  shorterDiffKm?: number | null;
  onToggleTraffic?: () => void;
  onUseShortestWay?: () => void;
  onToggleNightHud?: () => void;
  onStopRoutePlanner?: () => void;
  onChangeTravelMode: (mode: TravelModeChoice) => void;
  onToggleLiveTracking: () => void;
  onOpenClockAdjust: () => void;
  onOpenRoutePlanner: () => void;
  onOpenSpeedometer?: () => void;
}

// 240-degree speedometer arc centered at (54, 54) with radius 40
const ARC_RADIUS = 40;
const ARC_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;
const ARC_SWEEP = ARC_CIRCUMFERENCE * (240 / 360);

export const LiveNavigationDashboard: React.FC<LiveNavigationDashboardProps> = ({
  isDark,
  gps,
  isLiveTracking,
  currentTimeMs,
  currentAddressLabel,
  destinationLabel,
  travelMode,
  snapshot,
  speedLimitKmh = 80,
  speedAlertEnabled = false,
  weatherSummary = null,
  showTraffic = true,
  activeRouteTrafficDelayMin = 0,
  activeRouteHasTrafficData = false,
  isShortestRouteActive = false,
  shorterDiffKm = null,
  onToggleTraffic,
  onUseShortestWay,
  onStopRoutePlanner,
  onToggleLiveTracking,
  onOpenClockAdjust,
  onOpenRoutePlanner,
  onOpenSpeedometer,
}) => {
  const { accentPalette } = useTheme();
  const accentPrimary = isDark ? accentPalette.primary : accentPalette.primaryLightMode;
  const accentLight = accentPalette.light;
  const accentText = isDark ? (accentPalette.darkText || accentPalette.light) : accentPalette.primaryLightMode;

  const currentSpeedKmh = snapshot
    ? snapshot.currentSpeedKmh
    : gps?.speedMs !== null && gps?.speedMs !== undefined
      ? gps.speedMs * 3.6
      : 0;
  const currentSpeedMph = currentSpeedKmh * KM_TO_MILES;
  const avgPaceKmh = snapshot?.rollingAvgSpeedKmh ?? 0;

  const isOverSpeedLimit = Boolean(
    speedAlertEnabled && isLiveTracking && currentSpeedKmh > speedLimitKmh + 0.5
  );

  // Subtle leading arc at 0 km/h, growing smoothly with real GPS speed up to 160 km/h
  const maxScaleKmh = 160;
  const normalizedProgress =
    currentSpeedKmh > 0.5
      ? Math.min(1, Math.max(0.08, currentSpeedKmh / maxScaleKmh))
      : 0.22;
  const activeStrokeLen = ARC_SWEEP * normalizedProgress;

  const speedDisplay =
    currentSpeedKmh < 0.5
      ? '0'
      : currentSpeedKmh < 10
        ? currentSpeedKmh.toFixed(1)
        : String(Math.round(currentSpeedKmh));

  const coordsDisplay = gps
    ? `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`
    : 'Acquiring GPS...';

  const surfaceCls = isDark
    ? 'bg-[#121B2D] border-[#22304A] text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const footerCls = isDark ? 'bg-[#101829]' : 'bg-slate-50';
  const subStripCls = isDark ? 'bg-[#0E1524]' : 'bg-slate-50/90';
  const hairline = isDark ? 'border-[#22304A]' : 'border-slate-200';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subText = isDark ? 'text-slate-300' : 'text-slate-700';

  const etaPrimaryText =
    snapshot?.estimatedRemainingMs !== null && snapshot?.estimatedRemainingMs !== undefined
      ? formatDurationMs(snapshot.estimatedRemainingMs)
      : '-- min';

  const etaClockText =
    snapshot?.estimatedArrivalMs !== null && snapshot?.estimatedArrivalMs !== undefined
      ? formatClockTime(snapshot.estimatedArrivalMs, currentTimeMs)
      : null;

  const distanceText = snapshot
    ? `${snapshot.remainingDistanceKm.toFixed(1)} km`
    : '-- km';

  // Comparison between live speed-adjusted ETA and route traffic baseline
  const etaDiffVsTrafficMin =
    snapshot?.estimatedRemainingMs !== null &&
    snapshot?.estimatedRemainingMs !== undefined &&
    snapshot?.trafficRemainingMs !== null &&
    snapshot?.trafficRemainingMs !== undefined
      ? Math.round((snapshot.trafficRemainingMs - snapshot.estimatedRemainingMs) / 60_000)
      : null;

  const speedStatusLabel = !isLiveTracking
    ? 'Paused'
    : !gps
      ? 'Acquiring'
      : gps.speedSource === 'sensor'
        ? 'GPS Speed'
        : gps.speedSource === 'computed'
          ? 'Δd/Δt Speed'
          : 'Stationary';

  return (
    <section
      aria-label="Live Speedometer & Dynamic ETA Dashboard"
      className={`rounded-2xl border overflow-hidden shadow-lg ${surfaceCls}`}
    >
      {/* Upper Split Row: Live Speedometer Arc | Your Location & Speed-Adjusted Telemetry */}
      <div className="grid grid-cols-12 items-center">
        {/* Left: SVG 240-deg Speedometer (clickable to expand full Speedometer panel) */}
        <button
          type="button"
          onClick={onOpenSpeedometer}
          className={`col-span-5 sm:col-span-4 py-3.5 px-3 flex flex-col items-center justify-center relative text-center transition-colors ${
            onOpenSpeedometer ? 'cursor-pointer hover:opacity-95' : ''
          } ${isOverSpeedLimit ? 'bg-rose-500/10' : ''}`}
          title="Open detailed Speedometer & Speed Limit settings"
        >
          <div className="relative w-[108px] h-[94px] flex items-center justify-center">
            <svg viewBox="0 0 108 108" className="w-full h-full overflow-visible">
              <defs>
                <linearGradient id="sciverseSpeedArc" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={isOverSpeedLimit ? '#FB7185' : accentPrimary} />
                  <stop offset="100%" stopColor={isOverSpeedLimit ? '#E11D48' : accentLight} />
                </linearGradient>
              </defs>
              {/* Background Track */}
              <circle
                cx="54"
                cy="54"
                r={ARC_RADIUS}
                fill="none"
                stroke={isDark ? '#1E2A42' : '#E2E8F0'}
                strokeWidth="9.5"
                strokeLinecap="round"
                strokeDasharray={`${ARC_SWEEP} ${ARC_CIRCUMFERENCE}`}
                transform="rotate(150 54 54)"
              />
              {/* Active Theme-Matched Speed Arc */}
              <circle
                cx="54"
                cy="54"
                r={ARC_RADIUS}
                fill="none"
                stroke="url(#sciverseSpeedArc)"
                strokeWidth="9.5"
                strokeLinecap="round"
                strokeDasharray={`${activeStrokeLen} ${ARC_CIRCUMFERENCE}`}
                transform="rotate(150 54 54)"
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pt-1.5">
              <span
                className={`text-2xl sm:text-[28px] font-display font-bold tabular-nums leading-none ${
                  isOverSpeedLimit ? 'text-rose-400' : isDark ? 'text-slate-50' : 'text-slate-900'
                }`}
              >
                {speedDisplay}
              </span>
              <span className={`text-[11px] font-medium mt-0.5 ${mutedText}`}>km/h</span>
            </div>
          </div>

          {/* Speedometer sub-readout like before: mph · Avg / status */}
          <div className={`mt-0.5 flex items-center gap-1.5 text-[10px] font-mono tabular-nums ${mutedText}`}>
            <span>{currentSpeedMph.toFixed(0)} mph</span>
            <span>&middot;</span>
            <span style={{ color: isOverSpeedLimit ? '#FB7185' : accentText }}>
              {avgPaceKmh >= 1 ? `Avg ${avgPaceKmh.toFixed(0)}` : speedStatusLabel}
            </span>
          </div>

          {isOverSpeedLimit && (
            <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-rose-400">
              <AlertTriangle className="w-3 h-3" />
              <span>Over {speedLimitKmh}</span>
            </span>
          )}
        </button>

        {/* Right: Your Location & Live Coordinates */}
        <div
          className={`col-span-7 sm:col-span-8 py-4 px-4 sm:px-5 border-l ${hairline} min-w-0 flex flex-col justify-center gap-1`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <MapPin className="w-4 h-4 shrink-0" style={{ color: accentPrimary }} />
              <span className={`text-xs sm:text-sm font-medium ${subText}`}>
                Your Location
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleLiveTracking}
              className="text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer hover:underline"
              style={{ color: isLiveTracking ? accentText : undefined }}
              title="Toggle live GPS tracking"
            >
              {isLiveTracking ? 'Live' : 'Tap to Track'}
            </button>
          </div>

          <div
            className={`text-base sm:text-xl font-mono font-semibold tabular-nums tracking-tight truncate ${
              isDark ? 'text-slate-50' : 'text-slate-900'
            }`}
            title={coordsDisplay}
          >
            {coordsDisplay}
          </div>

          <div className={`text-[11px] truncate ${mutedText}`}>
            {currentAddressLabel ||
              (snapshot
                ? `Calc ETA at ${snapshot.effectiveSpeedKmh.toFixed(0)} km/h`
                : 'Tap Plan Route to calculate speed-adjusted ETA')}
          </div>
        </div>
      </div>

      {/* Lower Row: ETA (Speed-Adjusted) | Distance | Plan Route Button */}
      <div className={`border-t px-3 sm:px-4 py-3 grid grid-cols-12 items-center gap-2 ${hairline} ${footerCls}`}>
        {/* ETA Metric (clickable to sync My Time) */}
        <button
          type="button"
          onClick={onOpenClockAdjust}
          className="col-span-4 text-left flex items-center gap-2 min-w-0 pr-1 group cursor-pointer"
          title="Tap to verify or adjust your local clock time"
        >
          <Clock className={`w-4 h-4 shrink-0 ${mutedText}`} />
          <div className="min-w-0">
            <div className={`text-[10px] leading-tight truncate ${mutedText}`}>
              {snapshot?.etaBasis === 'live_rolling' ? 'Speed ETA' : 'ETA'}
            </div>
            <div className="text-xs sm:text-sm font-mono font-semibold tabular-nums truncate">
              {etaClockText ? `${etaPrimaryText} · ${etaClockText}` : etaPrimaryText}
            </div>
          </div>
        </button>

        {/* Distance Metric */}
        <div className={`col-span-4 pl-2.5 border-l flex items-center gap-2 min-w-0 ${hairline}`}>
          <svg
            viewBox="0 0 24 24"
            className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M7.5 3L3 21h7.5v-3.5h3V21H21L16.5 3h-3v4h-3V3H7.5zm3 7h3v4h-3v-4z" />
          </svg>
          <div className="min-w-0">
            <div className={`text-[10px] leading-tight ${mutedText}`}>Distance</div>
            <div className="text-xs sm:text-sm font-mono font-semibold tabular-nums truncate">
              {distanceText}
            </div>
          </div>
        </div>

        {/* Plan Route CTA */}
        <div className={`col-span-4 pl-2 border-l flex items-center justify-end ${hairline}`}>
          <button
            type="button"
            onClick={onOpenRoutePlanner}
            className={`w-full min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#17233A] border-[#293B5C] text-slate-100 hover:bg-[#1B2B47]'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
            }`}
          >
            <RouteIcon className="w-3.5 h-3.5 shrink-0" style={{ color: accentPrimary }} />
            <span className="truncate">{destinationLabel ? 'Route' : 'Plan Route'}</span>
          </button>
        </div>
      </div>

      {/* Speed-Adjusted ETA Calculation, Route Progress & Clean Stop Route Planner Bar */}
      {(snapshot || destinationLabel) && (
        <div className={`px-4 py-2.5 border-t space-y-2 text-[11px] ${hairline} ${subStripCls}`}>
          {snapshot && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium">
                  To <strong style={{ color: accentText }}>{destinationLabel || 'Destination'}</strong>
                </span>
                <span className={`font-mono tabular-nums shrink-0 ${mutedText}`}>
                  {snapshot.remainingDistanceKm.toFixed(1)} km &divide;{' '}
                  <strong style={{ color: accentText }}>
                    {snapshot.effectiveSpeedKmh.toFixed(0)} km/h
                  </strong>
                </span>
              </div>

              <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-[#1C2840]' : 'bg-slate-200'}`}>
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${Math.max(3, snapshot.progressPercent)}%`,
                    backgroundColor: accentPrimary,
                  }}
                />
              </div>

              <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${mutedText}`}>
                <span className="inline-flex items-center gap-1">
                  <Gauge className="w-3 h-3" style={{ color: accentPrimary }} />
                  <span>
                    {snapshot.etaBasis === 'live_rolling'
                      ? 'Adjusting live from your speed'
                      : snapshot.etaBasis === 'paused_avg'
                        ? 'Using recent rolling speed'
                        : 'Traffic baseline pace'}
                  </span>
                </span>
                {etaDiffVsTrafficMin !== null && Math.abs(etaDiffVsTrafficMin) >= 1 && (
                  <span
                    className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
                      etaDiffVsTrafficMin > 0
                        ? isDark
                          ? 'text-emerald-400'
                          : 'text-emerald-700'
                        : isDark
                          ? 'text-amber-300'
                          : 'text-amber-700'
                    }`}
                  >
                    {etaDiffVsTrafficMin > 0 ? (
                      <>
                        <TrendingUp className="w-3 h-3" />
                        <span>{etaDiffVsTrafficMin} min faster than traffic</span>
                      </>
                    ) : (
                      <>
                        <TrendingDown className="w-3 h-3" />
                        <span>+{Math.abs(etaDiffVsTrafficMin)} min slower than traffic</span>
                      </>
                    )}
                  </span>
                )}
              </div>
            </div>
          )}

          {weatherSummary && destinationLabel && (
            <div className={`flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t ${hairline} ${mutedText}`}>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-medium inline-flex items-center gap-1" style={{ color: accentText }}>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {weatherSummary.temperatureC.toFixed(0)}°C &middot; {weatherSummary.conditionLabel}
                  </span>
                </span>
                {weatherSummary.precipitationChancePct !== null && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <CloudRain className="w-3 h-3 text-sky-400" />
                    <span>{weatherSummary.precipitationChancePct}% rain</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Wind className="w-3 h-3" />
                  <span>{weatherSummary.windSpeedKmh} km/h</span>
                </span>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  weatherSummary.arrivesAfterSunset
                    ? isDark
                      ? 'text-amber-300'
                      : 'text-amber-700'
                    : isDark
                      ? 'text-sky-300'
                      : 'text-sky-700'
                }`}
              >
                {weatherSummary.arrivesAfterSunset ? (
                  <>
                    <Sunset className="w-3.5 h-3.5 text-amber-400" />
                    <span>Arriving after dark</span>
                  </>
                ) : (
                  <>
                    <Sunrise className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Daylight arrival</span>
                  </>
                )}
              </span>
            </div>
          )}

          {onStopRoutePlanner && (
            <div className={`flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t ${hairline}`}>
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {travelMode === 'DRIVING' && activeRouteHasTrafficData && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                      activeRouteTrafficDelayMin > 1
                        ? isDark
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-amber-100 text-amber-800'
                        : isDark
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {activeRouteTrafficDelayMin > 1
                      ? `+${activeRouteTrafficDelayMin} min traffic`
                      : 'Traffic clear'}
                  </span>
                )}
                {onToggleTraffic && (
                  <button
                    type="button"
                    onClick={onToggleTraffic}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer ${
                      showTraffic
                        ? isDark
                          ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                        : isDark
                          ? 'border-[#263552] bg-[#131D31] text-slate-300'
                          : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {showTraffic ? 'Traffic On' : 'Show Traffic'}
                  </button>
                )}
                {shorterDiffKm !== null && shorterDiffKm >= 0.15 && onUseShortestWay ? (
                  <button
                    type="button"
                    onClick={onUseShortestWay}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer ${
                      isDark
                        ? 'border-sky-500/45 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                        : 'border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100'
                    }`}
                    title="Switch to the shortest distance road route"
                  >
                    Short Way (-{shorterDiffKm.toFixed(1)} km)
                  </button>
                ) : isShortestRouteActive ? (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      isDark ? 'bg-sky-500/15 text-sky-300' : 'bg-sky-100 text-sky-800'
                    }`}
                  >
                    Shortest Way
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={onStopRoutePlanner}
                className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  isDark
                    ? 'border-rose-500/45 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                    : 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                }`}
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop Route Planner</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
