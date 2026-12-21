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
  if (origin && allowed) res.setHeader('Access-Control-Allow-Origin', origin);
  else if (!origin) res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-gemini-key');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req?.method === 'OPTIONS') {
    if (typeof res.sendStatus === 'function') res.sendStatus(200);
    else {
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
    const body = parseBody(req);
    const apiKey = resolveApiKey(req, body);
    if (!apiKey) {
      return sendJson(res, 503, {
        error:
          'Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy.',
      });
    }

    const topic = String(body.topic || body.prompt || '').trim();
    if (!topic) return sendJson(res, 400, { error: 'Please enter a problem or concept for the AI Whiteboard.' });

    const prompt = `
You are an expert STEM visual tutor teaching on a 800x480 digital whiteboard coordinate grid (x from 0 to 800, y from 0 to 480).
Break down and illustrate: "${topic}"

Return ONLY a valid JSON object matching this exact schema:
{
  "title": "Short title",
  "summary": "Brief overview",
  "finalAnswerLatex": "LaTeX final answer e.g. x = 5",
  "steps": [
    {
      "stepNumber": 1,
      "title": "Step heading",
      "narration": "Clear 1-2 sentence explanation for the student",
      "formulaLatex": "Relevant LaTeX equation e.g. a^2 + b^2 = c^2",
      "drawCommands": [
        {
          "type": "line | arrow | circle | rect | text | curve | axis",
          "color": "#22C55E | #38BDF8 | #F59E0B | #F43F5E | #FFFFFF",
          "x1": 100, "y1": 100, "x2": 300, "y2": 200,
          "cx": 400, "cy": 240, "r": 80,
          "x": 120, "y": 80, "w": 160, "h": 90,
          "label": "Text label drawn inside canvas (keep short ASCII/Unicode)",
          "points": [{"x": 100, "y": 350}, {"x": 250, "y": 220}, {"x": 400, "y": 140}]
        }
      ]
    }
  ]
}

Rules:
- Generate 4 to 6 progressive visual steps that cumulatively build the diagram and calculation on the 800x480 board.
- Keep all coordinates cleanly inside x: [40, 760], y: [40, 440].
- Put clear geometry sketches, axes, triangles, vectors, force arrows, curves, or circuit blocks in drawCommands.
- Escape any '%' in LaTeX as '\\%'.
`.trim();

    const lesson = await generateJson(apiKey, [{ text: prompt }], 35000);
    return sendJson(res, 200, { success: true, boardLesson: lesson });
  } catch (err: any) {
    return sendJson(res, 500, { error: err?.message || 'Failed to generate AI Whiteboard steps.' });
  }
}
