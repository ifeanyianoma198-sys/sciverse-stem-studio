import { GoogleGenAI, ThinkingLevel } from '@google/genai';

function repairCorruptedLatex(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, '\\b').replace(/\u0008/g, '');
  s = s.replace(/\u000c(?=[a-zA-Z])/g, '\\f').replace(/\u000c/g, '');
  s = s.replace(
    /\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g,
    '\\t'
  );
  s = s.replace(
    /\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g,
    '\\r'
  );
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
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepRepairLatexInObject(v);
    }
    return out as T;
  }
  return value;
}

function preEscapeJsonLatex(rawJson: string): string {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar: string, offset: number, src: string) => {
    if (nextChar === '\\' || nextChar === '"' || nextChar === '/') return full;
    if (nextChar === 'u') {
      const ahead = src.slice(offset + 2, offset + 6);
      return /^[0-9a-fA-F]{4}$/.test(ahead) ? full : '\\\\u';
    }
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === 'b') {
      return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? '\\\\b' : full;
    }
    if (nextChar === 'f') {
      return /^(?:rac|orall|lat|rown)\b/.test(tail) ? '\\\\f' : full;
    }
    if (nextChar === 't') {
      return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? '\\\\t' : full;
    }
    if (nextChar === 'r') {
      return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? '\\\\r' : full;
    }
    if (nextChar === 'n') {
      return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? '\\\\n' : full;
    }
    return '\\\\' + nextChar;
  });
}

function repairAndParseJson(rawText: string | undefined): any {
  let txt = (rawText || '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];

  const preEscaped = preEscapeJsonLatex(txt).replace(/,\s*([}\]])/g, '$1');
  try {
    return deepRepairLatexInObject(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject(JSON.parse(txt));
    } catch {
      const repaired = txt
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
      return deepRepairLatexInObject(JSON.parse(repaired));
    }
  }
}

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

const SOLVE_MODEL_COOLDOWN_UNTIL = new Map<string, number>();

async function generateWithModelFallback(
  ai: GoogleGenAI,
  contents: any[],
  timeoutMs: number = 12000,
  requireValidJson: boolean = false
) {
  const attempts: Array<{ model: string; timeout: number }> = [
    { model: 'gemini-3.5-flash-lite', timeout: Math.min(timeoutMs, 9000) },
    { model: 'gemini-helium', timeout: Math.min(timeoutMs, 10000) },
    { model: 'gemini-4-hydrogen', timeout: Math.min(Math.max(timeoutMs, 11000), 13500) },
  ];
  let lastError: any = null;

  for (let i = 0; i < attempts.length; i++) {
    const { model, timeout } = attempts[i];
    const cooledUntil = SOLVE_MODEL_COOLDOWN_UNTIL.get(model);
    if (cooledUntil && Date.now() < cooledUntil) continue;
    try {
      const config: any = {
        responseMimeType: 'application/json',
      };
      if (model === 'gemini-4-hydrogen') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      } else {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      }

      const generatePromise = ai.models.generateContent({
        model,
        contents,
        config,
      });
      generatePromise.catch(() => {});

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout: Model ${model} took longer than ${Math.round(timeout / 1000)} seconds`)), timeout)
      );

      const response = (await Promise.race([generatePromise, timeoutPromise])) as any;
      if (requireValidJson) {
        repairAndParseJson(response.text);
      }
      SOLVE_MODEL_COOLDOWN_UNTIL.delete(model);
      return response;
    } catch (err: any) {
      lastError = err;
      const msg = err?.message || String(err);
      const status = Number(err?.status || err?.code || 0);
      if (
        status === 404 ||
        /404|NOT_FOUND|is not found|not supported/i.test(msg) ||
        /PerDay|GenerateRequestsPerDay/i.test(msg)
      ) {
        SOLVE_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 15 * 60 * 1000);
      } else if (/429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit/i.test(msg) || status === 429) {
        SOLVE_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 20 * 1000);
      } else if (/timeout/i.test(msg)) {
        SOLVE_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 30 * 1000);
      }
      if (i < attempts.length - 1) {
        console.warn(`[SmartSolve AI] Attempt ${i + 1} (${model}) failed (${msg.slice(0, 90)}). Failing over...`);
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
    }
  }
  throw lastError || new Error('All AI models are temporarily busy or quota-limited.');
}

export default async function handler(req: any, res: any) {
  try {
    if (applyCorsHeaders(req, res)) {
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    }

    let body = req.body || {};
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }

    const isValidKey = (v: unknown) => {
      const s = typeof v === 'string' ? v.trim() : '';
      return !s || s === 'MY_GEMINI_API_KEY' || s === 'YOUR_GEMINI_API_KEY' || s.length < 16 ? '' : s;
    };
    const headerKey =
      (req.headers?.['x-gemini-key'] as string) ||
      (req.headers?.['authorization'] as string)?.replace(/^Bearer\s+/i, '') ||
      '';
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
    const apiKey =
      envCandidates.map(isValidKey).find(Boolean) ||
      isValidKey(headerKey) ||
      isValidKey(body.apiKey) ||
      '';

    if (!apiKey) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          error:
            'Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy.',
        })
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    // 1. GENERATE JAMB / WAEC / JUPEB / UNIVERSITY CUSTOM EXAM QUESTIONS (Parallel Batching for 10, 20, 40)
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

        const promptText = `
You are SmartSolve AI, an expert examination tutor and university professor for ${exam} in ${subject}.
Target Level / Class: ${level}
Selected Difficulty: ${difficulty}
Topic / Formula: "${topic}"
Section / Subtopic Focus: ${partFocus}
Number of Questions in this section: Exactly ${batchSize}

CRITICAL RULES:
1. Generate EXACTLY ${batchSize} realistic, distinct multiple-choice questions for ${exam}. Do not return fewer than ${batchSize}.
2. Format all formulas, powers, fractions, and symbols using standard LaTeX notation ($...$, \\frac{a}{b}, \\sqrt{...}, x^2).
3. Every question must have exactly 4 plausible options labeled A, B, C, D with 1 unambiguous correct answer.
4. For calculation questions show given values, formula, substitution, concise steps, and final answer.
5. Keep derivations concise (1-2 lines per step) and clear.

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
          const response = await generateWithModelFallback(ai, [{ text: promptText }], 20000);
          const parsed = repairAndParseJson(response.text);
          return Array.isArray(parsed.questions) ? parsed.questions : [];
        } catch (err) {
          console.warn(`[SmartSolve AI] Batch ${idx + 1} failed:`, err);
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

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          success: true,
          subject,
          exam,
          level,
          difficulty,
          topic,
          total: formattedQuestions.length,
          questions: formattedQuestions,
        })
      );
    }

    // 1b. ON-DEMAND AI DIAGRAM DRAWING / REDRAWING FOR ANY SOLVED PROBLEM
    if (body.action === 'draw_diagram') {
      const problemDesc = body.problem || body.prompt || '';
      const subjectLabel = body.subject || 'Mathematics, Physics or Chemistry';
      const solutionSummary = body.solutionSummary || '';
      if (!problemDesc) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ error: 'Problem description is required to draw a diagram.' }));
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
- Use exact numbers, symbols, angles, forces, chemical species, or dimensions from the problem!
- Palette on dark canvas (#0A0A0E): Cyan "#38BDF8", Emerald "#22C55E", Amber "#F59E0B", Rose "#EF4444", Slate "#94A3B8", White "#E2E8F0".
- Place labels at least 16px offset from lines/vertices so text never overlaps lines. Keep labels short (under 36 chars).
- Include 8 to 35 well-composed primitives so the illustration genuinely clarifies the problem.

Respond with ONLY valid JSON:
{
  "diagram": {
    "id": "ai_draw_1",
    "type": "custom_primitives",
    "title": "Clear Descriptive Diagram Title",
    "topic": "Specific Topic",
    "caption": "1-sentence explanation of what the diagram illustrates",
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

      const drawResponse = await generateWithModelFallback(ai, [{ text: drawPrompt }], 16000, true);
      const parsedDraw = repairAndParseJson(drawResponse.text);
      const diag = parsedDraw?.diagram || parsedDraw;
      const elements = diag?.data?.customPrimitives?.elements;
      if (!diag || !Array.isArray(elements) || elements.length < 3) {
        throw new Error('Could not construct a valid visual diagram for this problem. Please tap Retry.');
      }
      diag.type = 'custom_primitives';
      diag.id = diag.id || `ai_draw_${Date.now()}`;

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ success: true, diagram: diag }));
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
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        return res.end(
          JSON.stringify({
            error: 'Please enter the theory question and provide either your written answer or a photo of your handwritten script.',
          })
        );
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

      const gradeResponse = await generateWithModelFallback(ai, gradeContents, 20000, true);
      const parsedGrade = repairAndParseJson(gradeResponse.text);
      const breakdown = Array.isArray(parsedGrade?.breakdown) ? parsedGrade.breakdown : [];
      if (breakdown.length === 0) {
        throw new Error('Could not parse marking-scheme breakdown. Please retry grading.');
      }

      const safeMax = Number(parsedGrade.maxMarks) > 0 ? Number(parsedGrade.maxMarks) : maxMarks;
      const safeAwarded = Math.max(
        0,
        Math.min(safeMax, Number(parsedGrade.totalAwarded ?? breakdown.reduce((s: number, b: any) => s + (Number(b.awarded) || 0), 0)))
      );

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          success: true,
          grading: {
            totalAwarded: safeAwarded,
            maxMarks: safeMax,
            percentage: Math.round((safeAwarded / safeMax) * 100),
            gradeBand: parsedGrade.gradeBand || (safeAwarded / safeMax >= 0.75 ? 'Distinction' : safeAwarded / safeMax >= 0.5 ? 'Credit' : 'Needs Revision'),
            strengthSummary: parsedGrade.strengthSummary || 'Marking scheme evaluation completed.',
            breakdown,
            missingKeywords: Array.isArray(parsedGrade.missingKeywords) ? parsedGrade.missingKeywords : [],
            modelSolutionSteps: Array.isArray(parsedGrade.modelSolutionSteps) ? parsedGrade.modelSolutionSteps : [],
            modelFinalAnswer: parsedGrade.modelFinalAnswer || '',
          },
        })
      );
    }

    // 2. SOLVE INDIVIDUAL PROBLEM
    const { prompt, imageData, mimeType, subject } = body;
    if (!prompt && !imageData) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ error: 'Please enter a math, physics, or chemistry question.' }));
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

    const promptText = `
You are SmartSolve AI, an expert examination tutor and university professor for Mathematics, Physics, and Chemistry.
Solve this ${subject || 'Mathematics, Physics or Chemistry'} problem with crystal-clear, textbook-grade step-by-step reasoning matching official WAEC, Cambridge, and textbook marking schemes.

CRITICAL SOLVER BEHAVIOUR & PRESENTATION RULES:
1. MULTI-PART QUESTION STRUCTURING (MANDATORY):
   If the question asks for multiple items (e.g. Part 1, 2, 3, 4 or (a), (b), (c), (i), (ii)):
   - Clearly delineate each sub-problem using an explicit section header in "steps", e.g. "Part 1: The Acceleration of the Car", "Part 2: The Total Distance Travelled", etc.
   - For EACH sub-problem, provide:
     a) Governing formula or graphical property in LaTeX display mode ($$...$$).
     b) Direct numerical substitution showing actual numbers with SI units plugged in ($$...$$).
     c) Intermediate arithmetic reduction steps (never jump directly to answer).
     d) Intermediate result with proper units.
2. VERIFIED ARITHMETIC & DIMENSIONAL CONSISTENCY:
   - Double check all calculations: addition, subtraction, fractions, square roots, and powers.
   - Standard SI units must accompany every numerical value (e.g. m/s, m/s^2, N, J, kg, mol/dm^3).
3. GRAPH-BASED PROBLEMS (MOTION, WAVES, CALCULUS, OR OPTICS):
   - Explicitly relate the working to the graph features (e.g. "From the velocity-time graph, acceleration is the gradient of line OA:", "Total distance is the area of trapezium OABC under the v-t graph:", "Deceleration is the negative slope of line BC:").
4. MULTIPLE-CHOICE QUESTIONS:
   - If multiple-choice options (A, B, C, D) are given in the problem, explicitly identify the correct letter and state why that option is correct.
5. FINAL ANSWER BOXING (STRICT LATEX):
   - The "finalAnswer" field MUST be valid LaTeX wrapped in \\boxed{...} with ALL backslashes properly escaped in JSON (e.g. "\\\\boxed{...}", "\\\\text{...}", "\\\\frac{...}{...}").
   - All text words and units inside math mode must be properly wrapped in \\text{...} (e.g. \\text{deceleration} = 3\\text{ m/s}^2, v_{\\text{avg}} = 22.5\\text{ m/s}).
   - Never write double equals like "\\text{Axis of Symmetry} = x = 2"; write "\\text{Axis of Symmetry}: x = 2".
   - For multi-part answers, separate items cleanly with "; " inside \\boxed{...}:
     e.g. "\\boxed{\\text{Vertex}: (2, 5);\\; \\text{Axis of Symmetry}: x = 2;\\; \\text{Discriminant}: 40;\\; \\text{Roots}: 2 \\pm \\frac{\\sqrt{10}}{2};\\; \\text{y-intercept}: -3}"
   - Ensure all braces are closed and never produce trailing or truncated macros like \\tex.
6. VISUALS, ANIMATED GRAPHS & DIAGRAMS (DRAW ACCURATE, PROBLEM-MATCHED VISUALS):
   - ACTIVELY populate "graphs" whenever the question asks to plot/sketch/draw a graph OR involves 1D motion/kinematics (acceleration, deceleration, velocity-time, displacement-time, free fall, vertical throw), 2D projectile trajectory, SHM oscillation, wave motion, or curve analysis. Each graph item must include:
     { "id": "g1", "title": "...", "category": "physics"|"mathematics", "graphType": "velocity_time"|"displacement_time"|"projectile_motion"|"shm"|"quadratic"|"linear"|"trigonometric"|"custom", "xAxis": { "label": "Time", "unit": "s", "min": 0, "max": 12 }, "yAxis": { "label": "Velocity", "unit": "m/s", "min": 0, "max": 35 }, "curves": [{ "id": "c1", "label": "v(t)", "color": "#22C55E", "fnExpression": "2 * t", "equationText": "v(t) = 2t" }], "keyPoints": [{ "x": 0, "y": 0, "label": "Start", "type": "intercept" }], "featuresExplanation": { "gradientMeaning": "...", "areaMeaning": "..." }, "simulation": { "hasSimulation": true, "type": "motion_1d"|"projectile_2d"|"shm_oscillator"|"wave_propagation"|"curve_tracing", "duration": 10, "objectLabel": "Car" } }.
   - For non-visual problems (pure arithmetic, stoichiometry, conceptual questions), set "graphs": [] and "diagram": null.
   - ALWAYS populate "diagram" whenever a visual illustration helps explain geometry/physics/chemistry setups!
   - For the specialized domains (circle theorems, inclined planes, free-body force diagrams, mirror/lens ray optics, bearings, elevation/depression, standard right/isosceles/oblique triangles, basic circuits, transverse waves, moments/levers, vector parallelograms), you may leave "diagram": null so the precision engine renders them — unless custom spatial labels make a tailored drawing clearer.
   - For ALL OTHER visual problems (cones/cylinders/spheres/frustums/pyramids/prisms/trapeziums, pulleys/Atwood, pendulums, refraction through glass block/prism, hydraulic press, projectile setup, Chemistry Bohr atomic shells, exothermic/endothermic enthalpy energy profile with Ea & ΔH, electrolysis/galvanic cells, titration apparatus, Venn diagrams with set counts, probability trees, number lines), ACTIVELY populate "diagram" using type "custom_primitives" inside 600x380 dark canvas (#0A0A0E):
     Supported kinds: "line" (x1,y1,x2,y2,color,strokeWidth,dashed,arrowEnd,arrowStart), "rect" (x,y,width,height,rx,fill,fillOpacity,stroke), "circle" (cx,cy,r,fill,fillOpacity,stroke), "ellipse" (cx,cy,rx,ry,rotation,fill,fillOpacity,stroke,dashed), "arc" (cx,cy,r,startAngleDeg,endAngleDeg,sector,fill,fillOpacity,stroke,arrowEnd), "polygon" (points,fill,fillOpacity,stroke), "path" (d,fill,stroke,dashed,arrowEnd), "text" (x,y,text,color,fontSize,anchor).
     Colors: "#38BDF8", "#22C55E", "#F59E0B", "#EF4444", "#94A3B8", "#E2E8F0". Keep text labels >= 16px from lines and include exact problem values.
   - Only return "diagram": null for purely symbolic algebra/arithmetic with zero helpful visual model.
7. SPEED & CONCISENESS (CRITICAL): Keep "explanation", "tips", and descriptive text crisp and high-yield (1–2 sentences) and use 4–6 clean core working steps so answers arrive rapidly with zero fluff.

Problem to solve: "${prompt || 'Solve the question shown in the image.'}"

You MUST respond with a valid JSON object with EXACTLY this structure:
{
  "title": "Descriptive title of the problem (e.g. Uniform Acceleration & Velocity-Time Graph Analysis)",
  "category": "${subject || 'Science'}",
  "subCategory": "Topic name (e.g. Kinematics, Dynamics, Calculus, Stoichiometry)",
  "problemStatement": "Clear, complete restatement of the question with LaTeX notation",
  "formula": "Primary governing formula or law in LaTeX",
  "rearrangedFormula": "Formula rearranged for target unknown in LaTeX (if applicable)",
  "whatIsRequired": "Summary of required quantities with symbols and units",
  "givenValues": [
    { "name": "Initial velocity", "symbol": "u", "value": "0", "unit": "m/s" },
    { "name": "Maximum velocity", "symbol": "v", "value": "30", "unit": "m/s" }
  ],
  "substitution": "Formula with numbers and SI units plugged in LaTeX",
  "steps": [
    "Part 1: The Acceleration of the Car",
    "Formula for acceleration from velocity-time graph (gradient):",
    "$$a = \\frac{v - u}{t}$$",
    "Substituting the given values ($u = 0\\text{ m/s}$, $v = 30\\text{ m/s}$, $t = 10\\text{ s}$):",
    "$$a = \\frac{30\\text{ m/s} - 0\\text{ m/s}}{10\\text{ s}} = \\frac{30}{10} = 3\\text{ m/s}^2$$",
    "Part 2: The Total Distance Travelled",
    "Total distance is the total area under the velocity-time graph (area of trapezium):",
    "$$s = \\frac{1}{2}(a + b)h$$",
    "Where parallel sides are $a = 20\\text{ s}$ (constant velocity duration), $b = 40\\text{ s}$ (total time), and height $h = 30\\text{ m/s}$:",
    "$$s = \\frac{1}{2}(20\\text{ s} + 40\\text{ s}) \\times 30\\text{ m/s} = \\frac{1}{2}(60) \\times 30 = 30 \\times 30 = 900\\text{ m}$$"
  ],
  "finalAnswer": "\\boxed{a = 3\\text{ m/s}^2,\\quad s = 900\\text{ m},\\quad \\text{deceleration} = 3\\text{ m/s}^2,\\quad v_{\\text{avg}} = 22.5\\text{ m/s}}",
  "unit": "SI unit",
  "explanation": "Clear educational explanation of the physical or mathematical principles demonstrated",
  "tips": "Practical exam tip or common pitfall to avoid",
  "graphs": [],
  "diagram": null
}
`.trim();

    contents.push({ text: promptText });

    const response = await generateWithModelFallback(ai, contents, 18000, true);

    let parsedSolution: any;
    try {
      parsedSolution = repairAndParseJson(response.text);
    } catch {
      throw new Error('AI engine returned an invalid response structure. Please try again.');
    }

    // Only keep validated custom_primitives diagrams from LLM; specialized domain diagrams are synthesized deterministically by detectAndGenerateDiagram
    if (parsedSolution && typeof parsedSolution === 'object') {
      const diag = parsedSolution.diagram;
      const isValidCustomPrimitives =
        diag &&
        diag.type === 'custom_primitives' &&
        Array.isArray(diag.data?.customPrimitives?.elements) &&
        diag.data.customPrimitives.elements.length >= 3;
      if (!isValidCustomPrimitives) {
        delete parsedSolution.diagram;
      }
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ success: true, solution: parsedSolution }));
  } catch (error: any) {
    console.error('API solve error:', error);
    const rawMsg = error?.message || String(error);
    const is503 = rawMsg.includes('503') || rawMsg.includes('high demand') || rawMsg.includes('UNAVAILABLE');
    const userFriendlyError = is503
      ? 'This model is currently experiencing temporary high demand. Please tap Retry in a few seconds.'
      : (rawMsg || 'The AI solver encountered an issue. Please tap Retry to try again.');

    res.statusCode = is503 ? 503 : 500;
    res.setHeader('Content-Type', 'application/json');
    return res.end(
      JSON.stringify({
        error: userFriendlyError,
      })
    );
  }
}
