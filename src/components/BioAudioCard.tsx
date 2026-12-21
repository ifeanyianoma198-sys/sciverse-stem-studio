import React, { useEffect, useState } from 'react';
import { Volume2, ExternalLink, Loader2 } from 'lucide-react';
import { buildApiUrl, buildAiHeaders, parseJsonResponse } from '../lib/apiClient';

export interface BioAudioTrack {
  id: string;
  title: string;
  url: string;
  mime: string;
  sourceName: string;
  sourceUrl: string;
  description: string;
  recorder?: string;
}

interface AudioApiResponse {
  tracks: BioAudioTrack[];
  searchUrl: string;
}

const CLIENT_AUDIO_CACHE = new Map<string, AudioApiResponse>();

interface BioAudioCardProps {
  mode: 'anatomy' | 'animal';
  commonName?: string;
  scientificName?: string;
  specimenId?: string;
  gbifKey?: number;
  title?: string;
}

export const BioAudioCard: React.FC<BioAudioCardProps> = ({
  mode,
  commonName,
  scientificName,
  specimenId,
  gbifKey,
  title,
}) => {
  const cacheKey = `${mode}|${(specimenId || '').toLowerCase()}|${(scientificName || '').toLowerCase()}|${(
    commonName || ''
  ).toLowerCase()}|${gbifKey || ''}`;

  const [data, setData] = useState<AudioApiResponse | null>(() => CLIENT_AUDIO_CACHE.get(cacheKey) || null);
  const [loading, setLoading] = useState<boolean>(!CLIENT_AUDIO_CACHE.has(cacheKey));
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSelectedIdx(0);
    const cached = CLIENT_AUDIO_CACHE.get(cacheKey);
    if (cached) {
      setData(cached);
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
            action: 'audio',
            mode,
            commonName,
            scientificName,
            specimenId,
            gbifKey,
          }),
        });
        const parsed = await parseJsonResponse<any>(res, 'Unable to load audio library.');
        const next: AudioApiResponse = {
          tracks: Array.isArray(parsed?.tracks) ? parsed.tracks : [],
          searchUrl:
            parsed?.searchUrl ||
            `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
              `${scientificName || commonName || 'biology'} filetype:audio`
            )}&title=Special:MediaSearch&type=audio`,
        };
        CLIENT_AUDIO_CACHE.set(cacheKey, next);
        if (!cancelled) setData(next);
      } catch {
        if (!cancelled) {
          setData({
            tracks: [],
            searchUrl: `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
              `${scientificName || commonName || 'biology'} filetype:audio`
            )}&title=Special:MediaSearch&type=audio`,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cacheKey, mode, commonName, scientificName, specimenId, gbifKey]);

  const playableTracks = (data?.tracks || []).filter((t) => !brokenUrls[t.url]);
  const activeTrack = playableTracks[selectedIdx] || playableTracks[0] || null;
  const heading =
    title ||
    (mode === 'anatomy'
      ? 'Clinical Auscultation & Physiological Sounds'
      : 'Verified Animal Vocalizations & Field Recordings');

  return (
    <div className="bio-card-contain rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#0D1017] p-3.5 sm:p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
          <Volume2 className="w-4 h-4 text-[#22C55E] shrink-0" />
          <span>{heading}</span>
        </span>
        <a
          href={
            data?.searchUrl ||
            `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
              `${scientificName || commonName || 'auscultation'} filetype:audio`
            )}&title=Special:MediaSearch&type=audio`
          }
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
        >
          <span>Sound Archive</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {loading ? (
        <div className="py-3 flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#22C55E] shrink-0" />
          <span>
            Searching real {mode === 'anatomy' ? 'clinical auscultation' : 'wildlife sound'} recordings...
          </span>
        </div>
      ) : activeTrack ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-800 dark:text-zinc-200 truncate">
              {activeTrack.title}
            </span>
            <a
              href={activeTrack.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#22C55E] hover:underline shrink-0"
            >
              <span>{activeTrack.sourceName}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <audio
            key={activeTrack.url}
            controls
            preload="none"
            className="w-full h-9"
            onError={() =>
              setBrokenUrls((prev) => ({
                ...prev,
                [activeTrack.url]: true,
              }))
            }
          >
            <source src={activeTrack.url} type={activeTrack.mime} />
          </audio>

          {activeTrack.description && (
            <p className="text-[11px] text-slate-600 dark:text-zinc-400 line-clamp-2">
              {activeTrack.description}
              {activeTrack.recorder ? ` · Recorded by ${activeTrack.recorder}` : ''}
            </p>
          )}

          {playableTracks.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-1 scrollbar-none">
              {playableTracks.map((tr, idx) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    idx === selectedIdx
                      ? 'bg-[#22C55E] text-white'
                      : 'bg-white dark:bg-[#16181F] border border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-300 hover:border-[#22C55E]/50'
                  }`}
                >
                  Track {idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="text-[11px] text-slate-500 dark:text-zinc-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            No verified open audio track is catalogued for this specimen yet.
          </span>
          {data?.searchUrl && (
            <a
              href={data.searchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#22C55E] hover:underline inline-flex items-center gap-1"
            >
              <span>Browse Recordings</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};
