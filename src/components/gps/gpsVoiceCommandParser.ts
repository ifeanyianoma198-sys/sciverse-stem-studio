import { LatLngPoint, RouteEndpoint } from './gpsTypes';
import { notifyIfQuotaError } from './gpsMath';

export type ParsedGpsVoiceIntent =
  | { type: 'navigate_from_to'; originQuery: string; destinationQuery: string }
  | { type: 'navigate_to'; destinationQuery: string }
  | { type: 'start_guidance' }
  | { type: 'read_walkthrough' }
  | { type: 'where_am_i' }
  | { type: 'locate_me' }
  | { type: 'heading_altitude' }
  | { type: 'map_layer'; mode: 'roadmap' | 'satellite' | 'terrain' }
  | { type: 'traffic_toggle'; action: 'show' | 'hide' | 'status' }
  | { type: 'save_location' }
  | { type: 'distance_query'; targetQuery?: string }
  | { type: 'duration_query' }
  | { type: 'custom_speed_query'; speedKmh: number }
  | { type: 'current_speed' }
  | { type: 'shortest_route' }
  | { type: 'fastest_route' }
  | { type: 'alternate_route' }
  | {
      type: 'find_nearest';
      placeTypes: string[];
      label: string;
      autoRoute: boolean;
    }
  | { type: 'stop_navigation' }
  | { type: 'repeat_direction' }
  | { type: 'next_direction' }
  | { type: 'unknown'; rawText: string };

const POI_KEYWORD_MAP: Array<{ patterns: RegExp; types: string[]; label: string }> = [
  {
    patterns: /\b(hospital|clinic|medical center|emergency|doctor|health center)\b/i,
    types: ['hospital'],
    label: 'hospital',
  },
  {
    patterns: /\b(filling station|gas station|petrol station|fuel station|fuel|petrol|diesel)\b/i,
    types: ['gas_station'],
    label: 'filling station',
  },
  {
    patterns: /\b(pharmacy|chemist|drugstore)\b/i,
    types: ['pharmacy'],
    label: 'pharmacy',
  },
  {
    patterns: /\b(police|police station)\b/i,
    types: ['police'],
    label: 'police station',
  },
  {
    patterns: /\b(library)\b/i,
    types: ['library'],
    label: 'library',
  },
  {
    patterns: /\b(university|campus|school|college)\b/i,
    types: ['university'],
    label: 'university',
  },
  {
    patterns: /\b(bank|atm)\b/i,
    types: ['bank', 'atm'],
    label: 'bank or ATM',
  },
  {
    patterns: /\b(bus stop|bus station|train station|transit|motor park)\b/i,
    types: ['transit_station'],
    label: 'transit station',
  },
  {
    patterns: /\b(cafe|coffee|restaurant|food|eatery|diner)\b/i,
    types: ['restaurant', 'cafe'],
    label: 'restaurant or cafe',
  },
  {
    patterns: /\b(hotel|lodging|guest house)\b/i,
    types: ['lodging'],
    label: 'hotel',
  },
];

function cleanPlacePhrase(text: string): string {
  return text
    .replace(/[.?!,]+$/g, '')
    .replace(/^(please|kindly|the)\s+/i, '')
    .trim();
}

export function parseGpsVoiceCommand(rawInput: string): ParsedGpsVoiceIntent {
  const text = rawInput.trim();
  const normalized = text.replace(/[.?!]+$/g, '').trim();

  if (!normalized) {
    return { type: 'unknown', rawText: text };
  }

  // 1. Stop / cancel navigation
  if (
    /\b(stop|cancel|end|exit|clear|quit)\b.*\b(navigation|route|directions?|trip|guidance)\b/i.test(normalized) ||
    /^(stop navigation|stop route|cancel route|stop guidance)$/i.test(normalized)
  ) {
    return { type: 'stop_navigation' };
  }

  // 2. Map layer switching
  if (/\b(satellite)\b.*\b(view|map|mode|layer)?\b/i.test(normalized)) {
    return { type: 'map_layer', mode: 'satellite' };
  }
  if (/\b(terrain)\b.*\b(view|map|mode|layer)?\b/i.test(normalized)) {
    return { type: 'map_layer', mode: 'terrain' };
  }
  if (/\b(standard|normal|default|road)\b.*\b(view|map|mode)\b/i.test(normalized)) {
    return { type: 'map_layer', mode: 'roadmap' };
  }

  // 3. Traffic layer / status
  if (/\b(hide|turn off|disable)\b.*\btraffic\b/i.test(normalized)) {
    return { type: 'traffic_toggle', action: 'hide' };
  }
  if (/\b(show|turn on|enable)\b.*\btraffic\b/i.test(normalized)) {
    return { type: 'traffic_toggle', action: 'show' };
  }
  if (/\b(traffic|congestion|road condition)\b/i.test(normalized) && !/\broute\b/i.test(normalized)) {
    return { type: 'traffic_toggle', action: 'status' };
  }

  // 4. Repeat / next direction
  if (
    /\b(repeat|say again|last)\b.*\b(direction|instruction|step|turn)?\b/i.test(normalized) &&
    (/\b(direction|instruction|step|turn|again|repeat)\b/i.test(normalized))
  ) {
    return { type: 'repeat_direction' };
  }
  if (/\b(next|what is my next|where do i turn)\b.*\b(direction|instruction|step|turn)\b/i.test(normalized) || /^(next turn|next step|what's next|whats next)$/i.test(normalized)) {
    return { type: 'next_direction' };
  }

  // 5. Read walkthrough / Start active voice guidance
  if (
    /\b(read|walk me through|list|speak|tell me)\b.*\b(all steps|all directions|full route|steps|walkthrough)\b/i.test(normalized)
  ) {
    return { type: 'read_walkthrough' };
  }
  if (
    /^(guide me|start guidance|start voice guidance|help me navigate|turn by turn|brief me)$/i.test(normalized) ||
    /\b(start|begin|resume|turn on|enable)\b.*\b(voice )?(guidance|turn by turn|co-pilot)\b/i.test(normalized) ||
    /\bguide me\b(?!.*\b(?:to|from)\b)/i.test(normalized)
  ) {
    return { type: 'start_guidance' };
  }

  // 6. Save current spot
  if (/\b(save|bookmark)\b.*\b(this )?(location|place|spot|pin)\b/i.test(normalized)) {
    return { type: 'save_location' };
  }

  // 7. Locate / Center GPS
  if (
    /^(locate me|find me|center map|center on me|my gps|refresh gps)$/i.test(normalized) ||
    /\b(locate me|center on my location|track my location)\b/i.test(normalized)
  ) {
    return { type: 'locate_me' };
  }

  // 8. Altitude / Heading / Compass
  if (/\b(altitude|elevation|how high|compass|heading|which direction am i facing)\b/i.test(normalized)) {
    return { type: 'heading_altitude' };
  }

  // 9. Where am I
  if (
    /\b(where am i|what is my (current )?location|what street|which area|which city|which town|my address|tell me my location)\b/i.test(normalized)
  ) {
    return { type: 'where_am_i' };
  }

  // 10. Current speed
  if (
    /\b(what is my (current )?speed|how fast am i|current speed|my speed)\b/i.test(normalized) &&
    !/\bif\b/i.test(normalized)
  ) {
    return { type: 'current_speed' };
  }

  // 11. Shortest / Fastest / Alternative route
  if (
    /\b(short|shortest|shorter)\b.*\b(way|route|path|road|distance)\b/i.test(normalized) ||
    /^(short way|shortest way|shortest route|shortest path)$/i.test(normalized)
  ) {
    return { type: 'shortest_route' };
  }
  if (
    /\b(fast|fastest|quickest)\b.*\b(way|route|path|road)\b/i.test(normalized) ||
    /^(fastest way|fastest route)$/i.test(normalized)
  ) {
    return { type: 'fastest_route' };
  }
  if (
    /\b(another|other|alternate|alternative|different)\b.*\b(route|way|path|road)\b/i.test(normalized)
  ) {
    return { type: 'alternate_route' };
  }

  // 12. Custom speed question: "How much time will I save if I travel at 100 kilometres per hour?"
  const speedMatch =
    normalized.match(/\b(?:at|speed(?:\s+of|\s+to)?|drive at|travel at)\s+(\d{1,3}(?:\.\d+)?)\s*(?:km\/?h|kph|kilomet(?:er|re)s?(?:\s+per\s+hour)?)?/i) ||
    normalized.match(/(\d{1,3}(?:\.\d+)?)\s*(?:km\/?h|kph|kilomet(?:er|re)s?\s+per\s+hour)/i);
  if (
    speedMatch &&
    (/\b(save|time|long|take|eta|arrive|speed|travel|drive|set)\b/i.test(normalized))
  ) {
    const val = Number(speedMatch[1]);
    if (Number.isFinite(val) && val >= 5 && val <= 400) {
      return { type: 'custom_speed_query', speedKmh: val };
    }
  }

  // 13. Nearest POI search or route to nearest POI
  const isPoiSearch = /\b(nearest|closest|nearby|find a|find the|find|need fuel|need gas|need petrol)\b/i.test(normalized);
  if (isPoiSearch) {
    const autoRoute = /\b(take me|navigate|route|drive|go|head|directions|guide me)\b/i.test(normalized);
    for (const poi of POI_KEYWORD_MAP) {
      if (poi.patterns.test(normalized)) {
        return {
          type: 'find_nearest',
          placeTypes: poi.types,
          label: poi.label,
          autoRoute,
        };
      }
    }
  }

  // 14. Navigate from Origin to Destination
  const fromToMatch =
    normalized.match(
      /(?:navigate|route|directions?|go|travel|drive|plan(?:\s+a)?\s+route|take me|guide me)\s+from\s+(.+?)\s+to\s+(.+)$/i
    ) || normalized.match(/^from\s+(.+?)\s+to\s+(.+)$/i);
  if (fromToMatch) {
    const originQuery = cleanPlacePhrase(fromToMatch[1]);
    const destinationQuery = cleanPlacePhrase(fromToMatch[2]);
    if (originQuery && destinationQuery) {
      return { type: 'navigate_from_to', originQuery, destinationQuery };
    }
  }

  // 15. Navigate / Guide to Destination (from current location)
  const navToMatch = normalized.match(
    /(?:navigate to|take me to|guide me to|directions? to|route to|go to|drive to|head to)\s+(.+)$/i
  );
  if (navToMatch) {
    const destinationQuery = cleanPlacePhrase(navToMatch[1]);
    if (destinationQuery) {
      return { type: 'navigate_to', destinationQuery };
    }
  }

  // 16. Distance query: "How far is Ibadan from here?" / "Distance to Ibadan"
  const farMatch =
    normalized.match(/how far is\s+(.+?)(?:\s+from\s+(?:here|me|my location))?$/i) ||
    normalized.match(/distance\s+(?:from\s+here\s+)?to\s+(.+)$/i);
  if (farMatch) {
    return {
      type: 'distance_query',
      targetQuery: cleanPlacePhrase(farMatch[1]),
    };
  }
  if (/\b(how far|distance remaining|remaining distance)\b/i.test(normalized)) {
    return { type: 'distance_query' };
  }

  // 17. Duration / ETA query
  if (/\b(how long|eta|arrival time|when will i arrive|time remaining)\b/i.test(normalized)) {
    return { type: 'duration_query' };
  }

  return { type: 'unknown', rawText: text };
}

/**
 * Resolve natural-language place query (e.g. "Ibadan" or "Lagos") into a verified Google Maps Place coordinate.
 */
export async function resolveTextQueryToEndpoint(
  query: string,
  placesLib: google.maps.PlacesLibrary | null,
  biasCenter: LatLngPoint | null,
  source: RouteEndpoint['source'] = 'voice'
): Promise<RouteEndpoint | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  if (placesLib) {
    try {
      const { places } = await placesLib.Place.searchByText({
        textQuery: trimmed,
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
        maxResultCount: 1,
        ...(biasCenter
          ? {
              locationBias: {
                center: biasCenter,
                radius: 50000,
              },
            }
          : {}),
      });
      const first = places?.[0];
      if (first && first.location) {
        return {
          label: first.displayName || trimmed,
          address: first.formattedAddress || '',
          location: { lat: first.location.lat(), lng: first.location.lng() },
          placeId: first.id || undefined,
          source,
        };
      }
    } catch (err) {
      notifyIfQuotaError(err);
      console.warn('Google Places text search failed, falling back to geocode search:', err);
    }
  }

  try {
    const biasQs = biasCenter
      ? `&lat=${encodeURIComponent(String(biasCenter.lat))}&lng=${encodeURIComponent(String(biasCenter.lng))}`
      : '';
    const resp = await fetch(`/api/geocode-search?q=${encodeURIComponent(trimmed)}${biasQs}`);
    if (resp.ok) {
      const data: any = await resp.json();
      const first = Array.isArray(data?.places) ? data.places[0] : null;
      if (first && Number.isFinite(first.lat) && Number.isFinite(first.lng)) {
        return {
          label: first.name || trimmed,
          address: first.address || '',
          location: { lat: Number(first.lat), lng: Number(first.lng) },
          source,
        };
      }
    }
  } catch (err) {
    console.error('Fallback geocode search failed:', err);
  }

  return null;
}
