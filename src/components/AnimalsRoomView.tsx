import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  PawPrint,
  Bird,
  Fish,
  Bug,
  Compass,
  ShieldAlert,
  Sparkles,
  GitBranch,
  MapPin,
  Clock,
  Ruler,
  Utensils,
  Leaf,
  Loader2,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  Layers,
  X,
  Send,
  HeartHandshake,
  Dna,
  Activity,
  Volume2,
  BookOpen,
  Lightbulb,
  ExternalLink,
  Image as ImageIcon,
  Home,
  Video,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Scale,
  AlertTriangle,
  Link2,
  Check,
  Plus,
  Bookmark,
  Sprout,
  Microscope,
  Trash2,
  Apple,
  Flower2,
} from 'lucide-react';
import {
  ANIMAL_CATEGORIES,
  CURATED_ANIMALS,
  IUCN_BADGE_MAP,
  searchLocalAnimals,
  type AnimalCategoryId,
  type AnimalDossier,
  type GalleryImage,
  type IucnCode,
  type SubspeciesEntry,
  type TaxonCitation,
} from '../data/animalsDatabase';
import { useTheme } from '../contexts/ThemeContext';
import { buildApiUrl, buildAiHeaders, parseJsonResponse } from '../lib/apiClient';
import { BioAudioCard } from './BioAudioCard';
import { RangeMapCard } from './RangeMapCard';
import { VisualBioQuizModal } from './VisualBioQuizModal';
import { AtlasDossier, BioAtlasExplorer } from './BioAtlasExplorer';
import {
  getSavedStudyPack,
  isStudyPackSaved,
  removeStudyPackItem,
  SavedStudyPackItem,
  toggleStudyPackItem,
} from '../lib/studyCollections';

const QUICK_SEARCH_EXAMPLES = [
  'Ant',
  'Cat',
  'Bat',
  'Sharks',
  'Mango',
  'Apple',
  'Banana',
  'Sunflower',
  'Tyrannosaurus rex',
];

const QUICK_AI_QUESTIONS = [
  'What are its key physical and sensory adaptations?',
  'How does it hunt, forage, and interact socially?',
  'Explain its reproduction and life cycle in detail.',
  'How do its recognized subspecies or close relatives differ?',
];

const QUICK_BOTANY_AI_QUESTIONS = [
  'What are its key botanical structures, leaves, flowers, or fruit type?',
  'Which pollinators, insects, or animals disperse its seeds?',
  'What climate, soil, and sunlight conditions does it need to thrive?',
  'What major cultivars, varieties, or closely related species exist?',
];

interface SmartSuggestion {
  commonName: string;
  scientificName: string;
  rank: string;
  family?: string;
  className?: string;
  isExtinct?: boolean;
}

interface MediaRecord {
  wikipediaUrl: string;
  imageUrl?: string;
  imageSource?: string;
  galleryImages?: GalleryImage[];
}

interface VideoRecord {
  found: boolean;
  videoUrl?: string;
  videoCaption?: string;
  videoSource?: string;
  videoSources?: Array<{ url: string; mime: string; width?: number; height?: number }>;
  wikipediaUrl?: string;
  matchType?: 'direct' | 'group_fallback';
}

// Fast module-level session caches so switching tabs or navigating Back responds instantaneously
const CLIENT_DOSSIER_CACHE = new Map<string, AnimalDossier>();
const CLIENT_MEDIA_CACHE: Record<string, MediaRecord> = {};
const CLIENT_VIDEO_CACHE: Record<string, VideoRecord> = {};

function inferVideoMime(url: string): string {
  const low = (url || '').toLowerCase().split('?')[0];
  if (low.endsWith('.mp4')) return 'video/mp4';
  if (low.endsWith('.webm')) return 'video/webm';
  if (low.endsWith('.mov')) return 'video/quicktime';
  return '';
}

async function fetchCommonsVideosByUrl(apiUrl: string, fallbackTitle: string): Promise<VideoRecord | null> {
  try {
    const res = await fetch(apiUrl);
    if (!res.ok) return null;
    const data: any = await res.json();
    const pages: any[] = Object.values(data?.query?.pages || {});
    for (const p of pages) {
      const vi = Array.isArray(p?.videoinfo) ? p.videoinfo[0] : null;
      if (!vi) continue;
      const candidates: Array<{ url: string; mime: string; width?: number; height?: number; score: number }> = [];
      const seen = new Set<string>();
      const pushCand = (rawUrl: string, rawMime: string, w?: number, h?: number, isTranscode = false) => {
        const cleanUrl = String(rawUrl || '').trim().replace(/^\/\//, 'https://').split('?')[0];
        if (!cleanUrl || seen.has(cleanUrl)) return;
        const m = (rawMime || '').toLowerCase();
        const low = cleanUrl.toLowerCase();
        const mime =
          m.includes('mp4') || low.endsWith('.mp4')
            ? 'video/mp4'
            : m.includes('webm') || low.endsWith('.webm')
              ? 'video/webm'
              : m.includes('quicktime') || low.endsWith('.mov')
                ? 'video/quicktime'
                : null;
        if (!mime) return;
        seen.add(cleanUrl);
        const mimeScore = mime === 'video/mp4' ? 900 : mime === 'video/webm' ? 600 : 100;
        const resScore = !h ? 80 : h >= 360 && h <= 720 ? 300 : h < 360 ? 150 : 120;
        candidates.push({
          url: cleanUrl,
          mime,
          width: w ? Number(w) : undefined,
          height: h ? Number(h) : undefined,
          score: (isTranscode ? 2000 : 0) + mimeScore + resScore,
        });
      };
      for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
        pushCand(d?.src, d?.type, d?.width, d?.height, true);
      }
      pushCand(vi?.url, vi?.mime, vi?.width, vi?.height, false);
      if (candidates.length === 0) continue;
      const hasUniversal = candidates.some((c) => c.mime === 'video/mp4' || c.mime === 'video/webm');
      const filtered = (hasUniversal ? candidates.filter((c) => c.mime !== 'video/quicktime') : candidates).sort(
        (a, b) => b.score - a.score
      );
      const titleClean = String(p?.title || '')
        .replace(/^File:/i, '')
        .replace(/\.[a-z0-9]+$/i, '')
        .replace(/_/g, ' ')
        .trim();
      const rawDesc = String(vi?.extmetadata?.ImageDescription?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        found: true,
        videoUrl: filtered[0].url,
        videoCaption: rawDesc ? rawDesc.slice(0, 180) : titleClean || fallbackTitle,
        videoSource: 'Wikimedia Commons',
        videoSources: filtered.slice(0, 4).map(({ score: _s, ...rest }) => rest),
        matchType: 'direct',
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchClientCommonsVideoFallback(
  scientificName: string,
  commonName?: string
): Promise<VideoRecord | null> {
  const cleanSci = (scientificName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const cleanCommon = (commonName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (!cleanSci && !cleanCommon) return null;
  const label = `${cleanCommon || cleanSci} video`;

  const urls: string[] = [];
  if (cleanSci) {
    urls.push(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(
        `Category:Videos of ${cleanSci}`
      )}&gcmtype=file&gcmlimit=6&prop=videoinfo&viprop=url|mime|derivatives|size|extmetadata&format=json&origin=*`
    );
  }
  if (cleanCommon && cleanCommon.toLowerCase() !== cleanSci.toLowerCase()) {
    urls.push(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(
        `Category:Videos of ${cleanCommon}`
      )}&gcmtype=file&gcmlimit=6&prop=videoinfo&viprop=url|mime|derivatives|size|extmetadata&format=json&origin=*`
    );
  }
  const searchTerms = cleanSci || cleanCommon;
  if (searchTerms) {
    urls.push(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `filetype:video "${searchTerms}"`
      )}&gsrnamespace=6&gsrlimit=6&prop=videoinfo&viprop=url|mime|derivatives|size|extmetadata&format=json&origin=*`
    );
  }
  if (cleanCommon && cleanCommon.toLowerCase() !== searchTerms.toLowerCase()) {
    urls.push(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `filetype:video ${cleanCommon}`
      )}&gsrnamespace=6&gsrlimit=6&prop=videoinfo&viprop=url|mime|derivatives|size|extmetadata&format=json&origin=*`
    );
  }

  for (const url of urls) {
    const found = await fetchCommonsVideosByUrl(url, label);
    if (found?.found) return found;
  }
  return null;
}

async function fetchClientWikipediaMediaFallback(
  scientificName: string,
  commonName?: string
): Promise<MediaRecord | null> {
  const candidates = Array.from(
    new Set(
      [
        (scientificName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim(),
        (commonName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim(),
      ].filter(Boolean)
    )
  );
  for (const title of candidates) {
    try {
      const slug = encodeURIComponent(title.replace(/\s+/g, '_'));
      const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`);
      if (!res.ok) continue;
      const data: any = await res.json();
      const rawUrl = String(data?.originalimage?.source || data?.thumbnail?.source || '')
        .trim()
        .replace(/^\/\//, 'https://');
      if (!rawUrl || !/^https:\/\//i.test(rawUrl)) continue;
      // Avoid tiny icons or placeholder SVG diagrams
      if (/\.svg(\?|$)/i.test(rawUrl)) continue;
      const wikiPageUrl =
        String(data?.content_urls?.desktop?.page || '').trim() ||
        `https://en.wikipedia.org/wiki/${slug}`;
      return {
        imageUrl: rawUrl,
        imageSource: 'Wikipedia',
        wikipediaUrl: wikiPageUrl,
        galleryImages: [
          {
            url: rawUrl,
            caption: data?.description || title,
            sourceName: 'Wikipedia',
            sourceUrl: wikiPageUrl,
          },
        ],
      };
    } catch {
      // try next candidate
    }
  }
  return null;
}

function buildFallbackCitations(animal: AnimalDossier): TaxonCitation[] {
  const isPlant =
    animal.taxonomy?.kingdom === 'Plantae' ||
    animal.category === 'fruits' ||
    animal.category === 'plants';
  const sciClean = (
    animal.scientificName ||
    animal.commonName ||
    (isPlant ? 'Plantae' : 'Animalia')
  ).trim();
  const enc = encodeURIComponent(sciClean);
  return [
    {
      name: 'IUCN Red List',
      url: `https://www.iucnredlist.org/search?query=${enc}&searchType=species`,
      note: `Conservation assessment (${animal.iucnCode})`,
    },
    {
      name: 'GBIF Backbone Taxonomy',
      url: animal.gbifKey
        ? `https://www.gbif.org/species/${animal.gbifKey}`
        : `https://www.gbif.org/species/search?q=${enc}&kingdom=${isPlant ? 'Plantae' : 'Animalia'}`,
      note: animal.gbifKey ? `Taxon key #${animal.gbifKey}` : 'Global biodiversity record',
    },
    {
      name: 'Catalogue of Life',
      url: `https://www.catalogueoflife.org/data/search?q=${enc}`,
      note: 'Accepted classification',
    },
    isPlant
      ? {
          name: 'Plants of the World Online (Kew)',
          url: `https://powo.science.kew.org/results?q=${enc}`,
          note: 'Royal Botanic Gardens, Kew',
        }
      : {
          name: 'Animal Diversity Web',
          url: `https://animaldiversity.org/site/search?SearchableText=${enc}`,
          note: 'University of Michigan Museum of Zoology',
        },
    {
      name: 'Wikipedia Natural History',
      url: getWikipediaAnimalUrl(animal.scientificName, animal.commonName, animal.wikipediaUrl),
      note: 'Reference taxonomy article',
    },
  ];
}

function getWikipediaAnimalUrl(
  scientificName?: string,
  commonName?: string,
  explicitUrl?: string
): string {
  if (explicitUrl && explicitUrl.startsWith('http')) return explicitUrl;
  const title = (scientificName || commonName || 'Animalia')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim()
    .replace(/\s+/g, '_');
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`;
}

function getCategoryIcon(category: AnimalCategoryId) {
  switch (category) {
    case 'fruits':
      return Apple;
    case 'plants':
      return Flower2;
    case 'birds':
      return Bird;
    case 'fish':
      return Fish;
    case 'insects':
    case 'arachnids':
    case 'invertebrates':
      return Bug;
    case 'reptiles':
    case 'amphibians':
    case 'extinct':
      return Compass;
    default:
      return PawPrint;
  }
}

function renderInlineSegments(line: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((seg, i) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return (
        <strong key={i} className="font-bold text-slate-900 dark:text-white">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
      return (
        <em key={i} className="italic">
          {seg.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{seg}</React.Fragment>;
  });
}

function renderFormattedQaText(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-slate-700 dark:text-zinc-200 leading-relaxed">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
          return (
            <div key={idx} className="font-bold text-slate-900 dark:text-white pt-1">
              {renderInlineSegments(headingMatch[1])}
            </div>
          );
        }
        const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-[#22C55E] font-bold mt-0.5">•</span>
              <span className="flex-1">{renderInlineSegments(bulletMatch[1])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineSegments(line)}</p>;
      })}
    </div>
  );
}

const TaxonIllustrationSvg: React.FC<{
  category: AnimalCategoryId;
  accentHex?: string;
  label: string;
  isDark: boolean;
  compact?: boolean;
}> = ({ category, accentHex = '#22C55E', label, isDark, compact = false }) => {
  const ringBg = isDark ? '#141820' : '#F1F5F9';
  const strokeCol = isDark ? '#334155' : '#CBD5E1';

  return (
    <svg
      viewBox="0 0 240 130"
      className={`w-full h-full ${compact ? 'min-h-[112px]' : 'min-h-[168px]'}`}
      style={{ backgroundColor: isDark ? '#0B0E14' : '#F8FAFC' }}
      role="img"
      aria-label={`Taxonomic specimen placeholder for ${label}`}
    >
      <circle
        cx="120"
        cy="60"
        r="44"
        fill={ringBg}
        stroke={accentHex}
        strokeOpacity="0.4"
        strokeWidth="1.25"
        strokeDasharray="4 3"
      />
      <circle cx="120" cy="60" r="30" fill="none" stroke={strokeCol} strokeWidth="0.9" />
      <g transform="translate(32, -16)">
        {category === 'fruits' ? (
          <g>
            <path
              d="M88 58 C66 56, 56 76, 62 94 C67 108, 79 112, 88 108 C97 112, 109 108, 114 94 C120 76, 110 56, 88 58 Z"
              fill={accentHex}
              opacity="0.88"
            />
            <path
              d="M88 58 C88 48, 92 42, 97 39"
              fill="none"
              stroke={accentHex}
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M90 48 C100 38, 112 42, 110 52 C102 56, 94 54, 90 48 Z"
              fill={accentHex}
              opacity="0.7"
            />
          </g>
        ) : category === 'plants' ? (
          <g>
            <path
              d="M88 108 L88 54"
              fill="none"
              stroke={accentHex}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M88 86 C70 84, 62 72, 66 64 C76 64, 86 74, 88 86 Z"
              fill={accentHex}
              opacity="0.82"
            />
            <path
              d="M88 76 C106 74, 114 62, 110 54 C100 54, 90 64, 88 76 Z"
              fill={accentHex}
              opacity="0.88"
            />
            <circle cx="88" cy="49" r="9" fill={accentHex} opacity="0.9" />
          </g>
        ) : category === 'birds' ? (
          <path
            d="M52 88 C64 68, 84 54, 114 52 C102 64, 96 72, 116 80 C98 84, 88 94, 72 104 C76 92, 66 86, 52 88 Z M112 52 L123 56 L112 60 Z"
            fill={accentHex}
            opacity="0.88"
          />
        ) : category === 'fish' ? (
          <path
            d="M50 78 C66 56, 98 54, 122 78 C98 102, 66 100, 50 78 Z M52 78 L36 62 L40 78 L36 94 Z M82 58 L76 42 L92 58 Z"
            fill={accentHex}
            opacity="0.88"
          />
        ) : category === 'reptiles' || category === 'amphibians' || category === 'extinct' ? (
          <path
            d="M48 86 C64 74, 86 68, 108 74 C118 76, 126 70, 128 76 C122 86, 102 88, 84 86 C70 86, 56 98, 42 96 Z M68 86 L62 102 M100 84 L106 100"
            fill="none"
            stroke={accentHex}
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        ) : category === 'insects' || category === 'arachnids' || category === 'invertebrates' ? (
          <g stroke={accentHex} strokeWidth="2.8" fill="none" strokeLinecap="round">
            <ellipse cx="88" cy="78" rx="15" ry="20" fill={accentHex} fillOpacity="0.22" />
            <path d="M74 66 C60 54, 52 62, 54 74 M72 78 C56 76, 48 86, 56 96 M76 90 C62 96, 62 108, 72 108" />
            <path d="M102 66 C116 54, 124 62, 122 74 M104 78 C120 76, 128 86, 120 96 M100 90 C114 96, 114 108, 104 108" />
          </g>
        ) : (
          <path
            d="M52 94 L54 74 C56 62, 74 58, 92 60 C102 60, 112 50, 120 52 C126 54, 128 60, 124 65 L114 70 L112 94 L104 94 L102 79 L72 79 L68 94 Z M54 72 C46 70, 42 78, 45 86"
            fill={accentHex}
            opacity="0.88"
          />
        )}
      </g>
    </svg>
  );
};

const TaxonMediaFrame: React.FC<{
  imageUrl?: string;
  commonName: string;
  scientificName: string;
  category: AnimalCategoryId;
  accentHex?: string;
  isDark: boolean;
  broken: boolean;
  loading?: boolean;
  onBreak: () => void;
  onInspect?: () => void;
  compact?: boolean;
}> = ({
  imageUrl,
  commonName,
  scientificName,
  category,
  accentHex,
  isDark,
  broken,
  loading = false,
  onBreak,
  onInspect,
  compact = false,
}) => {
  if (imageUrl && !broken) {
    if (!compact) {
      return (
        <div
          onClick={onInspect}
          role={onInspect ? 'button' : undefined}
          tabIndex={onInspect ? 0 : undefined}
          onKeyDown={
            onInspect
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onInspect();
                  }
                }
              : undefined
          }
          className={`relative w-full h-60 sm:h-72 lg:h-[320px] flex items-center justify-center overflow-hidden ${
            isDark ? 'bg-[#080A0F]' : 'bg-slate-100'
          } ${onInspect ? 'cursor-zoom-in group' : ''}`}
          title={onInspect ? 'Tap to inspect and zoom only this animal image' : undefined}
        >
          <img
            src={imageUrl}
            alt={`${commonName} (${scientificName})`}
            referrerPolicy="no-referrer"
            decoding="async"
            onError={onBreak}
            className="max-w-full max-h-full w-auto h-auto object-contain select-none transition-transform duration-200"
          />
          {onInspect && (
            <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[11px] font-semibold backdrop-blur-xs opacity-90 group-hover:opacity-100">
              <ZoomIn className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>Inspect / Zoom Image</span>
            </span>
          )}
        </div>
      );
    }

    return (
      <div
        className={`w-full h-32 sm:h-36 flex items-center justify-center overflow-hidden ${
          isDark ? 'bg-[#0B0E14]' : 'bg-slate-100'
        }`}
      >
        <img
          src={imageUrl}
          alt={`${commonName} (${scientificName})`}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={onBreak}
          className="w-full h-full object-contain p-1"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full flex flex-col items-center justify-center overflow-hidden ${
        compact ? 'h-32 sm:h-36' : 'h-56 sm:h-64 lg:h-full min-h-[220px]'
      }`}
      style={{ backgroundColor: isDark ? '#0B0E14' : '#F8FAFC' }}
    >
      <TaxonIllustrationSvg
        category={category}
        accentHex={accentHex}
        label={commonName}
        isDark={isDark}
        compact={compact}
      />
      <div className="absolute bottom-2 inset-x-2 text-center pointer-events-none">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-mono text-slate-500 dark:text-zinc-400 bg-white/90 dark:bg-[#0B0E14]/90 rounded">
          {loading ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin text-[#22C55E]" />
              <span>Searching photo for {scientificName}...</span>
            </>
          ) : (
            <span>No verified photo for {scientificName}</span>
          )}
        </span>
      </div>
    </div>
  );
};

async function fetchAnimalPayload(bodyPayload: Record<string, any>) {
  const headers = buildAiHeaders();
  let response = await fetch(buildApiUrl('/api/animals'), {
    method: 'POST',
    headers,
    body: JSON.stringify(bodyPayload),
  });
  if (response.status === 404) {
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      response = await fetch(buildApiUrl('/api/animals/search'), {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
      });
    }
  }
  return parseJsonResponse<any>(response, 'Could not resolve this animal or taxon right now.');
}

export const AnimalsRoomView: React.FC = () => {
  const { isDark } = useTheme();
  const [activeRealm, setActiveRealm] = useState<'animalia' | 'botany' | 'fungi' | 'microbiology' | 'saved'>('animalia');
  const [selectedSavedAtlas, setSelectedSavedAtlas] = useState<AtlasDossier | null>(null);
  const [isSpeciesQuizOpen, setIsSpeciesQuizOpen] = useState(false);
  const [savedPack, setSavedPack] = useState<SavedStudyPackItem[]>(() => getSavedStudyPack());
  const [viewMode, setViewMode] = useState<'directory' | 'detail'>('directory');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | AnimalCategoryId>('all');
  const [discoveredAnimals, setDiscoveredAnimals] = useState<AnimalDossier[]>([]);
  const [enrichedBySciName, setEnrichedBySciName] = useState<Record<string, AnimalDossier>>({});
  const [selectedAnimalId, setSelectedAnimalId] = useState<string>(CURATED_ANIMALS[0].id);
  const [historyStack, setHistoryStack] = useState<string[]>([]);

  const [isSearching, setIsSearching] = useState(false);
  const [searchingTargetName, setSearchingTargetName] = useState<string>('');
  const [speciesFilter, setSpeciesFilter] = useState('');
  const [speciesFamilyFilter, setSpeciesFamilyFilter] = useState<string>('all');
  const [speciesIucnFilter, setSpeciesIucnFilter] = useState<string>('all');
  const [speciesSort, setSpeciesSort] = useState<'popular' | 'alpha_common' | 'scientific'>('popular');
  const [visibleSpeciesLimit, setVisibleSpeciesLimit] = useState<number>(24);
  const [allSpeciesMetaById, setAllSpeciesMetaById] = useState<
    Record<string, { totalSpeciesInTaxon?: number; gbifKey?: number; nextOffset?: number; hasMore?: boolean }>
  >({});

  const [isEnriching, setIsEnriching] = useState(false);
  const [isLoadingAllSpecies, setIsLoadingAllSpecies] = useState(false);
  const [allSpeciesLoadedIds, setAllSpeciesLoadedIds] = useState<Record<string, boolean>>({});
  const [allSpeciesError, setAllSpeciesError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Smart search live autocomplete
  const [smartSuggestions, setSmartSuggestions] = useState<SmartSuggestion[]>([]);
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const [isFetchingSuggestions, setIsFetchingSuggestions] = useState(false);

  // Verified exact-scientific-name image & video caches + multi-photo gallery + lightbox state
  const [mediaBySciName, setMediaBySciName] = useState<Record<string, MediaRecord>>(() => ({
    ...CLIENT_MEDIA_CACHE,
  }));
  const [videoBySciName, setVideoBySciName] = useState<Record<string, VideoRecord>>(() => ({
    ...CLIENT_VIDEO_CACHE,
  }));
  const [loadingMediaKeys, setLoadingMediaKeys] = useState<Record<string, boolean>>({});
  const [loadingVideoKeys, setLoadingVideoKeys] = useState<Record<string, boolean>>({});
  const [brokenImageUrls, setBrokenImageUrls] = useState<Record<string, boolean>>({});
  const [brokenVideoUrls, setBrokenVideoUrls] = useState<Record<string, boolean>>({});
  const [activePhotoIdx, setActivePhotoIdx] = useState<number>(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState<number>(1);
  const fetchedMediaBatchesRef = useRef<Set<string>>(new Set());
  const fetchedGalleryRef = useRef<Set<string>>(new Set());
  const fetchedVideosRef = useRef<Set<string>>(new Set());

  // Side-by-Side Comparison Matrix
  const [compareTaxa, setCompareTaxa] = useState<AnimalDossier[]>([]);
  const [isCompareOpen, setIsCompareOpen] = useState(false);

  // Ask Zoology Q&A
  const [animalQuestion, setAnimalQuestion] = useState('');
  const [isAskingAi, setIsAskingAi] = useState(false);
  const [qaHistory, setQaHistory] = useState<Record<string, Array<{ q: string; a: string }>>>({});
  const enrichingRef = useRef<Set<string>>(new Set());
  const detailTopRef = useRef<HTMLDivElement>(null);

  const localMatches = useMemo(
    () => searchLocalAnimals(query, selectedCategory),
    [query, selectedCategory]
  );

  const combinedDirectory = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchesTerm = (text: string) => {
      const lower = text.toLowerCase();
      if (lower.startsWith(q)) return true;
      return lower.split(/[\s(),/-]+/).some((w) => w.startsWith(q));
    };
    const filteredDiscovered = discoveredAnimals.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        matchesTerm(item.commonName) ||
        matchesTerm(item.scientificName) ||
        matchesTerm(item.taxonomy.order) ||
        matchesTerm(item.taxonomy.family) ||
        item.subspecies.some(
          (s) => matchesTerm(s.commonName) || matchesTerm(s.scientificName)
        )
      );
    });
    const seenIds = new Set(filteredDiscovered.map((d) => d.id));
    return [...filteredDiscovered, ...localMatches.filter((m) => !seenIds.has(m.id))];
  }, [discoveredAnimals, localMatches, query, selectedCategory]);

  const baseActiveAnimal: AnimalDossier = useMemo(() => {
    return (
      discoveredAnimals.find((a) => a.id === selectedAnimalId) ||
      CURATED_ANIMALS.find((a) => a.id === selectedAnimalId) ||
      combinedDirectory[0] ||
      CURATED_ANIMALS[0]
    );
  }, [discoveredAnimals, selectedAnimalId, combinedDirectory]);

  // Merge full encyclopedia dossier + verified scientific-name media seamlessly
  const activeAnimal: AnimalDossier = useMemo(() => {
    const sciKey = baseActiveAnimal.scientificName.toLowerCase();
    const rich = enrichedBySciName[sciKey];
    const cachedMedia = mediaBySciName[sciKey];
    const merged = rich
      ? {
          ...baseActiveAnimal,
          ...rich,
          id: baseActiveAnimal.id,
          accentHex: baseActiveAnimal.accentHex || rich.accentHex || '#22C55E',
          subspecies:
            baseActiveAnimal.subspecies.length >= (rich.subspecies?.length || 0)
              ? baseActiveAnimal.subspecies
              : rich.subspecies,
          recognizedSpecies:
            (baseActiveAnimal.recognizedSpecies?.length || 0) >= (rich.recognizedSpecies?.length || 0)
              ? baseActiveAnimal.recognizedSpecies
              : rich.recognizedSpecies,
          relatedAnimals:
            (baseActiveAnimal.relatedAnimals?.length || 0) >= (rich.relatedAnimals?.length || 0)
              ? baseActiveAnimal.relatedAnimals
              : rich.relatedAnimals,
        }
      : baseActiveAnimal;

    const mergedVideo = videoBySciName[sciKey];

    return {
      ...merged,
      imageUrl: merged.imageUrl || cachedMedia?.imageUrl,
      imageSource: merged.imageSource || cachedMedia?.imageSource,
      galleryImages:
        (merged.galleryImages && merged.galleryImages.length > 0 ? merged.galleryImages : cachedMedia?.galleryImages) ||
        undefined,
      wikipediaUrl: merged.wikipediaUrl || cachedMedia?.wikipediaUrl,
      videoUrl: merged.videoUrl || mergedVideo?.videoUrl,
      videoCaption: merged.videoCaption || mergedVideo?.videoCaption,
      videoSource: merged.videoSource || mergedVideo?.videoSource,
      videoSources: merged.videoSources || mergedVideo?.videoSources,
    };
  }, [baseActiveAnimal, enrichedBySciName, mediaBySciName, videoBySciName]);

  const galleryPhotos = useMemo(() => {
    const list: GalleryImage[] = [];
    const seen = new Set<string>();
    const pushPhoto = (item?: GalleryImage) => {
      if (!item?.url || brokenImageUrls[item.url]) return;
      const base = item.url.split('?')[0];
      if (seen.has(base)) return;
      seen.add(base);
      list.push(item);
    };
    if (Array.isArray(activeAnimal.galleryImages)) {
      activeAnimal.galleryImages.forEach((g) => pushPhoto(g));
    }
    if (activeAnimal.imageUrl) {
      pushPhoto({
        url: activeAnimal.imageUrl,
        caption: `${activeAnimal.commonName} (${activeAnimal.scientificName}) — verified specimen photograph`,
        sourceName: activeAnimal.imageSource || 'Wikipedia / iNaturalist',
        sourceUrl: activeAnimal.wikipediaUrl,
      });
    }
    return list;
  }, [activeAnimal, brokenImageUrls]);

  const activePhoto = galleryPhotos[activePhotoIdx] || galleryPhotos[0];
  const activeDisplayImageUrl = activePhoto?.url || activeAnimal.imageUrl;

  // Group all recognized subspecies accurately under their parent species
  const groupedSubspecies = useMemo(() => {
    const groups = new Map<
      string,
      { parentScientific: string; parentCommon?: string; entries: SubspeciesEntry[] }
    >();

    const addSub = (sub: SubspeciesEntry, defaultParentSci: string, defaultParentCommon?: string) => {
      const parentSci = (sub.parentSpecies || defaultParentSci || activeAnimal.scientificName).trim();
      const key = parentSci.toLowerCase();
      if (!groups.has(key)) {
        groups.set(key, {
          parentScientific: parentSci,
          parentCommon: sub.parentCommonName || defaultParentCommon,
          entries: [],
        });
      }
      const grp = groups.get(key)!;
      if (!grp.entries.some((e) => e.scientificName.toLowerCase() === sub.scientificName.toLowerCase())) {
        grp.entries.push(sub);
      }
    };

    for (const sub of activeAnimal.subspecies || []) {
      const fallbackParent =
        activeAnimal.rank === 'Subspecies' && activeAnimal.parentSpecies
          ? activeAnimal.parentSpecies.scientificName
          : activeAnimal.scientificName;
      const fallbackCommon =
        activeAnimal.rank === 'Subspecies' && activeAnimal.parentSpecies
          ? activeAnimal.parentSpecies.commonName
          : activeAnimal.commonName;
      addSub(sub, fallbackParent, fallbackCommon);
    }

    for (const sp of activeAnimal.recognizedSpecies || []) {
      for (const sub of sp.subspecies || []) {
        addSub(sub, sp.scientificName, sp.commonName);
      }
    }

    return Array.from(groups.values());
  }, [activeAnimal]);

  // Smart search debounced autocomplete
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSmartSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsFetchingSuggestions(true);
      try {
        const res = await fetchAnimalPayload({ action: 'suggest', query: q });
        if (!cancelled && Array.isArray(res?.suggestions)) {
          const ql = q.toLowerCase();
          const hasWordStart = (txt?: string) => {
            if (!txt) return false;
            const low = txt.toLowerCase();
            return low.startsWith(ql) || low.split(/[\s(),/-]+/).some((w) => w.startsWith(ql));
          };
          const filtered = res.suggestions.filter(
            (s: SmartSuggestion) => hasWordStart(s.commonName) || hasWordStart(s.scientificName)
          );
          setSmartSuggestions(filtered);
        }
      } catch {
        // Silent fallback to localMatches
      } finally {
        if (!cancelled) setIsFetchingSuggestions(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  // Chunked batch-fetch verified exact-scientific-name thumbnails for ALL directory cards & child taxa
  const resolveMediaBatch = async (
    taxa: Array<{
      scientificName: string;
      commonName?: string;
      rank?: string;
      isExtinct?: boolean;
      kingdom?: 'Animalia' | 'Plantae';
    }>
  ) => {
    const seen = new Set<string>();
    const pending = taxa.filter((t) => {
      const key = t.scientificName.trim().toLowerCase();
      if (
        !key ||
        seen.has(key) ||
        mediaBySciName[key] ||
        CLIENT_MEDIA_CACHE[key] ||
        fetchedMediaBatchesRef.current.has(key)
      ) {
        return false;
      }
      seen.add(key);
      return true;
    });
    if (pending.length === 0) return;

    const CHUNK_SIZE = 12;
    const chunks: Array<
      Array<{
        scientificName: string;
        commonName?: string;
        rank?: string;
        isExtinct?: boolean;
        kingdom?: 'Animalia' | 'Plantae';
      }>
    > = [];
    for (let i = 0; i < pending.length; i += CHUNK_SIZE) {
      chunks.push(pending.slice(i, i + CHUNK_SIZE));
    }

    // Run up to 2 chunks concurrently so visible thumbnails appear rapidly without blocking
    for (let c = 0; c < chunks.length; c += 2) {
      const wave = chunks.slice(c, c + 2);
      await Promise.all(
        wave.map(async (chunk) => {
          const keys = chunk.map((b) => b.scientificName.trim().toLowerCase());
          keys.forEach((k) => fetchedMediaBatchesRef.current.add(k));
          setLoadingMediaKeys((prev) => {
            const next = { ...prev };
            keys.forEach((k) => {
              next[k] = true;
            });
            return next;
          });

          try {
            const res = await fetchAnimalPayload({ action: 'media_batch', taxa: chunk });
            const resolvedMap: Record<string, MediaRecord> =
              res?.mediaMap && typeof res.mediaMap === 'object' ? { ...res.mediaMap } : {};
            // Fill any entries that came back without a photo using direct Wikipedia REST fallback
            const missing = chunk.filter((item) => !resolvedMap[item.scientificName.trim().toLowerCase()]?.imageUrl);
            if (missing.length > 0) {
              await Promise.all(
                missing.map(async (item) => {
                  const key = item.scientificName.trim().toLowerCase();
                  const fb = await fetchClientWikipediaMediaFallback(item.scientificName, item.commonName);
                  if (fb?.imageUrl) {
                    resolvedMap[key] = fb;
                  }
                })
              );
            }
            if (Object.keys(resolvedMap).length > 0) {
              Object.assign(CLIENT_MEDIA_CACHE, resolvedMap);
              setMediaBySciName((prev) => ({ ...prev, ...resolvedMap }));
            }
          } catch {
            // Static-host (e.g. Netlify without VITE_API_BASE_URL) or offline backend fallback: fetch directly from Wikipedia
            const fallbackMap: Record<string, MediaRecord> = {};
            await Promise.all(
              chunk.map(async (item) => {
                const key = item.scientificName.trim().toLowerCase();
                const fb = await fetchClientWikipediaMediaFallback(item.scientificName, item.commonName);
                if (fb?.imageUrl) {
                  fallbackMap[key] = fb;
                }
              })
            );
            if (Object.keys(fallbackMap).length > 0) {
              Object.assign(CLIENT_MEDIA_CACHE, fallbackMap);
              setMediaBySciName((prev) => ({ ...prev, ...fallbackMap }));
            }
          } finally {
            setLoadingMediaKeys((prev) => {
              const next = { ...prev };
              keys.forEach((k) => {
                delete next[k];
              });
              return next;
            });
          }
        })
      );
    }
  };

  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const getKingdomTag = (cat?: string, explicitKingdom?: string): 'Animalia' | 'Plantae' =>
      explicitKingdom === 'Plantae' || cat === 'fruits' || cat === 'plants' ? 'Plantae' : 'Animalia';

    if (viewMode === 'directory') {
      const batch = combinedDirectory.map((a) => ({
        scientificName: a.scientificName,
        commonName: a.commonName,
        rank: a.rank,
        isExtinct: a.isExtinct,
        kingdom: getKingdomTag(a.category, a.taxonomy?.kingdom),
      }));
      resolveMediaBatch(batch);
    } else {
      const activeKingdom = getKingdomTag(activeAnimal.category, activeAnimal.taxonomy?.kingdom);
      const batch: Array<{
        scientificName: string;
        commonName?: string;
        rank?: string;
        isExtinct?: boolean;
        kingdom?: 'Animalia' | 'Plantae';
      }> = [];
      if (!activeAnimal.imageUrl) {
        batch.push({
          scientificName: activeAnimal.scientificName,
          commonName: activeAnimal.commonName,
          rank: activeAnimal.rank,
          isExtinct: activeAnimal.isExtinct,
          kingdom: activeKingdom,
        });
      }
      for (const sp of activeAnimal.recognizedSpecies || []) {
        if (!sp.imageUrl) batch.push({ scientificName: sp.scientificName, commonName: sp.commonName, rank: 'Species', kingdom: activeKingdom });
      }
      for (const sub of activeAnimal.subspecies || []) {
        if (!sub.imageUrl) batch.push({ scientificName: sub.scientificName, commonName: sub.commonName, rank: 'Subspecies', kingdom: activeKingdom });
      }
      for (const rel of activeAnimal.relatedAnimals || []) {
        if (!rel.imageUrl) batch.push({ scientificName: rel.scientificName, commonName: rel.commonName, rank: rel.rank || 'Species', kingdom: activeKingdom });
      }
      resolveMediaBatch(batch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewMode,
    activeAnimal.id,
    activeAnimal.recognizedSpecies?.length,
    activeAnimal.subspecies.length,
    activeAnimal.relatedAnimals?.length,
    combinedDirectory.length,
  ]);

  const enrichAnimalWithAi = async (animal: AnimalDossier, force = false) => {
    const sciKey = animal.scientificName.toLowerCase();
    if (!force && (enrichedBySciName[sciKey]?.anatomyAndMorphology || animal.anatomyAndMorphology)) {
      return;
    }
    if (enrichingRef.current.has(sciKey)) return;
    enrichingRef.current.add(sciKey);
    setIsEnriching(true);
    try {
      const data = await fetchAnimalPayload({
        query: `${animal.commonName} (${animal.scientificName})`,
      });
      if (data?.dossier) {
        const d: AnimalDossier = data.dossier;
        setEnrichedBySciName((prev) => ({
          ...prev,
          [sciKey]: d,
          [d.scientificName.toLowerCase()]: d,
        }));
      }
    } catch {
      // Keep local dossier cleanly if busy/offline
    } finally {
      enrichingRef.current.delete(sciKey);
      setIsEnriching(false);
    }
  };

  const cleanVideoTaxonParam = (val?: string): string | undefined => {
    const s = (val || '').trim();
    if (!s) return undefined;
    const low = s.toLowerCase();
    if (
      low === 'loading...' ||
      low === 'unknown' ||
      low.startsWith('multiple') ||
      low === 'animalia' ||
      low === 'plantae'
    ) {
      return undefined;
    }
    return s;
  };

  const fetchTaxonVideo = (
    scientificName: string,
    commonName?: string,
    wikipediaUrl?: string,
    meta?: {
      family?: string;
      order?: string;
      category?: string;
      isExtinct?: boolean;
      rank?: string;
      kingdom?: 'Animalia' | 'Plantae';
    }
  ) => {
    const sciKey = scientificName.trim().toLowerCase();
    const familyParam = cleanVideoTaxonParam(meta?.family);
    const orderParam = cleanVideoTaxonParam(meta?.order);
    const rankParam = meta?.rank;
    const kingdomParam: 'Animalia' | 'Plantae' =
      meta?.kingdom === 'Plantae' || meta?.category === 'fruits' || meta?.category === 'plants'
        ? 'Plantae'
        : 'Animalia';
    const attemptKey = `${sciKey}|${kingdomParam.toLowerCase()}|${(rankParam || '').toLowerCase()}|${(familyParam || '').toLowerCase()}|${(orderParam || '').toLowerCase()}`;

    const existing = videoBySciName[sciKey] || CLIENT_VIDEO_CACHE[sciKey];
    if (!sciKey || existing?.found || fetchedVideosRef.current.has(attemptKey)) {
      return;
    }
    fetchedVideosRef.current.add(attemptKey);
    setLoadingVideoKeys((prev) => ({ ...prev, [sciKey]: true }));
    fetchAnimalPayload({
      action: 'video',
      scientificName,
      commonName,
      wikipediaUrl,
      rank: rankParam,
      family: familyParam,
      order: orderParam,
      category: meta?.category,
      kingdom: kingdomParam,
      isExtinct: Boolean(meta?.isExtinct),
    })
      .then(async (res) => {
        const hasServerVideo = Boolean(
          res?.found && (res?.videoUrl || (Array.isArray(res?.videoSources) && res.videoSources.length > 0))
        );
        let rec: VideoRecord = {
          found: hasServerVideo,
          videoUrl: res?.videoUrl,
          videoCaption: res?.videoCaption,
          videoSource: res?.videoSource,
          videoSources: Array.isArray(res?.videoSources) ? res.videoSources : undefined,
          wikipediaUrl: res?.wikipediaUrl,
          matchType: res?.matchType === 'group_fallback' ? 'group_fallback' : 'direct',
        };
        if (!rec.found) {
          const fallbackRec = await fetchClientCommonsVideoFallback(scientificName, commonName);
          if (fallbackRec?.found) {
            rec = fallbackRec;
          }
        }
        if (rec.found || familyParam || orderParam) {
          CLIENT_VIDEO_CACHE[sciKey] = rec;
        }
        setVideoBySciName((prev) => ({ ...prev, [sciKey]: rec }));
      })
      .catch(async () => {
        // Static-host or offline backend fallback: search Wikimedia Commons videos directly
        const fallbackRec = await fetchClientCommonsVideoFallback(scientificName, commonName);
        if (fallbackRec?.found) {
          CLIENT_VIDEO_CACHE[sciKey] = fallbackRec;
          setVideoBySciName((prev) => ({ ...prev, [sciKey]: fallbackRec }));
        }
      })
      .finally(() => {
        setLoadingVideoKeys((prev) => {
          const next = { ...prev };
          delete next[sciKey];
          return next;
        });
      });
  };

  useEffect(() => {
    setActivePhotoIdx(0);
    if (viewMode !== 'detail') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const sciKey = activeAnimal.scientificName.toLowerCase();
    if (!activeAnimal.anatomyAndMorphology && activeAnimal.source !== 'gbif_ai' && !activeAnimal.id.startsWith('preview_')) {
      enrichAnimalWithAi(activeAnimal);
    }

    const activeKingdom: 'Animalia' | 'Plantae' =
      activeAnimal.taxonomy?.kingdom === 'Plantae' ||
      activeAnimal.category === 'fruits' ||
      activeAnimal.category === 'plants'
        ? 'Plantae'
        : 'Animalia';

    // Fetch multi-photo authentic habitat gallery for primary specimen if not already loaded
    if ((!activeAnimal.galleryImages || activeAnimal.galleryImages.length <= 1) && !fetchedGalleryRef.current.has(sciKey)) {
      fetchedGalleryRef.current.add(sciKey);
      fetchAnimalPayload({
        action: 'media_batch',
        includeGallery: true,
        taxa: [
          {
            scientificName: activeAnimal.scientificName,
            commonName: activeAnimal.commonName,
            rank: activeAnimal.rank,
            isExtinct: activeAnimal.isExtinct,
            kingdom: activeKingdom,
          },
        ],
      })
        .then((res) => {
          if (res?.mediaMap && typeof res.mediaMap === 'object') {
            Object.assign(CLIENT_MEDIA_CACHE, res.mediaMap);
            setMediaBySciName((prev) => ({ ...prev, ...res.mediaMap }));
          }
        })
        .catch(() => {});
    }

    // Immediate non-blocking wildlife/botanical video resolution for active taxon
    fetchTaxonVideo(activeAnimal.scientificName, activeAnimal.commonName, activeAnimal.wikipediaUrl, {
      rank: activeAnimal.rank,
      family: activeAnimal.taxonomy?.family,
      order: activeAnimal.taxonomy?.order,
      category: activeAnimal.category,
      kingdom: activeKingdom,
      isExtinct: activeAnimal.isExtinct,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewMode,
    baseActiveAnimal.id,
    activeAnimal.scientificName,
    activeAnimal.rank,
    activeAnimal.taxonomy?.family,
    activeAnimal.taxonomy?.order,
  ]);

  const scrollToDetailTop = () => {
    detailTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openAnimalDetail = (animalId: string, pushHistory = true) => {
    if (pushHistory && viewMode === 'detail' && selectedAnimalId && selectedAnimalId !== animalId) {
      setHistoryStack((prev) => [...prev.slice(-14), selectedAnimalId]);
    }
    setSelectedAnimalId(animalId);
    setViewMode('detail');
    setIsLightboxOpen(false);
    setLightboxZoom(1);
    setActivePhotoIdx(0);
    setSpeciesFilter('');
    setSpeciesFamilyFilter('all');
    setSpeciesIucnFilter('all');
    setSpeciesSort('popular');
    setVisibleSpeciesLimit(24);
    setAllSpeciesError(null);
    setIsSuggestOpen(false);
    setTimeout(scrollToDetailTop, 30);
  };

  const handleBackNavigation = () => {
    if (historyStack.length > 0) {
      const prevId = historyStack[historyStack.length - 1];
      setHistoryStack((prev) => prev.slice(0, -1));
      setSelectedAnimalId(prevId);
      setActivePhotoIdx(0);
      setSpeciesFilter('');
      setSpeciesFamilyFilter('all');
      setSpeciesIucnFilter('all');
      setVisibleSpeciesLimit(24);
      setAllSpeciesError(null);
      setTimeout(scrollToDetailTop, 40);
    } else {
      setViewMode('directory');
    }
  };

  const toggleCompareTaxon = (item: AnimalDossier | { scientificName: string; commonName: string; rank?: AnimalDossier['rank']; iucnStatus?: IucnCode; family?: string; region?: string; summary?: string }) => {
    const sciLower = item.scientificName.trim().toLowerCase();
    const exists = compareTaxa.some((c) => c.scientificName.toLowerCase() === sciLower);
    if (exists) {
      setCompareTaxa((prev) => prev.filter((c) => c.scientificName.toLowerCase() !== sciLower));
      return;
    }

    const richCached =
      ('taxonomy' in item ? item : null) ||
      enrichedBySciName[sciLower] ||
      CLIENT_DOSSIER_CACHE.get(sciLower) ||
      CURATED_ANIMALS.find((c) => c.scientificName.toLowerCase() === sciLower);

    if (richCached) {
      setCompareTaxa((prev) => [...prev.slice(-2), richCached]);
      return;
    }

    const activeIsPlant =
      activeAnimal.taxonomy.kingdom === 'Plantae' ||
      activeAnimal.category === 'fruits' ||
      activeAnimal.category === 'plants';
    const placeholder: AnimalDossier = {
      id: `cmp_${sciLower.replace(/[^a-z0-9]+/g, '_')}`,
      commonName: item.commonName || item.scientificName,
      scientificName: item.scientificName,
      rank: item.rank || 'Species',
      category: activeAnimal.category,
      accentHex: activeAnimal.accentHex || '#22C55E',
      iucnCode: (item as any).iucnStatus || 'LC',
      iucnLabel: IUCN_BADGE_MAP[((item as any).iucnStatus || 'LC') as IucnCode]?.label || 'Least Concern',
      taxonomy: {
        kingdom: activeIsPlant ? 'Plantae' : 'Animalia',
        phylum: activeAnimal.taxonomy.phylum || (activeIsPlant ? 'Tracheophyta' : 'Chordata'),
        className: activeAnimal.taxonomy.className || (activeIsPlant ? 'Magnoliopsida' : 'Animalia'),
        order: activeAnimal.taxonomy.order || 'Unknown',
        family: (item as any).family || activeAnimal.taxonomy.family || 'Unknown',
        genus: item.scientificName.split(/\s+/)[0] || 'Unknown',
        species: item.scientificName,
      },
      habitat: (item as any).region || 'Loading...',
      distribution: (item as any).region || 'Loading...',
      diet: 'Loading...',
      lifespan: 'Loading...',
      sizeWeight: 'Loading...',
      signatureTrait: (item as any).summary || 'Loading...',
      summary: (item as any).summary || 'Loading full scientific metrics...',
      adaptations: [],
      ecologicalRole: 'Loading...',
      subspecies: [],
    };
    setCompareTaxa((prev) => [...prev.slice(-2), placeholder]);

    fetchAnimalPayload({ query: item.scientificName })
      .then((res) => {
        if (res?.dossier) {
          const full: AnimalDossier = res.dossier;
          CLIENT_DOSSIER_CACHE.set(sciLower, full);
          setEnrichedBySciName((prev) => ({ ...prev, [sciLower]: full }));
          setCompareTaxa((prev) =>
            prev.map((c) => (c.scientificName.toLowerCase() === sciLower ? full : c))
          );
        }
      })
      .catch(() => {});
  };

  interface PreviewTaxonMeta {
    commonName?: string;
    scientificName: string;
    rank?: string;
    family?: string;
    region?: string;
    summary?: string;
    iucnStatus?: IucnCode;
    imageUrl?: string;
    wikipediaUrl?: string;
    category?: AnimalCategoryId;
    kingdom?: 'Animalia' | 'Plantae';
    isExtinct?: boolean;
  }

  const runUniversalSearch = async (termOverride?: string, previewTaxon?: PreviewTaxonMeta) => {
    const term = (termOverride ?? query).trim();
    if (!term || term.length < 2) return;

    setIsSuggestOpen(false);
    if (termOverride) setQuery(termOverride);

    const qLower = term.toLowerCase();
    const cachedSessionDossier = CLIENT_DOSSIER_CACHE.get(qLower) || enrichedBySciName[qLower];
    if (cachedSessionDossier) {
      setDiscoveredAnimals((prev) => {
        if (prev.some((item) => item.id === cachedSessionDossier.id)) return prev;
        return [cachedSessionDossier, ...prev].slice(0, 35);
      });
      openAnimalDetail(cachedSessionDossier.id);
      setSearchError(null);
      return;
    }

    const cachedDiscovered = discoveredAnimals.find(
      (a) =>
        !a.id.startsWith('preview_') &&
        (a.commonName.toLowerCase() === qLower || a.scientificName.toLowerCase() === qLower)
    );
    if (cachedDiscovered) {
      openAnimalDetail(cachedDiscovered.id);
      setSearchError(null);
      return;
    }

    const curatedAliases: Record<string, string> = {
      ant: 'formicidae_ant',
      ants: 'formicidae_ant',
      formicidae: 'formicidae_ant',
      cat: 'felidae_cat',
      cats: 'felidae_cat',
      'big cats': 'felidae_cat',
      felines: 'felidae_cat',
      felid: 'felidae_cat',
      felids: 'felidae_cat',
      felidae: 'felidae_cat',
      dog: 'canidae_dog',
      dogs: 'canidae_dog',
      canid: 'canidae_dog',
      canids: 'canidae_dog',
      canidae: 'canidae_dog',
      bat: 'chiroptera_bat',
      bats: 'chiroptera_bat',
      chiroptera: 'chiroptera_bat',
      spider: 'araneae_spider',
      spiders: 'araneae_spider',
      araneae: 'araneae_spider',
      bear: 'ursidae_bear',
      bears: 'ursidae_bear',
      ursidae: 'ursidae_bear',
      lion: 'panthera_leo',
      lions: 'panthera_leo',
      mango: 'mangifera_indica_mango',
      mangoes: 'mangifera_indica_mango',
      mangifera: 'mangifera_indica_mango',
      apple: 'malus_domestica_apple',
      apples: 'malus_domestica_apple',
      'malus domestica': 'malus_domestica_apple',
      banana: 'musa_acuminata_banana',
      bananas: 'musa_acuminata_banana',
      plantain: 'musa_acuminata_banana',
      orange: 'citrus_sinensis_orange',
      oranges: 'citrus_sinensis_orange',
      'sweet orange': 'citrus_sinensis_orange',
      strawberry: 'fragaria_ananassa_strawberry',
      strawberries: 'fragaria_ananassa_strawberry',
      pineapple: 'ananas_comosus_pineapple',
      pineapples: 'ananas_comosus_pineapple',
      watermelon: 'citrullus_lanatus_watermelon',
      watermelons: 'citrullus_lanatus_watermelon',
      avocado: 'persea_americana_avocado',
      avocados: 'persea_americana_avocado',
      sunflower: 'helianthus_annuus_sunflower',
      sunflowers: 'helianthus_annuus_sunflower',
      'venus flytrap': 'dionaea_muscipula_flytrap',
      flytrap: 'dionaea_muscipula_flytrap',
      aloe: 'aloe_vera_plant',
      'aloe vera': 'aloe_vera_plant',
      baobab: 'adansonia_digitata_baobab',
      'baobab tree': 'adansonia_digitata_baobab',
    };
    const aliasId = curatedAliases[qLower];
    const exactCurated = CURATED_ANIMALS.find(
      (a) =>
        a.commonName.toLowerCase() === qLower ||
        a.scientificName.toLowerCase() === qLower ||
        (aliasId && a.id === aliasId)
    );
    if (exactCurated) {
      openAnimalDetail(exactCurated.id);
      setSearchError(null);
      return;
    }

    // If user clicked a known species/subspecies/suggestion card, open its page IMMEDIATELY
    // so it visibly starts fetching the wildlife video & photo while full profile loads!
    let previewId: string | null = null;
    if (previewTaxon?.scientificName) {
      const sciKey = previewTaxon.scientificName.trim().toLowerCase();
      previewId = `preview_${sciKey.replace(/[^a-z0-9]+/g, '_')}`;
      const cachedMedia = mediaBySciName[sciKey];
      const previewCat = previewTaxon.category || activeAnimal.category || 'mammals';
      const previewIsPlant =
        previewTaxon.kingdom === 'Plantae' ||
        previewCat === 'fruits' ||
        previewCat === 'plants' ||
        activeAnimal.taxonomy?.kingdom === 'Plantae';
      const previewKingdom: 'Animalia' | 'Plantae' = previewIsPlant ? 'Plantae' : 'Animalia';
      const normalizedRank: AnimalDossier['rank'] =
        previewTaxon.rank === 'Subspecies'
          ? 'Subspecies'
          : previewTaxon.rank === 'Family'
          ? 'Family'
          : previewTaxon.rank === 'Order'
          ? 'Order'
          : previewTaxon.rank === 'Genus'
          ? 'Genus'
          : 'Species';
      const previewDossier: AnimalDossier = {
        id: previewId,
        commonName: previewTaxon.commonName || previewTaxon.scientificName,
        scientificName: previewTaxon.scientificName,
        rank: normalizedRank,
        category: previewCat,
        isExtinct: previewTaxon.isExtinct,
        iucnCode: previewTaxon.iucnStatus || 'LC',
        iucnLabel: IUCN_BADGE_MAP[previewTaxon.iucnStatus || 'LC']?.label || 'Least Concern',
        lifespan: 'Loading...',
        sizeWeight: 'Loading...',
        diet: 'Loading...',
        habitat: previewTaxon.region || 'Loading habitat...',
        distribution: previewTaxon.region || 'Loading distribution...',
        ecologicalRole: 'Loading ecological profile...',
        signatureTrait: previewTaxon.summary || 'Loading anatomical and taxonomic details...',
        summary:
          previewTaxon.summary ||
          `Loading full ${previewIsPlant ? 'botanical' : 'zoological'} profile for ${previewTaxon.scientificName}...`,
        imageUrl: previewTaxon.imageUrl || cachedMedia?.imageUrl,
        wikipediaUrl: previewTaxon.wikipediaUrl || cachedMedia?.wikipediaUrl,
        taxonomy: {
          kingdom: previewKingdom,
          phylum: activeAnimal.taxonomy?.phylum || 'Loading...',
          className: activeAnimal.taxonomy?.className || 'Loading...',
          order: activeAnimal.taxonomy?.order || 'Loading...',
          family: previewTaxon.family || activeAnimal.taxonomy?.family || 'Loading...',
          genus: previewTaxon.scientificName.split(/\s+/)[0] || 'Loading...',
          species: previewTaxon.scientificName,
        },
        subspecies: [],
        adaptations: [],
        accentHex: activeAnimal.accentHex || '#22C55E',
      };
      setDiscoveredAnimals((prev) => [previewDossier, ...prev.filter((d) => d.id !== previewId)].slice(0, 35));
      openAnimalDetail(previewId);
      fetchTaxonVideo(
        previewTaxon.scientificName,
        previewTaxon.commonName,
        previewTaxon.wikipediaUrl || cachedMedia?.wikipediaUrl,
        {
          rank: normalizedRank,
          family: previewTaxon.family,
          category: previewCat,
          kingdom: previewKingdom,
          isExtinct: previewTaxon.isExtinct,
        }
      );
    }

    setIsSearching(true);
    setSearchingTargetName(previewTaxon?.commonName || term);
    setSearchError(null);

    try {
      const data = await fetchAnimalPayload({ query: term });
      if (!data?.dossier) {
        throw new Error(data?.error || 'Could not resolve this animal or taxon right now.');
      }

      const dossier: AnimalDossier = data.dossier;
      CLIENT_DOSSIER_CACHE.set(qLower, dossier);
      CLIENT_DOSSIER_CACHE.set(dossier.scientificName.toLowerCase(), dossier);
      CLIENT_DOSSIER_CACHE.set(dossier.commonName.toLowerCase(), dossier);
      setEnrichedBySciName((prev) => ({
        ...prev,
        [dossier.scientificName.toLowerCase()]: dossier,
      }));
      setDiscoveredAnimals((prev) => {
        const filtered = prev.filter((item) => item.id !== dossier.id && item.id !== previewId);
        return [dossier, ...filtered].slice(0, 35);
      });
      if (selectedCategory !== 'all' && dossier.category !== selectedCategory) {
        setSelectedCategory('all');
      }
      if (previewId) {
        setSelectedAnimalId(dossier.id);
      } else {
        openAnimalDetail(dossier.id);
      }
    } catch (err: any) {
      const localFallback = searchLocalAnimals(term, 'all');
      if (localFallback.length > 0) {
        setSelectedCategory('all');
        openAnimalDetail(localFallback[0].id);
        setSearchError(null);
      } else {
        setSearchError(err?.message || 'Unable to search the animal encyclopedia right now.');
      }
    } finally {
      setIsSearching(false);
      setSearchingTargetName('');
    }
  };

  const handleLoadAllSpecies = async (animal: AnimalDossier, requestedOffset = 0) => {
    if (isLoadingAllSpecies) return;
    setIsLoadingAllSpecies(true);
    setAllSpeciesError(null);
    try {
      const existingMeta = allSpeciesMetaById[animal.id];
      const targetKingdom: 'Animalia' | 'Plantae' =
        animal.taxonomy?.kingdom === 'Plantae' ||
        animal.category === 'fruits' ||
        animal.category === 'plants'
          ? 'Plantae'
          : 'Animalia';
      const data = await fetchAnimalPayload({
        action: 'all_species',
        commonName: animal.commonName,
        scientificName: animal.scientificName,
        family: animal.taxonomy.family,
        order: animal.taxonomy.order,
        kingdom: targetKingdom,
        gbifKey: animal.gbifKey || existingMeta?.gbifKey,
        offset: requestedOffset,
        limit: 50,
      });

      const incomingSpecies = Array.isArray(data?.speciesList) ? data.speciesList : [];
      const incomingSubspecies = Array.isArray(data?.subspeciesList) ? data.subspeciesList : [];
      const incomingRelated = Array.isArray(data?.relatedAnimals) ? data.relatedAnimals : [];

      if (incomingSpecies.length === 0 && incomingSubspecies.length === 0) {
        if (requestedOffset > 0) {
          setAllSpeciesMetaById((prev) => ({
            ...prev,
            [animal.id]: {
              ...prev[animal.id],
              hasMore: false,
            },
          }));
          return;
        }
        throw new Error(data?.error || 'No additional verified species or subspecies found.');
      }

      const mergeSpecies = (existing: AnimalDossier['recognizedSpecies'] = []) => {
        const map = new Map<string, NonNullable<AnimalDossier['recognizedSpecies']>[number]>();
        for (const s of existing) map.set(s.scientificName.toLowerCase(), s);
        incomingSpecies.forEach((s: any, idx: number) => {
          const key = String(s.scientificName || '').trim().toLowerCase();
          if (!key) return;
          const prev = map.get(key);
          map.set(key, {
            scientificName: String(s.scientificName).trim(),
            commonName: String(s.commonName || prev?.commonName || s.scientificName),
            family: s.family || prev?.family,
            genus: s.genus || prev?.genus || String(s.scientificName).trim().split(/\s+/)[0],
            region: String(s.region || prev?.region || 'Global / Regional'),
            summary: String(s.summary || prev?.summary || 'Recognized species'),
            iucnStatus: (s.iucnStatus || prev?.iucnStatus || 'LC') as IucnCode,
            isPopular: typeof s.isPopular === 'boolean' ? s.isPopular : prev?.isPopular ?? (requestedOffset === 0 && idx < 16),
            popularityRank: s.popularityRank || prev?.popularityRank,
            wikipediaUrl: s.wikipediaUrl || prev?.wikipediaUrl,
            imageUrl: prev?.imageUrl,
            subspecies: prev?.subspecies || [],
          });
        });
        return Array.from(map.values());
      };

      const mergeSubspecies = (existing: AnimalDossier['subspecies'] = []) => {
        const map = new Map<string, SubspeciesEntry>();
        for (const s of existing) map.set(s.scientificName.toLowerCase(), s);
        for (const s of incomingSubspecies) {
          const key = String(s.scientificName || '').trim().toLowerCase();
          if (!key) continue;
          const prev = map.get(key);
          map.set(key, {
            scientificName: String(s.scientificName).trim(),
            commonName: String(s.commonName || prev?.commonName || s.scientificName),
            parentSpecies: String(s.parentSpecies || prev?.parentSpecies || animal.scientificName),
            parentCommonName: s.parentCommonName || prev?.parentCommonName,
            region: String(s.region || prev?.region || 'Regional'),
            distinction: String(s.distinction || prev?.distinction || 'Recognized subspecies'),
            iucnStatus: (s.iucnStatus || prev?.iucnStatus || 'LC') as IucnCode,
            wikipediaUrl: s.wikipediaUrl || prev?.wikipediaUrl,
            imageUrl: prev?.imageUrl,
          });
        }
        return Array.from(map.values());
      };

      const mergeRelated = (existing: AnimalDossier['relatedAnimals'] = []) => {
        const map = new Map<string, NonNullable<AnimalDossier['relatedAnimals']>[number]>();
        for (const r of existing) map.set(r.scientificName.toLowerCase(), r);
        for (const r of incomingRelated) {
          const key = String(r.scientificName || '').trim().toLowerCase();
          if (!key) continue;
          const prev = map.get(key);
          map.set(key, {
            scientificName: String(r.scientificName).trim(),
            commonName: String(r.commonName || prev?.commonName || r.scientificName),
            rank: r.rank || prev?.rank || 'Species',
            relationship: String(r.relationship || prev?.relationship || 'Closely related taxon'),
            iucnStatus: (r.iucnStatus || prev?.iucnStatus || 'LC') as IucnCode,
            wikipediaUrl: r.wikipediaUrl || prev?.wikipediaUrl,
            imageUrl: prev?.imageUrl,
          });
        }
        return Array.from(map.values());
      };

      const sciKey = animal.scientificName.toLowerCase();
      setEnrichedBySciName((prev) => {
        const current = prev[sciKey] || animal;
        return {
          ...prev,
          [sciKey]: {
            ...current,
            totalSpeciesInTaxon: data?.totalSpeciesInTaxon || current.totalSpeciesInTaxon,
            gbifKey: data?.gbifKey || current.gbifKey,
            recognizedSpecies: mergeSpecies(current.recognizedSpecies),
            subspecies: mergeSubspecies(current.subspecies),
            relatedAnimals: mergeRelated(current.relatedAnimals),
          },
        };
      });
      setDiscoveredAnimals((prev) =>
        prev.map((item) =>
          item.id === animal.id || item.scientificName.toLowerCase() === sciKey
            ? {
                ...item,
                totalSpeciesInTaxon: data?.totalSpeciesInTaxon || item.totalSpeciesInTaxon,
                gbifKey: data?.gbifKey || item.gbifKey,
                recognizedSpecies: mergeSpecies(item.recognizedSpecies),
                subspecies: mergeSubspecies(item.subspecies),
                relatedAnimals: mergeRelated(item.relatedAnimals),
              }
            : item
        )
      );
      setAllSpeciesLoadedIds((prev) => ({ ...prev, [animal.id]: true }));
      setAllSpeciesMetaById((prev) => ({
        ...prev,
        [animal.id]: {
          totalSpeciesInTaxon: data?.totalSpeciesInTaxon || prev[animal.id]?.totalSpeciesInTaxon,
          gbifKey: data?.gbifKey || prev[animal.id]?.gbifKey,
          nextOffset: data?.nextOffset ?? (requestedOffset + incomingSpecies.length),
          hasMore: Boolean(data?.hasMore),
        },
      }));
      if (requestedOffset > 0) {
        setVisibleSpeciesLimit((v) => v + incomingSpecies.length);
      }

      resolveMediaBatch([
        ...incomingSpecies.slice(0, 8).map((s: any) => ({ scientificName: s.scientificName, commonName: s.commonName, rank: 'Species', kingdom: targetKingdom })),
        ...incomingSubspecies.slice(0, 4).map((s: any) => ({ scientificName: s.scientificName, commonName: s.commonName, rank: 'Subspecies', kingdom: targetKingdom })),
        ...incomingRelated.slice(0, 4).map((r: any) => ({ scientificName: r.scientificName, commonName: r.commonName, rank: 'Species', kingdom: targetKingdom })),
      ]);
    } catch (err: any) {
      setAllSpeciesError(err?.message || 'Unable to expand the species registry right now.');
    } finally {
      setIsLoadingAllSpecies(false);
    }
  };

  const handleAskAnimalQuestion = async (questionOverride?: string) => {
    const qText = (questionOverride ?? animalQuestion).trim();
    if (!qText || isAskingAi) return;
    setAnimalQuestion('');
    setIsAskingAi(true);
    const targetId = activeAnimal.id;
    const isPlant =
      activeAnimal.taxonomy?.kingdom === 'Plantae' ||
      activeAnimal.category === 'fruits' ||
      activeAnimal.category === 'plants';

    try {
      const data = await fetchAnimalPayload({
        action: 'ask',
        query: activeAnimal.scientificName,
        commonName: activeAnimal.commonName,
        scientificName: activeAnimal.scientificName,
        kingdom: isPlant ? 'Plantae' : 'Animalia',
        category: activeAnimal.category,
        question: qText,
      });
      const answer = String(data?.answer || '').trim();
      if (answer) {
        setQaHistory((prev) => ({
          ...prev,
          [targetId]: [...(prev[targetId] || []), { q: qText, a: answer }],
        }));
      }
    } catch (err: any) {
      setQaHistory((prev) => ({
        ...prev,
        [targetId]: [
          ...(prev[targetId] || []),
          { q: qText, a: err?.message || 'Unable to fetch an answer right now. Please try again.' },
        ],
      }));
    } finally {
      setIsAskingAi(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runUniversalSearch();
  };

  const previousAnimal = useMemo(() => {
    if (historyStack.length === 0) return null;
    const prevId = historyStack[historyStack.length - 1];
    return (
      discoveredAnimals.find((a) => a.id === prevId) ||
      CURATED_ANIMALS.find((a) => a.id === prevId) ||
      null
    );
  }, [historyStack, discoveredAnimals]);

  const ActiveIucn =
    IUCN_BADGE_MAP[(activeAnimal.iucnCode as IucnCode) || 'LC'] || IUCN_BADGE_MAP.LC;
  const activeQaList = qaHistory[activeAnimal.id] || [];

  return (
    <div ref={detailTopRef} className="space-y-6">
      {/* Persistent Smart Search & Classification Bar */}
      <section className="studio-hero-wash rounded-2xl border border-slate-200 dark:border-[#212836] bg-white dark:bg-[#0D1118] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#22C55E]/15 border border-[#22C55E]/35 flex items-center justify-center shrink-0">
              <PawPrint className="w-5 h-5 text-[#22C55E]" />
            </div>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight text-balance">
                Life, Animals &amp; Plants Encyclopedia
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-[#A1A1AA] mt-0.5">
                Explore mammals, birds, reptiles, amphibians, fish, insects, fruits, flowers, trees, fungi &amp; microbes — with native range maps, real vocalizations, botanical traits, and species quizzes.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsSpeciesQuizOpen(true)}
              className="studio-press px-3.5 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Visual Species Quiz</span>
            </button>
          </div>
        </div>

        {/* Kingdom & Atlas Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {(
            [
              { id: 'animalia', label: 'All Life (Animals, Fruits & Plants)', icon: PawPrint },
              { id: 'botany', label: 'Fruits & Plants (Botany Atlas)', icon: Sprout },
              { id: 'fungi', label: 'Fungi (Mycology)', icon: Leaf },
              { id: 'microbiology', label: 'Microbiology & Viruses', icon: Microscope },
              { id: 'saved', label: `Saved Offline Pack (${savedPack.length})`, icon: Bookmark },
            ] as const
          ).map((realm) => {
            const Icon = realm.icon;
            const active = activeRealm === realm.id;
            return (
              <button
                key={realm.id}
                type="button"
                onClick={() => {
                  setActiveRealm(realm.id);
                  if (realm.id !== 'botany' && realm.id !== 'fungi' && realm.id !== 'microbiology') {
                    setSelectedSavedAtlas(null);
                  }
                  if (realm.id === 'saved') {
                    setSavedPack(getSavedStudyPack());
                  }
                }}
                className={`studio-press px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors tabular-nums ${
                  active
                    ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/50'
                    : isDark
                    ? 'bg-[#131823] text-zinc-400 border-[#232A38] hover:text-white'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{realm.label}</span>
              </button>
            );
          })}
        </div>

        {activeRealm === 'animalia' && (<>

        {/* Smart Search Form with Autocomplete */}
        <div className="relative">
          <form onSubmit={handleFormSubmit} className="flex flex-col sm:flex-row gap-2">
            <div
              className={`flex-1 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors ${
                isDark
                  ? 'bg-[#121216] border-[#27272A] focus-within:border-[#22C55E]'
                  : 'bg-slate-50 border-slate-200 focus-within:border-[#22C55E]'
              }`}
            >
              <Search className="w-4 h-4 text-[#22C55E] shrink-0" />
              <input
                type="text"
                value={query}
                onFocus={() => setIsSuggestOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setIsSuggestOpen(true);
                }}
                placeholder="Search any animal, fruit, plant, flower, tree, or extinct species (e.g. Tiger, Mango, Apple, Sunflower)..."
                aria-label="Search any animal, fruit, plant, or scientific taxon"
                className="input-bare flex-1 min-w-0 bg-transparent text-base sm:text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none"
              />
              {isFetchingSuggestions && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 shrink-0" />}
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSmartSuggestions([]);
                    setSearchError(null);
                  }}
                  aria-label="Clear search"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={isSearching || query.trim().length < 2}
              className="px-5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
            >
              {isSearching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Resolving Taxon...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Search Encyclopedia</span>
                </>
              )}
            </button>
          </form>

          {/* Smart Autocomplete Dropdown */}
          {isSuggestOpen && query.trim().length >= 2 && (smartSuggestions.length > 0 || localMatches.length > 0) && (
            <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#101014] shadow-lg overflow-hidden">
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-200 dark:border-[#27272A] text-[11px] text-slate-500 dark:text-zinc-400">
                <span>Smart Taxonomic Matches</span>
                <button
                  type="button"
                  onClick={() => setIsSuggestOpen(false)}
                  className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E1E24]">
                {(smartSuggestions.length > 0
                  ? smartSuggestions
                  : localMatches.slice(0, 6).map((m) => ({
                      commonName: m.commonName,
                      scientificName: m.scientificName,
                      rank: m.rank,
                      family: m.taxonomy.family,
                      className: m.taxonomy.className,
                      isExtinct: m.isExtinct,
                    }))
                ).map((sug) => (
                  <button
                    key={sug.scientificName}
                    type="button"
                    onClick={() =>
                      runUniversalSearch(sug.scientificName, {
                        commonName: sug.commonName,
                        scientificName: sug.scientificName,
                        rank: sug.rank,
                        family: sug.family,
                        isExtinct: sug.isExtinct,
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-[#18181F] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {sug.commonName}
                      </div>
                      <div className="text-xs italic font-serif text-[#22C55E] truncate">
                        {sug.scientificName}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 shrink-0 text-right">
                      {sug.rank}
                      {sug.family ? ` · ${sug.family}` : ''}
                      {sug.isExtinct ? ' · Extinct' : ''}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Quick Examples */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400 mr-1">
            Explore:
          </span>
          {QUICK_SEARCH_EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => runUniversalSearch(ex)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap transition-colors ${
                isDark
                  ? 'bg-[#141418] hover:bg-[#1C1C24] border-[#27272A] text-zinc-300 hover:text-white'
                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              {ex}
            </button>
          ))}
        </div>

        {/* Animal Group Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none border-t border-slate-200 dark:border-[#27272A] pt-3">
          {ANIMAL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setSelectedCategory(cat.id);
                setViewMode('directory');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                selectedCategory === cat.id && viewMode === 'directory'
                  ? 'bg-[#22C55E] text-white'
                  : isDark
                  ? 'bg-[#141418] text-zinc-400 hover:text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {searchError && (
          <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300 font-semibold">
            {searchError}
          </div>
        )}
        </>)}
      </section>

      {activeRealm === 'botany' || activeRealm === 'fungi' || activeRealm === 'microbiology' ? (
        <BioAtlasExplorer
          realm={activeRealm}
          initialDossier={selectedSavedAtlas}
          onStudyPackChanged={() => setSavedPack(getSavedStudyPack())}
        />
      ) : activeRealm === 'saved' ? (
        <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Offline Study Pack &amp; Saved Specimens ({savedPack.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Bookmarked animals, plants, fungi, microbes, and human anatomy dossiers stored directly on your device for instant offline review.
              </p>
            </div>
          </div>
          {savedPack.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-[#27272A] text-center text-xs text-slate-500 dark:text-zinc-400">
              No saved entries yet. Open any animal, botanical/microbiology specimen, or human organ dossier and tap &ldquo;Save Offline&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {savedPack.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-[#22C55E] uppercase tracking-wide">
                      {item.kind} · {item.category}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</div>
                    <div className="text-xs italic font-serif text-slate-500 dark:text-zinc-400">
                      {item.subtitle}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-zinc-300 line-clamp-3 pt-1">
                      {item.summary}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#27272A]">
                    {item.kind === 'anatomy' ? (
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                        Open in Biology Lab → Saved
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (item.kind === 'animal') {
                            const ani = item.payload as AnimalDossier;
                            setDiscoveredAnimals((prev) =>
                              prev.some((x) => x.id === ani.id) ? prev : [ani, ...prev]
                            );
                            setSelectedAnimalId(ani.id);
                            setActiveRealm('animalia');
                            setViewMode('detail');
                          } else if (item.kind === 'atlas') {
                            const atl = item.payload as AtlasDossier;
                            setSelectedSavedAtlas(atl);
                            setActiveRealm(atl.realm);
                          }
                        }}
                        className="text-xs font-bold text-[#22C55E] hover:underline cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>Open Offline Entry</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSavedPack(removeStudyPackItem(item.id))}
                      aria-label={`Remove ${item.title}`}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : viewMode === 'directory' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {ANIMAL_CATEGORIES.find((c) => c.id === selectedCategory)?.label || 'All Life'} ({combinedDirectory.length})
            </h3>
            {query.trim().length >= 2 && (
              <button
                type="button"
                onClick={() => runUniversalSearch()}
                disabled={isSearching}
                className="text-xs font-bold text-[#22C55E] hover:underline cursor-pointer"
              >
                Lookup “{query.trim()}” in global database →
              </button>
            )}
          </div>

          {combinedDirectory.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-zinc-400">
                “{query}” is not in the quick index yet. Search our worldwide zoological &amp; botanical index to build its full scientific profile.
              </p>
              <button
                type="button"
                onClick={() => runUniversalSearch()}
                disabled={isSearching}
                className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Lookup “{query}”</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {combinedDirectory.map((animal) => {
                const badge =
                  IUCN_BADGE_MAP[(animal.iucnCode as IucnCode) || 'LC'] || IUCN_BADGE_MAP.LC;
                const cachedMedia = mediaBySciName[animal.scientificName.toLowerCase()];
                const imgUrl = animal.imageUrl || cachedMedia?.imageUrl;
                const wikiHref = getWikipediaAnimalUrl(
                  animal.scientificName,
                  animal.commonName,
                  animal.wikipediaUrl || cachedMedia?.wikipediaUrl
                );

                return (
                  <div
                    key={animal.id}
                    className={`bio-card-contain group rounded-xl border overflow-hidden transition-colors flex flex-col justify-between ${
                      isDark
                        ? 'bg-[#0A0A0A] border-[#27272A] hover:border-[#22C55E]/60'
                        : 'bg-white border-slate-200 hover:border-[#22C55E]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openAnimalDetail(animal.id, false)}
                      className="text-left cursor-pointer flex-1 flex flex-col"
                    >
                      <div className="w-full border-b border-slate-200 dark:border-[#27272A] overflow-hidden">
                        <TaxonMediaFrame
                          imageUrl={imgUrl}
                          commonName={animal.commonName}
                          scientificName={animal.scientificName}
                          category={animal.category}
                          accentHex={animal.accentHex}
                          isDark={isDark}
                          loading={Boolean(loadingMediaKeys[animal.scientificName.toLowerCase()])}
                          broken={Boolean(imgUrl && brokenImageUrls[imgUrl])}
                          onBreak={() =>
                            imgUrl && setBrokenImageUrls((prev) => ({ ...prev, [imgUrl]: true }))
                          }
                          compact
                        />
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                            <span>{animal.rank}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{animal.taxonomy.className}</span>
                            <span aria-hidden="true">·</span>
                            <span style={{ color: badge.hex }} className="font-semibold shrink-0">
                              {animal.isExtinct ? '† Extinct' : `${animal.iucnCode}`}
                            </span>
                          </div>
                          <div className="text-base font-bold text-slate-900 dark:text-white group-hover:text-[#22C55E] transition-colors">
                            {animal.commonName}
                          </div>
                          <div className="text-xs italic font-serif text-slate-600 dark:text-zinc-300">
                            {animal.scientificName}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2 pt-1 leading-relaxed">
                            {animal.summary}
                          </p>
                        </div>
                        <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 pt-1">
                          {animal.recognizedSpecies && animal.recognizedSpecies.length > 0
                            ? `${animal.recognizedSpecies.length} species listed`
                            : `${animal.subspecies.length} ${animal.subspecies.length === 1 ? 'subspecies' : 'subspecies'}`}
                        </div>
                      </div>
                    </button>

                    <div className="px-4 py-2.5 border-t border-slate-100 dark:border-[#1D1D22] flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => openAnimalDetail(animal.id, false)}
                        className="inline-flex items-center gap-1 font-bold text-[#22C55E] hover:underline cursor-pointer"
                      >
                        <span>Open Page</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={wikiHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        <span>Wikipedia</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* VIEW 2: DEDICATED ANIMAL DETAILS PAGE */
        <article className="space-y-6">
          {/* Back Navigation + Taxonomic Breadcrumbs */}
          <nav
            aria-label="Encyclopedia breadcrumbs"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] px-4 py-3"
          >
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400">
              <button
                type="button"
                onClick={() => {
                  setHistoryStack([]);
                  setViewMode('directory');
                }}
                className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-zinc-200 hover:text-[#22C55E] cursor-pointer whitespace-nowrap"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Encyclopedia</span>
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory(activeAnimal.category);
                  setViewMode('directory');
                }}
                className="hover:text-[#22C55E] hover:underline cursor-pointer whitespace-nowrap"
              >
                {ANIMAL_CATEGORIES.find((c) => c.id === activeAnimal.category)?.label || activeAnimal.taxonomy.className}
              </button>
              {activeAnimal.taxonomy.order && activeAnimal.taxonomy.order !== 'Unknown' && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => runUniversalSearch(activeAnimal.taxonomy.order)}
                    className="hover:text-[#22C55E] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Order {activeAnimal.taxonomy.order}
                  </button>
                </>
              )}
              {activeAnimal.taxonomy.family &&
                activeAnimal.taxonomy.family !== 'Unknown' &&
                !activeAnimal.taxonomy.family.toLowerCase().includes('multiple') && (
                  <>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <button
                      type="button"
                      onClick={() => runUniversalSearch(activeAnimal.taxonomy.family)}
                      className="hover:text-[#22C55E] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {activeAnimal.taxonomy.family}
                    </button>
                  </>
                )}
              {activeAnimal.rank === 'Subspecies' && activeAnimal.parentSpecies && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => runUniversalSearch(activeAnimal.parentSpecies!.scientificName)}
                    className="font-semibold text-[#22C55E] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {activeAnimal.parentSpecies.commonName}
                  </button>
                </>
              )}
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-bold text-slate-900 dark:text-white truncate max-w-[220px]">
                {activeAnimal.commonName}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(() => {
                const saveId = `animal_${activeAnimal.scientificName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
                const savedNow = isStudyPackSaved(saveId);
                return (
                  <button
                    type="button"
                    onClick={() => {
                      const res = toggleStudyPackItem({
                        id: saveId,
                        kind: 'animal',
                        title: activeAnimal.commonName,
                        subtitle: activeAnimal.scientificName,
                        category: activeAnimal.taxonomy.className || activeAnimal.category,
                        imageUrl: activeDisplayImageUrl,
                        summary: activeAnimal.summary,
                        savedAt: Date.now(),
                        payload: activeAnimal,
                      });
                      setSavedPack(res.items);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      savedNow
                        ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                        : 'border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] hover:border-[#22C55E] text-slate-800 dark:text-zinc-200'
                    }`}
                  >
                    {savedNow ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5 text-[#22C55E]" />}
                    <span>{savedNow ? 'Saved Offline' : 'Save Offline'}</span>
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => toggleCompareTaxon(activeAnimal)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  compareTaxa.some((c) => c.scientificName.toLowerCase() === activeAnimal.scientificName.toLowerCase())
                    ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                    : 'border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] hover:border-[#22C55E] text-slate-800 dark:text-zinc-200'
                }`}
              >
                {compareTaxa.some((c) => c.scientificName.toLowerCase() === activeAnimal.scientificName.toLowerCase()) ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>In Comparison</span>
                  </>
                ) : (
                  <>
                    <Scale className="w-3.5 h-3.5 text-[#22C55E]" />
                    <span>Compare</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleBackNavigation}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] hover:border-[#22C55E] text-xs font-semibold text-slate-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  {previousAnimal ? `Back to ${previousAnimal.commonName}` : 'Back to Directory'}
                </span>
              </button>
            </div>
          </nav>

          {/* Interactive Comparison Bar (shown whenever 1–3 taxa are queued) */}
          {compareTaxa.length > 0 && (
            <div className="p-3 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Scale className="w-4 h-4 text-[#22C55E] shrink-0" />
                <span className="font-bold text-slate-900 dark:text-white">
                  Compare ({compareTaxa.length}/3):
                </span>
                {compareTaxa.map((item) => (
                  <span
                    key={item.scientificName}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#121216] border border-slate-200 dark:border-[#27272A] text-slate-800 dark:text-zinc-200 font-medium"
                  >
                    <span>{item.commonName}</span>
                    <button
                      type="button"
                      onClick={() => toggleCompareTaxon(item)}
                      aria-label={`Remove ${item.commonName} from comparison`}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCompareOpen(true)}
                  disabled={compareTaxa.length < 2}
                  className="px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {compareTaxa.length < 2 ? 'Select 1 more to compare' : 'Open Side-by-Side Comparison'}
                </button>
                <button
                  type="button"
                  onClick={() => setCompareTaxa([])}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Active Species, Video & Photo Resolution Banner when navigating */}
          {isSearching && (
            <div className="p-3.5 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 flex items-center gap-2.5 text-xs font-semibold text-slate-900 dark:text-white">
              <Loader2 className="w-4 h-4 animate-spin text-[#22C55E] shrink-0" />
              <span>
                Loading species profile, verified photographs &amp; wildlife video for {searchingTargetName || 'selected animal'}...
              </span>
            </div>
          )}

          {/* Hero Specimen Plate (2-Column Balanced Grid) */}
          <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              {/* Left Column: Verified Real Specimen & Habitat Photos + Wildlife Video */}
              <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#27272A] flex flex-col">
                <div className="px-4 py-2 border-b border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-zinc-200">
                    <ImageIcon className="w-3.5 h-3.5 text-[#22C55E]" />
                    <span>
                      Authentic Photographs{galleryPhotos.length > 1 ? ` (${activePhotoIdx + 1}/${galleryPhotos.length})` : ''}
                    </span>
                  </span>
                  {activeDisplayImageUrl && !brokenImageUrls[activeDisplayImageUrl] && (
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxZoom(1);
                        setIsLightboxOpen(true);
                      }}
                      className="text-xs font-semibold text-[#22C55E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Zoom Image</span>
                    </button>
                  )}
                </div>

                <div>
                  <TaxonMediaFrame
                    imageUrl={activeDisplayImageUrl}
                    commonName={activeAnimal.commonName}
                    scientificName={activeAnimal.scientificName}
                    category={activeAnimal.category}
                    accentHex={activeAnimal.accentHex}
                    isDark={isDark}
                    loading={Boolean(loadingMediaKeys[activeAnimal.scientificName.toLowerCase()])}
                    broken={Boolean(activeDisplayImageUrl && brokenImageUrls[activeDisplayImageUrl])}
                    onInspect={
                      activeDisplayImageUrl && !brokenImageUrls[activeDisplayImageUrl]
                        ? () => {
                            setLightboxZoom(1);
                            setIsLightboxOpen(true);
                          }
                        : undefined
                    }
                    onBreak={() =>
                      activeDisplayImageUrl &&
                      setBrokenImageUrls((prev) => ({
                        ...prev,
                        [activeDisplayImageUrl]: true,
                      }))
                    }
                  />
                </div>

                {/* Multi-Photo Habitat & Wild Observation Strip */}
                {galleryPhotos.length > 1 && (
                  <div className="px-3 py-2 border-t border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] flex items-center gap-2 overflow-x-auto scrollbar-none">
                    {galleryPhotos.map((g, idx) => (
                      <button
                        key={g.url}
                        type="button"
                        onClick={() => setActivePhotoIdx(idx)}
                        title={g.caption || `${activeAnimal.commonName} photo ${idx + 1}`}
                        className={`w-14 h-11 rounded-md overflow-hidden border shrink-0 cursor-pointer transition-all ${
                          idx === activePhotoIdx
                            ? 'border-[#22C55E] ring-2 ring-[#22C55E]/30'
                            : 'border-slate-200 dark:border-[#27272A] opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={g.url}
                          alt={g.caption || `${activeAnimal.commonName} specimen view ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onError={() =>
                            setBrokenImageUrls((prev) => ({ ...prev, [g.url]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                <div className="px-4 py-2.5 border-t border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] flex flex-col gap-1 text-xs">
                  {activePhoto?.caption && (
                    <p className="text-[11px] text-slate-600 dark:text-zinc-300 line-clamp-2">
                      {activePhoto.caption}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-zinc-400 truncate">
                      {activeDisplayImageUrl && !brokenImageUrls[activeDisplayImageUrl]
                        ? `Photo source: ${activePhoto?.sourceName || activeAnimal.imageSource || 'Wikipedia'}`
                        : loadingMediaKeys[activeAnimal.scientificName.toLowerCase()]
                        ? `Searching real photograph for ${activeAnimal.scientificName}...`
                        : `Specimen placeholder · No verified photo for ${activeAnimal.scientificName}`}
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      {activeDisplayImageUrl && !brokenImageUrls[activeDisplayImageUrl] && (
                        <a
                          href={activePhoto?.sourceUrl || activeDisplayImageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#22C55E] hover:underline whitespace-nowrap"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Source Link</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <a
                        href={getWikipediaAnimalUrl(
                          activeAnimal.scientificName,
                          activeAnimal.commonName,
                          activeAnimal.wikipediaUrl
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                      >
                        <span>Wikipedia</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>

                {/* Inline Wildlife / Botanical Video Section */}
                {(() => {
                  const isActivePlant =
                    activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                    activeAnimal.category === 'fruits' ||
                    activeAnimal.category === 'plants';
                  return (
                    <>
                      <div className="px-4 py-3 border-t border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200">
                            <Video className="w-3.5 h-3.5 text-[#22C55E]" />
                            <span>
                              {videoBySciName[activeAnimal.scientificName.toLowerCase()]?.matchType === 'group_fallback'
                                ? isActivePlant
                                  ? 'Related Botanical Video'
                                  : 'Related Wildlife Video'
                                : isActivePlant
                                ? 'Botanical Video'
                                : 'Wildlife Video'}
                              {activeAnimal.videoSource ? ` · ${activeAnimal.videoSource}` : ''}
                            </span>
                          </span>
                          <a
                            href={`https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
                              `${activeAnimal.scientificName} filetype:video`
                            )}&title=Special:MediaSearch&type=video`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                          >
                            <span>More Video Clips</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>

                        {loadingVideoKeys[activeAnimal.scientificName.toLowerCase()] ? (
                          <div
                            className={`rounded-lg border border-slate-200 dark:border-[#27272A] p-4 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400 ${
                              isDark ? 'bg-[#080A0F]' : 'bg-slate-50'
                            }`}
                          >
                            <Loader2 className="w-4 h-4 animate-spin text-[#22C55E] shrink-0" />
                            <span>
                              Fetching verified {isActivePlant ? 'botanical' : 'wildlife'} video for {activeAnimal.commonName}...
                            </span>
                          </div>
                        ) : (() => {
                          const rawCandidates: Array<{ url: string; mime: string; width?: number; height?: number }> = [];
                          const seenUrls = new Set<string>();
                          const pushCandidate = (url?: string, mime?: string, width?: number, height?: number) => {
                            const clean = (url || '').trim();
                            if (!clean || seenUrls.has(clean)) return;
                            seenUrls.add(clean);
                            rawCandidates.push({
                              url: clean,
                              mime: mime || inferVideoMime(clean),
                              width,
                              height,
                            });
                          };
                          for (const s of activeAnimal.videoSources || []) {
                            pushCandidate(s.url, s.mime, s.width, s.height);
                          }
                          if (activeAnimal.videoUrl) {
                            pushCandidate(activeAnimal.videoUrl);
                          }
                          const hasUniversal = rawCandidates.some(
                            (s) => s.mime === 'video/mp4' || s.mime === 'video/webm'
                          );
                          const compatCandidates = hasUniversal
                            ? rawCandidates.filter((s) => s.mime !== 'video/quicktime')
                            : rawCandidates;
                          const playableSources = compatCandidates.filter((s) => !brokenVideoUrls[s.url]);
                          const fallbackOpenUrl = compatCandidates[0]?.url || activeAnimal.videoUrl;

                          if (compatCandidates.length === 0) {
                            return (
                              <div
                                className={`rounded-lg border border-dashed border-slate-200 dark:border-[#27272A] p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                                  isDark ? 'bg-[#080A0F]' : 'bg-slate-50'
                                }`}
                              >
                                <span className="text-slate-500 dark:text-zinc-400">
                                  No verified video clip available for {activeAnimal.commonName}.
                                </span>
                                <a
                                  href={`https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
                                    `${activeAnimal.scientificName} filetype:video`
                                  )}&title=Special:MediaSearch&type=video`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#22C55E] hover:underline whitespace-nowrap"
                                >
                                  <span>Search Wikimedia Commons Video</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            );
                          }

                          if (playableSources.length === 0) {
                            return (
                              <div
                                className={`rounded-lg border border-dashed border-slate-200 dark:border-[#27272A] p-3.5 space-y-2.5 text-xs ${
                                  isDark ? 'bg-[#080A0F]' : 'bg-slate-50'
                                }`}
                              >
                                <p className="text-slate-600 dark:text-zinc-300">
                                  Inline video playback could not load in this browser for {activeAnimal.commonName}.
                                </p>
                                <div className="flex flex-wrap items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBrokenVideoUrls((prev) => {
                                        const next = { ...prev };
                                        for (const c of compatCandidates) delete next[c.url];
                                        return next;
                                      })
                                    }
                                    className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#3F3F46] font-semibold text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                                  >
                                    Retry Video
                                  </button>
                                  {fallbackOpenUrl && (
                                    <a
                                      href={fallbackOpenUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-semibold text-[#22C55E] hover:underline whitespace-nowrap"
                                    >
                                      <span>Open Video File</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                  <a
                                    href={`https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
                                      `${activeAnimal.scientificName} filetype:video`
                                    )}&title=Special:MediaSearch&type=video`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                                  >
                                    <span>More Clips</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              </div>
                            );
                          }

                          const activeSrc = playableSources[0];
                          return (
                            <div className="space-y-1.5">
                              <div className="relative w-full aspect-video min-h-[180px] max-h-64 rounded-lg overflow-hidden bg-black">
                                <video
                                  key={activeSrc.url}
                                  src={activeSrc.url}
                                  controls
                                  playsInline
                                  preload="metadata"
                                  poster={
                                    activeDisplayImageUrl && !brokenImageUrls[activeDisplayImageUrl]
                                      ? activeDisplayImageUrl
                                      : undefined
                                  }
                                  onError={() =>
                                    setBrokenVideoUrls((prev) => ({
                                      ...prev,
                                      [activeSrc.url]: true,
                                    }))
                                  }
                                  className="w-full h-full object-contain bg-black"
                                />
                              </div>
                              <div className="flex items-start justify-between gap-2">
                                {activeAnimal.videoCaption ? (
                                  <p className="text-[11px] text-slate-600 dark:text-zinc-300 line-clamp-2 flex-1">
                                    {activeAnimal.videoCaption}
                                  </p>
                                ) : (
                                  <span className="flex-1" />
                                )}
                                <a
                                  href={activeSrc.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#22C55E] hover:underline whitespace-nowrap shrink-0"
                                >
                                  <span>Open</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Verified Animal Calls & Field Sound Recordings (Animalia only) */}
                      {!isActivePlant && (
                        <div className="px-4 pb-3 border-t border-slate-200 dark:border-[#27272A] pt-3 bg-white dark:bg-[#0A0A0A]">
                          <BioAudioCard
                            mode="animal"
                            commonName={activeAnimal.commonName}
                            scientificName={activeAnimal.scientificName}
                            gbifKey={activeAnimal.gbifKey}
                          />
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Right Column: Identity, Status & Overview */}
              <div className="lg:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                    <span className="text-[#22C55E]">{activeAnimal.rank}</span>
                    <span aria-hidden="true">·</span>
                    <span>Class {activeAnimal.taxonomy.className}</span>
                    <span aria-hidden="true">·</span>
                    <span>Order {activeAnimal.taxonomy.order}</span>
                    {activeAnimal.vitalStats?.scientificEtymology && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{activeAnimal.vitalStats.scientificEtymology}</span>
                      </>
                    )}
                  </div>

                  <div>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight text-balance">
                      {activeAnimal.commonName}
                    </h3>
                    <p className="text-base sm:text-lg italic font-serif text-slate-600 dark:text-zinc-300 mt-0.5">
                      {activeAnimal.scientificName}
                    </p>
                  </div>

                  {activeAnimal.rank === 'Subspecies' && activeAnimal.parentSpecies && (
                    <div className="text-xs text-slate-600 dark:text-zinc-300">
                      Parent Species:{' '}
                      <button
                        type="button"
                        onClick={() =>
                          runUniversalSearch(activeAnimal.parentSpecies!.scientificName)
                        }
                        className="font-bold text-[#22C55E] hover:underline cursor-pointer"
                      >
                        {activeAnimal.parentSpecies.commonName} (
                        <em className="italic font-serif">
                          {activeAnimal.parentSpecies.scientificName}
                        </em>
                        ) →
                      </button>
                    </div>
                  )}

                  {/* Explicit Text-First Conservation / Extinction Status */}
                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold pt-1">
                    <span style={{ color: ActiveIucn.hex }} className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true">{activeAnimal.isExtinct ? '†' : '●'}</span>
                      <span>
                        IUCN Status: {activeAnimal.iucnCode} —{' '}
                        {activeAnimal.iucnLabel || ActiveIucn.label}
                      </span>
                    </span>
                    {activeAnimal.eraOrExtinction && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-zinc-300 font-mono tabular-nums">
                          {activeAnimal.eraOrExtinction}
                        </span>
                      </>
                    )}
                  </div>

                  {activeAnimal.disputedClassification && (
                    <div className="p-3 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Disputed Classification Note: </span>
                        <span>{activeAnimal.disputedClassification}</span>
                      </div>
                    </div>
                  )}

                  <p className="text-sm sm:text-[15px] text-slate-700 dark:text-zinc-300 leading-relaxed pt-1">
                    {activeAnimal.summary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {(!activeAnimal.anatomyAndMorphology || !activeAnimal.weightKgLb || !activeAnimal.predators) && (
                    <button
                      type="button"
                      onClick={() => enrichAnimalWithAi(activeAnimal, true)}
                      disabled={isEnriching}
                      className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isEnriching ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isEnriching ? 'Loading Complete Encyclopedia Data...' : 'Load Complete Encyclopedia Data'}
                      </span>
                    </button>
                  )}
                  {(activeAnimal.rank === 'Species' || activeAnimal.rank === 'Subspecies') &&
                    activeAnimal.taxonomy.family &&
                    activeAnimal.taxonomy.family !== 'Unknown' &&
                    !activeAnimal.taxonomy.family.toLowerCase().includes('multiple') && (
                      <button
                        type="button"
                        onClick={() => runUniversalSearch(activeAnimal.taxonomy.family)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] hover:border-[#22C55E] text-xs font-semibold text-slate-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#22C55E]" />
                        <span>Explore All Family {activeAnimal.taxonomy.family} Species</span>
                      </button>
                    )}
                </div>
              </div>
            </div>

            {/* Full-Width 8-Cell Key Scientific Metrics Grid (Avg/Max Size, Weight kg & lb, Lifespan, Diet, Predators, Habitat, Distribution) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-[#27272A] border-t border-slate-200 dark:border-[#27272A] bg-slate-50/70 dark:bg-[#0E0E12]">
              <div className="p-4 space-y-1 border-b border-slate-200 dark:border-[#27272A]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Average &amp; Maximum Size</span>
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white font-mono tabular-nums space-y-0.5">
                  <div>Avg: {activeAnimal.averageSize || activeAnimal.sizeWeight}</div>
                  {activeAnimal.maximumSize && (
                    <div className="text-slate-600 dark:text-zinc-300 font-semibold">
                      Max: {activeAnimal.maximumSize}
                    </div>
                  )}
                </div>
              </div>
              <div className="p-4 space-y-1 border-b border-slate-200 dark:border-[#27272A]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Weight (kg &amp; lb)</span>
                </div>
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                  {activeAnimal.weightKgLb || activeAnimal.sizeWeight}
                </div>
              </div>
              <div className="p-4 space-y-1 border-b border-slate-200 dark:border-[#27272A]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Lifespan</span>
                </div>
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                  {activeAnimal.lifespan}
                </div>
              </div>
              <div className="p-4 space-y-1 border-b border-slate-200 dark:border-[#27272A]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Utensils className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>
                    {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                    activeAnimal.category === 'fruits' ||
                    activeAnimal.category === 'plants'
                      ? 'Nutrition & Seed Dispersers'
                      : 'Diet & Natural Predators'}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white space-y-0.5">
                  <div className="line-clamp-2">{activeAnimal.diet}</div>
                  {activeAnimal.predators && (
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 line-clamp-2">
                      {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                      activeAnimal.category === 'fruits' ||
                      activeAnimal.category === 'plants'
                        ? `Dispersers / Pests: ${activeAnimal.predators}`
                        : `Predators: ${activeAnimal.predators}`}
                    </div>
                  )}
                </div>
              </div>
              <div className="p-4 space-y-1 lg:col-span-2">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Leaf className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Natural Habitat</span>
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {activeAnimal.habitat}
                </div>
              </div>
              <div className="p-4 space-y-1 lg:col-span-2">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Geographical Distribution</span>
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {activeAnimal.distribution}
                </div>
              </div>
            </div>
          </section>

          {/* Scientific Taxonomy Hierarchy Table */}
          <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <GitBranch className="w-4 h-4 text-[#22C55E]" />
                <h3>Scientific Classification</h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-zinc-400">
                Linnaean Taxonomic Hierarchy
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { rank: 'Kingdom', value: activeAnimal.taxonomy.kingdom },
                { rank: 'Phylum', value: activeAnimal.taxonomy.phylum },
                { rank: 'Class', value: activeAnimal.taxonomy.className },
                { rank: 'Order', value: activeAnimal.taxonomy.order },
                { rank: 'Family', value: activeAnimal.taxonomy.family },
                { rank: 'Genus', value: activeAnimal.taxonomy.genus },
                { rank: 'Species', value: activeAnimal.taxonomy.species },
                {
                  rank: 'Subspecies',
                  value:
                    activeAnimal.taxonomy.subspecies ||
                    (activeAnimal.subspecies.length > 0
                      ? `${activeAnimal.subspecies.length} listed below`
                      : 'Monotypic / Higher rank'),
                },
              ].map((tier) => (
                <div
                  key={tier.rank}
                  className="p-3 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216]"
                >
                  <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                    {tier.rank}
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                    {tier.value}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Interactive Wild Geographic Distribution Map & Top Countries */}
          <RangeMapCard
            scientificName={activeAnimal.scientificName}
            commonName={activeAnimal.commonName}
            gbifKey={activeAnimal.gbifKey}
            kingdom={
              activeAnimal.taxonomy?.kingdom === 'Plantae' ||
              activeAnimal.category === 'fruits' ||
              activeAnimal.category === 'plants'
                ? 'Plantae'
                : 'Animalia'
            }
          />

          {/* RECOGNIZED SPECIES SECTION (<=50 shows all; >50 shows popular first + search, filters & Load More) */}
          {(activeAnimal.recognizedSpecies && activeAnimal.recognizedSpecies.length > 0) ||
          ['Order', 'Family', 'Genus'].includes(activeAnimal.rank) ? (() => {
            const rawSpecies = activeAnimal.recognizedSpecies || [];
            const meta = allSpeciesMetaById[activeAnimal.id];
            const totalRecognized = Math.max(
              activeAnimal.totalSpeciesInTaxon || meta?.totalSpeciesInTaxon || rawSpecies.length,
              rawSpecies.length
            );
            const isSmallTaxonGroup = totalRecognized > 0 && totalRecognized <= 50;

            const uniqueFamilies = Array.from(
              new Set(rawSpecies.map((s) => (s.family || '').trim()).filter(Boolean))
            ).sort();
            const uniqueIucn = Array.from(
              new Set(rawSpecies.map((s) => s.iucnStatus).filter(Boolean))
            );

            const filteredSpecies = rawSpecies
              .filter((sp) => {
                if (speciesFamilyFilter !== 'all' && (sp.family || '') !== speciesFamilyFilter) {
                  return false;
                }
                if (speciesIucnFilter !== 'all' && sp.iucnStatus !== speciesIucnFilter) {
                  return false;
                }
                const fq = speciesFilter.trim().toLowerCase();
                if (!fq) return true;
                return (
                  sp.commonName.toLowerCase().includes(fq) ||
                  sp.scientificName.toLowerCase().includes(fq) ||
                  (sp.family || '').toLowerCase().includes(fq) ||
                  (sp.genus || '').toLowerCase().includes(fq) ||
                  sp.region.toLowerCase().includes(fq)
                );
              })
              .slice()
              .sort((a, b) => {
                if (speciesSort === 'alpha_common') {
                  return a.commonName.localeCompare(b.commonName);
                }
                if (speciesSort === 'scientific') {
                  return a.scientificName.localeCompare(b.scientificName);
                }
                // Default: Popular & well-known species first, then alphabetical/scientific
                const aPop = a.isPopular ? 1 : 0;
                const bPop = b.isPopular ? 1 : 0;
                if (aPop !== bPop) return bPop - aPop;
                if (a.popularityRank && b.popularityRank) return a.popularityRank - b.popularityRank;
                return a.scientificName.localeCompare(b.scientificName);
              });

            const effectiveCap = isSmallTaxonGroup ? 50 : visibleSpeciesLimit;
            const visibleSpecies = filteredSpecies.slice(0, effectiveCap);
            const hasMoreLocal = filteredSpecies.length > visibleSpecies.length;
            const hasMoreRemote = Boolean(meta?.hasMore);

            return (
              <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Recognized Species ({rawSpecies.length}
                      {totalRecognized > rawSpecies.length ? ` of ${totalRecognized.toLocaleString()}+` : ''})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {isSmallTaxonGroup
                        ? `Displaying all ${totalRecognized} recognized species organized by family & genus — tap any species for its dedicated page.`
                        : `Popular & well-known species shown first, followed by catalogued species from GBIF & IUCN.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLoadAllSpecies(activeAnimal, 0)}
                    disabled={isLoadingAllSpecies}
                    className="px-3.5 py-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 hover:bg-[#22C55E]/20 text-[#22C55E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {isLoadingAllSpecies ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading Registry...</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-3.5 h-3.5" />
                        <span>
                          {allSpeciesLoadedIds[activeAnimal.id]
                            ? 'Refresh Species List'
                            : isSmallTaxonGroup
                            ? 'Load Complete Species List'
                            : 'Load Extended Registry'}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {rawSpecies.length > 4 && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216]">
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={speciesFilter}
                        onChange={(e) => setSpeciesFilter(e.target.value)}
                        placeholder={`Search ${rawSpecies.length} listed species by name, genus, or region...`}
                        className="input-bare flex-1 min-w-0 bg-transparent text-base sm:text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                      />
                      {speciesFilter && (
                        <button
                          type="button"
                          onClick={() => setSpeciesFilter('')}
                          className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {uniqueFamilies.length > 1 && (
                        <select
                          aria-label="Filter by Family"
                          value={speciesFamilyFilter}
                          onChange={(e) => setSpeciesFamilyFilter(e.target.value)}
                          className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] text-xs font-medium text-slate-800 dark:text-zinc-200"
                        >
                          <option value="all">All Families ({uniqueFamilies.length})</option>
                          {uniqueFamilies.map((fam) => (
                            <option key={fam} value={fam}>
                              Family {fam}
                            </option>
                          ))}
                        </select>
                      )}
                      {uniqueIucn.length > 1 && (
                        <select
                          aria-label="Filter by IUCN Conservation Status"
                          value={speciesIucnFilter}
                          onChange={(e) => setSpeciesIucnFilter(e.target.value)}
                          className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] text-xs font-medium text-slate-800 dark:text-zinc-200"
                        >
                          <option value="all">All IUCN Status</option>
                          {uniqueIucn.map((code) => (
                            <option key={code} value={code}>
                              {code} — {IUCN_BADGE_MAP[code as IucnCode]?.label || code}
                            </option>
                          ))}
                        </select>
                      )}
                      <select
                        aria-label="Sort species"
                        value={speciesSort}
                        onChange={(e) => setSpeciesSort(e.target.value as any)}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] text-xs font-medium text-slate-800 dark:text-zinc-200"
                      >
                        <option value="popular">Popular First</option>
                        <option value="alpha_common">Common Name (A–Z)</option>
                        <option value="scientific">Scientific Name (A–Z)</option>
                      </select>
                    </div>
                  </div>
                )}

                {visibleSpecies.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {visibleSpecies.map((sp) => {
                      const spBadge = IUCN_BADGE_MAP[sp.iucnStatus || 'LC'] || IUCN_BADGE_MAP.LC;
                      const sciKey = sp.scientificName.toLowerCase();
                      const cached = mediaBySciName[sciKey];
                      const imgUrl = sp.imageUrl || cached?.imageUrl;
                      const inCompare = compareTaxa.some(
                        (c) => c.scientificName.toLowerCase() === sciKey
                      );

                      return (
                        <div
                          key={sp.scientificName}
                          style={{ contentVisibility: 'auto', containIntrinsicSize: '260px' }}
                          className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] overflow-hidden flex flex-col justify-between"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              runUniversalSearch(sp.scientificName, {
                                commonName: sp.commonName,
                                scientificName: sp.scientificName,
                                rank: 'Species',
                                family: sp.family,
                                region: sp.region,
                                summary: sp.summary,
                                iucnStatus: sp.iucnStatus,
                                imageUrl: imgUrl,
                                wikipediaUrl: sp.wikipediaUrl || cached?.wikipediaUrl,
                                category: activeAnimal.category,
                              })
                            }
                            className="text-left group cursor-pointer"
                          >
                            <div className="border-b border-slate-200 dark:border-[#27272A]">
                              <TaxonMediaFrame
                                imageUrl={imgUrl}
                                commonName={sp.commonName}
                                scientificName={sp.scientificName}
                                category={activeAnimal.category}
                                accentHex={activeAnimal.accentHex}
                                isDark={isDark}
                                loading={Boolean(loadingMediaKeys[sciKey])}
                                broken={Boolean(imgUrl && brokenImageUrls[imgUrl])}
                                onBreak={() =>
                                  imgUrl &&
                                  setBrokenImageUrls((prev) => ({ ...prev, [imgUrl]: true }))
                                }
                                compact
                              />
                            </div>
                            <div className="p-3.5 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                                <span className="truncate">
                                  {sp.family ? `${sp.family}` : 'Species'}
                                  {sp.genus ? ` · ${sp.genus}` : ''}
                                </span>
                                <span style={{ color: spBadge.hex }} className="font-semibold shrink-0">
                                  {sp.iucnStatus === 'EX' ? '† EX' : `● ${sp.iucnStatus}`}
                                </span>
                              </div>
                              <div className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#22C55E] transition-colors">
                                {sp.commonName}
                              </div>
                              <div className="text-xs italic font-serif text-[#22C55E]">
                                {sp.scientificName}
                              </div>
                              <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                                {sp.summary}
                              </p>
                            </div>
                          </button>

                          {/* Subspecies nested directly under this parent species */}
                          {sp.subspecies && sp.subspecies.length > 0 && (
                            <div className="px-3.5 pb-3 pt-2 border-t border-slate-200/80 dark:border-[#27272A] space-y-1.5">
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                                Subspecies of <em className="italic font-serif">{sp.scientificName}</em>:
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {sp.subspecies.map((sub) => (
                                  <div
                                    key={sub.scientificName}
                                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#18181F] text-[11px]"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        runUniversalSearch(sub.scientificName, {
                                          commonName: sub.commonName,
                                          scientificName: sub.scientificName,
                                          rank: 'Subspecies',
                                          region: sub.region,
                                          summary: sub.distinction,
                                          iucnStatus: sub.iucnStatus,
                                          wikipediaUrl: sub.wikipediaUrl,
                                          category: activeAnimal.category,
                                        })
                                      }
                                      className="font-medium text-slate-800 dark:text-zinc-200 hover:text-[#22C55E] cursor-pointer text-left"
                                    >
                                      {sub.commonName} (
                                      <em className="italic font-serif text-[#22C55E]">
                                        {sub.scientificName}
                                      </em>
                                      )
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="px-3.5 py-2 border-t border-slate-200/80 dark:border-[#27272A] flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                runUniversalSearch(sp.scientificName, {
                                  commonName: sp.commonName,
                                  scientificName: sp.scientificName,
                                  rank: 'Species',
                                  family: sp.family,
                                  region: sp.region,
                                  summary: sp.summary,
                                  iucnStatus: sp.iucnStatus,
                                  imageUrl: imgUrl,
                                  wikipediaUrl: sp.wikipediaUrl || cached?.wikipediaUrl,
                                  category: activeAnimal.category,
                                })
                              }
                              className="inline-flex items-center gap-1 font-bold text-[#22C55E] hover:underline cursor-pointer"
                            >
                              <span>Open Page</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                toggleCompareTaxon({
                                  scientificName: sp.scientificName,
                                  commonName: sp.commonName,
                                  rank: 'Species',
                                  iucnStatus: sp.iucnStatus,
                                  family: sp.family,
                                  region: sp.region,
                                  summary: sp.summary,
                                })
                              }
                              className={`inline-flex items-center gap-1 font-semibold cursor-pointer ${
                                inCompare ? 'text-[#22C55E]' : 'text-slate-500 dark:text-zinc-400 hover:text-[#22C55E]'
                              }`}
                            >
                              {inCompare ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                              <span>{inCompare ? 'Added' : 'Compare'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(hasMoreLocal || hasMoreRemote) && (
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                    {hasMoreLocal && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextLim = visibleSpeciesLimit + 24;
                          setVisibleSpeciesLimit(nextLim);
                          resolveMediaBatch(
                            filteredSpecies.slice(visibleSpeciesLimit, nextLim).map((s) => ({
                              scientificName: s.scientificName,
                              commonName: s.commonName,
                              rank: 'Species',
                            }))
                          );
                        }}
                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] hover:border-[#22C55E] text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                      >
                        Load More Listed Species ({filteredSpecies.length - visibleSpecies.length} remaining)
                      </button>
                    )}
                    {hasMoreRemote && (
                      <button
                        type="button"
                        onClick={() => handleLoadAllSpecies(activeAnimal, meta?.nextOffset || rawSpecies.length)}
                        disabled={isLoadingAllSpecies}
                        className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isLoadingAllSpecies && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Load Next Page from GBIF Registry</span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })() : null}

          {/* Detailed Biology & Comparative Zoology / Botany Sections */}
          <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <BookOpen className="w-4 h-4 text-[#22C55E]" />
              <h3>
                {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                activeAnimal.category === 'fruits' ||
                activeAnimal.category === 'plants'
                  ? 'Botanical & Ecological Profile'
                  : 'Zoological & Ecological Profile'}
              </h3>
            </div>

            {isEnriching && !activeAnimal.anatomyAndMorphology && (
              <div className="p-3.5 rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 flex items-center gap-2.5 text-xs text-slate-800 dark:text-zinc-200">
                <Loader2 className="w-4 h-4 animate-spin text-[#22C55E] shrink-0" />
                <span>
                  Compiling complete encyclopedia profile (dimensions, weight in kg/lb, sexual dimorphism, predators, threats, reproduction &amp; facts)...
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-[#22C55E]" />
                  <span>Physical Description &amp; Dimensions</span>
                </div>
                <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                  {activeAnimal.anatomyAndMorphology || activeAnimal.signatureTrait}
                </p>
                {(activeAnimal.averageSize || activeAnimal.maximumSize || activeAnimal.weightKgLb) && (
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                    {[
                      activeAnimal.averageSize ? `Avg: ${activeAnimal.averageSize}` : '',
                      activeAnimal.maximumSize ? `Max: ${activeAnimal.maximumSize}` : '',
                      activeAnimal.weightKgLb ? `Mass: ${activeAnimal.weightKgLb}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#22C55E]" />
                  <span>
                    {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                    activeAnimal.category === 'fruits' ||
                    activeAnimal.category === 'plants'
                      ? 'Habitat, Pollination, Dispersers & Ecological Role'
                      : 'Habitat, Diet, Predators & Ecological Role'}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                  {activeAnimal.ecologicalRole}
                </p>
                {activeAnimal.predators && (
                  <p className="text-slate-500 dark:text-zinc-400 leading-relaxed">
                    <span className="font-semibold text-slate-800 dark:text-zinc-200">
                      {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                      activeAnimal.category === 'fruits' ||
                      activeAnimal.category === 'plants'
                        ? 'Seed Dispersers / Herbivores: '
                        : 'Natural Predators: '}
                    </span>
                    {activeAnimal.predators}
                  </p>
                )}
              </div>

              {(activeAnimal.behaviorAndSocial || activeAnimal.communication) && (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4 text-[#22C55E]" />
                    <span>
                      {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                      activeAnimal.category === 'fruits' ||
                      activeAnimal.category === 'plants'
                        ? 'Growth Habit & Botanical Signalling'
                        : 'Behaviour & Communication'}
                    </span>
                  </div>
                  {activeAnimal.behaviorAndSocial && (
                    <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                      {activeAnimal.behaviorAndSocial}
                    </p>
                  )}
                  {activeAnimal.communication && (
                    <p className="text-slate-500 dark:text-zinc-400 leading-relaxed">
                      {activeAnimal.communication}
                    </p>
                  )}
                </div>
              )}

              {activeAnimal.reproductionAndLifecycle && (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <HeartHandshake className="w-4 h-4 text-[#22C55E]" />
                    <span>
                      {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                      activeAnimal.category === 'fruits' ||
                      activeAnimal.category === 'plants'
                        ? 'Flowering, Pollination & Fruiting Cycle'
                        : 'Reproduction & Life Cycle'}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                    {activeAnimal.reproductionAndLifecycle}
                  </p>
                  {(activeAnimal.vitalStats?.gestationOrIncubation || activeAnimal.vitalStats?.offspringCount) && (
                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                      {[activeAnimal.vitalStats?.gestationOrIncubation, activeAnimal.vitalStats?.offspringCount]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              )}

              {activeAnimal.sexualDimorphism && (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <UsersIconPlaceholder />
                    <span>
                      {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                      activeAnimal.category === 'fruits' ||
                      activeAnimal.category === 'plants'
                        ? 'Floral Biology & Sex Expression'
                        : 'Sexual Differences (Dimorphism)'}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                    {activeAnimal.sexualDimorphism}
                  </p>
                </div>
              )}

              {activeAnimal.evolutionAndOrigins && (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Dna className="w-4 h-4 text-[#22C55E]" />
                    <span>Evolution &amp; Fossil Ancestry</span>
                  </div>
                  <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                    {activeAnimal.evolutionAndOrigins}
                  </p>
                </div>
              )}

              {(activeAnimal.threats || activeAnimal.conservationThreats) && (
                <div className="md:col-span-2 p-4 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                    <span>
                      {activeAnimal.isExtinct ? 'Extinction Drivers & Fossil Record' : 'Threats & Conservation Status'}
                    </span>
                  </div>
                  {activeAnimal.threats && (
                    <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                      <span className="font-semibold text-slate-900 dark:text-white">Primary Threats: </span>
                      {activeAnimal.threats}
                    </p>
                  )}
                  {activeAnimal.conservationThreats && (
                    <p className="text-slate-500 dark:text-zinc-400 leading-relaxed">
                      {activeAnimal.conservationThreats}
                    </p>
                  )}
                </div>
              )}
            </div>

            {activeAnimal.adaptations.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#27272A]">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <Leaf className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Key Physiological &amp; Anatomical Adaptations</span>
                </div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs sm:text-sm text-slate-700 dark:text-zinc-300">
                  {activeAnimal.adaptations.map((ad, idx) => (
                    <li
                      key={idx}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216]"
                    >
                      {ad}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeAnimal.funFacts && activeAnimal.funFacts.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#27272A]">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                  <span>Interesting Scientific Facts</span>
                </div>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-zinc-300">
                  {activeAnimal.funFacts.map((fact, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono tabular-nums font-bold text-[#22C55E] shrink-0">
                        0{idx + 1}.
                      </span>
                      <span>{fact}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* RECOGNIZED SUBSPECIES GROUPED UNDER PARENT SPECIES */}
          <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Recognized Subspecies ({groupedSubspecies.reduce((acc, g) => acc + g.entries.length, 0)})
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Strictly verified trinomial subspecies grouped beneath their exact parent species
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleLoadAllSpecies(activeAnimal)}
                disabled={isLoadingAllSpecies}
                className="px-3.5 py-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 hover:bg-[#22C55E]/20 text-[#22C55E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {isLoadingAllSpecies ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading Taxonomy...</span>
                  </>
                ) : (
                  <>
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {allSpeciesLoadedIds[activeAnimal.id]
                        ? 'Refresh Species & Subspecies'
                        : 'Load All Recognized Taxa'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {allSpeciesError && (
              <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300 font-semibold">
                {allSpeciesError}
              </div>
            )}

            {activeAnimal.subspeciesDifferences && (
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                <span className="font-bold text-slate-900 dark:text-white">Subspecies Differences: </span>
                {activeAnimal.subspeciesDifferences}
              </div>
            )}

            {groupedSubspecies.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                {activeAnimal.rank === 'Species'
                  ? `${activeAnimal.commonName} (${activeAnimal.scientificName}) is currently treated as monotypic (no formal trinomial subspecies recognized).`
                  : 'No formal subspecies loaded for this taxon yet.'}
              </p>
            ) : (
              <div className="space-y-5">
                {groupedSubspecies.map((group) => (
                  <div key={group.parentScientific} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#27272A]">
                      <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        Parent Species:{' '}
                        <button
                          type="button"
                          onClick={() => runUniversalSearch(group.parentScientific)}
                          className="text-[#22C55E] hover:underline cursor-pointer"
                        >
                          {group.parentCommon ? `${group.parentCommon} ` : ''}
                          (<em className="italic font-serif">{group.parentScientific}</em>)
                        </button>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-zinc-400 font-mono tabular-nums">
                        {group.entries.length}{' '}
                        {group.entries.length === 1 ? 'subspecies' : 'subspecies'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {group.entries.map((sub) => {
                        const subBadge =
                          IUCN_BADGE_MAP[sub.iucnStatus || 'LC'] || IUCN_BADGE_MAP.LC;
                        const cached = mediaBySciName[sub.scientificName.toLowerCase()];
                        const imgUrl = sub.imageUrl || cached?.imageUrl;

                        return (
                          <div
                            key={sub.scientificName}
                            className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] overflow-hidden flex flex-col justify-between"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                runUniversalSearch(sub.scientificName, {
                                  commonName: sub.commonName,
                                  scientificName: sub.scientificName,
                                  rank: 'Subspecies',
                                  region: sub.region,
                                  summary: sub.distinction,
                                  iucnStatus: sub.iucnStatus,
                                  imageUrl: imgUrl,
                                  wikipediaUrl: sub.wikipediaUrl || cached?.wikipediaUrl,
                                  category: activeAnimal.category,
                                })
                              }
                              className="text-left group cursor-pointer"
                            >
                              <div className="border-b border-slate-200 dark:border-[#27272A]">
                                <TaxonMediaFrame
                                  imageUrl={imgUrl}
                                  commonName={sub.commonName}
                                  scientificName={sub.scientificName}
                                  category={activeAnimal.category}
                                  accentHex={activeAnimal.accentHex}
                                  isDark={isDark}
                                  loading={Boolean(loadingMediaKeys[sub.scientificName.toLowerCase()])}
                                  broken={Boolean(imgUrl && brokenImageUrls[imgUrl])}
                                  onBreak={() =>
                                    imgUrl &&
                                    setBrokenImageUrls((prev) => ({ ...prev, [imgUrl]: true }))
                                  }
                                  compact
                                />
                              </div>
                              <div className="p-3.5 space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                                  <span className="truncate">Subspecies · {sub.region}</span>
                                  <span
                                    style={{ color: subBadge.hex }}
                                    className="font-semibold shrink-0"
                                  >
                                    ● {sub.iucnStatus}
                                  </span>
                                </div>
                                <div className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#22C55E] transition-colors">
                                  {sub.commonName}
                                </div>
                                <div className="text-xs italic font-serif text-[#22C55E]">
                                  {sub.scientificName}
                                </div>
                                <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                                  {sub.distinction}
                                </p>
                              </div>
                            </button>

                            <div className="px-3.5 py-2 border-t border-slate-200/80 dark:border-[#27272A] flex items-center justify-between gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() =>
                                  runUniversalSearch(sub.scientificName, {
                                    commonName: sub.commonName,
                                    scientificName: sub.scientificName,
                                    rank: 'Subspecies',
                                    region: sub.region,
                                    summary: sub.distinction,
                                    iucnStatus: sub.iucnStatus,
                                    imageUrl: imgUrl,
                                    wikipediaUrl: sub.wikipediaUrl || cached?.wikipediaUrl,
                                    category: activeAnimal.category,
                                  })
                                }
                                className="inline-flex items-center gap-1 font-bold text-[#22C55E] hover:underline cursor-pointer"
                              >
                                <span>Open Subspecies Page</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                              <a
                                href={getWikipediaAnimalUrl(
                                  sub.scientificName,
                                  sub.commonName,
                                  sub.wikipediaUrl || cached?.wikipediaUrl
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                <span>Wikipedia</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* RELATED ANIMALS SECTION */}
          {activeAnimal.relatedAnimals && activeAnimal.relatedAnimals.length > 0 && (
            <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {activeAnimal.taxonomy?.kingdom === 'Plantae' ||
                  activeAnimal.category === 'fruits' ||
                  activeAnimal.category === 'plants'
                    ? `Related Plants & Cultivars (${activeAnimal.relatedAnimals.length})`
                    : `Related Animals (${activeAnimal.relatedAnimals.length})`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Sister species and closely related lineages — click any card to inspect its dedicated page
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {activeAnimal.relatedAnimals.map((rel) => {
                  const relBadge =
                    IUCN_BADGE_MAP[(rel.iucnStatus as IucnCode) || 'LC'] || IUCN_BADGE_MAP.LC;
                  const cached = mediaBySciName[rel.scientificName.toLowerCase()];
                  const imgUrl = rel.imageUrl || cached?.imageUrl;

                  return (
                    <div
                      key={rel.scientificName}
                      className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] overflow-hidden flex flex-col justify-between"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          runUniversalSearch(rel.scientificName, {
                            commonName: rel.commonName,
                            scientificName: rel.scientificName,
                            rank: rel.rank || 'Species',
                            summary: rel.relationship,
                            iucnStatus: rel.iucnStatus,
                            imageUrl: imgUrl,
                            wikipediaUrl: rel.wikipediaUrl || cached?.wikipediaUrl,
                            category: activeAnimal.category,
                          })
                        }
                        className="text-left group cursor-pointer"
                      >
                        <div className="border-b border-slate-200 dark:border-[#27272A]">
                          <TaxonMediaFrame
                            imageUrl={imgUrl}
                            commonName={rel.commonName}
                            scientificName={rel.scientificName}
                            category={activeAnimal.category}
                            accentHex={activeAnimal.accentHex}
                            isDark={isDark}
                            loading={Boolean(loadingMediaKeys[rel.scientificName.toLowerCase()])}
                            broken={Boolean(imgUrl && brokenImageUrls[imgUrl])}
                            onBreak={() =>
                              imgUrl &&
                              setBrokenImageUrls((prev) => ({ ...prev, [imgUrl]: true }))
                            }
                            compact
                          />
                        </div>
                        <div className="p-3.5 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                            <span>{rel.rank || 'Species'}</span>
                            {rel.iucnStatus && (
                              <span style={{ color: relBadge.hex }} className="font-semibold">
                                ● {rel.iucnStatus}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#22C55E] transition-colors">
                            {rel.commonName}
                          </div>
                          <div className="text-xs italic font-serif text-[#22C55E]">
                            {rel.scientificName}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2 pt-0.5">
                            {rel.relationship}
                          </p>
                        </div>
                      </button>
                      <div className="px-3.5 py-2 border-t border-slate-200/80 dark:border-[#27272A] flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            runUniversalSearch(rel.scientificName, {
                              commonName: rel.commonName,
                              scientificName: rel.scientificName,
                              rank: rel.rank || 'Species',
                              summary: rel.relationship,
                              iucnStatus: rel.iucnStatus,
                              imageUrl: imgUrl,
                              wikipediaUrl: rel.wikipediaUrl || cached?.wikipediaUrl,
                              category: activeAnimal.category,
                            })
                          }
                          className="inline-flex items-center gap-1 font-bold text-[#22C55E] hover:underline cursor-pointer"
                        >
                          <span>View Details</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={getWikipediaAnimalUrl(
                            rel.scientificName,
                            rel.commonName,
                            rel.wikipediaUrl || cached?.wikipediaUrl
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400 hover:underline"
                        >
                          <span>Wikipedia</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Ask Zoology / Botany Question Panel */}
          {(() => {
            const isPlantQa =
              activeAnimal.taxonomy?.kingdom === 'Plantae' ||
              activeAnimal.category === 'fruits' ||
              activeAnimal.category === 'plants';
            const chips = isPlantQa ? QUICK_BOTANY_AI_QUESTIONS : QUICK_AI_QUESTIONS;
            return (
              <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Sparkles className="w-4 h-4 text-[#22C55E]" />
                  <h3>
                    {isPlantQa
                      ? `Ask a Botany & Plant Question About ${activeAnimal.commonName}`
                      : `Ask a Zoology Question About ${activeAnimal.commonName}`}
                  </h3>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {chips.map((qChip) => (
                    <button
                      key={qChip}
                      type="button"
                      disabled={isAskingAi}
                      onClick={() => handleAskAnimalQuestion(qChip)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                        isDark
                          ? 'bg-[#141418] hover:bg-[#1C1C24] border-[#27272A] text-zinc-300'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      {qChip}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskAnimalQuestion();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={animalQuestion}
                    onChange={(e) => setAnimalQuestion(e.target.value)}
                    placeholder={
                      isPlantQa
                        ? `Ask anything about ${activeAnimal.commonName} (nutrients, pollination, varieties, climate, taxonomy)...`
                        : `Ask anything about ${activeAnimal.commonName} (anatomy, speed, diet, reproduction, taxonomy)...`
                    }
                    className={`input-bare flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none ${
                      isDark
                        ? 'bg-[#121216] border-[#27272A] focus:border-[#22C55E] text-white placeholder:text-zinc-500'
                        : 'bg-slate-50 border-slate-200 focus:border-[#22C55E] text-slate-900 placeholder:text-slate-400'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={isAskingAi || !animalQuestion.trim()}
                    className="px-4 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {isAskingAi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Ask</span>
                  </button>
                </form>

                {activeQaList.length > 0 && (
                  <div className="space-y-3">
                    {activeQaList.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] space-y-1.5 text-xs sm:text-sm"
                      >
                        <div className="font-bold text-[#22C55E]">Q: {item.q}</div>
                        {renderFormattedQaText(item.a)}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })()}

          {/* Verified Scientific Sources & Media Citations */}
          <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Link2 className="w-4 h-4 text-[#22C55E]" />
              <h3>Scientific Authorities &amp; Media Citations</h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Taxonomic nomenclature, conservation assessments, and natural photographs are cross-referenced against trusted zoological and botanical repositories — never synthetic or illustrated substitutes.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(activeAnimal.citations && activeAnimal.citations.length > 0
                ? activeAnimal.citations
                : buildFallbackCitations(activeAnimal)
              ).map((cite) => (
                <a
                  key={cite.name}
                  href={cite.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] hover:border-[#22C55E] flex items-center justify-between gap-2 text-xs transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{cite.name}</div>
                    {cite.note && (
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">{cite.note}</div>
                    )}
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                </a>
              ))}
            </div>
          </section>
        </article>
      )}

      {/* Side-by-Side Taxon Comparison Modal */}
      {isCompareOpen && compareTaxa.length >= 2 && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Side-by-side animal comparison"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsCompareOpen(false);
          }}
        >
          <div className="w-full max-w-5xl max-h-[88vh] rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0D0D11] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Scale className="w-4 h-4 text-[#22C55E]" />
                <span>Comparative Biology Table ({compareTaxa.length} Taxa)</span>
              </div>
              <button
                type="button"
                onClick={() => setIsCompareOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#18181F] text-xs font-bold text-slate-800 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#27272A]">
                    <th className="py-2.5 pr-4 font-bold text-slate-500 dark:text-zinc-400 w-36">Attribute</th>
                    {compareTaxa.map((item) => (
                      <th key={item.scientificName} className="py-2.5 px-3 min-w-[200px]">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">{item.commonName}</div>
                        <div className="italic font-serif font-normal text-[#22C55E]">{item.scientificName}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#27272A] text-slate-700 dark:text-zinc-300">
                  {[
                    { label: 'Rank & Family', render: (a: AnimalDossier) => `${a.rank} · ${a.taxonomy.family}` },
                    { label: 'IUCN Status', render: (a: AnimalDossier) => `${a.iucnCode} — ${a.iucnLabel}` },
                    { label: 'Average Size', render: (a: AnimalDossier) => a.averageSize || a.sizeWeight },
                    { label: 'Maximum Size', render: (a: AnimalDossier) => a.maximumSize || '—' },
                    { label: 'Weight (kg & lb)', render: (a: AnimalDossier) => a.weightKgLb || a.sizeWeight },
                    { label: 'Lifespan', render: (a: AnimalDossier) => a.lifespan },
                    { label: 'Diet', render: (a: AnimalDossier) => a.diet },
                    { label: 'Natural Predators', render: (a: AnimalDossier) => a.predators || 'See ecological profile' },
                    { label: 'Habitat', render: (a: AnimalDossier) => a.habitat },
                    { label: 'Distribution', render: (a: AnimalDossier) => a.distribution },
                    { label: 'Sexual Differences', render: (a: AnimalDossier) => a.sexualDimorphism || '—' },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-2.5 pr-4 font-bold text-slate-900 dark:text-white align-top">{row.label}</td>
                      {compareTaxa.map((item) => (
                        <td key={item.scientificName} className="py-2.5 px-3 align-top leading-relaxed">
                          {row.render(item)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Animal-Only Specimen Zoom Lightbox Modal (never zooms app shell) */}
      {isLightboxOpen && activeDisplayImageUrl && !brokenImageUrls[activeDisplayImageUrl] && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${activeAnimal.commonName} specimen image`}
        >
          <div className="px-4 py-3 border-b border-white/15 flex flex-wrap items-center justify-between gap-2 text-white">
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{activeAnimal.commonName}</div>
              <div className="text-xs italic font-serif text-emerald-400 truncate">
                {activeAnimal.scientificName}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                disabled={lightboxZoom <= 1}
                aria-label="Zoom out specimen image"
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-mono tabular-nums min-w-[48px] text-center">
                {Math.round(lightboxZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                disabled={lightboxZoom >= 3}
                aria-label="Zoom in specimen image"
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {lightboxZoom > 1 && (
                <button
                  type="button"
                  onClick={() => setLightboxZoom(1)}
                  aria-label="Reset zoom"
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsLightboxOpen(false);
                  setLightboxZoom(1);
                }}
                aria-label="Close specimen viewer"
                className="ml-1 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>
          </div>
          <div
            className="flex-1 overflow-auto flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsLightboxOpen(false);
                setLightboxZoom(1);
              }
            }}
          >
            <img
              src={activeDisplayImageUrl}
              alt={`${activeAnimal.commonName} (${activeAnimal.scientificName})`}
              referrerPolicy="no-referrer"
              style={{ transform: `scale(${lightboxZoom})`, transformOrigin: 'center center' }}
              className="max-w-full max-h-[82vh] object-contain transition-transform duration-150 select-none"
            />
          </div>
        </div>
      )}

      {isSpeciesQuizOpen && (
        <VisualBioQuizModal
          mode="species"
          onClose={() => setIsSpeciesQuizOpen(false)}
          extraAnimals={discoveredAnimals}
          mediaImagesBySci={Object.fromEntries(
            Object.entries(mediaBySciName).map(([k, v]) => [k, v.imageUrl])
          )}
        />
      )}
    </div>
  );
};

const UsersIconPlaceholder: React.FC = () => (
  <PawPrint className="w-4 h-4 text-[#22C55E]" />
);
