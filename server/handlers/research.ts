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

    const query = String(body.query || body.topic || '').trim();
    const discipline = String(body.discipline || 'Physics & General Science').trim();

    if (!query) return sendJson(res, 400, { error: 'Please enter a scientific law, theory, discovery, or experiment.' });

    const prompt = `
You are an academic scientific research synthesizer explaining STEM laws, theories, discoveries, and experiments with strict epistemic honesty.
Topic / Query: "${query}"
Discipline: "${discipline}"

CRITICAL EPISTEMIC RULE:
Explicitly separate **Established Scientific Consensus / Empirically Verified Facts** from **Uncertain, Open, Hypothetical, or Frontier Scientific Areas**. Never state unproven hypotheses as settled fact.

Return ONLY valid JSON:
{
  "title": "Formal scientific title",
  "discipline": "Physics | Chemistry | Biology | Mathematics | Astronomy | Interdisciplinary",
  "summary": "2-3 sentence rigorous executive summary",
  "establishedConsensus": [
    {
      "claim": "Verified scientific principle or experimental law",
      "evidence": "How this has been repeatedly tested and verified empirically"
    }
  ],
  "uncertainOrFrontier": [
    {
      "topic": "Open question, limit of validity, or competing hypothesis",
      "status": "Hypothetical | Theoretical Limit | Under Active Research | Scope Boundary",
      "explanation": "Why this remains uncertain, where the law breaks down (e.g. relativistic/quantum scales), or what experiments are still testing it"
    }
  ],
  "keyEquations": [
    {
      "name": "Equation / Law name",
      "latex": "LaTeX equation",
      "variables": "Meaning and SI units of symbols"
    }
  ],
  "landmarkExperiments": [
    {
      "year": "e.g. 1887 or 1909",
      "scientist": "Researcher(s)",
      "experiment": "Name and setup of experiment",
      "finding": "What was directly observed and concluded"
    }
  ],
  "workedExample": {
    "problem": "Quantitative or conceptual example problem",
    "steps": ["Step 1...", "Step 2..."],
    "answer": "Final answer in LaTeX"
  },
  "diagramDescription": "Visual setup summary if applicable"
}
`.trim();

    const research = await generateJson(apiKey, [{ text: prompt }], 40000);
    return sendJson(res, 200, { success: true, research });
  } catch (err: any) {
    return sendJson(res, 500, { error: err?.message || 'Failed to generate scientific research brief.' });
  }
}
