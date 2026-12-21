import { GoogleGenAI, ThinkingLevel } from '@google/genai';

function repairCorruptedLatex(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, '\\b').replace(/\u0008/g, '');
  s = s.replace(/\u000c(?=[a-zA-Z])/g, '\\f').replace(/\u000c/g, '');
  s = s.replace(/\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g, '\\t');
  s = s.replace(/\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g, '\\r');
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, '\\n');
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, '$1\\boxed{');
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, '\\text{$1}');
  s = s.replace(/\\(?:tex|te|t)\s*$/i, '').trim();
  return s;
}

function deepRepairLatexInObject<T>(value: T): T {
  if (typeof value === 'string') return repairCorruptedLatex(value) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject(item)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = deepRepairLatexInObject(v);
    return out as T;
  }
  return value;
}

function preEscapeJsonLatex(rawJson: string): string {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar: string, offset: number, src: string) => {
    if (nextChar === '\\' || nextChar === '"' || nextChar === '/') return full;
    if (nextChar === 'u') return /^[0-9a-fA-F]{4}$/.test(src.slice(offset + 2, offset + 6)) ? full : '\\\\u';
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === 'b') return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? '\\\\b' : full;
    if (nextChar === 'f') return /^(?:rac|orall|lat|rown)\b/.test(tail) ? '\\\\f' : full;
    if (nextChar === 't') return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? '\\\\t' : full;
    if (nextChar === 'r') return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? '\\\\r' : full;
    if (nextChar === 'n') return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? '\\\\n' : full;
    return '\\\\' + nextChar;
  });
}

function repairAndParseJson(rawText: string | undefined): any {
  let txt = (rawText || '{}').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex(txt).replace(/,\s*([}\]])/g, '$1');
  try {
    return deepRepairLatexInObject(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject(JSON.parse(txt));
    } catch {
      return deepRepairLatexInObject(JSON.parse(txt.replace(/,\s*([}\]])/g, '$1').replace(/\\(?!["\\/bfnrtu])/g, '\\\\')));
    }
  }
}

function applyCors(req: any, res: any): boolean {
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

function normalizeAudioMime(raw?: string): string {
  let mime = String(raw || 'audio/webm').trim().toLowerCase();
  if (mime.includes(';')) mime = mime.split(';')[0].trim();
  if (mime === 'audio/x-m4a' || mime === 'audio/m4a') return 'audio/mp4';
  if (mime === 'audio/x-wav') return 'audio/wav';
  if (mime === 'audio/mp3') return 'audio/mpeg';
  return mime || 'audio/webm';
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

async function transcribeAudioForMath(
  apiKey: string,
  cleanAudioData: string,
  mimeType: string
): Promise<string> {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
  const audioPart = { inlineData: { mimeType, data: cleanAudioData } };
  const textPrompt =
    'Transcribe this speech recording accurately verbatim into clean text. Preserve all spoken numbers, variables (x, y, z, theta, pi), fractions, exponents, square roots, integrals, derivatives, chemical formulas, and physics units accurately. Never repeat or duplicate words or phrases, and do not loop on background noise or echo. If there is no intelligible speech, output exactly "[NO_SPEECH]". Output ONLY the transcription text.';

  const models = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  for (const model of models) {
    try {
      const config: any = {};
      if (model === 'gemini-4-hydrogen') config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      else config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };

      const response = (await Promise.race([
        ai.models.generateContent({
          model,
          contents: { parts: [audioPart, { text: textPrompt }] },
          config,
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), 9000)),
      ])) as any;

      const text = String(response?.text || '').trim();
      if (!text) continue;
      if (
        text === '[NO_SPEECH]' ||
        /^\[?no[_\s-]?speech\]?$/i.test(text) ||
        /^(\d{1,2}:)?\d{1,2}:\d{2}(\.\d+)?$/.test(text)
      ) {
        return '';
      }
      return collapseRepeatedTranscriptLoops(text);
    } catch {
      // try fallback model
    }
  }
  return '';
}

async function generateJson(apiKey: string, contents: any[], timeoutMs = 12000) {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
  const models = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  let lastError: any = null;
  for (const model of models) {
    try {
      const config: any = { responseMimeType: 'application/json' };
      if (model === 'gemini-4-hydrogen') config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      else config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      const response = (await Promise.race([
        ai.models.generateContent({ model, contents, config }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout waiting for ${model}`)), timeoutMs)),
      ])) as any;
      return repairAndParseJson(response.text);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('AI service temporarily unavailable.');
}

export default async function handler(req: any, res: any) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });

  try {
    const apiKey = resolveApiKey(req);
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return sendJson(res, 503, { error: 'Server AI configuration missing (GEMINI_API_KEY).' });
    }

    const body = parseBody(req);
    let transcript = String(body.transcript || '').trim();
    const audioBase64 = body.audioBase64 ? String(body.audioBase64) : '';
    const audioMimeType = normalizeAudioMime(body.audioMimeType);

    if (!transcript && !audioBase64) {
      return sendJson(res, 400, { error: 'Please speak or record a mathematical question.' });
    }

    const cleanAudioData = audioBase64
      ? (audioBase64.includes(',') ? audioBase64.split(',')[1].trim() : audioBase64.trim())
      : '';

    if (!transcript && (!cleanAudioData || cleanAudioData.length < 64)) {
      return sendJson(res, 400, { error: 'The voice recording was too short or empty. Please speak clearly and try again.' });
    }

    if (cleanAudioData && !transcript) {
      const heard = await transcribeAudioForMath(apiKey, cleanAudioData, audioMimeType);
      if (heard) {
        transcript = heard;
      }
    }

    const prompt = `
Convert this spoken mathematics or science request into exact mathematical notation and solve it cleanly.
${transcript ? `Spoken Transcript: "${transcript}"` : 'Audio recording attached.'}

Return ONLY valid JSON:
{
  "spokenInterpretation": "Clean, accurate English transcription of what the student asked",
  "latex": "Exact formatted LaTeX equation/expression (e.g. \\\\int_{0}^{3} x^2 \\\\, dx or \\\\frac{3}{4} + \\\\sqrt{16})",
  "evaluableExpression": "Plain ASCII JS/math expression if purely numeric/evaluable (e.g. (3/4) + sqrt(16), or empty string if algebraic equation/calculus)",
  "plotExpression": "JavaScript expression in variable x if plottable function (e.g. x*x - 4, or empty string)",
  "subject": "Mathematics | Physics | Chemistry | Calculus",
  "steps": ["Step 1...", "Step 2...", "Step 3..."],
  "finalAnswerLatex": "LaTeX formatted final answer",
  "finalAnswerPlain": "Plain readable final answer"
}
`.trim();

    const contents: any[] = [{ text: prompt }];
    if (cleanAudioData) {
      contents.push({ inlineData: { mimeType: audioMimeType, data: cleanAudioData } });
    }

    const parsed = await generateJson(apiKey, contents, 35000);
    if (parsed.spokenInterpretation) {
      parsed.spokenInterpretation = collapseRepeatedTranscriptLoops(String(parsed.spokenInterpretation));
    }
    if (!parsed.spokenInterpretation && transcript) {
      parsed.spokenInterpretation = collapseRepeatedTranscriptLoops(transcript);
    }
    return sendJson(res, 200, {
      success: true,
      transcript: parsed.spokenInterpretation || collapseRepeatedTranscriptLoops(transcript),
      result: parsed,
    });
  } catch (err: any) {
    return sendJson(res, 500, { error: err?.message || 'Failed to parse spoken mathematical expression.' });
  }
}
