import { ComputedRouteOption, JourneyRecord, LatLngPoint } from './gpsTypes';

function escapeXml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeFileSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 48) || 'sciverse_route';
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildGpxDocument(opts: {
  name: string;
  description: string;
  points: LatLngPoint[];
  createdAtMs: number;
}): string {
  const isoTime = new Date(opts.createdAtMs).toISOString();
  const trackPoints = opts.points
    .map((pt) => `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}"></trkpt>`)
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="SciVerse GPS Navigator" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>${escapeXml(opts.name)}</name>`,
    `    <desc>${escapeXml(opts.description)}</desc>`,
    `    <time>${isoTime}</time>`,
    '  </metadata>',
    '  <trk>',
    `    <name>${escapeXml(opts.name)}</name>`,
    '    <trkseg>',
    trackPoints,
    '    </trkseg>',
    '  </trk>',
    '</gpx>',
  ].join('\n');
}

export function downloadActiveRouteAsGpx(
  route: ComputedRouteOption,
  originLabel: string,
  destLabel: string
): void {
  if (!route || route.path.length === 0) return;
  const title = `${originLabel || 'Origin'} to ${destLabel || 'Destination'}`;
  const desc = `${route.distanceText} · ${route.durationText}${route.summaryDescription ? ` via ${route.summaryDescription}` : ''}`;
  const gpx = buildGpxDocument({
    name: title,
    description: desc,
    points: route.path,
    createdAtMs: Date.now(),
  });
  triggerFileDownload(`${sanitizeFileSlug(title)}.gpx`, gpx, 'application/gpx+xml;charset=utf-8');
}

export function downloadJourneyAsGpx(record: JourneyRecord): void {
  const points = record.path || [];
  if (points.length === 0) return;
  const desc = `${record.distanceKm.toFixed(2)} km · ${record.travelMode} · Avg ${record.avgSpeedKmh.toFixed(1)} km/h`;
  const gpx = buildGpxDocument({
    name: record.title || `${record.originLabel} to ${record.destinationLabel}`,
    description: desc,
    points,
    createdAtMs: record.endedAt || Date.now(),
  });
  triggerFileDownload(
    `${sanitizeFileSlug(record.title || 'journey')}.gpx`,
    gpx,
    'application/gpx+xml;charset=utf-8'
  );
}

function csvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadJourneyAsCsv(record: JourneyRecord): void {
  const summaryHeader = 'title,origin,destination,mode,started_iso,ended_iso,duration_sec,distance_km,avg_speed_kmh,max_speed_kmh';
  const summaryRow = [
    csvCell(record.title),
    csvCell(record.originLabel),
    csvCell(record.destinationLabel),
    csvCell(record.travelMode),
    csvCell(new Date(record.startedAt).toISOString()),
    csvCell(new Date(record.endedAt).toISOString()),
    csvCell(record.durationSec),
    csvCell(record.distanceKm.toFixed(3)),
    csvCell(record.avgSpeedKmh.toFixed(2)),
    csvCell(record.maxSpeedKmh.toFixed(2)),
  ].join(',');

  const pointRows = (record.path || []).map((pt, idx) =>
    [idx + 1, pt.lat.toFixed(6), pt.lng.toFixed(6)].join(',')
  );

  const csv = [
    summaryHeader,
    summaryRow,
    '',
    'point_index,latitude,longitude',
    ...pointRows,
  ].join('\n');

  triggerFileDownload(
    `${sanitizeFileSlug(record.title || 'journey')}.csv`,
    csv,
    'text/csv;charset=utf-8'
  );
}
