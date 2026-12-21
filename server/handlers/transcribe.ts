import { GoogleGenAI, ThinkingLevel } from '@google/genai';

function applyCorsHeaders(req: any, res: any): boolean {
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin : '';
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1') allowed = true;
      else if (
        parsed.protocol === 'https:' &&
        (host.endsWith('.vercel.app') || host.endsWith('.run.app'))
      ) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }

  res.setHeader('Vary', 'Origin');
  if (origin && allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-gemini-key');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req?.method === 'OPTIONS') {
    if (typeof res.sendStatus === 'function') {
      res.sendStatus(200);
    } else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}

function sendJson(res: any, status: number, payload: any) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  return res.end(JSON.stringify(payload));
}

function parseBody(req: any): any {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}

function normalizeMimeType(raw?: string): string {
  let mime = String(raw || 'audio/webm').trim().toLowerCase();
  if (mime.includes(';')) {
    mime = mime.split(';')[0].trim();
  }
  if (mime === 'audio/x-m4a' || mime === 'audio/m4a') return 'audio/mp4';
  if (mime === 'audio/x-wav') return 'audio/wav';
  if (mime === 'audio/mp3') return 'audio/mpeg';
  if (!mime.startsWith('audio/') && !mime.startsWith('video/')) {
    return 'audio/webm';
  }
  return mime;
}

function isValidApiKey(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!s || s === 'MY_GEMINI_API_KEY' || s === 'YOUR_GEMINI_API_KEY' || s.length < 16) return '';
  return s;
}

function resolveApiKey(req: any, body?: any): string {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  const headerKey =
    (req?.headers?.['x-gemini-key'] as string) ||
    (req?.headers?.['authorization'] as string)?.replace(/^Bearer\s+/i, '') ||
    '';

  return (
    envCandidates.map(isValidApiKey).find(Boolean) ||
    isValidApiKey(headerKey) ||
    isValidApiKey(body?.apiKey) ||
    ''
  );
}

function collapseRepeatedTranscriptLoops(raw: string): string {
  const cleaned = String(raw || '').replace(/^["“]|["”]$/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  const normalize = (w: string) =>
    w.toLowerCase().replace(/^[.,!?;:"'()\[\]{}]+|[.,!?;:"'()\[\]{}]+$/g, '');
  const hasAlpha = (w: string) => /[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF]/.test(w);
  const tokensOf = (s: string) => s.split(/\s+/).map(normalize).filter(Boolean);

  const dedupeSentences = (txt: string): string => {
    const segs = txt.split(/(?<=[.!?;\n])\s+/).map((s) => s.trim()).filter(Boolean);
    if (segs.length <= 1) return txt;
    const kept: string[] = [];
    for (const seg of segs) {
      const sTok = tokensOf(seg);
      if (sTok.length === 0) continue;
      if (kept.length > 0) {
        const pTok = tokensOf(kept[kept.length - 1]);
        const maxL = Math.max(pTok.length, sTok.length);
        const minL = Math.min(pTok.length, sTok.length);
        if (minL / maxL >= 0.65) {
          const counts = new Map<string, number>();
          for (const t of sTok) counts.set(t, (counts.get(t) || 0) + 1);
          let shared = 0;
          for (const t of pTok) {
            const c = counts.get(t) || 0;
            if (c > 0) {
              shared += 1;
              counts.set(t, c - 1);
            }
          }
          if (shared / maxL >= 0.78 && sTok.length >= 2) {
            if (sTok.length > pTok.length) kept[kept.length - 1] = seg;
            continue;
          }
        }
        if (pTok.length >= 2 && sTok.length > pTok.length && pTok.every((t, i) => t === sTok[i])) {
          kept[kept.length - 1] = seg;
          continue;
        }
        if (sTok.length >= 2 && pTok.length >= sTok.length && pTok.join(' ').includes(sTok.join(' '))) {
          continue;
        }
      }
      kept.push(seg);
    }
    return kept.join(' ').trim();
  };

  let words = dedupeSentences(cleaned).split(' ').filter(Boolean);
  let changed = true;
  let guard = 0;
  while (changed && guard < 12) {
    changed = false;
    guard += 1;
    const maxK = Math.floor(words.length / 2);
    for (let k = maxK; k >= 2; k--) {
      const next: string[] = [];
      let i = 0;
      while (i < words.length) {
        if (i + 2 * k <= words.length) {
          let match = true;
          for (let j = 0; j < k; j++) {
            const a = normalize(words[i + j]);
            const b = normalize(words[i + k + j]);
            if (!a || a !== b) {
              match = false;
              break;
            }
          }
          if (match) {
            const firstLast = words[i + k - 1];
            const secondLast = words[i + 2 * k - 1];
            const useSecond =
              (/[.!?]$/.test(secondLast) && !/[.!?]$/.test(firstLast)) ||
              (/[,;:—-]$/.test(firstLast) && !/[,;:—-]$/.test(secondLast));
            const chosen = useSecond
              ? words.slice(i + k, i + 2 * k)
              : words.slice(i, i + k);
            next.push(...chosen);
            i += 2 * k;
            while (i + k <= words.length) {
              let more = true;
              for (let j = 0; j < k; j++) {
                if (normalize(words[i + j]) !== normalize(chosen[j])) {
                  more = false;
                  break;
                }
              }
              if (!more) break;
              i += k;
            }
            changed = true;
            continue;
          }
        }
        next.push(words[i]);
        i += 1;
      }
      words = next;
    }
  }

  const out: string[] = [];
  let idx = 0;
  while (idx < words.length) {
    const cur = words[idx];
    const normCur = normalize(cur);
    let end = idx + 1;
    if (normCur) {
      while (end < words.length && normalize(words[end]) === normCur) {
        end += 1;
      }
    }
    const len = end - idx;
    if (len >= 2 && (hasAlpha(normCur) || len >= 3)) {
      const punctuated = words.slice(idx, end).find((w) => /[.,!?;:]$/.test(w));
      out.push(punctuated || cur);
      idx = end;
    } else {
      out.push(cur);
      idx += 1;
    }
  }

  return dedupeSentences(out.join(' ').trim());
}

export async function transcribeAudioWithGemini(
  apiKey: string,
  base64Audio: string,
  rawMimeType?: string,
  options?: { language?: string; mode?: 'math' | 'general' }
): Promise<string> {
  const cleanData = base64Audio.includes(',') ? base64Audio.split(',')[1].trim() : base64Audio.trim();
  if (!cleanData || cleanData.length < 64) {
    throw new Error('Recording was empty or too short. Please speak clearly and try again.');
  }

  const mimeType = normalizeMimeType(rawMimeType);
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const isMath = options?.mode === 'math';
  const languageHint = options?.language ? `Preferred language/accent hint: ${options.language}. ` : '';
  const antiLoopRule =
    'Never repeat or duplicate words or phrases, and do not loop on background noise or echo.';
  const promptText = isMath
    ? `${languageHint}Transcribe the attached speech recording accurately verbatim into clean text with proper punctuation. Preserve all spoken numbers, variables (x, y, z, theta, pi), fractions, exponents ("squared", "cubed", "to the power of"), square roots, integrals, derivatives, chemical formulas, and physics units accurately. ${antiLoopRule} If there is no intelligible speech (only silence or background noise), respond with exactly "[NO_SPEECH]". Output ONLY the transcription text with no preamble or quotes.`
    : `${languageHint}Transcribe the attached speech recording accurately verbatim with natural punctuation and spelling. Understand diverse global accents clearly (including Nigerian/West African, British, American, Indian, etc.) as well as academic, STEM, and everyday terms. ${antiLoopRule} If there is no intelligible speech (only silence or background noise), respond with exactly "[NO_SPEECH]". Output ONLY the transcription text with no preamble or quotes.`;

  const audioPart = {
    inlineData: {
      mimeType,
      data: cleanData,
    },
  };

  const candidateModels = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  let lastError: any = null;

  for (const model of candidateModels) {
    try {
      const config: any = {};
      if (model === 'gemini-4-hydrogen') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      } else {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      }

      const response = (await Promise.race([
        ai.models.generateContent({
          model,
          contents: { parts: [audioPart, { text: promptText }] },
          config,
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Transcription timeout on ${model}`)), 9000)
        ),
      ])) as any;

      const transcript = String(response?.text || '').trim();
      if (!transcript) {
        continue;
      }
      if (
        transcript === '[NO_SPEECH]' ||
        /^\[?no[_\s-]?speech\]?$/i.test(transcript) ||
        /^(\d{1,2}:)?\d{1,2}:\d{2}(\.\d+)?$/.test(transcript)
      ) {
        return '';
      }
      return collapseRepeatedTranscriptLoops(transcript);
    } catch (err: any) {
      lastError = err;
      console.warn(`[api/transcribe] Model ${model} failed:`, err?.message || err);
    }
  }

  throw lastError || new Error('Unable to transcribe audio right now.');
}

export default async function handler(req: any, res: any) {
  if (applyCorsHeaders(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const body = parseBody(req);
    const audioBase64 = String(body.audioBase64 || body.audioData || '');
    const audioMimeType = String(body.audioMimeType || body.mimeType || 'audio/webm');
    const language = body.language ? String(body.language) : undefined;
    const mode = body.mode === 'math' ? 'math' : 'general';

    if (!audioBase64) {
      return sendJson(res, 400, { error: 'No audio recording provided.' });
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return sendJson(res, 503, { error: 'Server AI configuration missing (GEMINI_API_KEY).' });
    }

    const transcript = await transcribeAudioWithGemini(apiKey, audioBase64, audioMimeType, {
      language,
      mode,
    });

    if (!transcript) {
      return sendJson(res, 200, {
        success: true,
        transcript: '',
        noSpeech: true,
      });
    }

    return sendJson(res, 200, {
      success: true,
      transcript,
      noSpeech: false,
    });
  } catch (err: any) {
    console.error('[api/transcribe] error:', err);
    const msg = err?.message || 'Failed to transcribe audio recording.';
    const status = msg.includes('empty or too short') ? 400 : 500;
    return sendJson(res, status, { error: msg });
  }
}
