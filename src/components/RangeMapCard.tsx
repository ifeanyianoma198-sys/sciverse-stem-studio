import React, { useEffect, useState } from 'react';
import { Globe, ExternalLink, Loader2, MapPin } from 'lucide-react';
import { buildApiUrl, buildAiHeaders, parseJsonResponse } from '../lib/apiClient';

interface GeoPoint {
  lat: number;
  lon: number;
  country?: string;
  locality?: string;
  year?: number;
}

interface CountryCount {
  code: string;
  name: string;
  count: number;
}

interface GeoRangeResponse {
  taxonKey: number | null;
  totalOccurrences: number;
  points: GeoPoint[];
  topCountries: CountryCount[];
  gbifMapUrl: string;
}

const CLIENT_RANGE_CACHE = new Map<string, GeoRangeResponse>();

// Lightweight Natural-Earth continent silhouettes in equirectangular SVG coordinates:
// x = lon + 180 (0..360), y = 90 - lat (0..180)
const WORLD_LAND_POLYGONS: string[] = [
  // North & Central America
  '12,24 22,19 42,18 68,20 96,17 115,24 128,38 118,45 104,48 97,59 83,61 77,69 89,78 96,82 88,82 76,73 66,64 60,47 45,35 30,28 18,30',
  // Greenland
  '120,7 148,7 156,16 144,28 128,27 122,18',
  // South America
  '98,81 112,80 132,87 146,96 144,108 134,122 124,136 115,147 109,144 108,125 103,104 97,92',
  // Europe
  '169,36 184,22 204,19 224,22 232,33 216,42 202,49 188,52 174,52 170,45',
  // UK & Ireland islands
  '171,34 179,32 180,39 172,40',
  // Africa
  '164,56 186,54 205,58 214,68 231,79 228,96 218,112 205,125 196,124 191,105 186,88 171,84 162,72',
  // Madagascar
  '225,104 231,102 229,117 223,116',
  // Asia
  '216,22 248,16 296,15 338,20 352,25 340,36 322,38 308,49 301,60 286,74 282,86 270,74 257,80 248,68 232,68 220,56 215,40',
  // Maritime Southeast Asia (Sumatra/Java/Borneo/Philippines)
  '274,84 286,93 298,95 304,84 294,76',
  // Japan
  '316,44 326,40 328,53 317,56',
  // Australia & New Zealand
  '294,103 314,100 332,110 334,126 318,131 296,125 291,115',
  '346,125 356,124 353,138 343,137',
];

interface RangeMapCardProps {
  scientificName: string;
  commonName: string;
  gbifKey?: number;
  kingdom?: string;
}

export const RangeMapCard: React.FC<RangeMapCardProps> = ({
  scientificName,
  commonName,
  gbifKey,
  kingdom = 'Animalia',
}) => {
  const cacheKey = `${gbifKey || ''}|${scientificName.toLowerCase()}|${kingdom.toLowerCase()}`;
  const [range, setRange] = useState<GeoRangeResponse | null>(() => CLIENT_RANGE_CACHE.get(cacheKey) || null);
  const [loading, setLoading] = useState<boolean>(!CLIENT_RANGE_CACHE.has(cacheKey));
  const [hoveredPoint, setHoveredPoint] = useState<GeoPoint | null>(null);

  useEffect(() => {
    setHoveredPoint(null);
    const cached = CLIENT_RANGE_CACHE.get(cacheKey);
    if (cached) {
      setRange(cached);
      setLoading(false);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(buildApiUrl('/api/animals'), {
          method: 'POST',
          headers: buildAiHeaders(),
          body: JSON.stringify({
            action: 'geo_range',
            scientificName,
            commonName,
            gbifKey,
            kingdom,
          }),
        });
        const data = await parseJsonResponse<any>(res, 'Unable to load geographic range.');
        if (!cancelled && data?.range) {
          CLIENT_RANGE_CACHE.set(cacheKey, data.range);
          setRange(data.range);
        }
      } catch {
        if (!cancelled) {
          setRange({
            taxonKey: gbifKey || null,
            totalOccurrences: 0,
            points: [],
            topCountries: [],
            gbifMapUrl: gbifKey
              ? `https://www.gbif.org/species/${gbifKey}`
              : `https://www.gbif.org/species/search?q=${encodeURIComponent(scientificName)}`,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cacheKey, scientificName, commonName, gbifKey, kingdom]);

  const maxCountryCount = Math.max(1, ...(range?.topCountries || []).map((c) => c.count));

  return (
    <section className="bio-card-contain rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#22C55E] shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Wild Geographic Distribution &amp; GBIF Sightings Map
          </h3>
        </div>
        <div className="flex items-center gap-3 text-xs">
          {range && range.totalOccurrences > 0 && (
            <span className="font-mono tabular-nums font-semibold text-slate-600 dark:text-zinc-300">
              {range.totalOccurrences.toLocaleString()} occurrences
            </span>
          )}
          <a
            href={
              range?.gbifMapUrl ||
              (gbifKey
                ? `https://www.gbif.org/species/${gbifKey}`
                : `https://www.gbif.org/species/search?q=${encodeURIComponent(scientificName)}`)
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
          >
            <span>GBIF Global Map</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#11141B] p-6 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#22C55E]" />
          <span>Plotting verified global sighting coordinates for {scientificName}...</span>
        </div>
      ) : range && range.points.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-[#27272A] bg-[#080C12] overflow-hidden flex flex-col justify-between">
            <svg
              viewBox="0 0 360 175"
              className="w-full h-auto block select-none"
              role="img"
              aria-label={`Global geographic occurrence map for ${commonName}`}
            >
              <defs>
                <radialGradient id="rangeHeatDot" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#22C55E" stopOpacity="0.95" />
                  <stop offset="60%" stopColor="#10B981" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#22C55E" stopOpacity="0" />
                </radialGradient>
              </defs>
              {/* Ocean background & subtle graticule */}
              <rect x="0" y="0" width="360" height="175" fill="#080C12" />
              <line x1="0" y1="90" x2="360" y2="90" stroke="#1E293B" strokeWidth="0.45" strokeDasharray="3 3" />
              <line x1="180" y1="0" x2="180" y2="175" stroke="#1E293B" strokeWidth="0.45" strokeDasharray="3 3" />
              <line x1="0" y1="66.5" x2="360" y2="66.5" stroke="#172030" strokeWidth="0.3" />
              <line x1="0" y1="113.5" x2="360" y2="113.5" stroke="#172030" strokeWidth="0.3" />

              {/* Continents */}
              {WORLD_LAND_POLYGONS.map((pts, idx) => (
                <polygon
                  key={idx}
                  points={pts}
                  fill="#172130"
                  stroke="#27364D"
                  strokeWidth="0.6"
                  strokeLinejoin="round"
                />
              ))}

              {/* Plotted wild coordinate sightings */}
              {range.points.map((pt, idx) => {
                const cx = Math.max(4, Math.min(356, pt.lon + 180));
                const cy = Math.max(4, Math.min(170, 90 - pt.lat));
                const isActive = hoveredPoint === pt;
                return (
                  <g
                    key={`${pt.lat}_${pt.lon}_${idx}`}
                    onMouseEnter={() => setHoveredPoint(pt)}
                    onClick={() => setHoveredPoint(pt)}
                    className="cursor-pointer"
                  >
                    <circle cx={cx} cy={cy} r={isActive ? 6.5 : 4.6} fill="url(#rangeHeatDot)" />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 2.1 : 1.35}
                      fill={isActive ? '#FFFFFF' : '#4ADE80'}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="px-3.5 py-2 border-t border-white/10 bg-[#0D131D] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                {hoveredPoint ? (
                  <span className="font-mono tabular-nums">
                    {hoveredPoint.country || 'Wild Coordinate'}
                    {hoveredPoint.locality ? ` · ${hoveredPoint.locality}` : ''} ({hoveredPoint.lat}°,{' '}
                    {hoveredPoint.lon}°)
                    {hoveredPoint.year ? ` · ${hoveredPoint.year}` : ''}
                  </span>
                ) : (
                  <span>
                    Hover or tap any green occurrence marker ({range.points.length} sampled sites)
                  </span>
                )}
              </span>
              <span className="text-[10px] text-slate-400">Source: GBIF Occurrences</span>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Top Documented Countries / Regions
              </div>
              {range.topCountries.length > 0 ? (
                <div className="space-y-2">
                  {range.topCountries.slice(0, 6).map((c) => {
                    const pct = Math.max(8, Math.round((c.count / maxCountryCount) * 100));
                    return (
                      <div key={c.code} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                            {c.name}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-zinc-400 shrink-0">
                            {c.count.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1E2028] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#22C55E]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Regional observation breakdown is summarized directly on GBIF for this taxon.
                </p>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-zinc-400 pt-2 border-t border-slate-200 dark:border-[#27272A]">
              Wild sightings exclude flagged geospatial coordinate outliers.
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-zinc-400">
          <span>
            Live GPS occurrence coordinates are unavailable for this taxon (for example extinct or high-rank clades).
          </span>
          {range?.gbifMapUrl && (
            <a
              href={range.gbifMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#22C55E] hover:underline inline-flex items-center gap-1"
            >
              <span>Inspect Taxon Record</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}
    </section>
  );
};
