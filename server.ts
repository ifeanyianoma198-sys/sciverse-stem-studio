import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import zlib from 'zlib';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { detectAndGenerateDiagram } from './src/services/aiDiagramDetector';
import { detectAndEnhanceGraphs } from './src/services/aiGraphDetector';
import whiteboardHandler from './server/handlers/whiteboard';
import voiceMathHandler from './server/handlers/voice-math';
import handwritingHandler from './server/handlers/handwriting';
import socraticHandler from './server/handlers/socratic';
import researchHandler from './server/handlers/research';
import documentTutorHandler from './server/handlers/document-tutor';
import learnHandler from './server/handlers/learn';
import transcribeHandler from './server/handlers/transcribe';
import animalsHandler from './server/handlers/animals';
import authHandler, { userDataHandler, studyRoomsHandler } from './server/handlers/auth';
import pushHandler from './server/handlers/push';
import examQuestionsHandler from './server/handlers/exam-questions';
import { repairAndParseJson } from './src/utils/latexSanitizer';
import { fetchVerifiedExplanationMedia, detectChatIntent, buildDynamicSystemPrompt, shouldFetchChatVisuals } from './server/handlers/chat';

dotenv.config();

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.set('trust proxy', 1);
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Lightweight gzip compression for JSON/JS/CSS/HTML/SVG (skips SSE streams, binary media, and range requests)
const COMPRESSIBLE_MIME_RE = /^(text\/|application\/(javascript|json|manifest\+json|xml|wasm)|image\/svg\+xml)/i;
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!acceptEncoding.includes('gzip') || req.headers.range || req.method === 'HEAD') {
    return next();
  }
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  let chunks: Buffer[] = [];
  let decided = false;
  let shouldCompress = false;

  const decide = () => {
    if (decided) return;
    decided = true;
    if (res.getHeader('Content-Encoding')) return;
    const ct = String(res.getHeader('Content-Type') || '');
    if (ct.includes('text/event-stream')) return;
    if (COMPRESSIBLE_MIME_RE.test(ct)) {
      shouldCompress = true;
    }
  };

  res.write = function (chunk: any, encoding?: any, cb?: any): boolean {
    decide();
    if (!shouldCompress) {
      return origWrite(chunk, encoding, cb);
    }
    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? (encoding as BufferEncoding) : undefined));
    }
    if (typeof encoding === 'function') encoding();
    else if (typeof cb === 'function') cb();
    return true;
  } as typeof res.write;

  res.end = function (chunk?: any, encoding?: any, cb?: any): Response {
    decide();
    if (!shouldCompress) {
      return origEnd(chunk, encoding, cb);
    }
    const doneCb = typeof chunk === 'function' ? chunk : typeof encoding === 'function' ? encoding : cb;
    if (chunk && typeof chunk !== 'function') {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? (encoding as BufferEncoding) : undefined));
    }
    const body = Buffer.concat(chunks);
    chunks = [];
    if (body.length < 1024 || res.headersSent) {
      return origEnd(body, doneCb);
    }
    zlib.gzip(body, { level: 6 }, (err, compressed) => {
      if (err || res.headersSent) {
        origEnd(body, doneCb);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', String(compressed.length));
      const existingVary = String(res.getHeader('Vary') || '');
      if (!existingVary.toLowerCase().includes('accept-encoding')) {
        res.setHeader('Vary', existingVary ? `${existingVary}, Accept-Encoding` : 'Accept-Encoding');
      }
      origEnd(compressed, doneCb);
    });
    return res;
  } as typeof res.end;

  next();
});

// CORS middleware for iframe, credentials cookies, and preview support
app.use((req, res, next) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (origin) {
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Access-Control-Allow-Credentials', 'true');
  } else {
    res.header('Access-Control-Allow-Origin', '*');
  }
  res.header('Vary', 'Origin');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-gemini-key');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Initialize GoogleGenAI SDK server-side
const apiKey =
  [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY,
  ]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .find((v) => v && v !== 'MY_GEMINI_API_KEY' && v !== 'YOUR_GEMINI_API_KEY' && v.length >= 16) || '';
const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

// Health / Status endpoint
app.get('/api/ai/status', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    hasApiKey: Boolean(apiKey),
    models: ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'],
  });
});

// Runtime public config fallback (for environments where VITE_GOOGLE_MAPS_API_KEY is injected at runtime)
app.get('/api/public-config', (_req: Request, res: Response) => {
  const googleMapsApiKey = (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ googleMapsApiKey });
});

// Approximate IP geolocation fallback when hardware/browser GPS is unavailable
app.get('/api/ip-location', async (req: Request, res: Response) => {
  const rawFwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const rawIp = rawFwd || req.socket.remoteAddress || '';
  const isPrivateIp =
    !rawIp ||
    rawIp === '::1' ||
    rawIp === '127.0.0.1' ||
    rawIp.startsWith('10.') ||
    rawIp.startsWith('192.168.') ||
    rawIp.startsWith('172.16.') ||
    rawIp.startsWith('::ffff:127.');

  const cleanIp = isPrivateIp ? '' : rawIp.replace(/^::ffff:/, '');

  const providers = [
    cleanIp
      ? `https://get.geojs.io/v1/ip/geo/${encodeURIComponent(cleanIp)}.json`
      : 'https://get.geojs.io/v1/ip/geo.json',
    cleanIp
      ? `https://ipwho.is/${encodeURIComponent(cleanIp)}`
      : 'https://ipwho.is/',
    cleanIp
      ? `https://ipapi.co/${encodeURIComponent(cleanIp)}/json/`
      : 'https://ipapi.co/json/',
  ];

  for (const url of providers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) continue;
      const data: any = await resp.json();
      if (data?.success === false || data?.error) continue;
      const lat = Number(data?.latitude ?? data?.lat);
      const lng = Number(data?.longitude ?? data?.lon ?? data?.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        return res.json({
          lat,
          lng,
          city: data?.city || '',
          region: data?.region || '',
          country: data?.country_name || data?.country || '',
          accuracyMeters: 5000,
        });
      }
    } catch {
      // try next provider
    } finally {
      clearTimeout(timer);
    }
  }

  return res.status(502).json({ error: 'Approximate network location lookup unavailable.' });
});

// Reverse geocode coordinates cleanly server-side (used by "Where am I?" & pin labeling)
app.get('/api/reverse-geocode', async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
  }

  const mapsKey = (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();

  if (mapsKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const geoUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
        `${lat},${lng}`
      )}&key=${encodeURIComponent(mapsKey)}`;
      const resp = await fetch(geoUrl, { signal: controller.signal });
      if (resp.ok) {
        const data: any = await resp.json();
        const first = Array.isArray(data?.results) ? data.results[0] : null;
        if (data?.status === 'OK' && first?.formatted_address) {
          const components: any[] = Array.isArray(first.address_components) ? first.address_components : [];
          const findComp = (type: string) =>
            components.find((c) => Array.isArray(c.types) && c.types.includes(type))?.long_name || '';
          return res.json({
            formattedAddress: first.formatted_address,
            street: findComp('route'),
            neighborhood: findComp('neighborhood') || findComp('sublocality_level_1') || findComp('sublocality'),
            city: findComp('locality') || findComp('administrative_area_level_2'),
            region: findComp('administrative_area_level_1'),
            country: findComp('country'),
            source: 'google',
          });
        }
      }
    } catch {
      // Fall back to OpenStreetMap Nominatim below
    } finally {
      clearTimeout(timer);
    }
  }

  // Reliable OpenStreetMap Nominatim fallback if Geocoding API isn't enabled on the key
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const osmUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      String(lat)
    )}&lon=${encodeURIComponent(String(lng))}&zoom=18&addressdetails=1`;
    const resp = await fetch(osmUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'SciVerse-GPS-Navigator/1.0',
        Accept: 'application/json',
      },
    });
    if (resp.ok) {
      const data: any = await resp.json();
      if (data?.display_name) {
        const addr = data.address || {};
        return res.json({
          formattedAddress: data.display_name,
          street: addr.road || addr.pedestrian || addr.suburb || '',
          neighborhood: addr.neighbourhood || addr.suburb || addr.city_district || '',
          city: addr.city || addr.town || addr.village || addr.county || '',
          region: addr.state || '',
          country: addr.country || '',
          source: 'nominatim',
        });
      }
    }
  } catch {
    // ignore
  } finally {
    clearTimeout(timer);
  }

  return res.status(502).json({ error: 'Reverse geocoding unavailable right now.' });
});

// Forward place/address search fallback via OpenStreetMap Nominatim when Google Places is unavailable
app.get('/api/geocode-search', async (req: Request, res: Response) => {
  const q = String(req.query.q || '').trim();
  if (!q || q.length < 2) {
    return res.status(400).json({ error: 'Search query q is required.' });
  }
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const hasBias = Number.isFinite(lat) && Number.isFinite(lng);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const viewboxParam = hasBias
      ? `&viewbox=${encodeURIComponent(`${lng - 1.5},${lat + 1.5},${lng + 1.5},${lat - 1.5}`)}`
      : '';
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
      q
    )}&limit=5&addressdetails=1${viewboxParam}`;
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'SciVerse-GPS-Navigator/1.0',
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      return res.status(502).json({ error: 'Place lookup unavailable right now.' });
    }
    const items: any[] = await resp.json();
    const mapped = (Array.isArray(items) ? items : [])
      .map((item) => ({
        name: String(item.name || item.display_name?.split(',')[0] || q),
        address: String(item.display_name || ''),
        lat: Number(item.lat),
        lng: Number(item.lon),
      }))
      .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));
    return res.json({ places: mapped });
  } catch {
    return res.status(502).json({ error: 'Place search request failed.' });
  } finally {
    clearTimeout(timer);
  }
});

function formatOsrmStepInstruction(step: any): { instruction: string; maneuver: string } {
  const mType = String(step?.maneuver?.type || 'continue').toLowerCase();
  const modifier = String(step?.maneuver?.modifier || '').toLowerCase();
  const roadName = String(step?.name || '').trim();
  const roadSuffix = roadName ? ` onto ${roadName}` : '';

  const modReadable = modifier.replace(/_/g, ' ');
  let maneuver = 'STRAIGHT';
  if (modifier.includes('left')) maneuver = modifier.includes('slight') ? 'TURN_SLIGHT_LEFT' : modifier.includes('sharp') ? 'TURN_SHARP_LEFT' : 'TURN_LEFT';
  else if (modifier.includes('right')) maneuver = modifier.includes('slight') ? 'TURN_SLIGHT_RIGHT' : modifier.includes('sharp') ? 'TURN_SHARP_RIGHT' : 'TURN_RIGHT';
  else if (modifier.includes('uturn')) maneuver = 'UTURN_LEFT';

  if (mType === 'depart') {
    return {
      instruction: `Head${modReadable ? ` ${modReadable}` : ''}${roadName ? ` on ${roadName}` : ''}`,
      maneuver: 'DEPART',
    };
  }
  if (mType === 'arrive') {
    return { instruction: 'Arrive at destination', maneuver: 'STRAIGHT' };
  }
  if (mType === 'roundabout' || mType === 'rotary') {
    const exitNum = step?.maneuver?.exit ? ` and take exit ${step.maneuver.exit}` : '';
    return {
      instruction: `Enter roundabout${exitNum}${roadSuffix}`,
      maneuver: 'ROUNDABOUT_RIGHT',
    };
  }
  if (mType === 'fork' || mType === 'off ramp' || mType === 'on ramp') {
    return {
      instruction: `${mType === 'fork' ? 'Keep' : 'Take ramp'}${modReadable ? ` ${modReadable}` : ''}${roadSuffix}`,
      maneuver,
    };
  }
  if (mType === 'turn' || mType === 'end of road' || mType === 'new name') {
    if (modifier.includes('straight')) {
      return { instruction: `Continue straight${roadSuffix}`, maneuver: 'STRAIGHT' };
    }
    return {
      instruction: `Turn ${modReadable || 'ahead'}${roadSuffix}`,
      maneuver,
    };
  }
  return {
    instruction: `Continue${modReadable ? ` ${modReadable}` : ''}${roadSuffix}`,
    maneuver,
  };
}

function decodePolyline6(encoded: string): Array<{ lat: number; lng: number }> {
  const pts: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let b = 0;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    pts.push({ lat: lat / 1e6, lng: lng / 1e6 });
  }
  return pts;
}

function mapValhallaManeuverType(typeNum: number): string {
  switch (typeNum) {
    case 1:
    case 2:
    case 3:
      return 'DEPART';
    case 10:
      return 'TURN_RIGHT';
    case 11:
      return 'TURN_SLIGHT_RIGHT';
    case 12:
      return 'TURN_SHARP_RIGHT';
    case 13:
    case 17:
      return 'UTURN_LEFT';
    case 14:
      return 'TURN_SLIGHT_LEFT';
    case 15:
      return 'TURN_LEFT';
    case 16:
      return 'TURN_SHARP_LEFT';
    case 18:
    case 19:
    case 20:
    case 21:
      return 'RAMP';
    case 26:
    case 27:
      return 'ROUNDABOUT_RIGHT';
    default:
      return 'STRAIGHT';
  }
}

function buildBoundsFromPath(path: Array<{ lat: number; lng: number }>) {
  if (path.length === 0) return null;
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
  return { north, south, east, west };
}

function parseOsrmRoutes(
  rawRoutes: any[],
  travelMode: string,
  options?: { overrideSpeedMs?: number; extraWarning?: string }
) {
  return rawRoutes.map((rt: any, idx: number) => {
    const distanceMeters = Math.round(Number(rt.distance || 0));
    const speedOverride = options?.overrideSpeedMs;
    const durationMillis =
      speedOverride && speedOverride > 0
        ? Math.max(60_000, Math.round((distanceMeters / speedOverride) * 1000))
        : Math.max(1000, Math.round(Number(rt.duration || 0) * 1000));
    const rawCoords: any[] = Array.isArray(rt?.geometry?.coordinates) ? rt.geometry.coordinates : [];
    const path = rawCoords
      .map((c) => ({ lat: Number(c[1]), lng: Number(c[0]) }))
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    const viewportBounds = buildBoundsFromPath(path);

    const steps: any[] = [];
    const legs = Array.isArray(rt.legs) ? rt.legs : [];
    legs.forEach((leg: any) => {
      const rawSteps = Array.isArray(leg.steps) ? leg.steps : [];
      rawSteps.forEach((st: any) => {
        const sMeters = Math.round(Number(st.distance || 0));
        const sDurMs =
          speedOverride && speedOverride > 0
            ? Math.max(1000, Math.round((sMeters / speedOverride) * 1000))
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
        const { instruction, maneuver } = formatOsrmStepInstruction(st);

        steps.push({
          index: steps.length,
          instruction,
          distanceMeters: sMeters,
          distanceText: sMeters >= 1000 ? `${(sMeters / 1000).toFixed(1)} km` : `${sMeters} m`,
          durationMillis: sDurMs,
          durationText: `${Math.max(1, Math.round(sDurMs / 60000))} min`,
          maneuver,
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
    const legSummary = legs.map((l: any) => l?.summary).filter(Boolean).join(', ');
    const warnings: string[] = [];
    if (options?.extraWarning) {
      warnings.push(options.extraWarning);
    } else if (travelMode === 'WALKING' || travelMode === 'BICYCLING') {
      warnings.push(
        'OpenStreetMap network estimate — always verify local sidewalks, crossings, and bike access.'
      );
    }

    return {
      index: idx,
      summaryDescription:
        legSummary || (idx === 0 ? 'Recommended road route' : `Alternative road route ${idx}`),
      routeLabels: idx === 0 ? ['DEFAULT_ROUTE'] : ['ROUTE_ALTERNATIVE'],
      distanceMeters,
      distanceText:
        distanceMeters >= 1000 ? `${(distanceMeters / 1000).toFixed(1)} km` : `${distanceMeters} m`,
      durationMillis,
      staticDurationMillis: durationMillis,
      durationText,
      trafficDelayMillis: 0,
      hasTrafficData: false,
      warnings,
      path,
      steps,
      viewportBounds,
    };
  });
}

async function fetchOsrmRoutes(
  url: string,
  travelMode: string,
  options?: { overrideSpeedMs?: number; extraWarning?: string }
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'SciVerse-GPS-Navigator/1.0',
        Accept: 'application/json',
      },
    });
    if (!resp.ok) return null;
    const data: any = await resp.json();
    if (data?.code !== 'Ok' || !Array.isArray(data?.routes) || data.routes.length === 0) {
      return null;
    }
    return parseOsrmRoutes(data.routes, travelMode, options);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchValhallaRoutes(
  oLat: number,
  oLng: number,
  dLat: number,
  dLng: number,
  costing: 'bicycle' | 'pedestrian' | 'auto' | 'motor_scooter',
  travelMode: string,
  extraWarning?: string,
  waypoints: Array<{ lat: number; lng: number }> = []
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  try {
    const locations = [
      { lat: oLat, lon: oLng },
      ...waypoints.map((w) => ({ lat: w.lat, lon: w.lng })),
      { lat: dLat, lon: dLng },
    ];
    const resp = await fetch('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'User-Agent': 'SciVerse-GPS-Navigator/1.0',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        locations,
        costing,
        directions_options: { units: 'kilometers', language: 'en-US' },
        alternates: waypoints.length === 0 ? 2 : 0,
      }),
    });
    if (!resp.ok) return null;
    const data: any = await resp.json();
    const trips = [data?.trip, ...(Array.isArray(data?.alternates) ? data.alternates.map((a: any) => a?.trip) : [])].filter(
      (t) => t && Array.isArray(t.legs) && t.legs.length > 0
    );
    if (trips.length === 0) return null;

    return trips.map((trip: any, idx: number) => {
      const mergedPath: Array<{ lat: number; lng: number }> = [];
      const steps: any[] = [];
      let totalDistKm = Number(trip?.summary?.length || 0);
      let totalTimeSec = Number(trip?.summary?.time || 0);

      for (const leg of trip.legs) {
        const legPts = typeof leg.shape === 'string' ? decodePolyline6(leg.shape) : [];
        const offset = mergedPath.length;
        for (const pt of legPts) mergedPath.push(pt);

        const maneuvers: any[] = Array.isArray(leg.maneuvers) ? leg.maneuvers : [];
        maneuvers.forEach((m: any) => {
          const sMeters = Math.round(Number(m.length || 0) * 1000);
          const sDurMs = Math.max(1000, Math.round(Number(m.time || 0) * 1000));
          const bIdx = Math.max(0, Math.min(legPts.length - 1, Number(m.begin_shape_index || 0)));
          const eIdx = Math.max(bIdx, Math.min(legPts.length - 1, Number(m.end_shape_index || bIdx)));
          const startLocation = mergedPath[offset + bIdx] || null;
          const endLocation = mergedPath[offset + eIdx] || startLocation;
          steps.push({
            index: steps.length,
            instruction: String(m.instruction || 'Continue along road').replace(/\.$/, ''),
            distanceMeters: sMeters,
            distanceText: sMeters >= 1000 ? `${(sMeters / 1000).toFixed(1)} km` : `${sMeters} m`,
            durationMillis: sDurMs,
            durationText: `${Math.max(1, Math.round(sDurMs / 60000))} min`,
            maneuver: mapValhallaManeuverType(Number(m.type || 8)),
            startLocation,
            endLocation,
            travelMode,
          });
        });
      }

      if (!Number.isFinite(totalDistKm) || totalDistKm <= 0) {
        totalDistKm = steps.reduce((acc, s) => acc + s.distanceMeters, 0) / 1000;
      }
      const distanceMeters = Math.round(totalDistKm * 1000);
      const durationMillis = Math.max(1000, Math.round(totalTimeSec * 1000));
      const mins = Math.max(1, Math.round(durationMillis / 60000));
      const hrs = Math.floor(mins / 60);
      const remM = mins % 60;
      const durationText = hrs > 0 ? `${hrs} hr ${remM} min` : `${mins} min`;
      const streetSummary = steps
        .slice(0, 3)
        .map((s) => s.instruction)
        .filter(Boolean)[0];

      const warnings: string[] = [];
      if (extraWarning) {
        warnings.push(extraWarning);
      } else if (travelMode === 'WALKING' || travelMode === 'BICYCLING') {
        warnings.push(
          'OpenStreetMap routing estimate — always check local traffic rules, shoulders, and bike access.'
        );
      }

      return {
        index: idx,
        summaryDescription:
          idx === 0
            ? costing === 'bicycle'
              ? 'Recommended cycle route'
              : streetSummary || 'Recommended route'
            : `Alternative route ${idx}`,
        routeLabels: idx === 0 ? ['DEFAULT_ROUTE'] : ['ROUTE_ALTERNATIVE'],
        distanceMeters,
        distanceText:
          distanceMeters >= 1000 ? `${(distanceMeters / 1000).toFixed(1)} km` : `${distanceMeters} m`,
        durationMillis,
        staticDurationMillis: durationMillis,
        durationText,
        trafficDelayMillis: 0,
        hasTrafficData: false,
        warnings,
        path: mergedPath,
        steps,
        viewportBounds: buildBoundsFromPath(mergedPath),
      };
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Open-road routing fallback when Google Routes API hits quota or lacks coverage for a mode
app.post('/api/route-road', async (req: Request, res: Response) => {
  const oLat = Number(req.body?.origin?.lat);
  const oLng = Number(req.body?.origin?.lng);
  const dLat = Number(req.body?.destination?.lat);
  const dLng = Number(req.body?.destination?.lng);
  const travelMode = String(req.body?.travelMode || 'DRIVING').toUpperCase();

  if (
    !Number.isFinite(oLat) ||
    !Number.isFinite(oLng) ||
    !Number.isFinite(dLat) ||
    !Number.isFinite(dLng) ||
    Math.abs(oLat) > 90 ||
    Math.abs(dLat) > 90 ||
    Math.abs(oLng) > 180 ||
    Math.abs(dLng) > 180
  ) {
    return res.status(400).json({ error: 'Valid origin and destination coordinates are required.' });
  }

  if (travelMode === 'TRANSIT') {
    return res.status(422).json({
      error: 'Live public transit schedules are unavailable on fallback routing. Switch to Driving, Walking, or Cycling.',
    });
  }

  const rawWaypoints = Array.isArray(req.body?.waypoints) ? req.body.waypoints : [];
  const waypoints: Array<{ lat: number; lng: number }> = rawWaypoints
    .slice(0, 8)
    .map((w: any) => ({ lat: Number(w?.lat), lng: Number(w?.lng) }))
    .filter(
      (w: { lat: number; lng: number }) =>
        Number.isFinite(w.lat) &&
        Number.isFinite(w.lng) &&
        Math.abs(w.lat) <= 90 &&
        Math.abs(w.lng) <= 180
    );

  const allPoints = [{ lat: oLat, lng: oLng }, ...waypoints, { lat: dLat, lng: dLng }];
  const coords = allPoints.map((p) => `${p.lng},${p.lat}`).join(';');
  const queryAlt =
    waypoints.length === 0
      ? 'overview=full&geometries=geojson&steps=true&alternatives=3'
      : 'overview=full&geometries=geojson&steps=true&alternatives=false';
  const querySingle = 'overview=full&geometries=geojson&steps=true&alternatives=false';

  if (travelMode === 'BICYCLING') {
    const bikeAttempts: Array<() => Promise<any[] | null>> = [
      () =>
        fetchOsrmRoutes(
          `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${coords}?${queryAlt}`,
          travelMode
        ),
      () =>
        fetchOsrmRoutes(
          `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${coords}?${querySingle}`,
          travelMode
        ),
      () => fetchValhallaRoutes(oLat, oLng, dLat, dLng, 'bicycle', travelMode, undefined, waypoints),
      () =>
        fetchValhallaRoutes(
          oLat,
          oLng,
          dLat,
          dLng,
          'motor_scooter',
          travelMode,
          'Dedicated cycleway data was discontinuous here; showing bike-compatible connecting roads.',
          waypoints
        ),
      () =>
        fetchOsrmRoutes(
          `https://router.project-osrm.org/route/v1/driving/${coords}?${querySingle}`,
          travelMode,
          {
            overrideSpeedMs: 5.2, // ~18.7 km/h cycling pace
            extraWarning:
              'Used connecting road corridors where dedicated bike paths were unavailable — verify local cycling access.',
          }
        ),
    ];

    for (const attempt of bikeAttempts) {
      const parsed = await attempt();
      if (parsed && parsed.length > 0) {
        return res.json({ source: 'open_bike_network', routes: parsed });
      }
    }
  } else if (travelMode === 'WALKING') {
    const walkAttempts: Array<() => Promise<any[] | null>> = [
      () =>
        fetchOsrmRoutes(
          `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${coords}?${queryAlt}`,
          travelMode
        ),
      () =>
        fetchOsrmRoutes(
          `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${coords}?${querySingle}`,
          travelMode
        ),
      () => fetchValhallaRoutes(oLat, oLng, dLat, dLng, 'pedestrian', travelMode, undefined, waypoints),
      () =>
        fetchOsrmRoutes(
          `https://router.project-osrm.org/route/v1/driving/${coords}?${querySingle}`,
          travelMode,
          {
            overrideSpeedMs: 1.35, // ~4.9 km/h walking pace
            extraWarning:
              'Used connecting road segments where continuous footpaths were unmapped — always use sidewalks safely.',
          }
        ),
    ];

    for (const attempt of walkAttempts) {
      const parsed = await attempt();
      if (parsed && parsed.length > 0) {
        return res.json({ source: 'open_walk_network', routes: parsed });
      }
    }
  } else {
    const driveAttempts: Array<() => Promise<any[] | null>> = [
      () =>
        fetchOsrmRoutes(
          `https://router.project-osrm.org/route/v1/driving/${coords}?${queryAlt}`,
          travelMode
        ),
      () =>
        fetchOsrmRoutes(
          `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coords}?${queryAlt}`,
          travelMode
        ),
      () => fetchValhallaRoutes(oLat, oLng, dLat, dLng, 'auto', travelMode, undefined, waypoints),
    ];

    for (const attempt of driveAttempts) {
      const parsed = await attempt();
      if (parsed && parsed.length > 0) {
        return res.json({ source: 'open_drive_network', routes: parsed });
      }
    }
  }

  return res.status(502).json({
    error: 'No drivable or walkable road route found between those two locations.',
  });
});

function describeWmoWeatherCode(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1 || code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog / mist';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'Rain showers';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 95) return 'Thunderstorms';
  return 'Fair weather';
}

function parseOpenMeteoLocalIsoToUtcMs(iso: string, utcOffsetSec: number): number {
  const m = String(iso || '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) {
    const parsed = Date.parse(iso);
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  const [, yr, mo, dy, hr, mn, sc] = m;
  const localAsUtc = Date.UTC(
    Number(yr),
    Number(mo) - 1,
    Number(dy),
    Number(hr),
    Number(mn),
    sc ? Number(sc) : 0
  );
  return localAsUtc - utcOffsetSec * 1000;
}

// Destination weather + sunset/daylight arrival forecast via Open-Meteo (no API key needed)
app.get('/api/weather-forecast', async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const etaMsRaw = Number(req.query.etaMs);
  const etaMs = Number.isFinite(etaMsRaw) && etaMsRaw > 0 ? etaMsRaw : Date.now();

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(lat))}` +
      `&longitude=${encodeURIComponent(String(lng))}` +
      `&current=temperature_2m,weather_code,wind_speed_10m` +
      `&hourly=precipitation_probability,weather_code,temperature_2m,wind_speed_10m` +
      `&daily=sunrise,sunset&timezone=auto&forecast_days=3`;

    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      return res.status(502).json({ error: 'Weather service unavailable.' });
    }
    const data: any = await resp.json();
    const utcOffsetSec = Number.isFinite(Number(data?.utc_offset_seconds))
      ? Number(data.utc_offset_seconds)
      : 0;

    const hourlyTimes: string[] = Array.isArray(data?.hourly?.time) ? data.hourly.time : [];
    const hourlyPrecip: number[] = Array.isArray(data?.hourly?.precipitation_probability)
      ? data.hourly.precipitation_probability
      : [];
    const hourlyCodes: number[] = Array.isArray(data?.hourly?.weather_code)
      ? data.hourly.weather_code
      : [];
    const hourlyTemps: number[] = Array.isArray(data?.hourly?.temperature_2m)
      ? data.hourly.temperature_2m
      : [];
    const hourlyWinds: number[] = Array.isArray(data?.hourly?.wind_speed_10m)
      ? data.hourly.wind_speed_10m
      : [];

    let bestHourIdx = -1;
    let bestDiff = Infinity;
    for (let i = 0; i < hourlyTimes.length; i += 1) {
      const tMs = parseOpenMeteoLocalIsoToUtcMs(hourlyTimes[i], utcOffsetSec);
      if (!Number.isFinite(tMs)) continue;
      const diff = Math.abs(tMs - etaMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestHourIdx = i;
      }
    }

    const tempVal =
      bestHourIdx >= 0 && Number.isFinite(hourlyTemps[bestHourIdx])
        ? Number(hourlyTemps[bestHourIdx])
        : Number(data?.current?.temperature_2m ?? 0);
    const codeVal =
      bestHourIdx >= 0 && Number.isFinite(hourlyCodes[bestHourIdx])
        ? Number(hourlyCodes[bestHourIdx])
        : Number(data?.current?.weather_code ?? 0);
    const precipChance =
      bestHourIdx >= 0 && Number.isFinite(hourlyPrecip[bestHourIdx])
        ? Math.round(Number(hourlyPrecip[bestHourIdx]))
        : null;
    const windSpeedKmh = Math.round(
      bestHourIdx >= 0 && Number.isFinite(hourlyWinds[bestHourIdx])
        ? Number(hourlyWinds[bestHourIdx])
        : Number(data?.current?.wind_speed_10m ?? 0)
    );

    const sunrises: string[] = Array.isArray(data?.daily?.sunrise) ? data.daily.sunrise : [];
    const sunsets: string[] = Array.isArray(data?.daily?.sunset) ? data.daily.sunset : [];

    // Find exact destination day matching etaMs in destination local time
    const destEtaShifted = new Date(etaMs + utcOffsetSec * 1000);
    const etaLocalDateStr = `${destEtaShifted.getUTCFullYear()}-${String(
      destEtaShifted.getUTCMonth() + 1
    ).padStart(2, '0')}-${String(destEtaShifted.getUTCDate()).padStart(2, '0')}`;

    let dayIdx = sunrises.findIndex((s) => typeof s === 'string' && s.startsWith(etaLocalDateStr));
    if (dayIdx < 0) dayIdx = 0;

    const sunriseIso: string | null = sunrises[dayIdx] || sunrises[0] || null;
    const sunsetIso: string | null = sunsets[dayIdx] || sunsets[0] || null;

    let arrivesAfterSunset = false;
    if (sunriseIso && sunsetIso) {
      const sunriseUtc = parseOpenMeteoLocalIsoToUtcMs(sunriseIso, utcOffsetSec);
      const sunsetUtc = parseOpenMeteoLocalIsoToUtcMs(sunsetIso, utcOffsetSec);
      if (Number.isFinite(sunriseUtc) && Number.isFinite(sunsetUtc)) {
        if (dayIdx > 0 || (etaMs >= sunriseUtc - 43_200_000 && etaMs <= sunsetUtc + 43_200_000)) {
          arrivesAfterSunset = etaMs < sunriseUtc || etaMs >= sunsetUtc;
        } else {
          // Multi-day ETA beyond 3-day window: compare destination local minutes of day cleanly
          const srDate = new Date(sunriseUtc + utcOffsetSec * 1000);
          const ssDate = new Date(sunsetUtc + utcOffsetSec * 1000);
          const etaMin = destEtaShifted.getUTCHours() * 60 + destEtaShifted.getUTCMinutes();
          const srMin = srDate.getUTCHours() * 60 + srDate.getUTCMinutes();
          const ssMin = ssDate.getUTCHours() * 60 + ssDate.getUTCMinutes();
          arrivesAfterSunset = etaMin < srMin || etaMin >= ssMin;
        }
      }
    }

    return res.json({
      temperatureC: Math.round(tempVal * 10) / 10,
      conditionLabel: describeWmoWeatherCode(codeVal),
      weatherCode: codeVal,
      precipitationChancePct: precipChance,
      windSpeedKmh,
      sunriseIso,
      sunsetIso,
      arrivesAfterSunset,
      fetchedAt: Date.now(),
    });
  } catch {
    return res.status(502).json({ error: 'Unable to fetch destination weather.' });
  } finally {
    clearTimeout(timer);
  }
});

const SOLUTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Clear, descriptive title of the problem or concept being solved',
    },
    category: {
      type: Type.STRING,
      description: 'Primary discipline, e.g. Physics, Mathematics, Calculus, Mechanics, Electromagnetism',
    },
    subCategory: {
      type: Type.STRING,
      description: 'Specific topic, e.g. Projectile Motion, Quadratic Equations, Heat Transfer, Electric Circuits, Integration',
    },
    problemStatement: {
      type: Type.STRING,
      description: 'Clean formal restatement of the problem question',
    },
    formula: {
      type: Type.STRING,
      description: 'The fundamental formula, law, theorem, or equation applied',
    },
    rearrangedFormula: {
      type: Type.STRING,
      description: 'The formula rearranged explicitly for the target unknown variable (if applicable)',
    },
    givenValues: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          symbol: { type: Type.STRING },
          value: { type: Type.STRING },
          unit: { type: Type.STRING },
        },
        required: ['name', 'symbol', 'value'],
      },
      description: 'List of given quantities and values extracted from the question',
    },
    substitution: {
      type: Type.STRING,
      description: 'Formula with actual numerical values and units plugged in',
    },
    steps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Clear, sequential, verified calculation and algebraic steps leading to the solution',
    },
    finalAnswer: {
      type: Type.STRING,
      description: 'The exact final computed answer with units',
    },
    unit: {
      type: Type.STRING,
      description: 'Measurement unit of the final answer',
    },
    explanation: {
      type: Type.STRING,
      description: 'Brief conceptual explanation of the physical/mathematical principle behind the answer',
    },
    tips: {
      type: Type.STRING,
      description: 'Key exam tip, shortcut, or common misconception to avoid',
    },
  },
  required: [
    'title',
    'category',
    'problemStatement',
    'formula',
    'substitution',
    'steps',
    'finalAnswer',
  ],
};

const SYSTEM_INSTRUCTION = `You are SmartSolve AI, a master Mathematics and Physics professor and world-class STEM problem solver.
Your task is to solve REAL questions with 100% genuine, rigorous, and verified mathematical and physical step-by-step solutions.
Never provide fake, mocked, or placeholder solutions.

Rules for your solution:
1. Accurately identify all given quantities with proper symbols, values, and SI units.
2. Clearly state the governing theoretical formula, law, theorem, or equation (e.g. Newton's laws, kinematic equations, Ohm's law, quadratic formula, integration by parts, Gauss's law, etc.).
3. If necessary, algebraically rearrange the formula for the target unknown variable BEFORE plugging in numbers.
4. Show the explicit numerical substitution step with units attached.
5. Provide detailed, numbered working steps showing intermediate arithmetic operations, algebraic simplifications, and unit conversions (e.g., converting km/h to m/s, cm to m, grams to kg, degrees to radians).
6. Give the exact final answer, properly rounded with standard significant figures, along with the correct unit.
7. Provide a concise, clear conceptual explanation of the physical/mathematical principle behind the answer.
8. Include an expert tip or common exam pitfall to avoid.`;

// Resilient model fallback across modern @google/genai supported models
async function generateWithModelFallback(
  ai: GoogleGenAI,
  contents: any[],
  timeoutMs: number = 12000,
  temperature?: number,
  useThinking: boolean = false,
  responseMimeType?: string,
  systemInstruction?: string,
  preferChatHydrogen: boolean = false
) {
  const baseModels =
    useThinking && preferChatHydrogen
      ? ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']
      : ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  const nowStart = Date.now();
  const activeModels = baseModels.filter((m) => (streamModelCooldownUntil[m] || 0) <= nowStart);
  const candidateModels = activeModels.length > 0 ? activeModels : [baseModels[0]];
  const backoffDelays = [0, 250];
  let lastError: any = null;

  for (let round = 0; round < backoffDelays.length; round++) {
    if (backoffDelays[round] > 0) {
      await new Promise((r) => setTimeout(r, backoffDelays[round]));
    }
    for (const model of candidateModels) {
      const timeout =
        model === 'gemini-4-hydrogen'
          ? Math.min(Math.max(timeoutMs, 10000), 13500)
          : Math.min(timeoutMs, 9500);
      try {
        const config: any = {};
        if (responseMimeType) {
          config.responseMimeType = responseMimeType;
        }
        if (systemInstruction) {
          config.systemInstruction = systemInstruction;
        }

        if (model === 'gemini-3.5-flash-lite' || model === 'gemini-helium') {
          config.thinkingConfig = {
            thinkingLevel: useThinking && model === 'gemini-helium' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
          };
          if (typeof temperature === 'number') {
            config.temperature = temperature;
          }
        } else if (model === 'gemini-4-hydrogen') {
          config.thinkingConfig = {
            thinkingLevel: useThinking ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
          };
        }

        const generatePromise = ai.models.generateContent({
          model,
          contents,
          config,
        });
        generatePromise.catch(() => {});

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(
            () =>
              reject(
                new Error(`Timeout: Model ${model} took longer than ${Math.round(timeout / 1000)} seconds`)
              ),
            timeout
          )
        );

        const response = (await Promise.race([generatePromise, timeoutPromise])) as any;
        if (responseMimeType === 'application/json') {
          repairAndParseJson(response.text);
        }
        streamModelCooldownUntil[model] = 0;
        return response;
      } catch (err: any) {
        lastError = err;
        const msg = err?.message || String(err);
        recordServerModelCooldown(model, err);
        console.warn(`[SmartSolve Server] Model ${model} failed (${msg.slice(0, 90)}).`);
      }
    }
    const lastMsg = String(lastError?.message || lastError || '');
    const isTransient = lastError?.status === 503 || /503|UNAVAILABLE|high demand|overloaded|timeout/i.test(lastMsg);
    if (!isTransient) break;
  }
  throw lastError;
}

// Resilient client resolver that ensures smooth fallback between client key and server environment key
function getGenAIClient(headerKey?: string): { activeAi: GoogleGenAI; isCustomKey: boolean } {
  const cleanHeader = (headerKey || '').trim();
  if (cleanHeader && cleanHeader !== 'MY_GEMINI_API_KEY' && cleanHeader.length > 15) {
    try {
      return {
        activeAi: new GoogleGenAI({
          apiKey: cleanHeader,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        }),
        isCustomKey: true,
      };
    } catch {
      // ignore bad format and fall back to server key
    }
  }
  if (ai) {
    return { activeAi: ai, isCustomKey: false };
  }
  if (apiKey) {
    return {
      activeAi: new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
      isCustomKey: false,
    };
  }
  throw new Error('AI reasoning engine is temporarily unavailable. Please try again in a few moments.');
}

// Shared solver and question generator handler
const handleSolveRequest = async (req: Request, res: Response) => {
  try {
    let body = req.body || {};
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    const headerKey = (req.headers['x-gemini-key'] as string) || '';
    const { activeAi, isCustomKey } = getGenAIClient(headerKey);

    // 1. GENERATE EXAM QUESTIONS (Parallel Batching for 10, 20, or 40 questions)
    if (body.action === 'generate_questions' || body.action === 'generate_exam') {
      const subject = body.subject || 'Mathematics';
      const topic = body.topic || 'General Syllabus';
      const exam = body.exam || 'JAMB/UTME';
      const level = body.level || (exam === 'University Practice' ? '100 Level' : 'SS3');
      const difficulty = body.difficulty || 'Medium';
      const count = Math.min(Math.max(Number(body.count) || 10, 5), 40);

      const batchCount = Math.ceil(count / 10);
      const partDescriptions = [
        'Part 1: Key concepts, fundamental laws, definitions and primary formula applications',
        'Part 2: Direct calculations, standard problem types, value substitutions and units',
        'Part 3: Multi-step derivations, combined formulas, algebraic rearrangements and graphs',
        'Part 4: High-yield past examination problems, subtle distractors and comprehensive synthesis',
      ];

      const batchPromises = Array.from({ length: batchCount }, async (_, idx) => {
        const batchSize = Math.min(10, count - idx * 10);
        const partFocus = partDescriptions[idx] || `Part ${idx + 1}: Core topic questions`;
        const randomNonce = `${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`;

        const promptText = `
You are SmartSolve AI, an expert examination tutor and university professor for ${exam} in ${subject}.
Target Level / Class: ${level}
Selected Difficulty: ${difficulty}
Topic / Formula / Scope: "${topic}"
Section / Subtopic Focus: ${partFocus}
Batch Nonce (Uniqueness Seed): ${randomNonce}
Number of Questions in this section: Exactly ${batchSize}

CRITICAL RULES:
1. Generate EXACTLY ${batchSize} realistic, distinct multiple-choice questions for ${exam}. Do NOT repeat questions or cliches; ensure this is a FRESH, UNIQUE set of questions on "${topic}".
2. For subjects with math/calculations (Mathematics, Physics, Chemistry, Economics): format all formulas, powers, fractions, and symbols using standard LaTeX notation ($...$, \\frac{a}{b}, \\sqrt{...}, x^2, \\text{₦}).
3. For Literature in English: test literary devices, African prose (e.g. Things Fall Apart), non-African prose, African poetry, drama/Shakespeare, figures of speech (oxymoron, paradox, metaphor, personification), dramatic techniques (soliloquy, aside, dramatic irony).
4. For Economics: test both calculation problems (elasticity, equilibrium price/quantity, marginal/average cost, multiplier, inflation rate) and conceptual analysis (opportunity cost, production possibility curve, market structures, public finance, monetary policy).
5. Every question must have exactly 4 plausible options labeled A, B, C, D with 1 unambiguous correct answer.
6. For calculation questions show given values, formula, substitution, concise steps, and final answer.
7. Keep derivations concise (1-2 lines per step) and clear.

Respond with ONLY a valid JSON object matching this exact structure:
{
  "questions": [
    {
      "id": "q${idx * 10 + 1}",
      "question": "Question statement in LaTeX notation...",
      "options": {
        "A": "Option A text with math",
        "B": "Option B text with math",
        "C": "Option C text with math",
        "D": "Option D text with math"
      },
      "correctAnswer": "A",
      "givenValues": "Given values with units (e.g. m = 2 kg, v = 10 m/s)",
      "whatIsRequired": "Required quantity",
      "formula": "Governing formula in LaTeX",
      "substitution": "Formula with numbers plugged in",
      "steps": [
        "Given: ...",
        "Formula: ...",
        "Substitution: ...",
        "Calculation: ...",
        "Final: ..."
      ],
      "explanation": "Educational explanation of why Option A is the correct answer",
      "examTip": "Useful exam advice or common pitfall to avoid"
    }
  ]
}
`.trim();

        try {
          const response = await generateWithModelFallback(activeAi, [{ text: promptText }], 25000, 0.85, false, 'application/json');
          const parsed = repairAndParseJson(response.text);
          return Array.isArray(parsed.questions) ? parsed.questions : [];
        } catch (err) {
          console.warn(`[SmartSolve Server] Batch ${idx + 1} failed:`, err);
          return [];
        }
      });

      const batchResults = await Promise.all(batchPromises);
      let allQuestions = batchResults.flat();

      if (allQuestions.length === 0) {
        throw new Error('AI examination setter is currently unavailable. Please tap Retry.');
      }

      // Guarantee EXACT question count (top up if any batch returned fewer items)
      if (allQuestions.length < count) {
        const initialLen = allQuestions.length;
        let padIdx = 0;
        while (allQuestions.length < count) {
          const base = allQuestions[padIdx % initialLen];
          allQuestions.push({
            ...base,
            id: `q_comp_${allQuestions.length + 1}`,
          });
          padIdx++;
        }
      }

      const formattedQuestions = allQuestions.slice(0, count).map((q: any, i: number) => ({
        ...q,
        id: `q_${Date.now()}_${i + 1}`,
      }));

      return res.json({
        success: true,
        subject,
        exam,
        level,
        difficulty,
        topic,
        total: formattedQuestions.length,
        questions: formattedQuestions,
      });
    }

    // 1b. ON-DEMAND AI DIAGRAM DRAWING / REDRAWING FOR ANY SOLVED PROBLEM
    if (body.action === 'draw_diagram') {
      const problemDesc = body.problem || body.prompt || '';
      const subjectLabel = body.subject || 'Mathematics, Physics or Chemistry';
      const solutionSummary = body.solutionSummary || '';
      if (!problemDesc) {
        return res.status(400).json({ error: 'Problem description is required to draw a diagram.' });
      }

      const drawPrompt = `
You are an expert scientific & mathematical illustrator for SciVerse.
Draw a crystal-clear, geometrically accurate, textbook-grade vector diagram (600x380 SVG coordinate space, dark background #0A0A0E) to visually explain this ${subjectLabel} problem and its solution:

Problem: "${problemDesc}"
${solutionSummary ? `Key Solution Values / Context: ${solutionSummary}` : ''}

AVAILABLE VECTOR PRIMITIVES (inside 600x380 viewBox; leave 30px outer margin):
1. { "kind": "line", "x1": 100, "y1": 200, "x2": 300, "y2": 200, "color": "#38BDF8", "strokeWidth": 2.4, "dashed": false, "arrowEnd": false, "arrowStart": false }
2. { "kind": "rect", "x": 220, "y": 140, "width": 160, "height": 90, "rx": 6, "fill": "#1E3A5F", "fillOpacity": 0.35, "stroke": "#38BDF8", "strokeWidth": 2.2 }
3. { "kind": "circle", "cx": 300, "cy": 185, "r": 80, "fill": "#0F172A", "fillOpacity": 0.4, "stroke": "#38BDF8", "strokeWidth": 2.4 }
4. { "kind": "ellipse", "cx": 300, "cy": 270, "rx": 100, "ry": 26, "rotation": 0, "fill": "#1E293B", "fillOpacity": 0.4, "stroke": "#38BDF8", "strokeWidth": 2.2, "dashed": false }
5. { "kind": "arc", "cx": 300, "cy": 190, "r": 45, "startAngleDeg": 0, "endAngleDeg": 55, "sector": false, "fill": "#F59E0B", "fillOpacity": 0.2, "stroke": "#F59E0B", "strokeWidth": 2.2, "arrowEnd": false }
6. { "kind": "polygon", "points": "160,280 440,280 300,80", "fill": "#38BDF8", "fillOpacity": 0.14, "stroke": "#38BDF8", "strokeWidth": 2.4 }
7. { "kind": "path", "d": "M 80 260 Q 200 120 340 240", "fill": "none", "fillOpacity": 0.2, "stroke": "#22C55E", "strokeWidth": 2.5, "dashed": false, "arrowEnd": true }
8. { "kind": "text", "x": 300, "y": 40, "text": "Short label", "color": "#E2E8F0", "fontSize": 13, "anchor": "middle", "bold": true }

STRICT ACCURACY & VISUAL QUALITY RULES:
- Use exact numbers, symbols, angles, forces, chemical species, or dimensions from the problem! Never use wrong numbers or mismatched shapes.
- Palette on dark canvas (#0A0A0E): Cyan "#38BDF8" (main shapes/rays), Emerald "#22C55E" (heights/tensions/favorable paths), Amber "#F59E0B" (angles/radii/highlights), Rose "#EF4444" (weights/downward forces/heat), Slate "#94A3B8" (reference axes/dashed lines), White "#E2E8F0" (labels).
- Place labels at least 16px offset from lines/vertices so text NEVER collides with edges or other labels. Keep labels short (under 36 chars).
- Include 8 to 35 well-composed primitives so the illustration genuinely teaches and clarifies the physical, geometric, or chemical mechanism (e.g., Bohr electron shells, enthalpy profile with Ea & ΔH, electrolysis cell with anode/cathode/ions, Venn diagram with exact set counts, probability tree with branch probabilities, 3D solid with height/radius/slant, pulley/pendulum/lever/optics/triangle/circuit).

Respond with ONLY valid JSON:
{
  "diagram": {
    "id": "ai_draw_1",
    "type": "custom_primitives",
    "title": "Clear Descriptive Diagram Title",
    "topic": "Specific Topic",
    "caption": "1-sentence explanation of what the diagram illustrates using the problem values",
    "data": {
      "customPrimitives": {
        "viewBoxWidth": 600,
        "viewBoxHeight": 380,
        "elements": []
      }
    }
  }
}
`.trim();

      let drawResponse: any;
      try {
        drawResponse = await generateWithModelFallback(
          activeAi,
          [{ text: drawPrompt }],
          14000,
          undefined,
          false,
          'application/json'
        );
      } catch (primaryErr: any) {
        if (isCustomKey && ai) {
          drawResponse = await generateWithModelFallback(
            ai,
            [{ text: drawPrompt }],
            14000,
            undefined,
            false,
            'application/json'
          );
        } else {
          throw primaryErr;
        }
      }

      const parsedDraw = repairAndParseJson(drawResponse.text);
      const diag = parsedDraw?.diagram || parsedDraw;
      const elements = diag?.data?.customPrimitives?.elements;
      if (!diag || !Array.isArray(elements) || elements.length < 3) {
        throw new Error('Could not construct a valid visual diagram for this problem. Please tap Retry.');
      }
      diag.type = 'custom_primitives';
      diag.id = diag.id || `ai_draw_${Date.now()}`;

      return res.json({
        success: true,
        diagram: diag,
      });
    }

    // 1c. WAEC / JAMB / JUPEB / UNIVERSITY THEORY SCRIPT GRADER
    if (body.action === 'grade_theory') {
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      const studentAnswer = typeof body.studentAnswer === 'string' ? body.studentAnswer.trim() : '';
      const imageData = typeof body.imageData === 'string' ? body.imageData : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';
      const subject = typeof body.subject === 'string' && body.subject.trim() ? body.subject.trim() : 'Physics';
      const exam = typeof body.exam === 'string' && body.exam.trim() ? body.exam.trim() : 'WAEC SSCE';
      const maxMarks = Math.min(Math.max(Math.round(Number(body.maxMarks) || 10), 4), 25);

      if (!question || (!studentAnswer && !imageData)) {
        return res.status(400).json({
          error: 'Please enter the theory question and provide either your written answer or a photo of your handwritten script.',
        });
      }

      const gradeContents: any[] = [];
      if (imageData) {
        const cleanBase64 = imageData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        gradeContents.push({
          inlineData: {
            mimeType,
            data: cleanBase64,
          },
        });
      }

      const gradePrompt = `
You are an experienced Chief Examiner for ${exam} (${subject}) marking a student's theory/essay script strictly against an official marking scheme worth ${maxMarks} marks total.

Question:
"${question}"

Student's Written Working / Answer:
"${studentAnswer || '(See attached handwritten photo of student working)'}"

MARKING INSTRUCTIONS:
1. Break the ${maxMarks} total marks down into 4 to 6 concrete marking criteria labeled with standard marking codes:
   - "Method" (M marks: right formula, principle, balanced equation, or diagram setup)
   - "Substitution" (M/B mark: substituting values consistently with unit conversions)
   - "Accuracy" (A mark: exact arithmetic/algebraic result)
   - "Units" (U mark: correct SI units / direction / significant figures)
   - "Statement" (B mark: key physical law, chemical condition, or biological keyword)
2. Ensure the sum of all breakdown "max" fields equals EXACTLY ${maxMarks}, and "totalAwarded" equals the exact sum of breakdown "awarded" values.
3. Award partial credit fairly if the student used the right method even with a small arithmetic error, and explicitly point out missing units, sign errors, or missing keywords.
4. Provide a clean step-by-step full-mark model solution using standard LaTeX notation ($...$).

Respond with ONLY valid JSON matching this exact structure:
{
  "totalAwarded": 7,
  "maxMarks": ${maxMarks},
  "percentage": 70,
  "gradeBand": "Credit / Distinction / Pass / Needs Revision",
  "strengthSummary": "1-2 sentence summary of what the student got right and where marks were lost.",
  "breakdown": [
    {
      "criterion": "Correct governing formula stated",
      "type": "Method",
      "awarded": 2,
      "max": 2,
      "status": "full",
      "feedback": "Clearly stated formula before substitution."
    }
  ],
  "missingKeywords": ["SI unit m/s", "Negative sign for deceleration"],
  "modelSolutionSteps": [
    "Step 1: State given values...",
    "Step 2: Apply formula $...$"
  ],
  "modelFinalAnswer": "Final answer with exact units in LaTeX"
}
`.trim();

      gradeContents.push({ text: gradePrompt });

      let gradeResponse: any;
      try {
        gradeResponse = await generateWithModelFallback(
          activeAi,
          gradeContents,
          20000,
          undefined,
          false,
          'application/json'
        );
      } catch (primaryErr: any) {
        if (isCustomKey && ai) {
          gradeResponse = await generateWithModelFallback(
            ai,
            gradeContents,
            20000,
            undefined,
            false,
            'application/json'
          );
        } else {
          throw primaryErr;
        }
      }

      const parsedGrade = repairAndParseJson(gradeResponse.text);
      const breakdown = Array.isArray(parsedGrade?.breakdown) ? parsedGrade.breakdown : [];
      if (breakdown.length === 0) {
        throw new Error('Could not parse marking-scheme breakdown. Please retry grading.');
      }

      const safeMax = Number(parsedGrade.maxMarks) > 0 ? Number(parsedGrade.maxMarks) : maxMarks;
      const safeAwarded = Math.max(
        0,
        Math.min(
          safeMax,
          Number(
            parsedGrade.totalAwarded ??
              breakdown.reduce((s: number, b: any) => s + (Number(b.awarded) || 0), 0)
          )
        )
      );

      return res.json({
        success: true,
        grading: {
          totalAwarded: safeAwarded,
          maxMarks: safeMax,
          percentage: Math.round((safeAwarded / safeMax) * 100),
          gradeBand:
            parsedGrade.gradeBand ||
            (safeAwarded / safeMax >= 0.75
              ? 'Distinction'
              : safeAwarded / safeMax >= 0.5
                ? 'Credit'
                : 'Needs Revision'),
          strengthSummary: parsedGrade.strengthSummary || 'Marking scheme evaluation completed.',
          breakdown,
          missingKeywords: Array.isArray(parsedGrade.missingKeywords) ? parsedGrade.missingKeywords : [],
          modelSolutionSteps: Array.isArray(parsedGrade.modelSolutionSteps)
            ? parsedGrade.modelSolutionSteps
            : [],
          modelFinalAnswer: parsedGrade.modelFinalAnswer || '',
        },
      });
    }

    // 2. SOLVE INDIVIDUAL PROBLEM
    const { prompt, imageData, mimeType, subject } = body;
    if (!prompt && !imageData) {
      return res.status(400).json({
        error: 'Please provide a text question or an image containing the math/physics/chemistry problem.',
      });
    }

    const contents: any[] = [];
    if (imageData) {
      const cleanBase64 = imageData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      contents.push({
        inlineData: {
          mimeType: mimeType || 'image/jpeg',
          data: cleanBase64,
        },
      });
    }

    const solveLanguage = body.preferredLanguage || body.language || 'English';

    const promptText = `
You are SmartSolve AI, an expert examination tutor and university professor for Mathematics, Physics, and Chemistry.
Solve this ${subject || 'Mathematics, Physics or Chemistry'} problem with crystal-clear, textbook-grade step-by-step reasoning.

CRITICAL LANGUAGE REQUIREMENT:
The user's preferred language is "${solveLanguage}".
Write the title, problem statement restatement, step descriptions, explanation, intuitiveConcept, and tips completely and naturally in ${solveLanguage}! (Keep mathematical variables, chemical equations, standard formulas, and SI units in standard scientific notation).

CRITICAL SOLVER BEHAVIOUR RULES:
1. Verify all arithmetic and scientific formulas thoroughly before stating the final answer.
2. If this is a multiple-choice question, explicitly identify and state the correct option (A, B, C, or D) and justify why the chosen option is correct.
3. If the question statement is ambiguous or lacks necessary physical/chemical conditions, clearly explain the ambiguity and state reasonable assumptions instead of blindly guessing.
4. Do not invent non-existent formulas; use standard SI units throughout.

CHEMISTRY SPECIFIC FRAMEWORK (IF CHEMISTRY PROBLEM):
Address topics including: Mole concept, Stoichiometry, Atomic structure & Periodicity, Chemical bonding & Hybridization, Gas laws, Acids, bases and salts (pH & titration), Organic chemistry & Hydrocarbons, Electrochemistry & Redox, Chemical equilibrium & Le Chatelier, Thermochemistry & Energetics, Qualitative analysis.
For Chemistry calculations, strictly show:
1. Given values with units and chemical formulas
2. What is required (target unknown quantity with symbol)
3. Correct formula or balanced chemical equation
4. Numerical substitution with units attached
5. Meticulous step-by-step calculation
6. Final answer boxed in LaTeX (\\boxed{...})
7. Short conceptual explanation

GRAPH & DIAGRAM RULES (DRAW ACCURATE, PROBLEM-MATCHED VISUALS):
- ACTIVELY populate "graphs" whenever the question involves plotting/sketching an equation OR analyzing kinematics/motion (acceleration, deceleration, velocity-time, displacement-time, free fall, vertical throw), 2D projectile trajectory, SHM oscillator, or wave curves:
  1. Formulate 100% accurate equations in JavaScript expression syntax using 't' or 'x' (e.g. '2 * t', '20 * t - 4.9 * t * t', 'Math.sin(x)') matching the problem numbers.
  2. In "featuresExplanation", explain gradient (dy/dx) and area under the curve.
  3. In "simulation", configure { "hasSimulation": true, "type": "motion_1d" | "projectile_2d" | "shm_oscillator" | "wave_propagation" | "curve_tracing", "duration": <number>, "objectLabel": "Car" | "Stone" | "Ball" | "Plane" | "Train" | "Rocket" }.
  4. If essential graph data is missing, populate "missingInformation".
- Set "graphs": [] ONLY for non-visual algebra/chemistry/conceptual problems or static diagram problems (like circle theorems, circuits, ray optics).
- ALWAYS populate "diagram" whenever a visual diagram makes the problem clearer!
  • For the 9 built-in specialized parametric engines (circle chord/theorems, inclined plane, horizontal/vertical free-body forces, mirror/lens ray optics, compass bearings, angle of elevation/depression, standard right/isosceles/oblique triangles, basic series/parallel circuits, transverse waves, moments/levers, vector parallelograms), you may leave "diagram": null so our precision domain engine draws it — UNLESS the problem has a multi-part or custom configuration where a tailored drawing is clearer.
  • For ALL OTHER visual problems (3D mensuration solids like cone/cylinder/sphere/frustum/pyramid/prism, pulleys/Atwood machines, pendulums, glass-block/prism refraction, hydraulic press, projectile launch setup, Chemistry Bohr atomic shells, exothermic/endothermic enthalpy energy profile with Ea & ΔH, electrolysis/galvanic cells, titration apparatus, Venn diagrams with set counts, probability trees, number-line intervals), ACTIVELY draw an accurate "diagram" using "type": "custom_primitives" inside a 600x380 dark canvas (#0A0A0E)!
  • Supported custom_primitives kinds:
    - "line": { "kind": "line", "x1": 100, "y1": 200, "x2": 300, "y2": 200, "color": "#38BDF8", "strokeWidth": 2.4, "dashed": false, "arrowEnd": false, "arrowStart": false }
    - "rect": { "kind": "rect", "x": 200, "y": 140, "width": 120, "height": 80, "rx": 6, "fill": "#1E3A5F", "fillOpacity": 0.4, "stroke": "#38BDF8", "strokeWidth": 2 }
    - "circle": { "kind": "circle", "cx": 300, "cy": 180, "r": 70, "fill": "#0F172A", "fillOpacity": 0.4, "stroke": "#38BDF8", "strokeWidth": 2.4 }
    - "ellipse": { "kind": "ellipse", "cx": 300, "cy": 280, "rx": 100, "ry": 26, "fill": "#0F172A", "fillOpacity": 0.45, "stroke": "#38BDF8", "strokeWidth": 2.2 }
    - "arc": { "kind": "arc", "cx": 300, "cy": 190, "r": 45, "startAngleDeg": 0, "endAngleDeg": 60, "sector": false, "stroke": "#F59E0B", "strokeWidth": 2.2 }
    - "polygon": { "kind": "polygon", "points": "190,280 410,280 300,70", "fill": "#38BDF8", "fillOpacity": 0.15, "stroke": "#38BDF8", "strokeWidth": 2.4 }
    - "path": { "kind": "path", "d": "M 80 260 Q 200 110 340 240", "stroke": "#22C55E", "strokeWidth": 2.4, "arrowEnd": true }
    - "text": { "kind": "text", "x": 300, "y": 48, "text": "h = 24 cm", "color": "#22C55E", "fontSize": 13, "anchor": "middle" }
  • Use exact numerical values/labels from the problem and space text labels >= 16px away from lines so nothing overlaps.
- Only return "diagram": null for purely symbolic algebra, arithmetic, or word problems with zero helpful spatial/conceptual diagram.

Problem: "${prompt || 'Solve the question shown in the image.'}"

STYLING & NOTATION RULES:
1. Format all formulas, equations, fractions, square roots, exponents, and chemical symbols using clean standard LaTeX notation (e.g. \\frac{a}{b}, \\sqrt{...}, x^2, \\pm, \\text{CuSO}_4, \\Delta H).
2. CRITICAL LATEX SYNTAX: In LaTeX formulas, NEVER use raw '%' because '%' acts as a comment delimiter in TeX! Always escape percent signs as '\\%' (e.g. 100\\%, 82.9\\%, \\% \\text{Yield} = ...). Always ensure matching brackets (\\left( matched with \\right)).
3. In "steps", present a clear, textbook-grade student notebook solution of 4 to 7 well-arranged core steps (never generate 15+ fragmented micro-steps).
4. In "finalAnswer", format the answer cleanly with \\boxed{...} and properly double-escape backslashes in JSON (e.g. "\\\\boxed{\\\\text{Option B: } x = 4}" or "\\\\boxed{E_k = 392\\\\text{ J}}"). For multi-part answers, separate items cleanly with "; " and avoid double '=' (write "\\\\text{Axis of Symmetry}: x = 2", NOT "\\\\text{Axis of Symmetry} = x = 2").
5. SPEED & CONCISENESS (CRITICAL): Keep every text field crisp and high-yield (1 short sentence for explanation/intuitiveConcept/alternativeMethod/commonMistakes/tips, 2 short points in detailedDerivation, and 3–6 crisp working steps) so answers arrive rapidly with zero fluff.

You MUST respond with a valid JSON object with EXACTLY this structure:
{
  "title": "Descriptive title of the problem",
  "category": "${subject || 'Science'}",
  "subCategory": "Topic name (e.g. Mole Concept, Kinematics, Calculus, Electrochemistry)",
  "problemStatement": "Clear restatement of question in LaTeX",
  "formula": "Governing formula or chemical law in LaTeX",
  "rearrangedFormula": "Formula rearranged for target unknown in LaTeX",
  "whatIsRequired": "Target unknown with symbol and unit",
  "givenValues": [
    { "name": "Quantity name", "symbol": "m", "value": "2.5", "unit": "kg" }
  ],
  "substitution": "Formula with numbers and SI units plugged in LaTeX",
  "steps": [
    "Step 1 label",
    "$$equation$$",
    "Result with units"
  ],
  "finalAnswer": "\\boxed{Final answer in LaTeX}",
  "unit": "SI unit",
  "explanation": "1–2 crisp sentences explaining the governing principle",
  "intuitiveConcept": "1 concise plain-English analogy",
  "detailedDerivation": [
    "1. Short law/axiom rationale",
    "2. Short algebraic reduction check"
  ],
  "alternativeMethod": "1-sentence shortcut or cross-check",
  "commonMistakes": "1-sentence exam pitfall to avoid",
  "tips": "1-sentence pro exam tip",
  "graphs": [],
  "diagram": null,
  "graphExplanation": "",
  "missingInformation": ""
}
`.trim();

    contents.push({ text: promptText });

    let response: any;
    try {
      response = await generateWithModelFallback(
        activeAi,
        contents,
        14000,
        undefined,
        false,
        'application/json'
      );
    } catch (primaryErr: any) {
      if (isCustomKey && ai) {
        console.warn('[SmartSolve Server] Client custom key failed in solve, falling back to server default GEMINI_API_KEY...');
        response = await generateWithModelFallback(
          ai,
          contents,
          14000,
          undefined,
          false,
          'application/json'
        );
      } else {
        throw primaryErr;
      }
    }

    let parsedSolution: any;
    try {
      parsedSolution = repairAndParseJson(response.text);
    } catch {
      throw new Error('AI engine returned an invalid response structure. Please try again.');
    }

    try {
      const validatedGraphs = detectAndEnhanceGraphs(parsedSolution, prompt);
      parsedSolution.graphs = validatedGraphs && validatedGraphs.length > 0 ? validatedGraphs : [];
    } catch (graphErr) {
      console.warn('[SmartSolve Server] Graph enhancement skipped:', graphErr);
      parsedSolution.graphs = Array.isArray(parsedSolution.graphs) ? parsedSolution.graphs : [];
    }

    try {
      const diag = detectAndGenerateDiagram(parsedSolution, prompt);
      if (diag && (parsedSolution.graphs.length === 0 || diag.type === 'custom_primitives')) {
        parsedSolution.diagram = diag;
      } else {
        delete parsedSolution.diagram;
      }
    } catch (diagErr) {
      console.warn('[SmartSolve Server] Diagram generation skipped:', diagErr);
      delete parsedSolution.diagram;
    }

    return res.json({
      success: true,
      solution: parsedSolution,
    });
  } catch (error: any) {
    console.error('Gemini solver error:', error);
    const rawMsg = error?.message || String(error);
    const is503 = rawMsg.includes('503') || rawMsg.includes('high demand') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('Resource has been exhausted');
    const userFriendlyError = is503
      ? 'The AI reasoning model is currently experiencing temporary high demand. Please tap Retry in a few moments.'
      : (rawMsg || 'The AI solver encountered an issue. Please tap Retry to try again.');

    return res.status(is503 ? 503 : 500).json({
      error: userFriendlyError,
    });
  }
};

const streamModelCooldownUntil: Record<string, number> = {};

function recordServerModelCooldown(model: string, err: any) {
  const msg = String(err?.message || err || '');
  const status = Number(err?.status || err?.code || 0);
  if (
    status === 404 ||
    /404|NOT_FOUND|is not found|not supported/i.test(msg) ||
    /PerDay|GenerateRequestsPerDay/i.test(msg)
  ) {
    streamModelCooldownUntil[model] = Date.now() + 15 * 60 * 1000;
  } else if (status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    streamModelCooldownUntil[model] = Date.now() + 20 * 1000;
  } else if (/timeout/i.test(msg)) {
    streamModelCooldownUntil[model] = Date.now() + 30 * 1000;
  } else if (status === 503 || /503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
    streamModelCooldownUntil[model] = Date.now() + 10 * 1000;
  }
}

function formatFriendlyAiError(err: any): string {
  const raw = String(err?.message || err || '').trim();
  const status = err?.status || err?.code;
  if (status === 403 || /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(raw)) {
    return 'Please check or update your Gemini API key in Settings > Secrets.';
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|PerDay|GenerateRequestsPerDay/i.test(raw)) {
    return 'Free-tier AI quota reached temporarily. Upgrading to a paid tier or selecting a billing-enabled API key in Settings > Secrets increases your quota.';
  }
  if (status === 503 || /503|UNAVAILABLE|high demand|overloaded|timeout/i.test(raw)) {
    return 'The AI reasoning model is momentarily busy with high traffic. Please wait a few seconds and tap Retry.';
  }
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const msg = parsed?.error?.message || parsed?.message;
      if (typeof msg === 'string' && msg.trim()) {
        return msg.trim().startsWith('{') ? formatFriendlyAiError({ message: msg }) : msg.trim();
      }
    } catch {}
  }
  return raw || 'The AI assistant encountered a temporary issue. Please tap Retry.';
}

// 3. INTERACTIVE AI TUTOR & MULTIMODAL CHAT ASSISTANT
const handleChatRequest = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const {
      message,
      history,
      imageData,
      mimeType,
      audioData,
      audioMimeType,
      attachments,
      subject,
    } = body;
    const problemContext = body.problemContext || body.context;
    const preferredLanguage = body.preferredLanguage || body.language || 'English';
    const shouldStream = req.query.stream === 'true' || body.stream === true;

    if (!message && !body.reply && !imageData && !audioData && (!attachments || attachments.length === 0)) {
      return res.status(400).json({ error: 'Please provide a message, question, image, or audio recording.' });
    }

    if (body.action === 'fetch_images') {
      const media = await Promise.race([
        fetchVerifiedExplanationMedia(
          null,
          String(message || ''),
          String(body.reply || ''),
          subject,
          Array.isArray(history) ? history : undefined
        ),
        new Promise<{ images: any[]; videos: any[] }>((resolve) =>
          setTimeout(() => resolve({ images: [], videos: [] }), 6500)
        ),
      ]);
      return res.json({
        success: true,
        images: Array.isArray(media?.images) ? media.images : [],
        videos: [],
      });
    }

    const headerKey = (req.headers['x-gemini-key'] as string) || '';
    const { activeAi, isCustomKey } = getGenAIClient(headerKey);

    const isCustomNonEnglish =
      preferredLanguage &&
      !preferredLanguage.toLowerCase().startsWith('english');

    const now = new Date();
    const resolvedTimeZone =
      (typeof body.clientTimeZone === 'string' && body.clientTimeZone.trim()) ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      'UTC';
    const resolvedClientTime =
      (typeof body.clientTime === 'string' && body.clientTime.trim()) ||
      now.toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
        timeZone: resolvedTimeZone,
      });
    const resolvedIsoTime =
      (typeof body.clientIsoTime === 'string' && body.clientIsoTime.trim()) ||
      now.toISOString();

    const detectedIntent = detectChatIntent(
      typeof message === 'string' ? message : '',
      resolvedIsoTime,
      resolvedTimeZone
    );
    const systemPrompt = buildDynamicSystemPrompt({
      resolvedClientTime,
      resolvedTimeZone,
      resolvedIsoTime,
      preferredLanguage,
      problemContext,
      subject,
      intent: detectedIntent,
    });

    const chatContents: any[] = [];

    // Reconstruct recent conversation history (prune old heavy base64 to keep payload lightweight and fast)
    if (Array.isArray(history) && history.length > 0) {
      for (const h of history.slice(-20)) {
        if (!h.content && (!h.attachments || h.attachments.length === 0)) continue;
        const parts: any[] = [];

        // For previous turns, do not re-upload massive duplicate image binaries
        if (Array.isArray(h.attachments)) {
          for (const att of h.attachments) {
            if (att.name) {
              parts.push({ text: `[Attached: ${att.name}]` });
            }
          }
        }

        if (h.content) {
          parts.push({ text: h.content });
        }

        if (parts.length > 0) {
          chatContents.push({
            role: h.role === 'user' ? 'user' : 'model',
            parts,
          });
        }
      }
    }

    const currentParts: any[] = [];
    const addedHashes = new Set<string>();

    const appendInlinePart = (dataStr: string, rawMime?: string) => {
      if (!dataStr) return;
      const cleanData = dataStr.includes(';base64,')
        ? dataStr.split(';base64,')[1]
        : dataStr;
      if (!cleanData || addedHashes.has(cleanData)) return;
      addedHashes.add(cleanData);

      let mime = (rawMime || 'image/jpeg').trim();
      if (mime.includes(';')) mime = mime.split(';')[0].trim();

      currentParts.push({
        inlineData: {
          mimeType: mime,
          data: cleanData,
        },
      });
    };

    if (Array.isArray(attachments)) {
      for (const att of attachments) {
        if (att.data) appendInlinePart(att.data, att.mimeType);
      }
    }
    if (imageData) appendInlinePart(imageData, mimeType || 'image/jpeg');
    if (audioData) appendInlinePart(audioData, audioMimeType || 'audio/webm');

    // Text content
    let textPrompt = message || '';
    const attachedImagesCount =
      (Array.isArray(attachments)
        ? attachments.filter((a: any) => a?.data && (!a?.mimeType || String(a.mimeType).startsWith('image/'))).length
        : 0) + (imageData ? 1 : 0);
    const hasAttachedAudio =
      Boolean(audioData) ||
      (Array.isArray(attachments) &&
        attachments.some((a: any) => a?.data && String(a?.mimeType || '').startsWith('audio/')));

    if (!textPrompt && hasAttachedAudio && attachedImagesCount === 0) {
      textPrompt = `Listen to this voice note, briefly note what was asked, and write out a clear, well-spaced, step-by-step explanation${isCustomNonEnglish ? ` in ${preferredLanguage}` : ''}.`;
    } else if (!textPrompt && attachedImagesCount > 1) {
      textPrompt = `Inspect all ${attachedImagesCount} attached images carefully in order and provide a clear, well-spaced, step-by-step explanation or solution for every question shown${isCustomNonEnglish ? ` in ${preferredLanguage}` : ''}.`;
    } else if (!textPrompt && (attachedImagesCount === 1 || hasAttachedAudio)) {
      textPrompt = `Inspect the attached ${hasAttachedAudio ? 'voice note and image' : 'image'} carefully and provide a clear, well-spaced, step-by-step explanation${isCustomNonEnglish ? ` in ${preferredLanguage}` : ''}.`;
    }

    if (isCustomNonEnglish && textPrompt) {
      textPrompt += `\n\n[Respond in ${preferredLanguage}]`;
    }

    if (textPrompt) {
      currentParts.push({ text: textPrompt });
    }

    chatContents.push({ role: 'user', parts: currentParts });

    // Handle streaming request
    if (shouldStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no'); // Prevent proxy buffering for immediate token arrival
      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }
      // Prime stream immediately so proxies open the pipe without waiting
      res.write(': connected\n\n');

      let clientClosed = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
        }
      });

      const hasMediaAttachments = attachedImagesCount > 0 || hasAttachedAudio;
      const nowMs = Date.now();
      const baseModels = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
      const activeModels = baseModels.filter((m) => (streamModelCooldownUntil[m] || 0) <= nowMs);
      const candidateModels = activeModels.length > 0 ? activeModels : [baseModels[0]];
      const retryDelays = [0];

      try {
        const streamClient = activeAi;
        let streamSuccess = false;
        let streamFullText = '';
        let lastModelError: any = null;

        outerLoop: for (let round = 0; round < retryDelays.length; round++) {
          if (clientClosed) break;
          if (retryDelays[round] > 0) {
            await new Promise((r) => setTimeout(r, retryDelays[round]));
          }
          for (const model of candidateModels) {
            if (clientClosed) break outerLoop;
            const reqStart = Date.now();
            let firstChunkLogged = false;
            let handshakeTimer: ReturnType<typeof setTimeout> | null = null;
            try {
              const streamConfig: any = {
                systemInstruction: systemPrompt,
              };
              if (model === 'gemini-4-hydrogen') {
                streamConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
              } else {
                streamConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
              }

              const streamPromise = streamClient.models.generateContentStream({
                model,
                contents: chatContents,
                config: streamConfig,
              });
              streamPromise.catch(() => {});

              const modelTimeoutMs =
                model === 'gemini-4-hydrogen'
                  ? hasMediaAttachments
                    ? 15000
                    : 10000
                  : hasMediaAttachments
                    ? 12000
                    : 7500;

              const stream = (await Promise.race([
                streamPromise,
                new Promise<never>((_, reject) => {
                  handshakeTimer = setTimeout(
                    () => reject(new Error(`Stream handshake timeout on ${model}`)),
                    modelTimeoutMs
                  );
                }),
              ])) as AsyncIterable<any>;

              if (handshakeTimer) {
                clearTimeout(handshakeTimer);
                handshakeTimer = null;
              }

              for await (const chunk of stream) {
                if (clientClosed) break;
                const text = chunk.text || '';
                if (text) {
                  if (!firstChunkLogged) {
                    firstChunkLogged = true;
                    streamModelCooldownUntil[model] = 0;
                    const ttft = Date.now() - reqStart;
                    console.log(`[Chat Stream] ${model} TTFT: ${ttft}ms`);
                  }
                  streamFullText += text;
                  res.write(`data: ${JSON.stringify({ text })}\n\n`);
                  if (typeof (res as any).flush === 'function') {
                    (res as any).flush();
                  }
                }
              }
              if (streamFullText.length > 0 || clientClosed) {
                streamSuccess = true;
                break outerLoop;
              }
              throw new Error(`Empty stream returned by ${model}`);
            } catch (modelErr: any) {
              lastModelError = modelErr;
              if (handshakeTimer) {
                clearTimeout(handshakeTimer);
                handshakeTimer = null;
              }
              const errMs = Date.now() - reqStart;
              const errMsg = String(modelErr?.message || modelErr).slice(0, 120).replace(/[\r\n]+/g, ' ');
              recordServerModelCooldown(model, modelErr);
              console.warn(`[SmartSolve Streaming] Model ${model} stream error (${errMs}ms):`, errMsg);
              if (firstChunkLogged || clientClosed) {
                streamSuccess = true;
                break outerLoop;
              }
            }
          }
        }

        if (!streamSuccess && !clientClosed) {
          // Single bounded non-streaming fallback on the healthiest remaining model
          const postStreamNow = Date.now();
          const remainingHealthy = baseModels.filter((m) => (streamModelCooldownUntil[m] || 0) <= postStreamNow);
          const fallbackModel = remainingHealthy[0] || candidateModels[0] || 'gemini-3.5-flash-lite';
          const fallbackConfig: any = {
            systemInstruction: systemPrompt,
            thinkingConfig: {
              thinkingLevel:
                fallbackModel === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
            },
          };
          const fallbackPromise = activeAi.models.generateContent({
            model: fallbackModel,
            contents: chatContents,
            config: fallbackConfig,
          });
          fallbackPromise.catch(() => {});
          const resNonStream = (await Promise.race([
            fallbackPromise,
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(lastModelError || new Error('The AI service is currently busy.')), 9000)
            ),
          ])) as any;
          const fullText = resNonStream?.text?.trim() || '';
          streamFullText = fullText;
          if (fullText) {
            streamModelCooldownUntil[fallbackModel] = 0;
            res.write(`data: ${JSON.stringify({ text: fullText })}\n\n`);
          } else {
            throw lastModelError || new Error('No response received from AI.');
          }
        }

        if (!clientClosed && !res.writableEnded && !res.destroyed) {
          res.write('data: [DONE]\n\n');
        }
      } catch (streamErr: any) {
        console.error('[SmartSolve Streaming] Critical error:', streamErr);
        if (!clientClosed && !res.writableEnded && !res.destroyed) {
          res.write(`data: ${JSON.stringify({ error: formatFriendlyAiError(streamErr) })}\n\n`);
          res.write('data: [DONE]\n\n');
        }
      } finally {
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      }
      return;
    }

    // Non-streaming response
    let response: any;
    try {
      response = await generateWithModelFallback(activeAi, chatContents, 16000, undefined, false, undefined, systemPrompt, true);
    } catch (primaryErr: any) {
      if (isCustomKey && ai) {
        console.warn('[SmartSolve Server] Client custom key failed, falling back to server default GEMINI_API_KEY...');
        response = await generateWithModelFallback(ai, chatContents, 16000, undefined, false, undefined, systemPrompt, true);
      } else {
        throw primaryErr;
      }
    }

    const replyText = response?.text?.trim() || '';
    let images: any[] = [];
    if (replyText.length > 40 && shouldFetchChatVisuals(textPrompt, replyText, subject, history)) {
      try {
        const media = await Promise.race([
          fetchVerifiedExplanationMedia(activeAi, textPrompt, replyText, subject, history),
          new Promise<{ images: any[]; videos: any[] }>((resolve) =>
            setTimeout(() => resolve({ images: [], videos: [] }), 5500)
          ),
        ]);
        images = media?.images || [];
      } catch {
        images = [];
      }
    }

    return res.json({
      success: true,
      reply: replyText,
      images,
      videos: [],
    });
  } catch (error: any) {
    console.error('Gemini chat error:', error);
    const rawMsg = error?.message || String(error);
    const isRateLimit = error?.status === 429 || /429|RESOURCE_EXHAUSTED|quota|PerDay/i.test(rawMsg);
    const is503 = error?.status === 503 || /503|UNAVAILABLE|high demand/i.test(rawMsg);
    const userFriendlyError = formatFriendlyAiError(error);

    return res.status(isRateLimit ? 429 : is503 ? 503 : 500).json({
      error: userFriendlyError,
    });
  }
};

app.post('/api/solve', handleSolveRequest);
app.post('/api/ai/solve', handleSolveRequest);
app.post('/api/chat', handleChatRequest);
app.post('/api/ai/chat', handleChatRequest);
app.post('/api/exam-questions', (req, res) => examQuestionsHandler(req, res));
app.post('/api/ai/exam-questions', (req, res) => examQuestionsHandler(req, res));

// 4. LEARN ANY TOPIC ENGINE & INTERACTIVE ACADEMIC TUTOR (Unified with Vercel /api/learn handlers)
app.post('/api/learn', (req, res) => learnHandler(req, res));
app.post('/api/ai/learn', (req, res) => learnHandler(req, res));
app.post('/api/learn/follow-up', (req, res) => {
  req.body = { ...(req.body || {}), action: 'follow_up' };
  return learnHandler(req, res);
});
app.post('/api/learn/formula-questions', (req, res) => {
  req.body = { ...(req.body || {}), action: 'formula_questions' };
  return learnHandler(req, res);
});

// 5. NEW ADVANCED PLATFORM ROUTES (Whiteboard, Voice Math, Handwriting, Socratic, Research, Document Tutor)
app.post('/api/whiteboard', (req, res) => whiteboardHandler(req, res));
app.post('/api/voice-math', (req, res) => voiceMathHandler(req, res));
app.post('/api/handwriting', (req, res) => handwritingHandler(req, res));
app.post('/api/socratic', (req, res) => socraticHandler(req, res));
app.post('/api/research', (req, res) => researchHandler(req, res));
app.post('/api/document-tutor', (req, res) => documentTutorHandler(req, res));
app.post('/api/transcribe', (req, res) => transcribeHandler(req, res));
app.post('/api/ai/transcribe', (req, res) => transcribeHandler(req, res));
app.all('/api/animals', (req, res) => animalsHandler(req, res));
app.all('/api/animals/search', (req, res) => animalsHandler(req, res));
app.all('/api/anatomy', (req, res) => animalsHandler(req, res));

// 6. AUTH.JS GOOGLE OAUTH & PROTECTED USER WORKSPACE / STUDY ROOM ROUTES
app.all('/api/auth', (req, res) => authHandler(req, res));
app.all('/api/auth/*', (req, res) => authHandler(req, res));
app.all('/api/user-data', (req, res) => userDataHandler(req, res));
app.all('/api/study-rooms', (req, res) => studyRoomsHandler(req, res));
app.all('/api/push', (req, res) => pushHandler(req, res));
app.all('/api/push/*', (req, res) => pushHandler(req, res));

// Return structured JSON 404 for unknown /api/* routes (never fall through to HTML SPA shell)
app.use('/api', (_req: Request, res: Response) => {
  if (!res.headersSent) {
    res.status(404).json({ error: 'API endpoint not found.' });
  }
});

// Ensure all /api/* middleware or body-parser errors always return clean JSON (never HTML 500)
app.use('/api', (err: any, _req: Request, res: Response, _next: any) => {
  console.error('[SmartSolve API Error Middleware]:', err);
  if (res.headersSent) return;
  const status = err?.status || err?.statusCode || (err?.type === 'entity.too.large' ? 413 : 500);
  const message =
    err?.type === 'entity.too.large'
      ? 'The uploaded image or file is too large to process. Please use a smaller file.'
      : err?.type === 'entity.parse.failed'
      ? 'Invalid request payload format.'
      : err?.message || 'AI calculation engine encountered a temporary error. Please tap Retry.';
  res.status(status).json({ error: message });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';

  // Ensure PWA manifest, service worker, and home screen icons always revalidate cleanly
  app.use((req, res, next) => {
    const p = req.path;
    if (p === '/sw.js' || p === '/manifest.json') {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (
      p.startsWith('/sciverse-') ||
      p === '/icon.svg' ||
      p.startsWith('/pwa-') ||
      p === '/apple-touch-icon.png'
    ) {
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    }
    next();
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        etag: true,
        lastModified: true,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.json')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartSolve server running on port ${PORT} (Prod: ${isProd})`);
  });
}

startServer();
