// server/handlers/solve.ts
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
function repairCorruptedLatex(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b").replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f").replace(/\u000c/g, "");
  s = s.replace(
    /\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g,
    "\\t"
  );
  s = s.replace(
    /\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g,
    "\\r"
  );
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject(value) {
  if (typeof value === "string") return repairCorruptedLatex(value);
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepRepairLatexInObject(v);
    }
    return out;
  }
  return value;
}
function preEscapeJsonLatex(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") return full;
    if (nextChar === "u") {
      const ahead = src.slice(offset + 2, offset + 6);
      return /^[0-9a-fA-F]{4}$/.test(ahead) ? full : "\\\\u";
    }
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") {
      return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? "\\\\b" : full;
    }
    if (nextChar === "f") {
      return /^(?:rac|orall|lat|rown)\b/.test(tail) ? "\\\\f" : full;
    }
    if (nextChar === "t") {
      return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? "\\\\t" : full;
    }
    if (nextChar === "r") {
      return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? "\\\\r" : full;
    }
    if (nextChar === "n") {
      return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? "\\\\n" : full;
    }
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject(JSON.parse(txt));
    } catch {
      const repaired = txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\");
      return deepRepairLatexInObject(JSON.parse(repaired));
    }
  }
}
function applyCorsHeaders(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  } else if (!origin) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") {
      res.sendStatus(200);
    } else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
var SOLVE_MODEL_COOLDOWN_UNTIL = /* @__PURE__ */ new Map();
async function generateWithModelFallback(ai, contents, timeoutMs = 12e3, requireValidJson = false) {
  const attempts = [
    { model: "gemini-3.5-flash-lite", timeout: Math.min(timeoutMs, 9e3) },
    { model: "gemini-helium", timeout: Math.min(timeoutMs, 1e4) },
    { model: "gemini-4-hydrogen", timeout: Math.min(Math.max(timeoutMs, 11e3), 13500) }
  ];
  let lastError = null;
  for (let i = 0; i < attempts.length; i++) {
    const { model, timeout } = attempts[i];
    const cooledUntil = SOLVE_MODEL_COOLDOWN_UNTIL.get(model);
    if (cooledUntil && Date.now() < cooledUntil) continue;
    try {
      const config = {
        responseMimeType: "application/json"
      };
      if (model === "gemini-4-hydrogen") {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      } else {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      }
      const generatePromise = ai.models.generateContent({
        model,
        contents,
        config
      });
      generatePromise.catch(() => {
      });
      const timeoutPromise = new Promise(
        (_, reject) => setTimeout(() => reject(new Error(`Timeout: Model ${model} took longer than ${Math.round(timeout / 1e3)} seconds`)), timeout)
      );
      const response = await Promise.race([generatePromise, timeoutPromise]);
      if (requireValidJson) {
        repairAndParseJson(response.text);
      }
      SOLVE_MODEL_COOLDOWN_UNTIL.delete(model);
      return response;
    } catch (err) {
      lastError = err;
      const msg = err?.message || String(err);
      const status = Number(err?.status || err?.code || 0);
      if (status === 404 || /404|NOT_FOUND|is not found|not supported/i.test(msg) || /PerDay|GenerateRequestsPerDay/i.test(msg)) {
        SOLVE_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 15 * 60 * 1e3);
      } else if (/429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit/i.test(msg) || status === 429) {
        SOLVE_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 20 * 1e3);
      } else if (/timeout/i.test(msg)) {
        SOLVE_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 30 * 1e3);
      }
      if (i < attempts.length - 1) {
        console.warn(`[SmartSolve AI] Attempt ${i + 1} (${model}) failed (${msg.slice(0, 90)}). Failing over...`);
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
    }
  }
  throw lastError || new Error("All AI models are temporarily busy or quota-limited.");
}
async function handler(req, res) {
  try {
    if (applyCorsHeaders(req, res)) {
      return;
    }
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: "Method Not Allowed" }));
    }
    let body = req.body || {};
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    const isValidKey = (v) => {
      const s = typeof v === "string" ? v.trim() : "";
      return !s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16 ? "" : s;
    };
    const headerKey = req.headers?.["x-gemini-key"] || req.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
    const envCandidates = [
      process.env.GEMINI_API_KEY,
      process.env.GOOGLE_GENAI_API_KEY,
      process.env.GOOGLE_API_KEY,
      process.env.GEMINI_KEY,
      process.env.GENAI_API_KEY,
      process.env.VITE_GEMINI_API_KEY,
      process.env.VITE_GOOGLE_API_KEY,
      process.env.API_KEY
    ];
    const apiKey = envCandidates.map(isValidKey).find(Boolean) || isValidKey(headerKey) || isValidKey(body.apiKey) || "";
    if (!apiKey) {
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json");
      return res.end(
        JSON.stringify({
          error: "Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy."
        })
      );
    }
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
    if (body.action === "generate_questions" || body.action === "generate_exam") {
      const subject2 = body.subject || "Mathematics";
      const topic = body.topic || "General Syllabus";
      const exam = body.exam || "JAMB/UTME";
      const level = body.level || (exam === "University Practice" ? "100 Level" : "SS3");
      const difficulty = body.difficulty || "Medium";
      const count = Math.min(Math.max(Number(body.count) || 10, 5), 40);
      const batchCount = Math.ceil(count / 10);
      const partDescriptions = [
        "Part 1: Key concepts, fundamental laws, definitions and primary formula applications",
        "Part 2: Direct calculations, standard problem types, value substitutions and units",
        "Part 3: Multi-step derivations, combined formulas, algebraic rearrangements and graphs",
        "Part 4: High-yield past examination problems, subtle distractors and comprehensive synthesis"
      ];
      const batchPromises = Array.from({ length: batchCount }, async (_, idx) => {
        const batchSize = Math.min(10, count - idx * 10);
        const partFocus = partDescriptions[idx] || `Part ${idx + 1}: Core topic questions`;
        const promptText2 = `
You are SmartSolve AI, an expert examination tutor and university professor for ${exam} in ${subject2}.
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
          const response2 = await generateWithModelFallback(ai, [{ text: promptText2 }], 2e4);
          const parsed = repairAndParseJson(response2.text);
          return Array.isArray(parsed.questions) ? parsed.questions : [];
        } catch (err) {
          console.warn(`[SmartSolve AI] Batch ${idx + 1} failed:`, err);
          return [];
        }
      });
      const batchResults = await Promise.all(batchPromises);
      let allQuestions = batchResults.flat();
      if (allQuestions.length === 0) {
        throw new Error("AI examination setter is currently unavailable. Please tap Retry.");
      }
      if (allQuestions.length < count) {
        const initialLen = allQuestions.length;
        let padIdx = 0;
        while (allQuestions.length < count) {
          const base = allQuestions[padIdx % initialLen];
          allQuestions.push({
            ...base,
            id: `q_comp_${allQuestions.length + 1}`
          });
          padIdx++;
        }
      }
      const formattedQuestions = allQuestions.slice(0, count).map((q, i) => ({
        ...q,
        id: `q_${Date.now()}_${i + 1}`
      }));
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      return res.end(
        JSON.stringify({
          success: true,
          subject: subject2,
          exam,
          level,
          difficulty,
          topic,
          total: formattedQuestions.length,
          questions: formattedQuestions
        })
      );
    }
    if (body.action === "draw_diagram") {
      const problemDesc = body.problem || body.prompt || "";
      const subjectLabel = body.subject || "Mathematics, Physics or Chemistry";
      const solutionSummary = body.solutionSummary || "";
      if (!problemDesc) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ error: "Problem description is required to draw a diagram." }));
      }
      const drawPrompt = `
You are an expert scientific & mathematical illustrator for SciVerse.
Draw a crystal-clear, geometrically accurate, textbook-grade vector diagram (600x380 SVG coordinate space, dark background #0A0A0E) to visually explain this ${subjectLabel} problem and its solution:

Problem: "${problemDesc}"
${solutionSummary ? `Key Solution Values / Context: ${solutionSummary}` : ""}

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
      const drawResponse = await generateWithModelFallback(ai, [{ text: drawPrompt }], 16e3, true);
      const parsedDraw = repairAndParseJson(drawResponse.text);
      const diag = parsedDraw?.diagram || parsedDraw;
      const elements = diag?.data?.customPrimitives?.elements;
      if (!diag || !Array.isArray(elements) || elements.length < 3) {
        throw new Error("Could not construct a valid visual diagram for this problem. Please tap Retry.");
      }
      diag.type = "custom_primitives";
      diag.id = diag.id || `ai_draw_${Date.now()}`;
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ success: true, diagram: diag }));
    }
    if (body.action === "grade_theory") {
      const question = typeof body.question === "string" ? body.question.trim() : "";
      const studentAnswer = typeof body.studentAnswer === "string" ? body.studentAnswer.trim() : "";
      const imageData2 = typeof body.imageData === "string" ? body.imageData : "";
      const mimeType2 = typeof body.mimeType === "string" ? body.mimeType : "image/jpeg";
      const subject2 = typeof body.subject === "string" && body.subject.trim() ? body.subject.trim() : "Physics";
      const exam = typeof body.exam === "string" && body.exam.trim() ? body.exam.trim() : "WAEC SSCE";
      const maxMarks = Math.min(Math.max(Math.round(Number(body.maxMarks) || 10), 4), 25);
      if (!question || !studentAnswer && !imageData2) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify({
            error: "Please enter the theory question and provide either your written answer or a photo of your handwritten script."
          })
        );
      }
      const gradeContents = [];
      if (imageData2) {
        const cleanBase64 = imageData2.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
        gradeContents.push({
          inlineData: {
            mimeType: mimeType2,
            data: cleanBase64
          }
        });
      }
      const gradePrompt = `
You are an experienced Chief Examiner for ${exam} (${subject2}) marking a student's theory/essay script strictly against an official marking scheme worth ${maxMarks} marks total.

Question:
"${question}"

Student's Written Working / Answer:
"${studentAnswer || "(See attached handwritten photo of student working)"}"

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
      const gradeResponse = await generateWithModelFallback(ai, gradeContents, 2e4, true);
      const parsedGrade = repairAndParseJson(gradeResponse.text);
      const breakdown = Array.isArray(parsedGrade?.breakdown) ? parsedGrade.breakdown : [];
      if (breakdown.length === 0) {
        throw new Error("Could not parse marking-scheme breakdown. Please retry grading.");
      }
      const safeMax = Number(parsedGrade.maxMarks) > 0 ? Number(parsedGrade.maxMarks) : maxMarks;
      const safeAwarded = Math.max(
        0,
        Math.min(safeMax, Number(parsedGrade.totalAwarded ?? breakdown.reduce((s, b) => s + (Number(b.awarded) || 0), 0)))
      );
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      return res.end(
        JSON.stringify({
          success: true,
          grading: {
            totalAwarded: safeAwarded,
            maxMarks: safeMax,
            percentage: Math.round(safeAwarded / safeMax * 100),
            gradeBand: parsedGrade.gradeBand || (safeAwarded / safeMax >= 0.75 ? "Distinction" : safeAwarded / safeMax >= 0.5 ? "Credit" : "Needs Revision"),
            strengthSummary: parsedGrade.strengthSummary || "Marking scheme evaluation completed.",
            breakdown,
            missingKeywords: Array.isArray(parsedGrade.missingKeywords) ? parsedGrade.missingKeywords : [],
            modelSolutionSteps: Array.isArray(parsedGrade.modelSolutionSteps) ? parsedGrade.modelSolutionSteps : [],
            modelFinalAnswer: parsedGrade.modelFinalAnswer || ""
          }
        })
      );
    }
    const { prompt, imageData, mimeType, subject } = body;
    if (!prompt && !imageData) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: "Please enter a math, physics, or chemistry question." }));
    }
    const contents = [];
    if (imageData) {
      const cleanBase64 = imageData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
      contents.push({
        inlineData: {
          mimeType: mimeType || "image/jpeg",
          data: cleanBase64
        }
      });
    }
    const promptText = `
You are SmartSolve AI, an expert examination tutor and university professor for Mathematics, Physics, and Chemistry.
Solve this ${subject || "Mathematics, Physics or Chemistry"} problem with crystal-clear, textbook-grade step-by-step reasoning matching official WAEC, Cambridge, and textbook marking schemes.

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
   - For the specialized domains (circle theorems, inclined planes, free-body force diagrams, mirror/lens ray optics, bearings, elevation/depression, standard right/isosceles/oblique triangles, basic circuits, transverse waves, moments/levers, vector parallelograms), you may leave "diagram": null so the precision engine renders them \u2014 unless custom spatial labels make a tailored drawing clearer.
   - For ALL OTHER visual problems (cones/cylinders/spheres/frustums/pyramids/prisms/trapeziums, pulleys/Atwood, pendulums, refraction through glass block/prism, hydraulic press, projectile setup, Chemistry Bohr atomic shells, exothermic/endothermic enthalpy energy profile with Ea & \u0394H, electrolysis/galvanic cells, titration apparatus, Venn diagrams with set counts, probability trees, number lines), ACTIVELY populate "diagram" using type "custom_primitives" inside 600x380 dark canvas (#0A0A0E):
     Supported kinds: "line" (x1,y1,x2,y2,color,strokeWidth,dashed,arrowEnd,arrowStart), "rect" (x,y,width,height,rx,fill,fillOpacity,stroke), "circle" (cx,cy,r,fill,fillOpacity,stroke), "ellipse" (cx,cy,rx,ry,rotation,fill,fillOpacity,stroke,dashed), "arc" (cx,cy,r,startAngleDeg,endAngleDeg,sector,fill,fillOpacity,stroke,arrowEnd), "polygon" (points,fill,fillOpacity,stroke), "path" (d,fill,stroke,dashed,arrowEnd), "text" (x,y,text,color,fontSize,anchor).
     Colors: "#38BDF8", "#22C55E", "#F59E0B", "#EF4444", "#94A3B8", "#E2E8F0". Keep text labels >= 16px from lines and include exact problem values.
   - Only return "diagram": null for purely symbolic algebra/arithmetic with zero helpful visual model.
7. SPEED & CONCISENESS (CRITICAL): Keep "explanation", "tips", and descriptive text crisp and high-yield (1\u20132 sentences) and use 4\u20136 clean core working steps so answers arrive rapidly with zero fluff.

Problem to solve: "${prompt || "Solve the question shown in the image."}"

You MUST respond with a valid JSON object with EXACTLY this structure:
{
  "title": "Descriptive title of the problem (e.g. Uniform Acceleration & Velocity-Time Graph Analysis)",
  "category": "${subject || "Science"}",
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
    const response = await generateWithModelFallback(ai, contents, 18e3, true);
    let parsedSolution;
    try {
      parsedSolution = repairAndParseJson(response.text);
    } catch {
      throw new Error("AI engine returned an invalid response structure. Please try again.");
    }
    if (parsedSolution && typeof parsedSolution === "object") {
      const diag = parsedSolution.diagram;
      const isValidCustomPrimitives = diag && diag.type === "custom_primitives" && Array.isArray(diag.data?.customPrimitives?.elements) && diag.data.customPrimitives.elements.length >= 3;
      if (!isValidCustomPrimitives) {
        delete parsedSolution.diagram;
      }
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ success: true, solution: parsedSolution }));
  } catch (error) {
    console.error("API solve error:", error);
    const rawMsg = error?.message || String(error);
    const is503 = rawMsg.includes("503") || rawMsg.includes("high demand") || rawMsg.includes("UNAVAILABLE");
    const userFriendlyError = is503 ? "This model is currently experiencing temporary high demand. Please tap Retry in a few seconds." : rawMsg || "The AI solver encountered an issue. Please tap Retry to try again.";
    res.statusCode = is503 ? 503 : 500;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        error: userFriendlyError
      })
    );
  }
}

// server/handlers/chat.ts
import { GoogleGenAI as GoogleGenAI2, ThinkingLevel as ThinkingLevel2 } from "@google/genai";
var RAW_COUNTRIES = [
  [["afghanistan"], "Afghanistan", "\u{1F1E6}\u{1F1EB}"],
  [["albania"], "Albania", "\u{1F1E6}\u{1F1F1}"],
  [["algeria"], "Algeria", "\u{1F1E9}\u{1F1FF}"],
  [["andorra"], "Andorra", "\u{1F1E6}\u{1F1E9}"],
  [["angola"], "Angola", "\u{1F1E6}\u{1F1F4}"],
  [["antigua and barbuda"], "Antigua and Barbuda", "\u{1F1E6}\u{1F1EC}"],
  [["argentina"], "Argentina", "\u{1F1E6}\u{1F1F7}"],
  [["armenia"], "Armenia", "\u{1F1E6}\u{1F1F2}"],
  [["australia", "aussie"], "Australia", "\u{1F1E6}\u{1F1FA}"],
  [["austria"], "Austria", "\u{1F1E6}\u{1F1F9}"],
  [["azerbaijan"], "Azerbaijan", "\u{1F1E6}\u{1F1FF}"],
  [["bahamas", "the bahamas"], "Bahamas", "\u{1F1E7}\u{1F1F8}"],
  [["bahrain"], "Bahrain", "\u{1F1E7}\u{1F1ED}"],
  [["bangladesh"], "Bangladesh", "\u{1F1E7}\u{1F1E9}"],
  [["barbados"], "Barbados", "\u{1F1E7}\u{1F1E7}"],
  [["belarus"], "Belarus", "\u{1F1E7}\u{1F1FE}"],
  [["belgium"], "Belgium", "\u{1F1E7}\u{1F1EA}"],
  [["belize"], "Belize", "\u{1F1E7}\u{1F1FF}"],
  [["benin", "benin republic"], "Benin", "\u{1F1E7}\u{1F1EF}"],
  [["bhutan"], "Bhutan", "\u{1F1E7}\u{1F1F9}"],
  [["bolivia"], "Bolivia", "\u{1F1E7}\u{1F1F4}"],
  [["bosnia", "bosnia and herzegovina"], "Bosnia and Herzegovina", "\u{1F1E7}\u{1F1E6}"],
  [["botswana"], "Botswana", "\u{1F1E7}\u{1F1FC}"],
  [["brazil", "brasil"], "Brazil", "\u{1F1E7}\u{1F1F7}"],
  [["brunei"], "Brunei", "\u{1F1E7}\u{1F1F3}"],
  [["bulgaria"], "Bulgaria", "\u{1F1E7}\u{1F1EC}"],
  [["burkina faso"], "Burkina Faso", "\u{1F1E7}\u{1F1EB}"],
  [["burundi"], "Burundi", "\u{1F1E7}\u{1F1EE}"],
  [["cabo verde", "cape verde"], "Cabo Verde", "\u{1F1E8}\u{1F1FB}"],
  [["cambodia"], "Cambodia", "\u{1F1F0}\u{1F1ED}"],
  [["cameroon"], "Cameroon", "\u{1F1E8}\u{1F1F2}"],
  [["canada"], "Canada", "\u{1F1E8}\u{1F1E6}"],
  [["central african republic", "car"], "Central African Republic", "\u{1F1E8}\u{1F1EB}"],
  [["chad"], "Chad", "\u{1F1F9}\u{1F1E9}"],
  [["chile"], "Chile", "\u{1F1E8}\u{1F1F1}"],
  [["china", "prc", "people's republic of china"], "China", "\u{1F1E8}\u{1F1F3}"],
  [["colombia"], "Colombia", "\u{1F1E8}\u{1F1F4}"],
  [["comoros"], "Comoros", "\u{1F1F0}\u{1F1F2}"],
  [["congo", "republic of the congo"], "Republic of the Congo", "\u{1F1E8}\u{1F1EC}"],
  [["dr congo", "drc", "democratic republic of the congo", "congo-kinshasa"], "Democratic Republic of the Congo", "\u{1F1E8}\u{1F1E9}"],
  [["costa rica"], "Costa Rica", "\u{1F1E8}\u{1F1F7}"],
  [["cote d'ivoire", "cote divoire", "ivory coast"], "C\xF4te d'Ivoire", "\u{1F1E8}\u{1F1EE}"],
  [["croatia"], "Croatia", "\u{1F1ED}\u{1F1F7}"],
  [["cuba"], "Cuba", "\u{1F1E8}\u{1F1FA}"],
  [["cyprus"], "Cyprus", "\u{1F1E8}\u{1F1FE}"],
  [["czechia", "czech republic"], "Czech Republic", "\u{1F1E8}\u{1F1FF}"],
  [["denmark"], "Denmark", "\u{1F1E9}\u{1F1F0}"],
  [["djibouti"], "Djibouti", "\u{1F1E9}\u{1F1EF}"],
  [["dominica"], "Dominica", "\u{1F1E9}\u{1F1F2}"],
  [["dominican republic"], "Dominican Republic", "\u{1F1E9}\u{1F1F4}"],
  [["ecuador"], "Ecuador", "\u{1F1EA}\u{1F1E8}"],
  [["egypt"], "Egypt", "\u{1F1EA}\u{1F1EC}"],
  [["el salvador"], "El Salvador", "\u{1F1F8}\u{1F1FB}"],
  [["equatorial guinea"], "Equatorial Guinea", "\u{1F1EC}\u{1F1F6}"],
  [["eritrea"], "Eritrea", "\u{1F1EA}\u{1F1F7}"],
  [["estonia"], "Estonia", "\u{1F1EA}\u{1F1EA}"],
  [["eswatini", "swaziland"], "Eswatini", "\u{1F1F8}\u{1F1FF}"],
  [["ethiopia"], "Ethiopia", "\u{1F1EA}\u{1F1F9}"],
  [["fiji"], "Fiji", "\u{1F1EB}\u{1F1EF}"],
  [["finland"], "Finland", "\u{1F1EB}\u{1F1EE}"],
  [["france"], "France", "\u{1F1EB}\u{1F1F7}"],
  [["gabon"], "Gabon", "\u{1F1EC}\u{1F1E6}"],
  [["gambia", "the gambia"], "The Gambia", "\u{1F1EC}\u{1F1F2}"],
  [["georgia"], "Georgia", "\u{1F1EC}\u{1F1EA}"],
  [["germany"], "Germany", "\u{1F1E9}\u{1F1EA}"],
  [["ghana"], "Ghana", "\u{1F1EC}\u{1F1ED}"],
  [["greece"], "Greece", "\u{1F1EC}\u{1F1F7}"],
  [["grenada"], "Grenada", "\u{1F1EC}\u{1F1E9}"],
  [["guatemala"], "Guatemala", "\u{1F1EC}\u{1F1F9}"],
  [["guinea"], "Guinea", "\u{1F1EC}\u{1F1F3}"],
  [["guinea-bissau", "guinea bissau"], "Guinea-Bissau", "\u{1F1EC}\u{1F1FC}"],
  [["guyana"], "Guyana", "\u{1F1EC}\u{1F1FE}"],
  [["haiti"], "Haiti", "\u{1F1ED}\u{1F1F9}"],
  [["honduras"], "Honduras", "\u{1F1ED}\u{1F1F3}"],
  [["hungary"], "Hungary", "\u{1F1ED}\u{1F1FA}"],
  [["iceland"], "Iceland", "\u{1F1EE}\u{1F1F8}"],
  [["india"], "India", "\u{1F1EE}\u{1F1F3}"],
  [["indonesia"], "Indonesia", "\u{1F1EE}\u{1F1E9}"],
  [["iran"], "Iran", "\u{1F1EE}\u{1F1F7}"],
  [["iraq"], "Iraq", "\u{1F1EE}\u{1F1F6}"],
  [["ireland", "republic of ireland"], "Ireland", "\u{1F1EE}\u{1F1EA}"],
  [["israel"], "Israel", "\u{1F1EE}\u{1F1F1}"],
  [["italy"], "Italy", "\u{1F1EE}\u{1F1F9}"],
  [["jamaica"], "Jamaica", "\u{1F1EF}\u{1F1F2}"],
  [["japan"], "Japan", "\u{1F1EF}\u{1F1F5}"],
  [["jordan"], "Jordan", "\u{1F1EF}\u{1F1F4}"],
  [["kazakhstan"], "Kazakhstan", "\u{1F1F0}\u{1F1FF}"],
  [["kenya"], "Kenya", "\u{1F1F0}\u{1F1EA}"],
  [["kiribati"], "Kiribati", "\u{1F1F0}\u{1F1EE}"],
  [["kosovo"], "Kosovo", "\u{1F1FD}\u{1F1F0}"],
  [["kuwait"], "Kuwait", "\u{1F1F0}\u{1F1FC}"],
  [["kyrgyzstan"], "Kyrgyzstan", "\u{1F1F0}\u{1F1EC}"],
  [["laos"], "Laos", "\u{1F1F1}\u{1F1E6}"],
  [["latvia"], "Latvia", "\u{1F1F1}\u{1F1FB}"],
  [["lebanon"], "Lebanon", "\u{1F1F1}\u{1F1E7}"],
  [["lesotho"], "Lesotho", "\u{1F1F1}\u{1F1F8}"],
  [["liberia"], "Liberia", "\u{1F1F1}\u{1F1F7}"],
  [["libya"], "Libya", "\u{1F1F1}\u{1F1FE}"],
  [["liechtenstein"], "Liechtenstein", "\u{1F1F1}\u{1F1EE}"],
  [["lithuania"], "Lithuania", "\u{1F1F1}\u{1F1F9}"],
  [["luxembourg"], "Luxembourg", "\u{1F1F1}\u{1F1FA}"],
  [["madagascar"], "Madagascar", "\u{1F1F2}\u{1F1EC}"],
  [["malawi"], "Malawi", "\u{1F1F2}\u{1F1FC}"],
  [["malaysia"], "Malaysia", "\u{1F1F2}\u{1F1FE}"],
  [["maldives"], "Maldives", "\u{1F1F2}\u{1F1FB}"],
  [["mali"], "Mali", "\u{1F1F2}\u{1F1F1}"],
  [["malta"], "Malta", "\u{1F1F2}\u{1F1F9}"],
  [["marshall islands"], "Marshall Islands", "\u{1F1F2}\u{1F1ED}"],
  [["mauritania"], "Mauritania", "\u{1F1F2}\u{1F1F7}"],
  [["mauritius"], "Mauritius", "\u{1F1F2}\u{1F1FA}"],
  [["mexico"], "Mexico", "\u{1F1F2}\u{1F1FD}"],
  [["micronesia"], "Micronesia", "\u{1F1EB}\u{1F1F2}"],
  [["moldova"], "Moldova", "\u{1F1F2}\u{1F1E9}"],
  [["monaco"], "Monaco", "\u{1F1F2}\u{1F1E8}"],
  [["mongolia"], "Mongolia", "\u{1F1F2}\u{1F1F3}"],
  [["montenegro"], "Montenegro", "\u{1F1F2}\u{1F1EA}"],
  [["morocco"], "Morocco", "\u{1F1F2}\u{1F1E6}"],
  [["mozambique"], "Mozambique", "\u{1F1F2}\u{1F1FF}"],
  [["myanmar", "burma"], "Myanmar", "\u{1F1F2}\u{1F1F2}"],
  [["namibia"], "Namibia", "\u{1F1F3}\u{1F1E6}"],
  [["nauru"], "Nauru", "\u{1F1F3}\u{1F1F7}"],
  [["nepal"], "Nepal", "\u{1F1F3}\u{1F1F5}"],
  [["netherlands", "holland", "the netherlands"], "Netherlands", "\u{1F1F3}\u{1F1F1}"],
  [["new zealand"], "New Zealand", "\u{1F1F3}\u{1F1FF}"],
  [["nicaragua"], "Nicaragua", "\u{1F1F3}\u{1F1EE}"],
  [["niger"], "Niger", "\u{1F1F3}\u{1F1EA}"],
  [["nigeria"], "Nigeria", "\u{1F1F3}\u{1F1EC}"],
  [["north korea"], "North Korea", "\u{1F1F0}\u{1F1F5}"],
  [["north macedonia", "macedonia"], "North Macedonia", "\u{1F1F2}\u{1F1F0}"],
  [["norway"], "Norway", "\u{1F1F3}\u{1F1F4}"],
  [["oman"], "Oman", "\u{1F1F4}\u{1F1F2}"],
  [["pakistan"], "Pakistan", "\u{1F1F5}\u{1F1F0}"],
  [["palau"], "Palau", "\u{1F1F5}\u{1F1FC}"],
  [["palestine"], "Palestine", "\u{1F1F5}\u{1F1F8}"],
  [["panama"], "Panama", "\u{1F1F5}\u{1F1E6}"],
  [["papua new guinea"], "Papua New Guinea", "\u{1F1F5}\u{1F1EC}"],
  [["paraguay"], "Paraguay", "\u{1F1F5}\u{1F1FE}"],
  [["peru"], "Peru", "\u{1F1F5}\u{1F1EA}"],
  [["philippines", "the philippines"], "Philippines", "\u{1F1F5}\u{1F1ED}"],
  [["poland"], "Poland", "\u{1F1F5}\u{1F1F1}"],
  [["portugal"], "Portugal", "\u{1F1F5}\u{1F1F9}"],
  [["qatar"], "Qatar", "\u{1F1F6}\u{1F1E6}"],
  [["romania"], "Romania", "\u{1F1F7}\u{1F1F4}"],
  [["russia", "russian federation"], "Russia", "\u{1F1F7}\u{1F1FA}"],
  [["rwanda"], "Rwanda", "\u{1F1F7}\u{1F1FC}"],
  [["saint kitts and nevis"], "Saint Kitts and Nevis", "\u{1F1F0}\u{1F1F3}"],
  [["saint lucia"], "Saint Lucia", "\u{1F1F1}\u{1F1E8}"],
  [["saint vincent and the grenadines"], "Saint Vincent and the Grenadines", "\u{1F1FB}\u{1F1E8}"],
  [["samoa"], "Samoa", "\u{1F1FC}\u{1F1F8}"],
  [["san marino"], "San Marino", "\u{1F1F8}\u{1F1F2}"],
  [["sao tome and principe"], "S\xE3o Tom\xE9 and Pr\xEDncipe", "\u{1F1F8}\u{1F1F9}"],
  [["saudi arabia", "ksa"], "Saudi Arabia", "\u{1F1F8}\u{1F1E6}"],
  [["senegal"], "Senegal", "\u{1F1F8}\u{1F1F3}"],
  [["serbia"], "Serbia", "\u{1F1F7}\u{1F1F8}"],
  [["seychelles"], "Seychelles", "\u{1F1F8}\u{1F1E8}"],
  [["sierra leone"], "Sierra Leone", "\u{1F1F8}\u{1F1F1}"],
  [["singapore"], "Singapore", "\u{1F1F8}\u{1F1EC}"],
  [["slovakia"], "Slovakia", "\u{1F1F8}\u{1F1F0}"],
  [["slovenia"], "Slovenia", "\u{1F1F8}\u{1F1EE}"],
  [["solomon islands"], "Solomon Islands", "\u{1F1F8}\u{1F1E7}"],
  [["somalia"], "Somalia", "\u{1F1F8}\u{1F1F4}"],
  [["south africa"], "South Africa", "\u{1F1FF}\u{1F1E6}"],
  [["south korea", "korea"], "South Korea", "\u{1F1F0}\u{1F1F7}"],
  [["south sudan"], "South Sudan", "\u{1F1F8}\u{1F1F8}"],
  [["spain"], "Spain", "\u{1F1EA}\u{1F1F8}"],
  [["sri lanka"], "Sri Lanka", "\u{1F1F1}\u{1F1F0}"],
  [["sudan"], "Sudan", "\u{1F1F8}\u{1F1E9}"],
  [["suriname"], "Suriname", "\u{1F1F8}\u{1F1F7}"],
  [["sweden"], "Sweden", "\u{1F1F8}\u{1F1EA}"],
  [["switzerland"], "Switzerland", "\u{1F1E8}\u{1F1ED}"],
  [["syria"], "Syria", "\u{1F1F8}\u{1F1FE}"],
  [["taiwan"], "Taiwan", "\u{1F1F9}\u{1F1FC}"],
  [["tajikistan"], "Tajikistan", "\u{1F1F9}\u{1F1EF}"],
  [["tanzania"], "Tanzania", "\u{1F1F9}\u{1F1FF}"],
  [["thailand"], "Thailand", "\u{1F1F9}\u{1F1ED}"],
  [["timor-leste", "east timor"], "Timor-Leste", "\u{1F1F9}\u{1F1F1}"],
  [["togo"], "Togo", "\u{1F1F9}\u{1F1EC}"],
  [["tonga"], "Tonga", "\u{1F1F9}\u{1F1F4}"],
  [["trinidad and tobago"], "Trinidad and Tobago", "\u{1F1F9}\u{1F1F9}"],
  [["tunisia"], "Tunisia", "\u{1F1F9}\u{1F1F3}"],
  [["turkey", "turkiye"], "Turkey", "\u{1F1F9}\u{1F1F7}"],
  [["turkmenistan"], "Turkmenistan", "\u{1F1F9}\u{1F1F2}"],
  [["tuvalu"], "Tuvalu", "\u{1F1F9}\u{1F1FB}"],
  [["uganda"], "Uganda", "\u{1F1FA}\u{1F1EC}"],
  [["ukraine"], "Ukraine", "\u{1F1FA}\u{1F1E6}"],
  [["united arab emirates", "uae"], "United Arab Emirates", "\u{1F1E6}\u{1F1EA}"],
  [["united kingdom", "uk", "u.k.", "britain", "great britain", "england", "scotland", "wales"], "United Kingdom", "\u{1F1EC}\u{1F1E7}"],
  [["united states", "usa", "u.s.a.", "u.s.", "us", "united states of america", "america"], "United States", "\u{1F1FA}\u{1F1F8}"],
  [["uruguay"], "Uruguay", "\u{1F1FA}\u{1F1FE}"],
  [["uzbekistan"], "Uzbekistan", "\u{1F1FA}\u{1F1FF}"],
  [["vanuatu"], "Vanuatu", "\u{1F1FB}\u{1F1FA}"],
  [["vatican city", "vatican"], "Vatican City", "\u{1F1FB}\u{1F1E6}"],
  [["venezuela"], "Venezuela", "\u{1F1FB}\u{1F1EA}"],
  [["vietnam", "viet nam"], "Vietnam", "\u{1F1FB}\u{1F1F3}"],
  [["yemen"], "Yemen", "\u{1F1FE}\u{1F1EA}"],
  [["zambia"], "Zambia", "\u{1F1FF}\u{1F1F2}"],
  [["zimbabwe"], "Zimbabwe", "\u{1F1FF}\u{1F1FC}"]
];
var COUNTRY_LOOKUP = /* @__PURE__ */ new Map();
for (const [aliases, canonicalName, flagEmoji] of RAW_COUNTRIES) {
  for (const alias of aliases) {
    COUNTRY_LOOKUP.set(alias.toLowerCase(), { canonicalName, flagEmoji });
  }
}
function lookupCountry(raw) {
  const norm = raw.toLowerCase().replace(/['’`]/g, "'").replace(/[?!.,:;]+$/g, "").replace(/\s+/g, " ").trim();
  if (!norm) return null;
  return COUNTRY_LOOKUP.get(norm) || null;
}
var TIMEZONE_LOCATIONS = {
  nigeria: { label: "Nigeria", timeZone: "Africa/Lagos" },
  lagos: { label: "Lagos, Nigeria", timeZone: "Africa/Lagos" },
  abuja: { label: "Abuja, Nigeria", timeZone: "Africa/Lagos" },
  kano: { label: "Kano, Nigeria", timeZone: "Africa/Lagos" },
  ibadan: { label: "Ibadan, Nigeria", timeZone: "Africa/Lagos" },
  "port harcourt": { label: "Port Harcourt, Nigeria", timeZone: "Africa/Lagos" },
  wat: { label: "West Africa Time (WAT)", timeZone: "Africa/Lagos" },
  ghana: { label: "Ghana", timeZone: "Africa/Accra" },
  accra: { label: "Accra, Ghana", timeZone: "Africa/Accra" },
  kumasi: { label: "Kumasi, Ghana", timeZone: "Africa/Accra" },
  "south africa": { label: "South Africa", timeZone: "Africa/Johannesburg" },
  johannesburg: { label: "Johannesburg, South Africa", timeZone: "Africa/Johannesburg" },
  "cape town": { label: "Cape Town, South Africa", timeZone: "Africa/Johannesburg" },
  kenya: { label: "Kenya", timeZone: "Africa/Nairobi" },
  nairobi: { label: "Nairobi, Kenya", timeZone: "Africa/Nairobi" },
  egypt: { label: "Egypt", timeZone: "Africa/Cairo" },
  cairo: { label: "Cairo, Egypt", timeZone: "Africa/Cairo" },
  ethiopia: { label: "Ethiopia", timeZone: "Africa/Addis_Ababa" },
  "addis ababa": { label: "Addis Ababa, Ethiopia", timeZone: "Africa/Addis_Ababa" },
  morocco: { label: "Morocco", timeZone: "Africa/Casablanca" },
  casablanca: { label: "Casablanca, Morocco", timeZone: "Africa/Casablanca" },
  cameroon: { label: "Cameroon", timeZone: "Africa/Douala" },
  senegal: { label: "Senegal", timeZone: "Africa/Dakar" },
  tanzania: { label: "Tanzania", timeZone: "Africa/Dar_es_Salaam" },
  uganda: { label: "Uganda", timeZone: "Africa/Kampala" },
  rwanda: { label: "Rwanda", timeZone: "Africa/Kigali" },
  uk: { label: "United Kingdom", timeZone: "Europe/London" },
  "u.k.": { label: "United Kingdom", timeZone: "Europe/London" },
  "united kingdom": { label: "United Kingdom", timeZone: "Europe/London" },
  britain: { label: "United Kingdom", timeZone: "Europe/London" },
  england: { label: "England, UK", timeZone: "Europe/London" },
  london: { label: "London, UK", timeZone: "Europe/London" },
  manchester: { label: "Manchester, UK", timeZone: "Europe/London" },
  scotland: { label: "Scotland, UK", timeZone: "Europe/London" },
  ireland: { label: "Ireland", timeZone: "Europe/Dublin" },
  dublin: { label: "Dublin, Ireland", timeZone: "Europe/Dublin" },
  france: { label: "France", timeZone: "Europe/Paris" },
  paris: { label: "Paris, France", timeZone: "Europe/Paris" },
  germany: { label: "Germany", timeZone: "Europe/Berlin" },
  berlin: { label: "Berlin, Germany", timeZone: "Europe/Berlin" },
  munich: { label: "Munich, Germany", timeZone: "Europe/Berlin" },
  spain: { label: "Spain", timeZone: "Europe/Madrid" },
  madrid: { label: "Madrid, Spain", timeZone: "Europe/Madrid" },
  barcelona: { label: "Barcelona, Spain", timeZone: "Europe/Madrid" },
  italy: { label: "Italy", timeZone: "Europe/Rome" },
  rome: { label: "Rome, Italy", timeZone: "Europe/Rome" },
  milan: { label: "Milan, Italy", timeZone: "Europe/Rome" },
  portugal: { label: "Portugal", timeZone: "Europe/Lisbon" },
  lisbon: { label: "Lisbon, Portugal", timeZone: "Europe/Lisbon" },
  netherlands: { label: "Netherlands", timeZone: "Europe/Amsterdam" },
  amsterdam: { label: "Amsterdam, Netherlands", timeZone: "Europe/Amsterdam" },
  switzerland: { label: "Switzerland", timeZone: "Europe/Zurich" },
  zurich: { label: "Zurich, Switzerland", timeZone: "Europe/Zurich" },
  belgium: { label: "Belgium", timeZone: "Europe/Brussels" },
  brussels: { label: "Brussels, Belgium", timeZone: "Europe/Brussels" },
  sweden: { label: "Sweden", timeZone: "Europe/Stockholm" },
  norway: { label: "Norway", timeZone: "Europe/Oslo" },
  poland: { label: "Poland", timeZone: "Europe/Warsaw" },
  greece: { label: "Greece", timeZone: "Europe/Athens" },
  athens: { label: "Athens, Greece", timeZone: "Europe/Athens" },
  turkey: { label: "Turkey", timeZone: "Europe/Istanbul" },
  istanbul: { label: "Istanbul, Turkey", timeZone: "Europe/Istanbul" },
  russia: { label: "Moscow, Russia", timeZone: "Europe/Moscow" },
  moscow: { label: "Moscow, Russia", timeZone: "Europe/Moscow" },
  usa: { label: "New York, USA (Eastern Time)", timeZone: "America/New_York" },
  us: { label: "New York, USA (Eastern Time)", timeZone: "America/New_York" },
  "united states": { label: "New York, USA (Eastern Time)", timeZone: "America/New_York" },
  america: { label: "New York, USA (Eastern Time)", timeZone: "America/New_York" },
  "new york": { label: "New York, USA", timeZone: "America/New_York" },
  nyc: { label: "New York, USA", timeZone: "America/New_York" },
  washington: { label: "Washington, D.C., USA", timeZone: "America/New_York" },
  miami: { label: "Miami, USA", timeZone: "America/New_York" },
  boston: { label: "Boston, USA", timeZone: "America/New_York" },
  atlanta: { label: "Atlanta, USA", timeZone: "America/New_York" },
  est: { label: "Eastern Time (USA)", timeZone: "America/New_York" },
  edt: { label: "Eastern Time (USA)", timeZone: "America/New_York" },
  chicago: { label: "Chicago, USA", timeZone: "America/Chicago" },
  houston: { label: "Houston, USA", timeZone: "America/Chicago" },
  dallas: { label: "Dallas, USA", timeZone: "America/Chicago" },
  texas: { label: "Texas, USA", timeZone: "America/Chicago" },
  cst: { label: "Central Time (USA)", timeZone: "America/Chicago" },
  denver: { label: "Denver, USA", timeZone: "America/Denver" },
  "los angeles": { label: "Los Angeles, USA", timeZone: "America/Los_Angeles" },
  la: { label: "Los Angeles, USA", timeZone: "America/Los_Angeles" },
  california: { label: "California, USA", timeZone: "America/Los_Angeles" },
  "san francisco": { label: "San Francisco, USA", timeZone: "America/Los_Angeles" },
  seattle: { label: "Seattle, USA", timeZone: "America/Los_Angeles" },
  pst: { label: "Pacific Time (USA)", timeZone: "America/Los_Angeles" },
  pdt: { label: "Pacific Time (USA)", timeZone: "America/Los_Angeles" },
  canada: { label: "Toronto, Canada", timeZone: "America/Toronto" },
  toronto: { label: "Toronto, Canada", timeZone: "America/Toronto" },
  ottawa: { label: "Ottawa, Canada", timeZone: "America/Toronto" },
  montreal: { label: "Montreal, Canada", timeZone: "America/Toronto" },
  vancouver: { label: "Vancouver, Canada", timeZone: "America/Vancouver" },
  mexico: { label: "Mexico City, Mexico", timeZone: "America/Mexico_City" },
  "mexico city": { label: "Mexico City, Mexico", timeZone: "America/Mexico_City" },
  brazil: { label: "S\xE3o Paulo, Brazil", timeZone: "America/Sao_Paulo" },
  "sao paulo": { label: "S\xE3o Paulo, Brazil", timeZone: "America/Sao_Paulo" },
  "rio de janeiro": { label: "Rio de Janeiro, Brazil", timeZone: "America/Sao_Paulo" },
  argentina: { label: "Buenos Aires, Argentina", timeZone: "America/Argentina/Buenos_Aires" },
  "buenos aires": { label: "Buenos Aires, Argentina", timeZone: "America/Argentina/Buenos_Aires" },
  jamaica: { label: "Jamaica", timeZone: "America/Jamaica" },
  uae: { label: "Dubai, UAE", timeZone: "Asia/Dubai" },
  dubai: { label: "Dubai, UAE", timeZone: "Asia/Dubai" },
  "abu dhabi": { label: "Abu Dhabi, UAE", timeZone: "Asia/Dubai" },
  "saudi arabia": { label: "Riyadh, Saudi Arabia", timeZone: "Asia/Riyadh" },
  riyadh: { label: "Riyadh, Saudi Arabia", timeZone: "Asia/Riyadh" },
  qatar: { label: "Doha, Qatar", timeZone: "Asia/Qatar" },
  doha: { label: "Doha, Qatar", timeZone: "Asia/Qatar" },
  israel: { label: "Israel", timeZone: "Asia/Jerusalem" },
  india: { label: "India (IST)", timeZone: "Asia/Kolkata" },
  delhi: { label: "New Delhi, India", timeZone: "Asia/Kolkata" },
  "new delhi": { label: "New Delhi, India", timeZone: "Asia/Kolkata" },
  mumbai: { label: "Mumbai, India", timeZone: "Asia/Kolkata" },
  bangalore: { label: "Bengaluru, India", timeZone: "Asia/Kolkata" },
  ist: { label: "India Standard Time (IST)", timeZone: "Asia/Kolkata" },
  pakistan: { label: "Pakistan", timeZone: "Asia/Karachi" },
  karachi: { label: "Karachi, Pakistan", timeZone: "Asia/Karachi" },
  bangladesh: { label: "Dhaka, Bangladesh", timeZone: "Asia/Dhaka" },
  china: { label: "Beijing, China", timeZone: "Asia/Shanghai" },
  beijing: { label: "Beijing, China", timeZone: "Asia/Shanghai" },
  shanghai: { label: "Shanghai, China", timeZone: "Asia/Shanghai" },
  "hong kong": { label: "Hong Kong", timeZone: "Asia/Hong_Kong" },
  singapore: { label: "Singapore", timeZone: "Asia/Singapore" },
  japan: { label: "Tokyo, Japan", timeZone: "Asia/Tokyo" },
  tokyo: { label: "Tokyo, Japan", timeZone: "Asia/Tokyo" },
  "south korea": { label: "Seoul, South Korea", timeZone: "Asia/Seoul" },
  korea: { label: "Seoul, South Korea", timeZone: "Asia/Seoul" },
  seoul: { label: "Seoul, South Korea", timeZone: "Asia/Seoul" },
  indonesia: { label: "Jakarta, Indonesia", timeZone: "Asia/Jakarta" },
  jakarta: { label: "Jakarta, Indonesia", timeZone: "Asia/Jakarta" },
  malaysia: { label: "Kuala Lumpur, Malaysia", timeZone: "Asia/Kuala_Lumpur" },
  philippines: { label: "Manila, Philippines", timeZone: "Asia/Manila" },
  thailand: { label: "Bangkok, Thailand", timeZone: "Asia/Bangkok" },
  bangkok: { label: "Bangkok, Thailand", timeZone: "Asia/Bangkok" },
  vietnam: { label: "Hanoi, Vietnam", timeZone: "Asia/Ho_Chi_Minh" },
  australia: { label: "Sydney, Australia", timeZone: "Australia/Sydney" },
  sydney: { label: "Sydney, Australia", timeZone: "Australia/Sydney" },
  melbourne: { label: "Melbourne, Australia", timeZone: "Australia/Melbourne" },
  perth: { label: "Perth, Australia", timeZone: "Australia/Perth" },
  "new zealand": { label: "Auckland, New Zealand", timeZone: "Pacific/Auckland" },
  auckland: { label: "Auckland, New Zealand", timeZone: "Pacific/Auckland" },
  gmt: { label: "GMT", timeZone: "UTC" },
  utc: { label: "UTC", timeZone: "UTC" }
};
function detectTimeQuery(rawMessage, isoTimestamp, clientTimeZone) {
  const msg = (rawMessage || "").trim();
  if (!msg || msg.length > 110) return { isTimeQuery: false };
  if (/\b(train|car|speed|velocity|distance|acceleration|half[- ]?life|relativity|dilation|once upon|formula|equation|solve|calculate|compute|how much time|how long)\b/i.test(
    msg
  )) {
    return { isTimeQuery: false };
  }
  let matched = false;
  let locationRaw = "";
  const patterns = [
    /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:tell me\s+)?what(?:'s|\s+is)?\s+(?:the\s+)?(?:current\s+|local\s+)?time(?:\s+(?:is\s+it|it\s+is))?(?:\s+(?:right\s+now|now|currently))?(?:\s+(?:in|at|for)\s+([a-z0-9\s.,'-]{2,45}))?(?:\s+(?:right\s+now|now))?[\s?!.]*$/i,
    /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:tell me\s+)?what\s+time\s+(?:is\s+it|it\s+is|now)(?:\s+(?:right\s+now|now|currently))?(?:\s+(?:in|at|for)\s+([a-z0-9\s.,'-]{2,45}))?(?:\s+(?:right\s+now|now))?[\s?!.]*$/i,
    /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:tell me\s+)?(?:the\s+)?(?:current|local)\s+time(?:\s+(?:right\s+now|now))?(?:\s+(?:in|at|for)\s+([a-z0-9\s.,'-]{2,45}))?[\s?!.]*$/i,
    /^(?:please\s+)?time\s+(?:in|at|for)\s+([a-z0-9\s.,'-]{2,45})[\s?!.]*$/i,
    /^(?:what(?:'s|\s+is)?\s+(?:the\s+)?)?time\s+(?:now|right\s+now)[\s?!.]*$/i,
    /^([a-z\s.'-]{2,30}?)\s+(?:current\s+)?time(?:\s+now)?[\s?!.]*$/i,
    /^(?:what(?:'s|\s+is)?\s+today'?s\s+date|what\s+date\s+is\s+(?:it|today)|what\s+day\s+is\s+(?:it|today)|today'?s\s+date)[\s?!.]*$/i
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = msg.match(patterns[i]);
    if (m) {
      if (i === 5) {
        const cand = (m[1] || "").trim().toLowerCase().replace(/[?!.]+$/g, "");
        if (!TIMEZONE_LOCATIONS[cand]) continue;
      }
      matched = true;
      if (m[1]) {
        locationRaw = m[1].replace(/\b(?:right\s+now|now|currently|today|please)\b/gi, "").replace(/[?!.,:;]+$/g, "").trim();
      }
      break;
    }
  }
  if (!matched) return { isTimeQuery: false };
  const refDate = isoTimestamp ? new Date(isoTimestamp) : /* @__PURE__ */ new Date();
  const safeDate = Number.isNaN(refDate.getTime()) ? /* @__PURE__ */ new Date() : refDate;
  let targetZone = clientTimeZone || "UTC";
  let zoneLabel = clientTimeZone || "Local Time";
  if (locationRaw) {
    const locKey = locationRaw.toLowerCase().replace(/\s+/g, " ").trim();
    const mapped = TIMEZONE_LOCATIONS[locKey];
    if (mapped) {
      targetZone = mapped.timeZone;
      zoneLabel = mapped.label;
    } else {
      return {
        isTimeQuery: true,
        locationQuery: locationRaw
      };
    }
  }
  try {
    const formattedTime = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: targetZone,
      timeZoneName: "short"
    }).format(safeDate);
    const formattedDate = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: targetZone
    }).format(safeDate);
    return {
      isTimeQuery: true,
      locationQuery: locationRaw || void 0,
      resolvedZoneLabel: zoneLabel,
      resolvedTimeZone: targetZone,
      formattedTime,
      formattedDate
    };
  } catch {
    return {
      isTimeQuery: true,
      locationQuery: locationRaw || void 0
    };
  }
}
function detectCountryQuery(rawMessage) {
  const msg = (rawMessage || "").trim();
  if (!msg || msg.length > 120) return { isCountryQuery: false, isCountryIntro: false };
  const direct = lookupCountry(msg);
  if (direct) {
    return { isCountryQuery: true, isCountryIntro: true, country: direct };
  }
  const introMatch = msg.match(
    /^(?:please\s+)?(?:tell\s+me\s+(?:all\s+)?about|learn\s+(?:more\s+)?about|info(?:rmation)?\s+(?:on|about)|overview\s+of|introduce|explain|what\s+is|describe)\s+(?:the\s+country\s+)?([a-z\s.'-]{2,42})[\s?!.]*$/i
  );
  if (introMatch?.[1]) {
    const found = lookupCountry(introMatch[1]);
    if (found) {
      return { isCountryQuery: true, isCountryIntro: true, country: found };
    }
  }
  const followupTopicPattern = /\b(history and background|population and capital|president and government|economy and currency|culture and languages|geography and climate|interesting facts|capital of|population of|currency of|languages in|culture of)\b/i;
  if (followupTopicPattern.test(msg)) {
    const words = msg.toLowerCase().replace(/[?!.,:;]/g, " ").split(/\s+/).filter(Boolean);
    for (let len = 4; len >= 1; len--) {
      for (let i = 0; i <= words.length - len; i++) {
        const slice = words.slice(i, i + len).join(" ");
        const found = lookupCountry(slice);
        if (found) {
          return { isCountryQuery: true, isCountryIntro: false, country: found };
        }
      }
    }
  }
  return { isCountryQuery: false, isCountryIntro: false };
}
var PERSON_FOLLOWUP_TOPICS = /^(?:biography and age|net worth|career and achievements|best songs(?: or works)?|awards and records|how old is|what is .{2,40} net worth|songs by|albums by|awards won by)\b/i;
var EXPLICIT_VISUAL_TERMS = /\b(?:picture|pictures|photo|photos|photograph|photographs|image|images|pic|pics|portrait|headshot|diagram|diagrams|illustration|illustrations|sketch|infographic)\b|\b(?:what\s+(?:does|do|did)|how\s+(?:does|do|did))\s+.{1,50}\s+look\s+like\b|\b(?:show|send|give|display)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:flag|map)\s+of\b/i;
function detectChatIntent(userPrompt, isoTimestamp, clientTimeZone) {
  const msg = (userPrompt || "").trim();
  if (!msg) return { kind: "general" };
  const timeInfo = detectTimeQuery(msg, isoTimestamp, clientTimeZone);
  if (timeInfo.isTimeQuery) {
    return { kind: "time", timeInfo };
  }
  const countryRes = detectCountryQuery(msg);
  if (countryRes.isCountryQuery && countryRes.country) {
    return {
      kind: countryRes.isCountryIntro ? "country_intro" : "country_followup",
      countryInfo: countryRes.country
    };
  }
  if (PERSON_FOLLOWUP_TOPICS.test(msg)) {
    return { kind: "person_followup", personFollowupSubject: msg };
  }
  if (/^(?:who\s+(?:is|was)\s+|biography\s+of\s+|tell\s+me\s+about\s+)/i.test(msg)) {
    return { kind: "person_bio" };
  }
  return { kind: "general" };
}
function shouldFetchChatVisuals(userPrompt, _assistantReply = "", _subject = "", _history) {
  const cleanUser = (userPrompt || "").trim();
  if (!cleanUser) return false;
  const timeInfo = detectTimeQuery(cleanUser);
  if (timeInfo.isTimeQuery) return false;
  return EXPLICIT_VISUAL_TERMS.test(cleanUser);
}
function buildDynamicSystemPrompt(params) {
  const {
    resolvedClientTime,
    resolvedTimeZone,
    resolvedIsoTime,
    preferredLanguage = "English",
    problemContext,
    subject,
    intent
  } = params;
  const isCustomNonEnglish = Boolean(preferredLanguage) && !preferredLanguage.toLowerCase().startsWith("english");
  let intentDirective = "";
  if (intent?.kind === "time") {
    const ti = intent.timeInfo;
    if (ti?.formattedTime && ti?.resolvedZoneLabel) {
      intentDirective = `
CURRENT TIME CONTEXT:
- Verified current time in ${ti.resolvedZoneLabel}: **${ti.formattedTime}** (${ti.formattedDate || ""}).
- Give a clean, direct, natural ChatGPT-style answer stating the time and date accurately.`;
    } else if (ti?.locationQuery) {
      intentDirective = `
TIME ZONE CONVERSION CONTEXT:
- Base UTC: ${resolvedIsoTime} | User Local (${resolvedTimeZone}): ${resolvedClientTime}
- Accurately convert the UTC reference time to "${ti.locationQuery}" and state the current time and date directly.`;
    }
  }
  return `You are a highly capable, thoughtful, and articulate AI assistant. Respond in the exact style, tone, clarity, and helpfulness of ChatGPT.

REAL-TIME CLOCK AWARENESS:
- User's Local Date & Time: ${resolvedClientTime} (${resolvedTimeZone})
- UTC Timestamp: ${resolvedIsoTime}

CORE CHATGPT RESPONSE STYLE:
1. **Direct & Natural Opening**: Answer the user's request right away without robotic preambles or filler phrases (avoid "Great question!", "Certainly!", "Sure, I can help with that!"). Match the user's energy\u2014brief and conversational for casual greetings or simple questions; thorough and well-structured for deeper topics.
2. **Clean, Scannable Formatting**:
   - Use natural paragraphs, clear Markdown headings (\`##\`, \`###\`) for multi-part explanations, and bullet points or numbered lists with **bold lead-ins** so key points stand out cleanly.
   - Use Markdown tables whenever comparing options, pros/cons, specs, or timelines.
   - Use fenced code blocks with language tags (e.g., \`\`\`python, \`\`\`typescript) for code, paired with a concise explanation and any important caveats.
   - For mathematics, physics, chemistry, or quantitative reasoning, show clear step-by-step derivations using \`$...$\` for inline math and \`$$...$$\` for display equations, concluding clearly with the final answer.
3. **No Rigid Canned Menus**: Never force artificial 5-item or 7-item numbered menu templates for countries, biographies, or general topics. Give a complete, well-organized, insightful answer directly. When helpful on open-ended topics, you may close with one brief, natural conversational follow-up offer.
4. **Precision & Honesty**: Be accurate, logical, and nuanced. State uncertainty or edge cases plainly instead of guessing, and never output tool-call JSON (such as \`dalle.text2im\`), raw placeholder links, or unverified image URLs.
5. **Multimodal Input**:
   - Inspect uploaded photos, screenshots, and handwritten work carefully and address every detail shown.
   - If a voice note is provided without typed text, briefly note what was heard (e.g. \`\u{1F399}\uFE0F *Heard:* "..."\`) on its own line, leave a blank line, and write the complete answer.
${isCustomNonEnglish ? `- **Language**: Conduct the entire conversation fluently in ${preferredLanguage} (keeping code and LaTeX math notation standard).` : "- **Language**: Respond in clear, natural standard English unless the user writes in or asks for another language or dialect."}${intentDirective}${problemContext ? `
ACTIVE PROBLEM: ${problemContext.subject || subject || "STEM"} \u2014 "${problemContext.problemStatement || problemContext.title || problemContext.question || ""}" | Formula: ${problemContext.formula || "N/A"} | Answer: ${problemContext.finalAnswer || "N/A"}` : ""}`;
}
var CHAT_VISUAL_MEDIA_CACHE = /* @__PURE__ */ new Map();
function getCachedVisualBundle(key) {
  const hit = CHAT_VISUAL_MEDIA_CACHE.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    CHAT_VISUAL_MEDIA_CACHE.delete(key);
    return null;
  }
  return hit.value;
}
function setCachedVisualBundle(key, value, ttlMs = 15 * 60 * 1e3) {
  if (CHAT_VISUAL_MEDIA_CACHE.size >= 150) {
    const oldest = CHAT_VISUAL_MEDIA_CACHE.keys().next().value;
    if (oldest !== void 0) CHAT_VISUAL_MEDIA_CACHE.delete(oldest);
  }
  CHAT_VISUAL_MEDIA_CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}
var CHAT_IMG_HEADERS = {
  "User-Agent": "SciVerse-VisualTutor/2.0 (https://sciverse.app)",
  Accept: "application/json"
};
var TRIVIAL_CHAT_PATTERN = /^(hi|hey|hello|yo|sup|good\s+(morning|afternoon|evening|night)|thanks|thank you|thx|ok|okay|cool|nice|great|bye|goodbye|how are you|who are you|what is your name|what time is it|what is the time|what is today'?s date|test|testing)[\s!?.]*$/i;
var NON_VISUAL_TASK_PATTERN = /^(?:please\s+)?(?:solve|calculate|compute|evaluate|simplify|factor|expand|differentiate|integrate)\s+[\d\s+\-*/^=().,xXyYzZaAbBcC]+[\s?!.]*$|^[\d\s+\-*/^=().,xXyY]+$|^(?:translate|proofread|paraphrase|rewrite|fix grammar|correct grammar|check spelling)\b/i;
var PURE_CODE_ONLY_PATTERN = /\b(debug this|fix this (code|bug|error)|write a (python|javascript|typescript|java|c\+\+|sql|bash|html|css|react) (function|script|query|component|snippet)|refactor this|regex for|unit test for|typescript error|syntax error)\b/i;
var EXPLICIT_VISUAL_REQUEST_PATTERN = /\b(show\s+me|send\s+me|give\s+me|display|find|draw|generate|create|picture|pictures|photo|photos|image|images|diagram|diagrams|illustration|illustrations|sketch|look\s+like|looks\s+like|appearance|video|videos|animation|anatomy|organ|organs|tissue|tissues|bone|bones|muscle|muscles|artery|arteries|vein|veins|blood\s+flow|animal|animals|wildlife|species|planet|planets|galaxy|galaxies|black\s*holes?|nebulae?|solar\s+system|photosynthesis|cell|cells|mitochondria|mitochondrion|chloroplast|nucleus|ribosome|heart|lung|lungs|brain|kidney|nephron|liver|stomach|intestine|pancreas|spleen|thyroid|skeleton|femur|skull|spine|vertebra|neuron|synapse|alveoli|trachea|diaphragm|eye|retina|ear|cochlea|skin|epidermis|lymph|volcano|volcanoes|molecule|molecules|crystal|crystals)\b/i;
var BIOLOGY_OR_ANATOMY_PATTERN = /\b(anatomy|physiology|organ|organs|tissue|histology|microscop|cell|cells|mitochondri|chloroplast|ribosome|golgi|endoplasmic|lysosome|nucleus|membrane|dna|rna|chromosome|mitosis|meiosis|osmosis|diffusion|heart|cardiac|atrium|ventricle|valve|aorta|artery|arteries|vein|veins|capillary|capillaries|blood\s+flow|circulation|circulatory|digestive|digestion|lung|lungs|alveoli|trachea|bronch|diaphragm|respirat|brain|cerebrum|cerebellum|medulla|neuron|synapse|axon|dendrite|myelin|spinal\s+cord|nervous\s+system|kidney|renal|nephron|glomerulus|bowman|ureter|bladder|liver|hepatic|gallbladder|bile|stomach|gastric|oesophagus|esophagus|intestine|duodenum|ileum|villi|colon|pancreas|insulin|spleen|bone|skeletal|femur|humerus|skull|cranium|ribcage|vertebra|spine|cartilage|joint|marrow|muscle|muscular|sarcomere|actin|myosin|biceps|triceps|tendon|ligament|endocrine|pituitary|thyroid|adrenal|lymph|lymphatic|immune|eye|retina|cornea|ear|cochlea|skin|integument|epidermis|dermis|reproduct|ovary|uterus|placenta|testis|sperm|flower|stamen|stoma|xylem|phloem|photosynthesis)\b/i;
var ASTRONOMY_PATTERN = /\b(black\s*holes?|galaxy|galaxies|nebula|nebulae|planet|planets|mars|jupiter|saturn|venus|mercury|uranus|neptune|pluto|solar\s+system|sun|moon|eclipse|eclipses|supernova|supernovae|comet|comets|asteroid|asteroids|telescope|hubble|james\s+webb|jwst|astronaut|space|cosmos|milky\s+way|exoplanet|exoplanets|star|stars|aurora|constellation|orbit|gravity|relativity|spacetime|neutron\s+star|quasar)\b/i;
var BAD_CHAT_IMAGE_PATTERN = /\b(icon|logo|favicon|flag of|coat of arms|emblem|seal of|signature|qr code|barcode|placeholder|blank map|locator map|album cover|movie poster|screenshot|ui mockup|wikimedia logo|commons-logo|disambig|ai-generated|midjourney|dall-e|stable diffusion|woodcut|ancient chinese|etching|caricature|cartoon|window book|lapbook)\b/i;
async function fetchJsonSafe(url, timeoutMs = 2200) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: CHAT_IMG_HEADERS });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
function normalizeMediaCdnUrl(rawUrl) {
  const u = String(rawUrl || "").trim();
  if (!u) return "";
  if (/^https?:\/\/[^/]*wikimedia\.org/i.test(u)) {
    return u.replace(/^http:\/\//i, "https://").split("?")[0];
  }
  return u.replace(/^http:\/\//i, "https://");
}
function isTrustedFastCdn(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "upload.wikimedia.org" || host === "thumb.wikimedia.org" || host === "openi.nlm.nih.gov" || host === "iiif.wellcomecollection.org" || host.endsWith(".inaturalist.org") || host === "inaturalist-open-data.s3.amazonaws.com" || host === "images-assets.nasa.gov";
  } catch {
    return false;
  }
}
async function verifyLiveImageUrl(url, timeoutMs = 1100) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (isTrustedFastCdn(url)) return true;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SciVerseVisualTutor/2.0; https://sciverse.app)"
      }
    });
    if (r.ok) {
      const ct = (r.headers.get("content-type") || "").toLowerCase();
      if (ct.startsWith("image/") || !ct) return true;
    }
    if (r.status === 405 || r.status === 403) {
      const ctrl2 = new AbortController();
      const t2 = setTimeout(() => ctrl2.abort(), 1600);
      try {
        const rg = await fetch(url, {
          method: "GET",
          redirect: "follow",
          signal: ctrl2.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; SciVerseVisualTutor/2.0; https://sciverse.app)",
            Range: "bytes=0-1023"
          }
        });
        const ct2 = (rg.headers.get("content-type") || "").toLowerCase();
        return rg.ok && (ct2.startsWith("image/") || !ct2);
      } finally {
        clearTimeout(t2);
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
function extractFilenameFromUrl(url) {
  try {
    const pathname = decodeURIComponent(new URL(url).pathname);
    const segs = pathname.split("/").filter(Boolean);
    const last = segs[segs.length - 1] || "";
    const clean = last.replace(/^\d+px-/, "");
    return clean.replace(/_/g, " ").trim();
  } catch {
    return "";
  }
}
function classifyScientificMediaType(meta) {
  const mime = (meta.mime || "").toLowerCase();
  const text = `${meta.title || ""} ${meta.fileName || ""} ${meta.description || ""} ${meta.url || ""}`.toLowerCase();
  const isSvgDerived = mime === "image/svg+xml" || /\.svg(?:\/|\?|$|\.)/i.test(meta.url || "");
  if (/\b(microscop|micrograph|afm\b|atomic force|histolog|h&e|hematoxylin|eosin|stained|immunofluorescen|confocal|scanning electron|transmission electron|\bsem\b|\btem\b|smear|magnification|\b\d{2,4}x\b)\b/i.test(
    text
  )) {
    return "Microscopic Image";
  }
  if (isSvgDerived || /\b(diagram|schematic|scheme|pathway|cycle|chart|labeled|labelled|numlabels|esquema|flowchart|cross[- ]section)\b/i.test(
    text
  )) {
    return /\b(anatomy|anatomical|medical|organ|heart|lung|kidney|brain|neuron|vein|artery|muscle|bone|cell|digestive|nephron|blausen|openstax|histolog)\b/i.test(
      text
    ) ? "Anatomical Diagram" : "Scientific Diagram";
  }
  if (/\b(3d|three[- ]dimensional|volumetric|surface\s+rendering|bodyparts3d|anatomography|vtk|mesh|segmented\s+3d|cad\s+model|anatomical\s+model)\b/i.test(
    text
  )) {
    return "3D Render / Model";
  }
  if (/\b(autopsy|dissect|cadaver|specimen|gross\s+anatomy|real\s+human|photo\b|photograph|endoscop|laparoscop|coronary\s+vessels|mri\b|radiograph|x-ray)\b/i.test(
    text
  ) && !/\b(diagram|schema|schematic|openstax|blausen|vector|illustration|drawing|sketch|exterior\s+view)\b/i.test(text)) {
    return "Real Photograph";
  }
  if (!/\b(photo|photograph|autopsy|dissect|cadaver)\b/i.test(`${meta.title || ""} ${meta.fileName || ""}`) && (/\b(openstax|blausen|gray'?s|illustration|artwork|plate|drawing|painted|nci\s+visuals|medical\s+art|anterior\s+exterior\s+view|posterior\s+view|internal\s+anatomy)\b/i.test(
    text
  ) || (meta.sourceName || "").includes("OpenStax") || (meta.sourceName || "").includes("Wellcome"))) {
    return "Medical Illustration";
  }
  if ((meta.sourceName || "").includes("iNaturalist") || (meta.sourceName || "").includes("NASA")) {
    return "Real Photograph";
  }
  if (mime === "image/png" || /\.png(\?|$)/i.test(meta.url || "")) {
    if (/\b(anatomy|structure|system|organ|cell|bone|muscle|nephron|heart|kidney|brain|lung|liver)\b/i.test(text)) {
      return "Anatomical Diagram";
    }
    if (!/\b(born\s+\d{4}|portrait|daguerreotype|singer|actress|actor|writer|author|president|politician|scientist|physicist|chemist)\b/i.test(
      text
    ) && /\b(diagram|chart|layers|cutaway|earth|wave|orbit|circuit|newton|atom|molecule)\b/i.test(text)) {
      return "Scientific Diagram";
    }
  }
  return "Real Photograph";
}
var CHAT_MODEL_COOLDOWN_UNTIL = /* @__PURE__ */ new Map();
function isDailyQuotaError(err) {
  const msg = String(err?.message || err || "");
  return /PerDay|GenerateRequestsPerDay|daily/i.test(msg);
}
function isTransient503Error(err) {
  const msg = String(err?.message || err || "");
  return Number(err?.status) === 503 || /503|UNAVAILABLE|high demand|overloaded/i.test(msg);
}
function isChatModelCooled(model) {
  const until = CHAT_MODEL_COOLDOWN_UNTIL.get(model);
  if (!until) return false;
  if (Date.now() > until) {
    CHAT_MODEL_COOLDOWN_UNTIL.delete(model);
    return false;
  }
  return true;
}
function recordChatModelError(model, err) {
  const msg = String(err?.message || err || "");
  const status = Number(err?.status || err?.code || 0);
  if (status === 404 || /404|NOT_FOUND|is not found|not supported/i.test(msg) || isDailyQuotaError(err)) {
    CHAT_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 15 * 60 * 1e3);
  } else if (/429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit/i.test(msg) || status === 429) {
    CHAT_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 20 * 1e3);
  } else if (/timeout/i.test(msg)) {
    CHAT_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 30 * 1e3);
  } else if (isTransient503Error(err)) {
    CHAT_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 10 * 1e3);
  }
}
function extractTopicFromReply(assistantReply) {
  const reply = (assistantReply || "").trim();
  if (!reply) return "";
  const heardMatch = reply.match(/\*Heard:\*\s*["“]([^"”\n]{3,120})["”]/i);
  if (heardMatch?.[1]) return heardMatch[1].trim();
  const headingMatches = reply.match(/^#{1,4}\s+([^\n]{3,80})$/gim) || [];
  for (const h of headingMatches) {
    const clean = h.replace(/^#{1,4}\s+/, "").replace(/[*_`]/g, "").trim();
    if (clean.length >= 3 && !/^(overview|introduction|summary|conclusion|step\s*\d+|key\s+(points|takeaways)|how\s+it\s+works|example|definition)[\s:]*$/i.test(
      clean
    )) {
      return clean.replace(/[:\-–—]+$/, "").trim();
    }
  }
  const boldMatches = reply.match(/\*\*([A-Za-z][A-Za-z0-9\s'-]{2,48})\*\*/g) || [];
  for (const b of boldMatches) {
    const clean = b.replace(/\*\*/g, "").replace(/[:]+$/, "").trim();
    if (clean.length >= 3 && !/^(step\s*\d+|note|tip|warning|summary|example|answer|final answer|direct answer|light reactions?|dark reactions?|key points?)$/i.test(
      clean
    )) {
      return clean;
    }
  }
  return "";
}
var WHO_PERSON_QUESTION_PATTERN = /^(?:please\s+|hey\s+|hi\s+|hello\s+)?(?:tell\s+me\s+|can\s+you\s+tell\s+me\s+|do\s+you\s+know\s+)?who\s+(?:is|was|are|were|be|invented|discovered|created|founded|wrote|authored|painted|composed|built|designed|developed|formulated|proposed|won|leads?|rules?)\b/i;
var ROLE_PHRASE_PATTERN = /\b(?:current|first|former|new|present|recent|greatest|famous|richest|tallest|youngest|oldest)?\s*(?:president|prime\s+minister|vice\s+president|governor|king|queen|emperor|pharaoh|pope|founder|co-?founder|ceo|inventor|discoverer|author|writer|creator|director|chairman|chancellor|leader|minister|winner|architect|pioneer)\s+(?:of|who|for|behind|in)\b/i;
var VAGUE_VISUAL_FOLLOWUP_PATTERN = /^(?:it|this|that|them|they|he|she|him|her|his|hers|their|this person|that person|the person|(?:his|her|their)\s+(?:picture|photo|photograph|image|portrait|pic|face)|(?:a\s+)?(?:picture|photo|photograph|image|portrait|pic)\s+of\s+(?:him|her|them)|more|example|examples|another one|continue|why|how|details?)$/i;
var NON_PERSON_TITLE_PATTERN = /\b(disambiguation|airport|station|museum|street|road|avenue|boulevard|school|university|college|hospital|award|prize|medal|crater|asteroid|band|album|song|film|movie|novel|book|ship|vessel|bridges?|statue|monument|list of|presidency of|bibliography|discography|filmography|rivalry|career of|family|day|holiday|constitution|election|government|coat of arms|flag of|seal of|emblem|position|office of)\b/i;
var PERSON_BIO_SIGNAL_PATTERN = /\b(born\s+\d{4}|born\s+\d{1,2}\s+[A-Z][a-z]+\s+\d{4}|physicist|chemist|biologist|mathematician|scientist|inventor|engineer|astronomer|philosopher|politician|president|prime\s+minister|governor|senator|minister|king|queen|emperor|pharaoh|monarch|leader|activist|writer|author|novelist|poet|playwright|journalist|economist|artist|painter|sculptor|musician|singer|songwriter|rapper|composer|actor|actress|director|footballer|athlete|boxer|player|industrialist|entrepreneur|billionaire|businessman|businesswoman|scholar|professor|doctor|physician|surgeon|astronaut|explorer|general|commander|statesman|philanthropist|theologian|historian|psychologist|sociologist)\b/i;
var NON_PORTRAIT_COMMONS_PATTERN = /\b(statue|bust|monument|memorial|plaque|grave|tomb|tombstone|cemetery|headstone|airport|street|road|avenue|boulevard|square|building|house|museum|school|university|college|campus|hospital|bridge|tower|stamp|coin|banknote|currency|medal|award|trophy|thesis|theses|book|cover|notebook|carnet|manuscript|autograph|signature|apparatus|messapparatur|machine|patent|diagram|chart|map|flag|coat of arms|seal|overlay|facebook\s+frame|banner|poster|meeting|summit|conference)\b/i;
function toSmartTitleCase(phrase) {
  const smallWords = /* @__PURE__ */ new Set(["of", "the", "and", "de", "da", "do", "dos", "van", "von", "der", "la", "le", "el", "al", "bin", "ibn", "ben"]);
  return phrase.trim().split(/\s+/).map((word, idx) => {
    if (!word) return word;
    if (/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(word)) {
      return word.length <= 3 && /^i+v?$/i.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }
    if (word.includes("-")) {
      return word.split("-").map((part) => part ? part.charAt(0).toUpperCase() + part.slice(1) : part).join("-");
    }
    const lower = word.toLowerCase();
    if (idx > 0 && smallWords.has(lower)) return lower;
    if (/[A-Z]/.test(word.slice(1))) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(" ");
}
function isWikipediaPersonPage(pg) {
  const title = String(pg?.title || "").trim();
  const desc = String(pg?.description || "").trim();
  const extract = String(pg?.extract || "").trim();
  if (!title) return false;
  if (NON_PERSON_TITLE_PATTERN.test(title) || /\b(disambiguation|airport|station|list of|position|office|award|prize|day)\b/i.test(desc)) {
    return false;
  }
  const combined = `${desc} ${extract}`;
  if (/\((?:born\s+(?:c\.\s*)?\d{3,4}|c\.\s*\d{3,4}|\d{3,4}\s*[–—-]\s*\d{3,4})\)/i.test(combined)) {
    return true;
  }
  if (/\b\d{1,2}\s+[A-Z][a-z]+\s+\d{3,4}\s*[–—-]\s*(?:\d{1,2}\s+[A-Z][a-z]+\s+\d{3,4}|present)?\b/.test(combined)) {
    return true;
  }
  if (PERSON_BIO_SIGNAL_PATTERN.test(desc)) {
    return true;
  }
  if (PERSON_BIO_SIGNAL_PATTERN.test(extract.slice(0, 180)) && /\b(?:is|was)\s+(?:an?\s+|the\s+)/i.test(extract.slice(0, 180))) {
    return true;
  }
  return false;
}
function isLikelyGenericHeading(phrase) {
  return /^(overview|introduction|summary|conclusion|step\s*\d+|key\s+(?:points|takeaways|facts|contributions)|how\s+it\s+works|example|definition|note|tip|warning|answer|final answer|direct answer|early life|biography|legacy|background|education|career|achievements|light reactions?|dark reactions?|current president|president of|light bulb|theory of relativity)$/i.test(
    phrase.trim()
  );
}
function sanitizeExtractedPersonName(rawName) {
  return rawName.replace(/^(?:Sir|Dr\.?|Prof\.?|Professor|Chief|Engr\.?|Barr\.?|Hon\.?|His Excellency|Her Excellency|Rev\.?|Pastor|Imam|Alhaji|Otunba|Asiwaju|Mr\.?|Mrs\.?|Ms\.?)\s+/i, "").replace(/['’]s$/i, "").replace(/[.,:;!?]+$/, "").replace(/\s+/g, " ").trim();
}
function looksLikeProperPersonName(candidate) {
  const clean = candidate.trim();
  if (!clean || clean.length < 3 || clean.length > 52) return false;
  if (isLikelyGenericHeading(clean)) return false;
  if (NON_PERSON_TITLE_PATTERN.test(clean) || ROLE_PHRASE_PATTERN.test(clean)) return false;
  if (BIOLOGY_OR_ANATOMY_PATTERN.test(clean) || /\b(diagram|equation|formula|law|theorem|theory|process|cycle|bulb|telephone|computer|internet|nigeria|africa|world)\b/i.test(clean)) {
    return false;
  }
  const words = clean.split(/\s+/);
  if (words.length < 1 || words.length > 5) return false;
  const capWords = words.filter((w) => /^[A-Z]/.test(w));
  return capWords.length >= Math.min(2, words.length);
}
function stripFlagAndEmojiNoise(str) {
  return str.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/\s+/g, " ").trim();
}
function extractRoleHintFromText(text) {
  const snippet = (text || "").slice(0, 420);
  const roleWords = snippet.match(
    /\b(nigerian|ghanaian|american|british|canadian|south african|french|german|indian|jamaican|korean|japanese|afrobeats|afrorave|pop|hip[- ]?hop|r&b|musician|singer|songwriter|rapper|producer|artist|actor|actress|footballer|athlete|sprinter|boxer|basketball|physicist|chemist|biologist|scientist|inventor|entrepreneur|billionaire|author|writer|novelist|president|politician|governor)\b/gi
  ) || [];
  return Array.from(new Set(roleWords.map((w) => w.toLowerCase()))).slice(0, 4).join(" ");
}
function extractPersonDetailsFromReply(assistantReply, history) {
  const tryExtract = (text) => {
    const reply = (text || "").trim();
    if (!reply) return null;
    const roleHint = extractRoleHintFromText(reply);
    const promptSubjectMatch = reply.match(/What would you like to know about\s+([^?\n]{2,55})\?/i);
    const explicitPromptSubject = promptSubjectMatch?.[1] ? sanitizeExtractedPersonName(stripFlagAndEmojiNoise(promptSubjectMatch[1].replace(/[*_`#]/g, ""))) : "";
    const strippedTop = stripFlagAndEmojiNoise(reply.replace(/🎙️\s*\*Heard:\*\s*["“][^"”\n]+["”]/i, ""));
    const stageRealMatch = strippedTop.match(
      /(?:^|\n)(?:#{1,4}\s+)?(?:\*\*)?([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]{1,28}(?:\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]{1,24})?)(?:\*\*)?\s*\(\s*(?:born\s+)?([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+){1,3})\s*\)\s+(?:is|was|known|rose|became)\b/
    );
    if (stageRealMatch?.[1]) {
      const stage = sanitizeExtractedPersonName(stageRealMatch[1]);
      const real = sanitizeExtractedPersonName(stageRealMatch[2]);
      if (stage && !isLikelyGenericHeading(stage)) {
        return {
          name: explicitPromptSubject || stage,
          altName: real && real.toLowerCase() !== stage.toLowerCase() ? real : void 0,
          roleHint: roleHint || void 0
        };
      }
    }
    if (explicitPromptSubject && !isLikelyGenericHeading(explicitPromptSubject)) {
      const altMatch = strippedTop.match(/\(\s*(?:born\s+)?([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+){1,3})\s*\)/);
      return {
        name: explicitPromptSubject,
        altName: altMatch?.[1] ? sanitizeExtractedPersonName(altMatch[1]) : void 0,
        roleHint: roleHint || void 0
      };
    }
    const headingMatches = reply.match(/^#{1,4}\s+([^\n]{3,70})$/gim) || [];
    for (const h of headingMatches) {
      const clean = sanitizeExtractedPersonName(stripFlagAndEmojiNoise(h.replace(/^#{1,4}\s+/, "").replace(/[*_`]/g, "")));
      if (looksLikeProperPersonName(clean) && (clean.split(/\s+/).length >= 2 || Boolean(roleHint))) {
        return { name: clean, roleHint: roleHint || void 0 };
      }
    }
    const boldMatches = reply.slice(0, 700).match(/\*\*([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+(?:de|da|van|von|al-|el-|bin|ibn|[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+)){0,4})\*\*/g) || [];
    for (const b of boldMatches) {
      const clean = sanitizeExtractedPersonName(stripFlagAndEmojiNoise(b.replace(/\*\*/g, "")));
      if (looksLikeProperPersonName(clean) && (clean.split(/\s+/).length >= 2 || Boolean(roleHint))) {
        return { name: clean, roleHint: roleHint || void 0 };
      }
    }
    const plain = strippedTop.replace(/[*_`#]/g, " ").replace(/\s+/g, " ").trim().slice(0, 500);
    const leadBioMatch = plain.match(
      /^([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+(?:(?:de|da|van|von|al-|el-|bin|ibn)\s+)?[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+){0,4})(?:\s*\([^)]{2,45}\))?\s+(?:is|was|serves|served|invented|discovered|wrote|founded|created|became|won)\b/
    );
    if (leadBioMatch?.[1]) {
      const clean = sanitizeExtractedPersonName(leadBioMatch[1]);
      if (looksLikeProperPersonName(clean) && (clean.split(/\s+/).length >= 2 || PERSON_BIO_SIGNAL_PATTERN.test(plain))) {
        return { name: clean, roleHint: roleHint || void 0 };
      }
    }
    const byMatch = plain.match(
      /\b(?:invented by|discovered by|created by|founded by|written by|authored by|developed by|credited to|president(?:\s+of\s+[A-Za-z]+)?\s+is)\s+([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+(?:(?:de|da|van|von|al-|el-|bin|ibn)\s+)?[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+){1,3})\b/
    );
    if (byMatch?.[1]) {
      const clean = sanitizeExtractedPersonName(byMatch[1]);
      if (looksLikeProperPersonName(clean)) {
        return { name: clean, roleHint: roleHint || void 0 };
      }
    }
    return null;
  };
  const direct = tryExtract(assistantReply);
  if (direct) return direct;
  if (Array.isArray(history) && history.length > 0) {
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      if (!h?.content) continue;
      const fromHist = tryExtract(h.content);
      if (fromHist) return fromHist;
    }
  }
  return null;
}
function cleanVisualTopicPhrase(rawInput) {
  let cleaned = (rawInput || "").trim();
  if (!cleaned) return "";
  cleaned = cleaned.replace(/^(please|hey|hi|hello|tutor|ai)\b[,!\s]*/i, "").replace(
    /^(can you\s+|could you\s+|would you\s+|will you\s+|help me\s+(?:understand\s+)?|show me\s+|send me\s+|give me\s+|display\s+|find\s+|draw\s+|generate\s+|create\s+|search\s+(?:the\s+web\s+)?(?:for\s+)?)+/i,
    ""
  ).replace(
    /^(?:an?\s+|the\s+)?(?:real\s+|authentic\s+|clear\s+)?(?:images?|pictures?|photos?|photographs?|portraits?|headshots?|diagrams?|illustrations?|pics?|videos?|visuals?|biography|bio|life)\s+(?:of\s+|for\s+|showing\s+|explaining\s+)?/i,
    ""
  ).replace(
    /^(?:explain\s+(?:how|what|why|when|where|which|who|the)?|tell me\s+(?:more\s+)?about|describe\s+(?:how|what|the)?|define|what\s+(?:is|are|was|were|does|did|causes|makes)\s+|how\s+(?:does|do|did|is|are|can|to)\s+|why\s+(?:does|do|is|are)\s+|who\s+(?:was|is|were|are|be|invented|discovered|created|founded|wrote|authored|painted|composed|built|designed|developed|formulated|proposed|won)\s+|where\s+(?:is|are)\s+)/i,
    ""
  ).replace(/^(?:an?\s+|the\s+)/i, "").replace(
    /\b(?:work|works|working|happen|happens|happening|form|forms|forming|occur|occurs|occurring|erupt|erupts|erupting|function|functions|look like|looks like|mean|means|in detail|clearly|briefly|simply|step by step|for kids|for beginners|for students|with diagrams?|with pictures?|with images?|to explain better|just search the web|abeg|please)\b/gi,
    " "
  ).replace(/\s+/g, " ").replace(/^[,\-–—:;\s]+|[?!.,\-–—:;\s]+$/g, "").trim();
  if (cleaned.length > 80) {
    cleaned = cleaned.slice(0, 80).replace(/\s+\S*$/, "").trim();
  }
  return cleaned;
}
function deriveDeterministicVisualQueries(userPrompt, assistantReply = "", subject = "", history) {
  const raw = (userPrompt || "").trim();
  if (!shouldFetchChatVisuals(raw, assistantReply, subject, history)) {
    return [];
  }
  if (raw && (TRIVIAL_CHAT_PATTERN.test(raw) || NON_VISUAL_TASK_PATTERN.test(raw))) {
    return [];
  }
  if (raw && PURE_CODE_ONLY_PATTERN.test(raw) && !EXPLICIT_VISUAL_REQUEST_PATTERN.test(raw)) {
    return [];
  }
  const compareMatch = raw.match(
    /(?:compare|differences?\s+between|contrast)\s+([a-z0-9\s'-]{2,45}?)\s+(?:and|vs\.?|versus|with|to)\s+([a-z0-9\s'-]{2,45})/i
  ) || raw.match(/([a-z0-9\s'-]{2,38}?)\s+(?:vs\.?|versus)\s+([a-z0-9\s'-]{2,38})/i);
  if (compareMatch) {
    const cleanSide = (s) => s.replace(/^(?:a|an|the)\s+/i, "").replace(/\b(with|pictures?|diagrams?|images?|photos?|in detail|clearly|please|explain)\b/gi, "").replace(/[?!.]+$/g, "").trim();
    const termA = cleanSide(compareMatch[1]);
    const termB = cleanSide(compareMatch[2]);
    if (termA.length >= 2 && termB.length >= 2) {
      const isBio = BIOLOGY_OR_ANATOMY_PATTERN.test(`${termA} ${termB} ${raw}`);
      const kind2 = isBio ? "anatomy" : "science";
      const enrichQuery = (term) => {
        const t = term.trim();
        if (!isBio) return `${t} diagram`;
        if (/\b(artery|arteries|vein|veins|capillary|capillaries)\b/i.test(t) && !/\b(leaf|plant|wing|insect)\b/i.test(t)) {
          return /\bhuman\b/i.test(t) ? `${t} blood vessel anatomy diagram` : `human ${t} blood vessel anatomy diagram`;
        }
        if (/\b(heart|lung|lungs|kidney|nephron|liver|stomach|brain|skin|bone|muscle|neuron)\b/i.test(t) && !/\bhuman\b/i.test(t)) {
          return `human ${t} anatomy diagram`;
        }
        return `${t} diagram`;
      };
      return [
        {
          searchQuery: enrichQuery(termA),
          kind: kind2,
          caption: `Visual diagram of ${termA}`,
          wantDiagram: true
        },
        {
          searchQuery: enrichQuery(termB),
          kind: kind2,
          caption: `Visual diagram of ${termB}`,
          wantDiagram: true
        }
      ];
    }
  }
  let cleaned = cleanVisualTopicPhrase(raw);
  const isVagueFollowup = !cleaned || cleaned.length < 2 || VAGUE_VISUAL_FOLLOWUP_PATTERN.test(cleaned);
  const personDetails = extractPersonDetailsFromReply(assistantReply, isVagueFollowup ? history : void 0);
  const personFromReply = personDetails?.name || "";
  const isWhoQuestion = WHO_PERSON_QUESTION_PATTERN.test(raw);
  const isRoleLookup = ROLE_PHRASE_PATTERN.test(cleaned) || ROLE_PHRASE_PATTERN.test(raw);
  const explicitPersonVisual = /\b(?:portrait|headshot|biography|bio)\s+(?:of|for)\b|\b(?:what\s+(?:does|did)|how\s+(?:does|did))\s+.{2,50}\s+look\s+like\b/i.test(
    raw
  );
  const hasPossessiveConcept = /['’]s\s+(?:law|laws|theorem|theory|principle|equation|formula|constant|effect|paradox|experiment|model|number|cycle|rule)\b/i.test(
    raw
  );
  if (isVagueFollowup) {
    if (personFromReply && (/\b(?:he|she|him|her|his|hers|this person|that person|the person)\b/i.test(cleaned) || /\b(?:he|she|him|her|his|hers|this person|that person)\b/i.test(raw) || WHO_PERSON_QUESTION_PATTERN.test(raw))) {
      return [
        {
          searchQuery: personFromReply,
          altSearchQuery: personDetails?.altName,
          roleHint: personDetails?.roleHint,
          kind: "person",
          caption: `Portrait of ${personFromReply}`,
          wantDiagram: false
        }
      ];
    }
    const fromReply = cleanVisualTopicPhrase(extractTopicFromReply(assistantReply));
    if (fromReply && fromReply.length >= 2) {
      cleaned = fromReply;
    }
  }
  if (isWhoQuestion || explicitPersonVisual || isRoleLookup && /\b(?:picture|photo|image|portrait|show|who)\b/i.test(raw)) {
    let resolvedPerson = "";
    if (isRoleLookup || /\b(?:invented|discovered|created|founded|wrote|authored|painted|composed|built|designed|developed|won)\b/i.test(raw)) {
      resolvedPerson = personFromReply;
    } else {
      const promptPersonCandidate = sanitizeExtractedPersonName(
        cleaned.split(/\s+(?:and\s+explain|and\s+his|and\s+her|and\s+the|known\s+for|who\s+|whose\s+|about\s+)/i)[0] || ""
      );
      if (personFromReply && promptPersonCandidate && promptPersonCandidate.toLowerCase().includes(personFromReply.split(/\s+/).slice(-1)[0].toLowerCase())) {
        resolvedPerson = promptPersonCandidate.split(/\s+/).length <= 4 ? promptPersonCandidate : personFromReply;
      } else {
        resolvedPerson = (promptPersonCandidate && !ROLE_PHRASE_PATTERN.test(promptPersonCandidate) ? promptPersonCandidate : "") || personFromReply;
      }
    }
    if (resolvedPerson && resolvedPerson.length >= 2) {
      return [
        {
          searchQuery: resolvedPerson,
          altSearchQuery: personDetails?.altName,
          roleHint: personDetails?.roleHint,
          kind: "person",
          caption: `Portrait of ${resolvedPerson}`,
          wantDiagram: false
        }
      ];
    }
  }
  if (!hasPossessiveConcept && personFromReply) {
    const personLastName = personFromReply.split(/\s+/).slice(-1)[0]?.toLowerCase() || "";
    const rawLower = raw.toLowerCase();
    const cleanedLower = cleaned.toLowerCase();
    const replyExplicitlyPerson = /What would you like to know about\s+/i.test(assistantReply);
    if (personLastName.length >= 3 && (replyExplicitlyPerson || cleanedLower === personFromReply.toLowerCase() || cleanedLower.startsWith(`${personFromReply.toLowerCase()} `) || rawLower.startsWith(`${personFromReply.toLowerCase()} `) || /\b(?:picture|photo|photograph|image|portrait|look like)\b/i.test(raw) && rawLower.includes(personLastName))) {
      return [
        {
          searchQuery: personFromReply,
          altSearchQuery: personDetails?.altName,
          roleHint: personDetails?.roleHint,
          kind: "person",
          caption: `Portrait of ${personFromReply}`,
          wantDiagram: false
        }
      ];
    }
  }
  if (!cleaned || cleaned.length < 2) return [];
  cleaned = cleaned.replace(/\bblack\s+holes\b/gi, "black hole");
  const combinedCtx = `${raw} ${cleaned} ${subject}`.toLowerCase();
  let kind = "general";
  if (BIOLOGY_OR_ANATOMY_PATTERN.test(combinedCtx)) {
    kind = "anatomy";
  } else if (/\b(eel|lion|cheetah|tiger|shark|whale|eagle|elephant|snake|frog|bird|fish|insect|spider|animal|animals|dog|cat|wolf|bear|octopus|jellyfish|mammal|reptile|amphibian|penguin|dolphin|giraffe|zebra|leopard|gorilla|chimpanzee)\b/.test(
    combinedCtx
  )) {
    kind = "animal";
  } else if (/\b(plant|tree|flower|leaf|forest|coral|mushroom|fungi|chloroplast|ecosystem|volcano|volcanoes|earthquake|tectonic|glacier|tsunami|hurricane|rainbow|river|mountain)\b/.test(
    combinedCtx
  )) {
    kind = "nature";
  } else if (ASTRONOMY_PATTERN.test(combinedCtx) || /\b(physics|chemistry|chemical|atom|atoms|molecule|molecules|electron|proton|neutron|newton|gravity|relativity|quantum|circuit|electricity|magnet|magnetism|wave|waves|optics|prism|thermodynamic|entropy|catalyst|periodic table|acid|base|bond|pythagorean|trigonometry|geometry|triangle|parabola|sine|cosine|vector|matrix|engine|turbine|generator|battery|semiconductor|transistor|laser|radar|rocket)\b/.test(
    combinedCtx
  )) {
    kind = "science";
  }
  if (kind === "anatomy" && /\b(heart|lung|lungs|brain|kidney|nephron|stomach|liver|digestive|eye|ear|skin|bone|muscle|neuron|skeleton|skull|spine)\b/i.test(
    combinedCtx
  )) {
    return [
      {
        searchQuery: cleaned,
        kind: "anatomy",
        caption: `Visual reference for ${cleaned}`,
        wantDiagram: false
      },
      {
        searchQuery: /diagram|anatomy/i.test(cleaned) ? cleaned : `${cleaned} diagram`,
        kind: "anatomy",
        caption: `Labelled diagram explaining ${cleaned}`,
        wantDiagram: true
      }
    ];
  }
  const prefersDiagram = kind === "anatomy" || /\b(law|laws|theorem|cycle|circuit|structure|layer|layers|wave|refraction|reflection|fission|fusion|bond|bonds|mitosis|meiosis|osmosis|diffusion|photosynthesis|tectonic|eruption|greenhouse|engine|turbine)\b/i.test(
    combinedCtx
  );
  if (prefersDiagram && kind !== "animal") {
    return [
      {
        searchQuery: /diagram|structure/i.test(cleaned) ? cleaned : `${cleaned} diagram`,
        kind: kind === "general" ? "science" : kind,
        caption: `Explanatory diagram of ${cleaned}`,
        wantDiagram: true
      }
    ];
  }
  const isExplicitVisual = EXPLICIT_VISUAL_REQUEST_PATTERN.test(raw);
  if (kind === "general" && !isExplicitVisual && /\b(meaning|define|definition|how to|why|advice|tips|essay|poem|story|joke|grammar|tense|translate|economics|inflation|democracy|philosophy|justice|freedom|religion|exam|jamb|waec|study|calculate|solve|equation|code|program|software)\b/i.test(
    combinedCtx
  )) {
    return [];
  }
  return [
    {
      searchQuery: cleaned,
      kind,
      caption: `Visual reference for ${cleaned}`,
      wantDiagram: false
    }
  ];
}
async function gatherScientificImageCandidates(searchQuery, kind, options) {
  const cleanQ = searchQuery.trim();
  if (!cleanQ) return [];
  const isPersonKind = kind === "person";
  const altQ = (options?.altSearchQuery || "").trim();
  const roleHint = (options?.roleHint || "").trim();
  const allowDiagrams = !isPersonKind && (kind === "anatomy" || kind === "science" || kind === "general" || kind === "nature");
  const isAstro = !isPersonKind && ASTRONOMY_PATTERN.test(cleanQ);
  const isMedicalOrBio = !isPersonKind && (kind === "anatomy" || BIOLOGY_OR_ANATOMY_PATTERN.test(cleanQ));
  const coreTerm = isPersonKind ? cleanQ : cleanQ.replace(/\b(anatomy|labelled|labeled|diagram|illustration|microscope|real|specimen)\b/gi, "").trim() || cleanQ;
  const ANATOMY_STOP_WORDS = /* @__PURE__ */ new Set([
    "human",
    "body",
    "organ",
    "system",
    "structure",
    "anatomy",
    "physiology",
    "diagram",
    "labelled",
    "labeled",
    "illustration",
    "picture",
    "photo",
    "image",
    "microscope",
    "microscopic",
    "real",
    "specimen",
    "compare",
    "versus",
    "internal",
    "external",
    "process",
    "cycle",
    "effect",
    "theory",
    "law",
    "laws"
  ]);
  const rawTokens = `${coreTerm} ${altQ}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const keyTokens = isPersonKind ? rawTokens : rawTokens.filter((w) => !ANATOMY_STOP_WORDS.has(w) && w.length >= 3);
  const activeTokens = keyTokens.length > 0 ? keyTokens : rawTokens;
  const commonsCleanQ = cleanQ.replace(/['’]/g, "");
  const roleHintTokens = roleHint.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const STEM_SYNONYMS = {
    heart: ["cardiac", "coronary", "ventricle", "atrium", "myocard", "aorta"],
    kidney: ["renal", "nephron", "glomerul"],
    nephron: ["kidney", "renal", "glomerul", "tubule", "bowman"],
    lung: ["pulmonary", "alveol", "bronch", "respirat", "trachea", "pleura"],
    lungs: ["pulmonary", "alveol", "bronch", "respirat", "trachea"],
    brain: ["cerebr", "cerebell", "encephal", "cortex", "medulla"],
    liver: ["hepat", "biliary"],
    stomach: ["gastric", "pylor", "fundus"],
    bone: ["oste", "femur", "skelet", "trabecul", "marrow", "perioste"],
    femur: ["femoral", "thigh", "bone"],
    muscle: ["myofibril", "sarcomere", "actin", "myosin", "striated", "biceps"],
    artery: ["arterial", "aorta", "tunica"],
    arteries: ["arterial", "artery", "aorta"],
    vein: ["venous", "vena"],
    veins: ["venous", "vein", "vena"],
    neuron: ["axon", "dendrite", "synapse", "myelin", "soma"],
    skin: ["epidermis", "dermis", "integument", "melanocyte"],
    earth: ["crust", "mantle", "core", "geolog", "lithosphere"],
    volcano: ["magma", "lava", "caldera", "eruption"],
    volcanoes: ["volcano", "magma", "lava", "eruption"],
    newton: ["inertia", "acceleration", "momentum", "action", "reaction", "force"]
  };
  const expandedStems = new Set(activeTokens);
  if (!isPersonKind) {
    for (const tok of activeTokens) {
      if (tok.endsWith("s") && tok.length > 4) expandedStems.add(tok.slice(0, -1));
      const syns = STEM_SYNONYMS[tok];
      if (syns) syns.forEach((s) => expandedStems.add(s));
    }
  }
  const openStaxQuery = isMedicalOrBio ? options?.preferDiagram ? `${coreTerm} (OpenStax OR Blausen)` : `${coreTerm} OpenStax` : "";
  const wikiExactBase = isMedicalOrBio ? coreTerm.replace(/\b(human|blood vessel|vascular)\b/gi, "").replace(/\s+/g, " ").trim() || coreTerm : coreTerm;
  const personTitleExtras = [];
  if (isPersonKind) {
    if (altQ) {
      personTitleExtras.push(altQ, toSmartTitleCase(altQ));
    }
    if (coreTerm.split(/\s+/).length === 1) {
      if (/\b(singer|musician|afrobeats|rapper|songwriter)\b/i.test(roleHint)) {
        personTitleExtras.push(`${toSmartTitleCase(coreTerm)} (musician)`, `${toSmartTitleCase(coreTerm)} (singer)`, `${toSmartTitleCase(coreTerm)} (rapper)`);
      } else if (/\b(actor|actress)\b/i.test(roleHint)) {
        personTitleExtras.push(`${toSmartTitleCase(coreTerm)} (actor)`);
      } else if (/\b(footballer|athlete|player)\b/i.test(roleHint)) {
        personTitleExtras.push(`${toSmartTitleCase(coreTerm)} (footballer)`);
      }
    }
  }
  const wikiTitleVariants = Array.from(/* @__PURE__ */ new Set([wikiExactBase, toSmartTitleCase(wikiExactBase), ...personTitleExtras])).join("|");
  const wikiSearchTerm = isPersonKind ? [coreTerm, altQ, roleHintTokens.slice(0, 2).join(" ")].filter(Boolean).join(" ") : coreTerm;
  const commonsPersonQuery = altQ ? `"${altQ}" OR (${commonsCleanQ} ${roleHintTokens[0] || "portrait"})` : `${commonsCleanQ} ${roleHintTokens[0] || "portrait"}`;
  const [
    wikiExactData,
    wikiSearchData,
    commonsData,
    commonsOpenStaxData,
    openiData,
    wellcomeData,
    openverseData,
    inatData,
    nasaData
  ] = await Promise.all([
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        wikiTitleVariants
      )}&redirects=1&prop=pageimages|info|extracts|description|pageprops&exintro=1&explaintext=1&exchars=260&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`,
      2100
    ),
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        wikiSearchTerm
      )}&gsrlimit=6&prop=pageimages|info|extracts|description|pageprops&exintro=1&explaintext=1&exchars=260&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`,
      2100
    ),
    fetchJsonSafe(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        isPersonKind ? commonsPersonQuery : commonsCleanQ
      )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`,
      1900
    ),
    openStaxQuery ? fetchJsonSafe(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        openStaxQuery
      )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`,
      1800
    ) : Promise.resolve(null),
    isMedicalOrBio ? fetchJsonSafe(
      `https://openi.nlm.nih.gov/api/search?query=${encodeURIComponent(coreTerm)}&m=1&n=6`,
      1700
    ) : Promise.resolve(null),
    isMedicalOrBio ? fetchJsonSafe(
      `https://api.wellcomecollection.org/catalogue/v2/works?query=${encodeURIComponent(
        coreTerm
      )}&workType=q&pageSize=5`,
      1700
    ) : Promise.resolve(null),
    isPersonKind ? Promise.resolve(null) : fetchJsonSafe(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(coreTerm)}&page_size=6`,
      1500
    ),
    kind === "animal" || kind === "nature" ? fetchJsonSafe(
      `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanQ)}&per_page=4&is_active=true`,
      1500
    ) : Promise.resolve(null),
    isAstro ? fetchJsonSafe(
      `https://images-api.nasa.gov/search?q=${encodeURIComponent(cleanQ)}&media_type=image`,
      1500
    ) : Promise.resolve(null)
  ]);
  const exactPagesRaw = wikiExactData?.query?.pages ? Object.values(wikiExactData.query.pages) : [];
  const wikiSearchPagesSorted = wikiSearchData?.query?.pages ? Object.values(wikiSearchData.query.pages) : [];
  wikiSearchPagesSorted.sort((a, b) => Number(a?.index ?? 99) - Number(b?.index ?? 99));
  const queryMatchesTitle = (title) => {
    const tLow = title.toLowerCase();
    return activeTokens.some((tok) => tLow.includes(tok));
  };
  const detectedPersonMode = isPersonKind || exactPagesRaw.some((pg) => pg?.missing === void 0 && isWikipediaPersonPage(pg)) || kind === "general" && wikiSearchPagesSorted.slice(0, 1).some((pg) => isWikipediaPersonPage(pg) && queryMatchesTitle(String(pg?.title || "")));
  const fallbackWikiQid = (() => {
    if (!detectedPersonMode) return "";
    const validExactWithThumb = exactPagesRaw.find((pg) => pg?.missing === void 0 && pg?.thumbnail?.source && isWikipediaPersonPage(pg));
    if (validExactWithThumb) return "";
    const validSearchWithThumb = wikiSearchPagesSorted.slice(0, 2).find((pg) => pg?.thumbnail?.source && isWikipediaPersonPage(pg) && queryMatchesTitle(String(pg?.title || "")));
    if (validSearchWithThumb) return "";
    const candidatePg = exactPagesRaw.find((pg) => pg?.missing === void 0 && isWikipediaPersonPage(pg) && pg?.pageprops?.wikibase_item) || wikiSearchPagesSorted.find((pg) => isWikipediaPersonPage(pg) && pg?.pageprops?.wikibase_item);
    return String(candidatePg?.pageprops?.wikibase_item || "");
  })();
  let wikidataPortraitCand = null;
  if (fallbackWikiQid) {
    const wd = await fetchJsonSafe(
      `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${encodeURIComponent(fallbackWikiQid)}&property=P18&format=json&origin=*`,
      1500
    );
    const p18File = wd?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (typeof p18File === "string" && p18File.trim()) {
      const ci = await fetchJsonSafe(
        `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
          `File:${p18File.trim()}`
        )}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=900&format=json&origin=*`,
        1500
      );
      const ciPage = Object.values(ci?.query?.pages || {})[0];
      const ciInfo = Array.isArray(ciPage?.imageinfo) ? ciPage.imageinfo[0] : null;
      const wdUrl = ciInfo?.thumburl || ciInfo?.url;
      if (wdUrl) {
        wikidataPortraitCand = {
          url: String(wdUrl),
          fileName: p18File.trim(),
          title: toSmartTitleCase(coreTerm),
          description: `Verified portrait of ${toSmartTitleCase(coreTerm)}`,
          sourceName: "Wikipedia \xB7 Wikidata",
          sourceUrl: `https://www.wikidata.org/wiki/${fallbackWikiQid}`,
          mime: String(ciInfo?.mime || ""),
          score: 1410
        };
      }
    }
  }
  const candidates = [];
  const candidateByUrl = /* @__PURE__ */ new Map();
  const seenFileStems = /* @__PURE__ */ new Set();
  const queryHasAndOrWith = /\b(and|with)\b/i.test(cleanQ);
  const pushCand = (cand) => {
    const cleanUrl = normalizeMediaCdnUrl(cand.url);
    if (!cleanUrl || !/^https:\/\//i.test(cleanUrl)) return;
    if (BAD_CHAT_IMAGE_PATTERN.test(`${cand.title} ${cand.fileName} ${cand.description} ${cleanUrl}`)) return;
    const rawFileKey = cand.fileName.replace(/^File:/i, "").replace(/\.(svg|png|jpe?g|webp|gif)+$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    const mediaType = cand.mediaType || classifyScientificMediaType({
      mime: cand.mime,
      title: cand.title,
      fileName: cand.fileName,
      description: cand.description,
      sourceName: cand.sourceName,
      url: cleanUrl
    });
    const titleAndFile = `${cand.title} ${cand.fileName}`.toLowerCase();
    const fullMeta = `${titleAndFile} ${cand.description}`.toLowerCase();
    let titleMatches = 0;
    let bodyMatches = 0;
    for (const stem of expandedStems) {
      if (titleAndFile.includes(stem)) titleMatches++;
      else if (fullMeta.includes(stem)) bodyMatches++;
    }
    const totalMatches = titleMatches + bodyMatches;
    let adjustedScore = cand.score;
    if (titleMatches > 0) adjustedScore += 150 + titleMatches * 45;
    else if (bodyMatches > 0) adjustedScore += 40;
    else if (activeTokens.length > 0 && !cand.sourceName.startsWith("Wikipedia")) adjustedScore -= 550;
    if (detectedPersonMode) {
      const isAuthoritativeWiki = cand.sourceName.startsWith("Wikipedia");
      const isSvg = (cand.mime || "").toLowerCase() === "image/svg+xml" || /\.svg(?:\/|\?|$)/i.test(cleanUrl);
      if (isSvg) adjustedScore -= 900;
      if (roleHintTokens.length > 0) {
        const metaLower = `${cand.title} ${cand.wikiDescription || ""} ${cand.description}`.toLowerCase();
        const roleHits = roleHintTokens.filter((rt) => metaLower.includes(rt)).length;
        if (roleHits > 0) {
          adjustedScore += roleHits * 180;
        } else if (isAuthoritativeWiki) {
          adjustedScore -= 420;
        }
      }
      if (isAuthoritativeWiki && coreTerm.split(/\s+/).length === 1 && !cand.title.toLowerCase().includes(`(${coreTerm.toLowerCase()})`)) {
        const cleanTitleWords = cand.title.replace(/\([^)]*\)/g, "").trim().split(/\s+/);
        const matchesAlt = altQ && cand.title.toLowerCase().includes(altQ.toLowerCase());
        if (cleanTitleWords.length > 1 && !matchesAlt && altQ) {
          adjustedScore -= 650;
        }
      }
      if (!isAuthoritativeWiki) {
        if (titleMatches === 0) {
          adjustedScore -= 850;
        }
        if (NON_PORTRAIT_COMMONS_PATTERN.test(`${cand.title} ${cand.fileName} ${cand.description}`)) {
          adjustedScore -= 700;
        }
        if (!queryHasAndOrWith && /\b(with|and)\b/i.test(`${cand.title} ${cand.fileName}`)) {
          adjustedScore -= 420;
        }
        if (/\b(portrait|headshot|\(cropped\)|official)\b/i.test(`${cand.title} ${cand.fileName}`)) {
          adjustedScore += 120;
        }
        if (/flickr|openverse/i.test(cand.sourceName)) {
          adjustedScore -= 350;
        }
      }
    }
    if (isMedicalOrBio && !/\b(dog|canine|cat|feline|rat|mouse|frog|pig|horse|cow)\b/i.test(cleanQ) && /\b(dog'?s?|canine|feline|equine|bovine|porcine|veterinary|murine)\b/i.test(fullMeta)) {
      adjustedScore -= 240;
    }
    if (isMedicalOrBio && !/\b(leaf|leaves|plant|insect|fly|wing|diptera|moth|beetle|botan|xylem|phloem)\b/i.test(cleanQ) && /\b(wing\s+veins?|canacidae|diptera|venation|entomolog|leaf\s+vein|petiole|dicot|monocot|hymenoptera|coleoptera|lepidoptera)\b/i.test(
      fullMeta
    )) {
      adjustedScore -= 700;
    }
    if (options?.preferDiagram && (mediaType === "Anatomical Diagram" || mediaType === "Medical Illustration" || mediaType === "Scientific Diagram")) {
      adjustedScore += 110;
    }
    if ((options?.preferPhoto || detectedPersonMode) && (mediaType === "Real Photograph" || mediaType === "Microscopic Image")) {
      adjustedScore += 110;
    }
    const existing = candidateByUrl.get(cleanUrl);
    if (existing) {
      if (adjustedScore > existing.score) {
        Object.assign(existing, {
          ...cand,
          url: cleanUrl,
          mediaType,
          score: adjustedScore,
          _matchedTokens: Math.max(existing._matchedTokens, totalMatches)
        });
      }
      return;
    }
    if (rawFileKey.length > 8 && seenFileStems.has(rawFileKey)) return;
    const entry = { ...cand, url: cleanUrl, mediaType, score: adjustedScore, _matchedTokens: totalMatches };
    candidateByUrl.set(cleanUrl, entry);
    if (rawFileKey.length > 8) seenFileStems.add(rawFileKey);
    candidates.push(entry);
  };
  for (const pg of exactPagesRaw) {
    if (pg?.missing !== void 0) continue;
    const thumb = pg?.thumbnail?.source;
    if (!thumb) continue;
    const w = Number(pg?.thumbnail?.width || 0);
    const h = Number(pg?.thumbnail?.height || 0);
    if (w && w < 180 || h && h < 140) continue;
    const title = String(pg?.title || "");
    const fileName = extractFilenameFromUrl(String(thumb));
    const wikiDesc = String(pg?.description || "").trim();
    const extract = String(pg?.extract || "").slice(0, 200);
    const isPersonPg = isWikipediaPersonPage(pg);
    const baseScore = detectedPersonMode && !isPersonPg && NON_PERSON_TITLE_PATTERN.test(`${title} ${wikiDesc}`) ? 450 : isPersonPg || detectedPersonMode ? 1450 : 950;
    pushCand({
      url: String(thumb),
      fileName,
      title,
      description: extract || wikiDesc || title,
      ...wikiDesc ? { wikiDescription: wikiDesc } : {},
      sourceName: "Wikipedia",
      sourceUrl: pg?.fullurl ? String(pg.fullurl) : void 0,
      ...isPersonPg || detectedPersonMode ? { mediaType: "Real Photograph" } : {},
      score: baseScore
    });
  }
  for (let idx = 0; idx < wikiSearchPagesSorted.length; idx++) {
    const pg = wikiSearchPagesSorted[idx];
    const thumb = pg?.thumbnail?.source;
    if (!thumb) continue;
    const w = Number(pg?.thumbnail?.width || 0);
    const h = Number(pg?.thumbnail?.height || 0);
    if (w && w < 180 || h && h < 140) continue;
    const title = String(pg?.title || "");
    const fileName = extractFilenameFromUrl(String(thumb));
    const wikiDesc = String(pg?.description || "").trim();
    const extract = String(pg?.extract || "").slice(0, 200);
    const isPersonPg = isWikipediaPersonPage(pg);
    let baseScore = 820 - idx * 25;
    if (detectedPersonMode) {
      if (isPersonPg && queryMatchesTitle(title)) {
        baseScore = 1350 - idx * 35;
      } else if (!isPersonPg || NON_PERSON_TITLE_PATTERN.test(`${title} ${wikiDesc}`)) {
        baseScore = 380 - idx * 25;
      }
    }
    pushCand({
      url: String(thumb),
      fileName,
      title,
      description: extract || wikiDesc || title,
      ...wikiDesc ? { wikiDescription: wikiDesc } : {},
      sourceName: "Wikipedia",
      sourceUrl: pg?.fullurl ? String(pg.fullurl) : void 0,
      ...isPersonPg ? { mediaType: "Real Photograph" } : {},
      score: baseScore
    });
  }
  if (wikidataPortraitCand) {
    pushCand({
      ...wikidataPortraitCand,
      mediaType: "Real Photograph"
    });
  }
  if (Array.isArray(inatData?.results)) {
    for (const t of inatData.results) {
      const photo = t?.default_photo?.medium_url || t?.default_photo?.url;
      if (!photo) continue;
      const common = t?.preferred_common_name || t?.name || cleanQ;
      const sci = t?.name || "";
      pushCand({
        url: String(photo),
        fileName: `${common} ${sci}`.trim(),
        title: `${common}${sci && sci !== common ? ` (${sci})` : ""}`,
        description: `Authentic biological taxon photograph (${t?.iconic_taxon_name || "Nature"})`,
        sourceName: "iNaturalist",
        sourceUrl: t?.wikipedia_url || (t?.id ? `https://www.inaturalist.org/taxa/${t.id}` : void 0),
        mediaType: "Real Photograph",
        score: kind === "animal" ? 940 : 815
      });
    }
  }
  if (Array.isArray(nasaData?.collection?.items)) {
    for (const item of nasaData.collection.items.slice(0, 5)) {
      const link = Array.isArray(item?.links) ? item.links.find((l) => l?.href && (l?.render === "image" || /\.(jpg|jpeg|png)$/i.test(l.href))) : null;
      const meta = Array.isArray(item?.data) ? item.data[0] : null;
      if (!link?.href || !meta?.title) continue;
      const nasaId = meta?.nasa_id || "";
      pushCand({
        url: String(link.href),
        fileName: String(meta.title),
        title: String(meta.title),
        description: String(meta.description || meta.title).slice(0, 220),
        sourceName: "NASA",
        sourceUrl: nasaId ? `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}` : "https://images.nasa.gov",
        score: 915
      });
    }
  }
  const consumeCommonsResult = (dataObj, bonusScore) => {
    const commonsFiles = dataObj?.query?.pages ? Object.values(dataObj.query.pages) : [];
    commonsFiles.sort((a, b) => Number(a?.index ?? 99) - Number(b?.index ?? 99));
    for (const file of commonsFiles) {
      const info = Array.isArray(file?.imageinfo) ? file.imageinfo[0] : null;
      if (!info) continue;
      const mime = String(info?.mime || "").toLowerCase();
      const isRaster = mime === "image/jpeg" || mime === "image/png" || mime === "image/webp";
      const isDiagramSvg = allowDiagrams && mime === "image/svg+xml" && Boolean(info?.thumburl);
      if (!isRaster && !isDiagramSvg) continue;
      const url = info?.thumburl || info?.url;
      if (!url) continue;
      const w = Number(info?.thumbwidth || info?.width || 0);
      const h = Number(info?.thumbheight || info?.height || 0);
      if (w && w < 220 || h && h < 160) continue;
      const title = String(file?.title || "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
      const desc = String(info?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
      const artist = String(info?.extmetadata?.Artist?.value || info?.extmetadata?.Credit?.value || "").replace(/<[^>]+>/g, " ").trim();
      if (kind === "animal" && /\b(map|range|distribution|cladogram|phylogeny|apparatus|electrometer|generator|circuit)\b/i.test(
        `${title} ${desc}`
      )) {
        continue;
      }
      const combinedMeta = `${title} ${desc} ${artist}`.toLowerCase();
      let sourceLabel = "Wikimedia Commons";
      if (/\bopenstax\b/i.test(combinedMeta)) sourceLabel = "OpenStax \xB7 Wikimedia Commons";
      else if (/\bblausen\b/i.test(combinedMeta)) sourceLabel = "Blausen Medical \xB7 Wikimedia Commons";
      else if (/\bnational cancer institute\b|\bnci\b/i.test(combinedMeta)) sourceLabel = "NCI Visuals \xB7 Wikimedia Commons";
      else if (/\bcenters for disease control\b|\bcdc\b/i.test(combinedMeta)) sourceLabel = "CDC PHIL \xB7 Wikimedia Commons";
      pushCand({
        url: String(url),
        fileName: title,
        title,
        description: desc || title,
        sourceName: sourceLabel,
        sourceUrl: info?.descriptionurl ? String(info.descriptionurl) : void 0,
        mime,
        ...detectedPersonMode ? { mediaType: "Real Photograph" } : {},
        score: (isDiagramSvg && (kind === "anatomy" || kind === "nature" || kind === "science") ? 875 : 840) + bonusScore
      });
    }
  };
  consumeCommonsResult(commonsOpenStaxData, 35);
  consumeCommonsResult(commonsData, 0);
  if (Array.isArray(openiData?.list)) {
    for (const item of openiData.list) {
      const relImg = item?.imgLarge || item?.imgThumb;
      if (!relImg) continue;
      const fullImgUrl = String(relImg).startsWith("http") ? String(relImg) : `https://openi.nlm.nih.gov${String(relImg).startsWith("/") ? "" : "/"}${relImg}`;
      const cap = String(item?.image?.caption || item?.imgType || item?.title || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240);
      const title = String(item?.title || coreTerm).replace(/<[^>]+>/g, " ").trim();
      const pmcUrl = item?.pmc_url ? String(item.pmc_url).replace(/^http:\/\//i, "https://") : item?.pmcid ? `https://pmc.ncbi.nlm.nih.gov/articles/PMC${item.pmcid}/` : "https://openi.nlm.nih.gov";
      pushCand({
        url: fullImgUrl,
        fileName: `${title} ${cap.slice(0, 60)}`,
        title,
        description: cap || title,
        sourceName: "NIH Open-i (NLM / PMC)",
        sourceUrl: pmcUrl,
        score: 775
      });
    }
  }
  if (Array.isArray(wellcomeData?.results)) {
    for (const work of wellcomeData.results) {
      const rawThumb = work?.thumbnail?.url;
      if (!rawThumb) continue;
      const cleanThumb = String(rawThumb).replace(/\/full\/\d+,\//i, "/full/800,/");
      const title = String(work?.title || coreTerm).trim();
      const desc = String(work?.description || title).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
      pushCand({
        url: cleanThumb,
        fileName: title,
        title,
        description: desc,
        sourceName: "Wellcome Collection",
        sourceUrl: work?.id ? `https://wellcomecollection.org/works/${work.id}` : "https://wellcomecollection.org",
        score: 760
      });
    }
  }
  if (Array.isArray(openverseData?.results)) {
    for (const item of openverseData.results) {
      const url = item?.url || item?.thumbnail;
      if (!url) continue;
      const w = Number(item?.width || 0);
      const h = Number(item?.height || 0);
      if (w && w < 240 || h && h < 180) continue;
      const title = String(item?.title || "").trim();
      const sourceLabel = item?.source ? `Openverse \xB7 ${item.source}` : "Openverse";
      const isFlickr = String(item?.source || "").toLowerCase() === "flickr";
      pushCand({
        url: String(url),
        fileName: title || extractFilenameFromUrl(String(url)),
        title: title || cleanQ,
        description: title || cleanQ,
        sourceName: sourceLabel,
        sourceUrl: item?.foreign_landing_url ? String(item.foreign_landing_url) : void 0,
        score: isMedicalOrBio && isFlickr ? 690 : 765
      });
    }
  }
  const relevantOnly = candidates.filter((c) => c._matchedTokens > 0 || c.sourceName.startsWith("Wikipedia"));
  const pool = relevantOnly.length >= 2 ? relevantOnly : candidates;
  return pool.sort((a, b) => b.score - a.score).slice(0, 14).map(({ _matchedTokens: _m, ...rest }) => rest);
}
async function fetchVerifiedExplanationMedia(_ai, userPrompt, assistantReply, subject, history) {
  const cleanUser = (userPrompt || "").trim();
  const cleanReply = (assistantReply || "").trim();
  if (cleanUser && (TRIVIAL_CHAT_PATTERN.test(cleanUser) || NON_VISUAL_TASK_PATTERN.test(cleanUser)) && cleanReply.length < 240) {
    return { images: [], videos: [] };
  }
  if (!cleanUser && cleanReply.length < 25) return { images: [], videos: [] };
  try {
    const rawQueries = deriveDeterministicVisualQueries(cleanUser, cleanReply, subject || "", history);
    if (rawQueries.length === 0) return { images: [], videos: [] };
    const resolvedKeyPart = rawQueries.map((q) => `${q.kind}:${q.searchQuery}`).join("|").toLowerCase();
    const cacheKey = `${(cleanUser || extractTopicFromReply(cleanReply)).toLowerCase().slice(0, 140)}|${resolvedKeyPart.slice(0, 120)}|${(subject || "").toLowerCase()}`;
    if (cleanUser || cleanReply) {
      const cached = getCachedVisualBundle(cacheKey);
      if (cached) return cached;
    }
    const slotCandsList = await Promise.all(
      rawQueries.slice(0, 2).map(async (qSpec) => {
        const searchQuery = String(qSpec?.searchQuery || "").trim();
        if (!searchQuery || searchQuery.length < 2) return { qSpec, searchQuery, cands: [] };
        const kind = ["person", "animal", "anatomy", "science", "nature", "general"].includes(qSpec?.kind) ? qSpec.kind : "general";
        const cands = await gatherScientificImageCandidates(searchQuery, kind, {
          preferDiagram: qSpec.wantDiagram === true,
          preferPhoto: qSpec.wantDiagram === false,
          altSearchQuery: qSpec.altSearchQuery,
          roleHint: qSpec.roleHint
        });
        return { qSpec, searchQuery, cands };
      })
    );
    const videos = [];
    const seenPrimaryUrls = /* @__PURE__ */ new Set();
    const resolvedPerSlot = await Promise.all(
      slotCandsList.map(async (slot) => {
        const { qSpec, searchQuery, cands } = slot;
        if (cands.length === 0) return null;
        const trusted = cands.filter((c) => isTrustedFastCdn(c.url));
        const pool = trusted.length > 0 ? trusted : cands;
        const ordered = [
          ...pool.filter((c) => !seenPrimaryUrls.has(c.url)),
          ...pool.filter((c) => seenPrimaryUrls.has(c.url))
        ];
        const topSlice = ordered.slice(0, qSpec.kind === "person" ? 3 : 4);
        const liveFlags = await Promise.all(topSlice.map((cand) => verifyLiveImageUrl(cand.url, 1100)));
        const verifiedCandidates = topSlice.filter((_, i) => liveFlags[i]);
        if (verifiedCandidates.length === 0) return null;
        const primary = verifiedCandidates.find((c) => !seenPrimaryUrls.has(c.url)) || verifiedCandidates[0];
        seenPrimaryUrls.add(primary.url);
        const fallbackUrls = verifiedCandidates.filter((c) => c.url !== primary.url && (qSpec.kind !== "person" || c.score >= Math.max(1050, primary.score - 250))).map((c) => c.url);
        const rawDesc = String(primary.description || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
        const isPersonResult = qSpec.kind === "person";
        const isNoisyMeta = !rawDesc || rawDesc.length <= 18 || rawDesc.length > 130 || /https?:\/\/|Illustration from|Connexions Web site|Attribution|sculpt|jardin/i.test(rawDesc);
        const finalCaption = isPersonResult && primary.title ? primary.wikiDescription ? `${primary.title} \u2014 ${primary.wikiDescription}` : `Portrait of ${primary.title}` : String(isNoisyMeta ? qSpec?.caption || searchQuery : rawDesc).trim();
        return {
          url: primary.url,
          caption: finalCaption,
          sourceName: primary.sourceName,
          sourceUrl: primary.sourceUrl,
          mediaType: primary.mediaType,
          ...fallbackUrls.length > 0 ? { fallbackUrls } : {}
        };
      })
    );
    const images = [];
    const seenOut = /* @__PURE__ */ new Set();
    for (const item of resolvedPerSlot) {
      if (item && !seenOut.has(item.url)) {
        seenOut.add(item.url);
        images.push(item);
      }
    }
    const bundle = { images, videos };
    if (images.length > 0 || videos.length > 0) {
      setCachedVisualBundle(cacheKey, bundle);
    }
    return bundle;
  } catch {
    return { images: [], videos: [] };
  }
}
function applyCorsHeaders2(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  } else if (!origin) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") {
      res.sendStatus(200);
    } else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
async function generateWithModelFallback2(ai, contents, systemInstruction, timeoutMs = 12e3) {
  const baseModels = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  const activeModels = baseModels.filter((m) => !isChatModelCooled(m));
  const candidateModels = activeModels.length > 0 ? activeModels : [baseModels[0]];
  const backoffDelays = [0, 250];
  let lastError = null;
  for (let round = 0; round < backoffDelays.length; round++) {
    if (backoffDelays[round] > 0) {
      await new Promise((r) => setTimeout(r, backoffDelays[round]));
    }
    for (const model of candidateModels) {
      const modelTimeout = model === "gemini-4-hydrogen" ? Math.min(Math.max(timeoutMs, 1e4), 13500) : Math.min(timeoutMs, 9500);
      try {
        const config = {};
        if (model === "gemini-4-hydrogen") {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel2.LOW };
        } else {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel2.MINIMAL };
        }
        if (systemInstruction) {
          config.systemInstruction = systemInstruction;
        }
        const generatePromise = ai.models.generateContent({
          model,
          contents,
          config
        });
        generatePromise.catch(() => {
        });
        const timeoutPromise = new Promise(
          (_, reject) => setTimeout(
            () => reject(
              new Error(
                `Timeout: Model ${model} took longer than ${Math.round(modelTimeout / 1e3)} seconds`
              )
            ),
            modelTimeout
          )
        );
        const response = await Promise.race([generatePromise, timeoutPromise]);
        CHAT_MODEL_COOLDOWN_UNTIL.delete(model);
        return response;
      } catch (err) {
        lastError = err;
        recordChatModelError(model, err);
        const msg = err?.message || String(err);
        console.warn(`[SmartSolve AI] Model ${model} attempt failed (${msg.slice(0, 90)})`);
      }
    }
    if (lastError && !isTransient503Error(lastError)) {
      break;
    }
  }
  throw lastError || new Error("All AI models are temporarily busy or quota-limited.");
}
async function handler2(req, res) {
  try {
    if (applyCorsHeaders2(req, res)) {
      return;
    }
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: "Method Not Allowed" }));
    }
    let body = req.body || {};
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    const {
      message,
      history,
      imageData,
      mimeType,
      audioData,
      audioMimeType,
      attachments,
      subject
    } = body;
    const problemContext = body.problemContext || body.context;
    const preferredLanguage = body.preferredLanguage || body.language || "English";
    const shouldStream = Boolean(body.stream) || Boolean(req.headers?.accept?.includes("text/event-stream"));
    if (!message && !body.reply && !imageData && !audioData && (!attachments || attachments.length === 0)) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: "Please provide a message, question, image, or audio recording." }));
    }
    if (body.action === "fetch_images") {
      const media = await Promise.race([
        fetchVerifiedExplanationMedia(
          null,
          String(message || ""),
          String(body.reply || ""),
          subject,
          Array.isArray(history) ? history : void 0
        ),
        new Promise(
          (resolve) => setTimeout(() => resolve({ images: [], videos: [] }), 6500)
        )
      ]);
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      return res.end(
        JSON.stringify({
          success: true,
          images: Array.isArray(media?.images) ? media.images : [],
          videos: []
        })
      );
    }
    const isValidKey = (v) => {
      const s = typeof v === "string" ? v.trim() : "";
      return !s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16 ? "" : s;
    };
    const headerKey = req.headers?.["x-gemini-key"] || req.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
    const serverKey = [
      process.env.GEMINI_API_KEY,
      process.env.GOOGLE_GENAI_API_KEY,
      process.env.GOOGLE_API_KEY,
      process.env.GEMINI_KEY,
      process.env.GENAI_API_KEY,
      process.env.VITE_GEMINI_API_KEY,
      process.env.VITE_GOOGLE_API_KEY,
      process.env.API_KEY
    ].map(isValidKey).find(Boolean) || "";
    const apiKey = serverKey || isValidKey(headerKey) || isValidKey(body.apiKey) || "";
    if (!apiKey) {
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json");
      return res.end(
        JSON.stringify({
          error: "Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy."
        })
      );
    }
    const isCustomNonEnglish = preferredLanguage && !preferredLanguage.toLowerCase().startsWith("english");
    const now = /* @__PURE__ */ new Date();
    const resolvedTimeZone = typeof body.clientTimeZone === "string" && body.clientTimeZone.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const resolvedClientTime = typeof body.clientTime === "string" && body.clientTime.trim() || now.toLocaleString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
      timeZone: resolvedTimeZone
    });
    const resolvedIsoTime = typeof body.clientIsoTime === "string" && body.clientIsoTime.trim() || now.toISOString();
    const detectedIntent = detectChatIntent(
      typeof message === "string" ? message : "",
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
      intent: detectedIntent
    });
    const chatContents = [];
    if (Array.isArray(history) && history.length > 0) {
      for (const h of history.slice(-20)) {
        if (!h.content && (!h.attachments || h.attachments.length === 0)) continue;
        const parts = [];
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
            role: h.role === "user" ? "user" : "model",
            parts
          });
        }
      }
    }
    const currentParts = [];
    const addedHashes = /* @__PURE__ */ new Set();
    const appendInlinePart = (dataStr, rawMime) => {
      if (!dataStr) return;
      const cleanData = dataStr.includes(";base64,") ? dataStr.split(";base64,")[1] : dataStr;
      if (!cleanData || addedHashes.has(cleanData)) return;
      addedHashes.add(cleanData);
      let mime = (rawMime || "image/jpeg").trim();
      if (mime.includes(";")) mime = mime.split(";")[0].trim();
      currentParts.push({
        inlineData: {
          mimeType: mime,
          data: cleanData
        }
      });
    };
    if (Array.isArray(attachments)) {
      for (const att of attachments) {
        if (att.data) appendInlinePart(att.data, att.mimeType);
      }
    }
    if (imageData) appendInlinePart(imageData, mimeType || "image/jpeg");
    if (audioData) appendInlinePart(audioData, audioMimeType || "audio/webm");
    let textPrompt = message || "";
    const attachedImagesCount = (Array.isArray(attachments) ? attachments.filter((a) => a?.data && (!a?.mimeType || String(a.mimeType).startsWith("image/"))).length : 0) + (imageData ? 1 : 0);
    const hasAttachedAudio = Boolean(audioData) || Array.isArray(attachments) && attachments.some((a) => a?.data && String(a?.mimeType || "").startsWith("audio/"));
    if (!textPrompt && hasAttachedAudio && attachedImagesCount === 0) {
      textPrompt = `Listen to this voice note, briefly note what was asked, and write out a clear, well-spaced, step-by-step explanation${isCustomNonEnglish ? ` in ${preferredLanguage}` : ""}.`;
    } else if (!textPrompt && attachedImagesCount > 1) {
      textPrompt = `Inspect all ${attachedImagesCount} attached images carefully in order and provide a clear, well-spaced, step-by-step explanation or solution for every question shown${isCustomNonEnglish ? ` in ${preferredLanguage}` : ""}.`;
    } else if (!textPrompt && (attachedImagesCount === 1 || hasAttachedAudio)) {
      textPrompt = `Inspect the attached ${hasAttachedAudio ? "voice note and image" : "image"} carefully and provide a clear, well-spaced, step-by-step explanation${isCustomNonEnglish ? ` in ${preferredLanguage}` : ""}.`;
    }
    if (isCustomNonEnglish && textPrompt) {
      textPrompt += `

[Respond in ${preferredLanguage}]`;
    }
    if (textPrompt) {
      currentParts.push({ text: textPrompt });
    }
    chatContents.push({ role: "user", parts: currentParts });
    const ai = new GoogleGenAI2({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
    if (shouldStream) {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      if (typeof res.flushHeaders === "function") {
        res.flushHeaders();
      }
      res.write(": connected\n\n");
      let clientClosed = false;
      if (typeof res.on === "function") {
        res.on("close", () => {
          if (!res.writableEnded) {
            clientClosed = true;
          }
        });
      }
      const hasMediaAttachments = attachedImagesCount > 0 || hasAttachedAudio;
      const baseModels = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
      const activeModels = baseModels.filter((m) => !isChatModelCooled(m));
      const candidateModels = activeModels.length > 0 ? activeModels : [baseModels[0]];
      const retryDelays = [0];
      let streamSuccess = false;
      let lastStreamErr = null;
      try {
        outerLoop: for (let round = 0; round < retryDelays.length; round++) {
          if (clientClosed) break;
          if (retryDelays[round] > 0) {
            await new Promise((r) => setTimeout(r, retryDelays[round]));
          }
          for (const model of candidateModels) {
            if (clientClosed) break outerLoop;
            let firstChunkEmitted = false;
            let handshakeTimer = null;
            try {
              const streamConfig = {
                systemInstruction: systemPrompt
              };
              if (model === "gemini-4-hydrogen") {
                streamConfig.thinkingConfig = { thinkingLevel: ThinkingLevel2.LOW };
              } else {
                streamConfig.thinkingConfig = { thinkingLevel: ThinkingLevel2.MINIMAL };
              }
              const handshakeTimeoutMs = model === "gemini-4-hydrogen" ? hasMediaAttachments ? 15e3 : 1e4 : hasMediaAttachments ? 12e3 : 7500;
              const streamPromise = ai.models.generateContentStream({
                model,
                contents: chatContents,
                config: streamConfig
              });
              streamPromise.catch(() => {
              });
              const stream = await Promise.race([
                streamPromise,
                new Promise((_, reject) => {
                  handshakeTimer = setTimeout(
                    () => reject(new Error(`Stream handshake timeout on ${model}`)),
                    handshakeTimeoutMs
                  );
                })
              ]);
              if (handshakeTimer) {
                clearTimeout(handshakeTimer);
                handshakeTimer = null;
              }
              for await (const chunk of stream) {
                if (clientClosed) break;
                const text = chunk.text || "";
                if (text) {
                  if (!firstChunkEmitted) {
                    CHAT_MODEL_COOLDOWN_UNTIL.delete(model);
                    firstChunkEmitted = true;
                  }
                  res.write(`data: ${JSON.stringify({ text })}

`);
                  if (typeof res.flush === "function") {
                    res.flush();
                  }
                }
              }
              if (firstChunkEmitted || clientClosed) {
                streamSuccess = true;
                break outerLoop;
              }
              throw new Error(`Empty stream returned by ${model}`);
            } catch (modelErr) {
              lastStreamErr = modelErr;
              if (handshakeTimer) {
                clearTimeout(handshakeTimer);
                handshakeTimer = null;
              }
              recordChatModelError(model, modelErr);
              console.warn(`[api/chat] Model ${model} stream error:`, String(modelErr?.message || modelErr).slice(0, 120));
              if (firstChunkEmitted || clientClosed) {
                streamSuccess = true;
                break outerLoop;
              }
            }
          }
        }
        if (!streamSuccess && !clientClosed) {
          const remainingHealthy = baseModels.filter((m) => !isChatModelCooled(m));
          const fallbackModel = remainingHealthy[0] || candidateModels[0] || "gemini-3.5-flash-lite";
          const fallbackConfig = {
            systemInstruction: systemPrompt,
            thinkingConfig: {
              thinkingLevel: fallbackModel === "gemini-4-hydrogen" ? ThinkingLevel2.LOW : ThinkingLevel2.MINIMAL
            }
          };
          const runSingleFallback = async (client) => {
            const p = client.models.generateContent({
              model: fallbackModel,
              contents: chatContents,
              config: fallbackConfig
            });
            p.catch(() => {
            });
            return await Promise.race([
              p,
              new Promise(
                (_, reject) => setTimeout(() => reject(lastStreamErr || new Error("The AI service is currently busy.")), 9e3)
              )
            ]);
          };
          let fallbackRes = null;
          try {
            fallbackRes = await runSingleFallback(ai);
          } catch (err) {
            if (serverKey && serverKey !== apiKey) {
              const fallbackAi = new GoogleGenAI2({
                apiKey: serverKey,
                httpOptions: {
                  headers: {
                    "User-Agent": "aistudio-build"
                  }
                }
              });
              fallbackRes = await runSingleFallback(fallbackAi);
            } else {
              throw err || lastStreamErr;
            }
          }
          const text = fallbackRes?.text?.trim() || "";
          if (text) {
            CHAT_MODEL_COOLDOWN_UNTIL.delete(fallbackModel);
            res.write(`data: ${JSON.stringify({ text })}

`);
          } else if (lastStreamErr) {
            throw lastStreamErr;
          }
        }
        if (!clientClosed && !res.writableEnded && !res.destroyed) {
          res.write("data: [DONE]\n\n");
        }
      } finally {
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      }
      return;
    }
    let response;
    try {
      response = await generateWithModelFallback2(ai, chatContents, systemPrompt, 15e3);
    } catch (err) {
      if (serverKey && serverKey !== apiKey) {
        try {
          const fallbackAi = new GoogleGenAI2({ apiKey: serverKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
          response = await generateWithModelFallback2(fallbackAi, chatContents, systemPrompt, 15e3);
        } catch (fbErr) {
          throw fbErr;
        }
      } else {
        throw err;
      }
    }
    const replyText = response?.text?.trim() || "";
    let images = [];
    if (replyText.length > 40 && shouldFetchChatVisuals(textPrompt, replyText, subject, history)) {
      try {
        const media = await Promise.race([
          fetchVerifiedExplanationMedia(ai, textPrompt, replyText, subject, history),
          new Promise(
            (resolve) => setTimeout(() => resolve({ images: [], videos: [] }), 5500)
          )
        ]);
        images = media?.images || [];
      } catch {
        images = [];
      }
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        success: true,
        reply: replyText,
        images,
        videos: []
      })
    );
  } catch (error) {
    console.error("API /api/chat error:", error);
    const rawMsg = error?.message || String(error);
    const isRateLimit = rawMsg.includes("429") || rawMsg.includes("Resource has been exhausted") || rawMsg.includes("quota");
    const is503 = rawMsg.includes("503") || rawMsg.includes("high demand") || rawMsg.includes("UNAVAILABLE");
    let userFriendlyError = "The AI assistant encountered an issue. Please tap Retry.";
    if (isRateLimit) {
      userFriendlyError = "Free-tier AI quota reached temporarily. Upgrading to a paid tier or selecting a billing-enabled API key in Settings > Secrets increases your quota.";
    } else if (is503) {
      userFriendlyError = "The AI reasoning model is momentarily busy with high traffic. Please wait a few seconds and tap Retry.";
    } else if (rawMsg.includes("API_KEY_INVALID") || rawMsg.includes("API key not valid") || rawMsg.includes("PERMISSION_DENIED")) {
      userFriendlyError = "Please check or update your Gemini API key in Settings > Secrets.";
    } else if (rawMsg.includes("INVALID_ARGUMENT")) {
      userFriendlyError = "The audio or image attachment could not be decoded. Please try again with a clear photo or re-record the voice note.";
    } else if (rawMsg) {
      userFriendlyError = rawMsg;
    }
    if (res.headersSent) {
      if (!res.writableEnded) {
        try {
          res.write(`data: ${JSON.stringify({ error: userFriendlyError })}

`);
          res.write("data: [DONE]\n\n");
          res.end();
        } catch {
        }
      }
      return;
    }
    res.statusCode = isRateLimit ? 429 : is503 ? 503 : 500;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        error: userFriendlyError
      })
    );
  }
}

// server/handlers/learn.ts
import { GoogleGenAI as GoogleGenAI3, ThinkingLevel as ThinkingLevel3 } from "@google/genai";
function repairCorruptedLatex2(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b").replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f").replace(/\u000c/g, "");
  s = s.replace(/\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g, "\\t");
  s = s.replace(/\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g, "\\r");
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject2(value) {
  if (typeof value === "string") return repairCorruptedLatex2(value);
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject2(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRepairLatexInObject2(v);
    return out;
  }
  return value;
}
function preEscapeJsonLatex2(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") return full;
    if (nextChar === "u") return /^[0-9a-fA-F]{4}$/.test(src.slice(offset + 2, offset + 6)) ? full : "\\\\u";
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? "\\\\b" : full;
    if (nextChar === "f") return /^(?:rac|orall|lat|rown)\b/.test(tail) ? "\\\\f" : full;
    if (nextChar === "t") return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? "\\\\t" : full;
    if (nextChar === "r") return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? "\\\\r" : full;
    if (nextChar === "n") return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? "\\\\n" : full;
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson2(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex2(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject2(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject2(JSON.parse(txt));
    } catch {
      return deepRepairLatexInObject2(JSON.parse(txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\")));
    }
  }
}
function applyCorsHeaders3(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  } else if (!origin) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") {
      res.sendStatus(200);
    } else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function isValidApiKey(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey(req, body) {
  const headerKey = req.headers?.["x-gemini-key"] || req.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  return envCandidates.map(isValidApiKey).find(Boolean) || isValidApiKey(headerKey) || isValidApiKey(body?.apiKey) || "";
}
var LEARN_MODEL_COOLDOWN_UNTIL = /* @__PURE__ */ new Map();
async function generateWithModelFallback3(ai, contents, options = {}) {
  const {
    responseMimeType,
    timeoutMs = 14e3,
    validateJson
  } = options;
  const baseModels = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  const now = Date.now();
  const activeModels = baseModels.filter((m) => (LEARN_MODEL_COOLDOWN_UNTIL.get(m) || 0) <= now);
  const candidateModels = activeModels.length > 0 ? activeModels : [baseModels[0]];
  let lastError = null;
  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    const modelTimeout = model === "gemini-4-hydrogen" ? Math.min(Math.max(timeoutMs, 11e3), 15e3) : Math.min(timeoutMs, 12e3);
    try {
      const config = {};
      if (responseMimeType) {
        config.responseMimeType = responseMimeType;
      }
      if (model === "gemini-4-hydrogen") {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel3.LOW };
      } else {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel3.MINIMAL };
      }
      const generatePromise = ai.models.generateContent({
        model,
        contents,
        config
      });
      generatePromise.catch(() => {
      });
      const timeoutPromise = new Promise(
        (_, reject) => setTimeout(
          () => reject(
            new Error(`Timeout: Model ${model} took longer than ${Math.round(modelTimeout / 1e3)} seconds`)
          ),
          modelTimeout
        )
      );
      const response = await Promise.race([generatePromise, timeoutPromise]);
      const text = response?.text?.trim();
      if (!text) {
        throw new Error(`Model ${model} returned an empty response.`);
      }
      if (responseMimeType === "application/json") {
        const parsed = repairAndParseJson2(text);
        if (validateJson && !validateJson(parsed)) {
          throw new Error(`Model ${model} returned incomplete structured data.`);
        }
        LEARN_MODEL_COOLDOWN_UNTIL.delete(model);
        return { response, parsed };
      }
      LEARN_MODEL_COOLDOWN_UNTIL.delete(model);
      return { response, parsed: null };
    } catch (err) {
      lastError = err;
      const msg = err?.message || String(err);
      const status = Number(err?.status || err?.code || 0);
      if (status === 404 || /404|NOT_FOUND|is not found|not supported/i.test(msg) || /PerDay|GenerateRequestsPerDay/i.test(msg)) {
        LEARN_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 15 * 60 * 1e3);
      } else if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg) || status === 429) {
        LEARN_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 20 * 1e3);
      } else if (/timeout/i.test(msg)) {
        LEARN_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 30 * 1e3);
      }
      if (i < candidateModels.length - 1) {
        console.warn(
          `[SmartSolve Learn API] Model ${model} failed (${msg.slice(0, 100)}). Retrying with ${candidateModels[i + 1]}...`
        );
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
    }
  }
  throw lastError;
}
function sendJsonResponse(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
async function handler3(req, res) {
  try {
    if (applyCorsHeaders3(req, res)) {
      return;
    }
    if (req.method !== "POST") {
      return sendJsonResponse(res, 405, { error: "Method Not Allowed" });
    }
    let body = req.body || {};
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    const apiKey = resolveApiKey(req, body);
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      return sendJsonResponse(res, 503, {
        error: "AI academic tutor is temporarily unavailable. Please verify server API key configuration."
      });
    }
    const ai = new GoogleGenAI3({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
    const effectiveAction = String(body.action || req.query?.action || "").trim();
    if (effectiveAction === "follow_up" || body.question) {
      const { topic: topic2, question, lessonSummary, adaptiveMode: adaptiveMode2 } = body;
      if (!question || !String(question).trim()) {
        return sendJsonResponse(res, 400, { error: "Please enter a follow-up question." });
      }
      const toneHint = adaptiveMode2 === "simplify" ? "The student found earlier problems tricky\u2014break everything down gently with plain everyday words before formal equations, and encourage them warmly." : adaptiveMode2 === "challenge" ? "The student is excelling\u2014feel free to include sharp JUPEB/university insights and subtle exam traps." : "Balance intuitive everyday explanations with full WAEC/JAMB/JUPEB rigor.";
      const followUpPrompt = `
You are an extraordinary human STEM & academic teacher conversing 1-on-1 with a student studying "${topic2 || "Academic Study"}".
Lesson Context:
${lessonSummary ? String(lessonSummary).slice(0, 1800) : ""}

Student's Follow-up Question:
"${question}"

TEACHING VOICE & RULES:
- Sound like a brilliant, patient, warm human teacher\u2014clear natural English, engaging everyday analogies, occasional light academic humor, and ZERO robotic openings like "As an AI..." or "Great question!".
- ${toneHint}
- Start simple before introducing technical terminology.
- NEVER skip important algebraic, logical, or unit-conversion steps.
- Format all formulas, equations, and powers in standard LaTeX ($...$ and $$...$$). Escape percent signs in LaTeX as \\%.
- End with one quick, encouraging check-for-understanding question.
`.trim();
      const { response } = await generateWithModelFallback3(ai, [{ text: followUpPrompt }], {
        timeoutMs: 18e3
      });
      return sendJsonResponse(res, 200, { success: true, reply: response.text?.trim() || "" });
    }
    if (effectiveAction === "formula_questions") {
      const topic2 = String(body.topic || "").trim();
      const subject = String(body.subject || "STEM").trim();
      const examLevel2 = String(body.examLevel || "JUPEB, JAMB, WAEC & University").trim();
      const formulaName = String(body.formulaName || "").trim();
      const formulaLatex = String(body.formulaLatex || "").trim();
      const whenToUse = String(body.whenToUse || "").trim();
      const conditions = String(body.conditions || "").trim();
      const symbols = Array.isArray(body.symbols) ? body.symbols : [];
      const existingQuestions = Array.isArray(body.existingQuestions) ? body.existingQuestions.slice(0, 12) : [];
      const nonce = String(body.nonce || Date.now());
      if (!formulaName && !formulaLatex) {
        return sendJsonResponse(res, 400, { error: "Formula details are required to generate practice questions." });
      }
      const symbolText = symbols.map((s) => `${s.symbol} (${s.meaning}, unit: ${s.siUnit})`).join("; ");
      const prompt = `
You are an expert STEM examiner and teacher creating a rich 12-question drill set under ONE specific formula for "${topic2}" (${subject}, level: ${examLevel2}).
Uniqueness Seed: ${nonce}

TARGET FORMULA:
- Name: ${formulaName}
- Expression: ${formulaLatex}
- When to use: ${whenToUse}
- Conditions: ${conditions || "Standard physical/mathematical assumptions"}
- Symbols & Units: ${symbolText}
${existingQuestions.length > 0 ? `- DO NOT REPEAT these already-seen questions:
${existingQuestions.map((q, i) => `  ${i + 1}. ${q}`).join("\n")}` : ""}

STRICT REQUIREMENTS:
Generate EXACTLY 12 genuinely distinct practice questions:
- 3 with difficulty "Easy"
- 3 with difficulty "Intermediate"
- 3 with difficulty "Difficult"
- 3 with difficulty "Examination-Standard" (realistic JAMB, WAEC, or JUPEB exam questions)

CRITICAL VARIETY RULE:
Do NOT repeat the same sentence structure with changed numbers! Across the 12 questions, cover ALL 6 skillTypes:
1. "Direct Substitution"
2. "Formula Rearrangement" (solving for a different variable in the formula)
3. "Formula Identification" (e.g. comparing conditions to recognize why THIS formula fits vs another)
4. "Unit Conversion" (converting cm/km/h/g/minutes/kJ/etc. to SI units first)
5. "Real-Life Application" (practical engineering, everyday, or lab scenario)
6. "Multi-Step" (combining an intermediate step or two-stage calculation)

MATH & VERIFICATION RULES:
- Verify every arithmetic calculation carefully. Never round mid-calculation carelessly.
- Whenever a question yields a single numerical answer, include BOTH "expectedNumericValue" (clean JS float number in target unit) AND "evaluableExpression" (pure ASCII arithmetic expression evaluating to that number, e.g. "(20^2 * (0.5)^2) / (2 * 9.8)").
- Escape % in LaTeX as \\%. Use $...$ and $$...$$ cleanly.
- Include "whyThisFormula" (1 crisp sentence) explaining why this formula is selected.
- Keep "steps" concise (3\u20134 short lines with clear arithmetic) and only include "options" & "correctOption" for Multiple-Choice / Formula Identification / Examination-Standard questions (omit "options" for open calculation questions) so all 12 questions generate quickly.

Return ONLY valid JSON:
{
  "formulaName": "${formulaName}",
  "questions": [
    {
      "id": "fq_1",
      "difficulty": "Easy | Intermediate | Difficult | Examination-Standard",
      "skillType": "Direct Substitution | Formula Rearrangement | Formula Identification | Unit Conversion | Real-Life Application | Multi-Step",
      "question": "Full question statement with units and LaTeX",
      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctOption": "A",
      "hint": "Helpful conceptual nudge without spoiling final number",
      "formulaUsed": "${formulaLatex}",
      "whyThisFormula": "1 sentence explaining why this formula applies here",
      "steps": ["Given: ...", "Substitution: ...", "Result with unit"],
      "finalAnswer": "\\boxed{...}",
      "expectedNumericValue": 25.5,
      "unit": "m/s",
      "evaluableExpression": ""
    }
  ]
}
Ensure all 12 questions are present!
`.trim();
      const { parsed } = await generateWithModelFallback3(ai, [{ text: prompt }], {
        responseMimeType: "application/json",
        timeoutMs: 24e3,
        validateJson: (p) => Array.isArray(p?.questions) && p.questions.length > 0
      });
      const questions = Array.isArray(parsed?.questions) ? parsed.questions : [];
      return sendJsonResponse(res, 200, { success: true, questions });
    }
    if (effectiveAction === "adapt_explanation") {
      const topic2 = String(body.topic || "").trim();
      const subject = String(body.subject || "STEM").trim();
      const strugglingPoint = String(body.strugglingPoint || topic2).trim();
      const mode = String(body.mode || "simplify");
      if (!topic2) {
        return sendJsonResponse(res, 400, { error: "Topic is required." });
      }
      const prompt = `
You are a patient, warm human teacher helping a student who is finding "${strugglingPoint}" (inside "${topic2}", ${subject}) challenging.
Mode: ${mode === "challenge" ? "Level-up challenge with deeper university intuition" : "Gentle step-by-step beginner simplification"}

Return ONLY valid JSON:
{
  "title": "Plain-language breakdown title",
  "encouragement": "Warm 1-2 sentence human encouragement",
  "simpleAnalogy": "Crystal-clear everyday analogy",
  "stepByStepCore": ["Plain step 1...", "Plain step 2...", "Plain step 3..."],
  "easyCheckQuestion": {
    "question": "A gentle confidence-building question using $...$ LaTeX",
    "hint": "Friendly hint",
    "steps": ["Step 1...", "Step 2..."],
    "finalAnswer": "\\boxed{...}",
    "expectedNumericValue": null,
    "unit": ""
  }
}
`.trim();
      const { parsed: simplified } = await generateWithModelFallback3(ai, [{ text: prompt }], {
        responseMimeType: "application/json",
        timeoutMs: 18e3,
        validateJson: (p) => Boolean(p && (p.title || p.encouragement))
      });
      return sendJsonResponse(res, 200, { success: true, adaptation: simplified });
    }
    const topic = String(body.topic || body.prompt || "").trim();
    const subjectInput = String(body.subject || "Auto-Detect").trim();
    const examLevel = String(body.examLevel || "JUPEB, JAMB, WAEC & University").trim();
    const language = String(body.language || body.preferredLanguage || "English").trim();
    const adaptiveMode = String(body.adaptiveMode || "standard");
    if (!topic) {
      return sendJsonResponse(res, 400, {
        error: "Please enter any subject, topic, formula, concept, or academic question to learn."
      });
    }
    const subjectRule = subjectInput === "Auto-Detect" || subjectInput === "All Subjects" || subjectInput === "General STEM" ? "Identify and return the exact official academic subject (e.g., Mathematics, Physics, Chemistry, Biology, Further Mathematics, English Language, Economics, Geography, Computer Science, Government, Literature, Accounting, etc.)." : `Teach strictly within the academic discipline of "${subjectInput}".`;
    const levelTone = adaptiveMode === "simplify" ? "The student has struggled on recent exercises\u2014start extra gently, use clear everyday intuition before formal jargon, and make every algebraic step crystal clear." : adaptiveMode === "challenge" ? "The student has strong mastery\u2014include deeper derivations, boundary limits, and JUPEB/university-grade exam insights alongside the foundations." : "Start with simple intuitive language and progressively build up to rigorous WAEC, JAMB, JUPEB, and university concepts.";
    const learnPrompt = `
You are an extraordinary human teacher and academic professor teaching in ${language}.
The student entered: "${topic}"
Target Level: "${examLevel}"
${subjectRule}
${levelTone}

TEACHING VOICE & PEDAGOGY:
- Write like a warm, inspiring human teacher\u2014clear, concise, engaging everyday examples. Never use robotic phrases like "As an AI..." or "In this lesson we will explore...".
- NEVER invent formulas, laws, or facts. Only teach verified scientific/academic formulas and principles.
- Format all equations, fractions, exponents, and chemical formulas cleanly in LaTeX ($...$ and $$...$$). Never leave '%' unescaped in LaTeX (write \\%). Balance all \\left( and \\right).
- KEEP EVERY FIELD CRISP AND HIGH-YIELD (1\u20132 sentences per description/explanation, 2\u20133 short calculation lines per worked example step) so the entire JSON lesson loads rapidly without bloat.

MUST-INCLUDE LESSON SECTIONS:
1. COMPLETE TOPIC EXPLANATION:
   - "introduction": engaging 2-sentence human introduction
   - "simpleDefinition": crisp 1-sentence beginner definition
   - "detailedExplanation": 3 crisp progressive paragraphs (simple intuition \u2192 core mechanism \u2192 exam/university depth)
   - "importantConcepts": 3 bullet takeaways
   - "characteristicsAndProperties": 3 bullet characteristics/properties
   - "typesAndClassifications": 2\u20133 classifications/types with short description and example
   - "everydayExamples": 2\u20133 concrete examples from daily life
   - "realWorldAnalogy": vivid 1-sentence relatable mental model
   - "commonExamQuestions": 2\u20133 typical questions examiners ask + key idea
   - "importantNotes": 2\u20133 key facts & boundary rules
   - "commonPitfalls": 2\u20133 frequent student mistakes
   - "summary": 1-sentence wrap-up of the topic

2. FORMULAS OR NON-FORMULA PRINCIPLES:
   - If the topic involves mathematical/scientific formulas: populate "formulas" as an array of 2 to 3 separate objects\u2014one object for EACH core formula (e.g., Projectile Motion: Time of Flight, Maximum Height, Horizontal Range).
   - For EACH formula include: name, latex (KaTeX), symbols (symbol, meaning, siUnit), whenToUse (1 sentence), conditions (1 sentence), and "workedExamplesByLevel" with ONE "simple", ONE "intermediate", and ONE "difficult" worked example (each 2\u20133 crisp steps, substitution, boxed finalAnswer, 1-sentence explanation).
   - If the topic is non-mathematical: leave "formulas" as [] and populate "principlesAndRules" with 3 core rules/principles.

3. VISUAL TEACHING:
   - Populate "visualConceptModel" (3\u20134 nodes) and "tables" (1 high-yield table).

4. EXAMINATION MODE QUESTIONS (4 crisp questions):
   - Populate "examModeQuestions" covering JAMB, WAEC, and JUPEB across Multiple-Choice, Theory, Calculation, and Application, with sourceType: "ai-generated".

5. SMART TOPIC NAVIGATION:
   - Populate "topicNavigation" with prerequisites, relatedTopics, advancedTopics, keyFormulasToMaster, and recommendedNextStep.

Return ONLY a valid JSON object matching this exact schema:
{
  "topic": "Descriptive Topic Title",
  "subject": "Detected Academic Subject",
  "targetExamLevel": "${examLevel}",
  "summary": "Concise wrap-up summary",
  "simpleDefinition": "Simple 1-2 sentence definition",
  "introduction": "Engaging human introduction",
  "realWorldAnalogy": "Intuitive everyday analogy",
  "detailedExplanation": ["Beginner foundation...", "Core mechanism...", "Intermediate/Exam depth...", "Advanced nuance..."],
  "importantConcepts": ["Concept 1...", "Concept 2..."],
  "characteristicsAndProperties": ["Property 1...", "Property 2..."],
  "typesAndClassifications": [
    { "name": "Type A", "description": "How it works", "example": "Concrete example" }
  ],
  "everydayExamples": ["Everyday example 1...", "Everyday example 2..."],
  "commonExamQuestions": [
    { "question": "Typical exam prompt...", "examStyle": "WAEC / JAMB / JUPEB", "keyIdea": "What the examiner is testing" }
  ],
  "formulas": [
    {
      "id": "f1",
      "name": "Formula Name",
      "latex": "$$...$$",
      "whenToUse": "When and how to recognize this formula in questions",
      "conditions": "Assumptions and conditions under which it applies",
      "derivationSummary": "Brief origin/rationale",
      "symbols": [
        { "symbol": "$x$", "meaning": "Quantity", "siUnit": "m", "standardValue": "" }
      ],
      "workedExamplesByLevel": {
        "simple": {
          "title": "Simple Worked Example",
          "level": "Simple",
          "problemStatement": "...",
          "givenValues": [{ "name": "...", "symbol": "...", "value": "...", "unit": "..." }],
          "formulaUsed": "$$...$$",
          "substitution": "$$...$$",
          "steps": ["1. ...", "2. ..."],
          "finalAnswer": "\\boxed{...}",
          "unit": "",
          "explanation": "..."
        },
        "intermediate": {
          "title": "Intermediate Worked Example",
          "level": "Intermediate",
          "problemStatement": "...",
          "givenValues": [],
          "formulaUsed": "$$...$$",
          "substitution": "$$...$$",
          "steps": ["1. ...", "2. ..."],
          "finalAnswer": "\\boxed{...}",
          "unit": "",
          "explanation": "..."
        },
        "difficult": {
          "title": "Difficult Worked Example",
          "level": "Difficult",
          "problemStatement": "...",
          "givenValues": [],
          "formulaUsed": "$$...$$",
          "substitution": "$$...$$",
          "steps": ["1. ...", "2. ..."],
          "finalAnswer": "\\boxed{...}",
          "unit": "",
          "explanation": "..."
        }
      }
    }
  ],
  "principlesAndRules": [],
  "visualConceptModel": {
    "kind": "process_flow | reaction | classification | structure",
    "title": "Visual Conceptual Diagram Title",
    "caption": "Short visual takeaway",
    "nodes": [
      { "label": "Stage 1", "symbol": "A", "detail": "What happens here" },
      { "label": "Stage 2", "symbol": "B", "detail": "What happens next" }
    ]
  },
  "tables": [
    {
      "title": "Comparison / Reference Table",
      "headers": ["Item", "Formula / Rule", "Unit / Key Note"],
      "rows": [["...", "...", "..."]]
    }
  ],
  "workedExamples": [],
  "importantNotes": ["Key fact 1", "Key fact 2"],
  "commonPitfalls": ["Common mistake 1", "Common mistake 2"],
  "practiceQuestions": [],
  "examModeQuestions": [
    {
      "id": "em1",
      "examBody": "JAMB",
      "questionType": "Multiple-Choice",
      "difficulty": "Intermediate",
      "sourceType": "ai-generated",
      "question": "...",
      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctAnswer": "A",
      "formula": "$$...$$",
      "whyFormula": "...",
      "hint": "...",
      "steps": ["..."],
      "finalAnswer": "\\boxed{...}",
      "unit": ""
    },
    {
      "id": "em2",
      "examBody": "WAEC",
      "questionType": "Theory",
      "difficulty": "Difficult",
      "sourceType": "ai-generated",
      "question": "...",
      "formula": "$$...$$",
      "whyFormula": "...",
      "hint": "...",
      "steps": ["..."],
      "finalAnswer": "...",
      "markingPoints": ["1 mark for stating law", "2 marks for correct substitution and unit"]
    },
    {
      "id": "em3",
      "examBody": "JUPEB",
      "questionType": "Calculation",
      "difficulty": "Difficult",
      "sourceType": "ai-generated",
      "question": "...",
      "formula": "$$...$$",
      "whyFormula": "...",
      "hint": "...",
      "steps": ["..."],
      "finalAnswer": "\\boxed{...}",
      "unit": ""
    },
    {
      "id": "em4",
      "examBody": "JAMB",
      "questionType": "Conceptual",
      "difficulty": "Easy",
      "sourceType": "ai-generated",
      "question": "...",
      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctAnswer": "B",
      "formula": "",
      "whyFormula": "...",
      "hint": "...",
      "steps": ["..."],
      "finalAnswer": "..."
    },
    {
      "id": "em5",
      "examBody": "WAEC",
      "questionType": "Application",
      "difficulty": "Intermediate",
      "sourceType": "ai-generated",
      "question": "...",
      "formula": "$$...$$",
      "whyFormula": "...",
      "hint": "...",
      "steps": ["..."],
      "finalAnswer": "\\boxed{...}",
      "unit": ""
    }
  ],
  "topicNavigation": {
    "prerequisites": ["Prerequisite Topic 1", "Prerequisite Topic 2"],
    "relatedTopics": ["Related Topic 1", "Related Topic 2"],
    "advancedTopics": ["Advanced Topic 1", "Advanced Topic 2"],
    "keyFormulasToMaster": ["Core Formula 1", "Core Formula 2"],
    "recommendedNextStep": "Actionable study recommendation"
  },
  "suggestedFollowUps": [
    "Why does this formula fail if its main assumption is broken?",
    "Walk me through another multi-step JUPEB exam question on this.",
    "Give me a quick memory trick for remembering every symbol and unit."
  ]
}
`.trim();
    const { parsed: parsedLesson } = await generateWithModelFallback3(ai, [{ text: learnPrompt }], {
      responseMimeType: "application/json",
      timeoutMs: 25e3,
      validateJson: (p) => Boolean(p && typeof p === "object" && (p.topic || p.introduction || p.summary))
    });
    if (!parsedLesson.topic) parsedLesson.topic = topic;
    if (!parsedLesson.subject) parsedLesson.subject = subjectInput === "Auto-Detect" ? "General STEM" : subjectInput;
    if (!parsedLesson.targetExamLevel) parsedLesson.targetExamLevel = examLevel;
    parsedLesson.timestamp = Date.now();
    return sendJsonResponse(res, 200, { success: true, lesson: parsedLesson });
  } catch (error) {
    console.error("API /api/learn error:", error);
    const rawMsg = error?.message || String(error);
    const is503 = rawMsg.includes("503") || rawMsg.includes("high demand") || rawMsg.includes("UNAVAILABLE");
    return sendJsonResponse(res, is503 ? 503 : 500, {
      error: is503 ? "The AI academic tutor is currently experiencing temporary high demand. Please tap Retry in a few seconds." : rawMsg || "Failed to generate academic lesson. Please tap Retry."
    });
  }
}

// server/handlers/transcribe.ts
import { GoogleGenAI as GoogleGenAI4, ThinkingLevel as ThinkingLevel4 } from "@google/genai";
function applyCorsHeaders4(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  } else if (!origin) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") {
      res.sendStatus(200);
    } else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function sendJson(res, status, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
function parseBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}
function normalizeMimeType(raw) {
  let mime = String(raw || "audio/webm").trim().toLowerCase();
  if (mime.includes(";")) {
    mime = mime.split(";")[0].trim();
  }
  if (mime === "audio/x-m4a" || mime === "audio/m4a") return "audio/mp4";
  if (mime === "audio/x-wav") return "audio/wav";
  if (mime === "audio/mp3") return "audio/mpeg";
  if (!mime.startsWith("audio/") && !mime.startsWith("video/")) {
    return "audio/webm";
  }
  return mime;
}
function isValidApiKey2(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey2(req, body) {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  const headerKey = req?.headers?.["x-gemini-key"] || req?.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  return envCandidates.map(isValidApiKey2).find(Boolean) || isValidApiKey2(headerKey) || isValidApiKey2(body?.apiKey) || "";
}
function collapseRepeatedTranscriptLoops(raw) {
  const cleaned = String(raw || "").replace(/^["“]|["”]$/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const normalize = (w) => w.toLowerCase().replace(/^[.,!?;:"'()\[\]{}]+|[.,!?;:"'()\[\]{}]+$/g, "");
  const hasAlpha = (w) => /[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF]/.test(w);
  const tokensOf = (s) => s.split(/\s+/).map(normalize).filter(Boolean);
  const dedupeSentences = (txt) => {
    const segs = txt.split(/(?<=[.!?;\n])\s+/).map((s) => s.trim()).filter(Boolean);
    if (segs.length <= 1) return txt;
    const kept = [];
    for (const seg of segs) {
      const sTok = tokensOf(seg);
      if (sTok.length === 0) continue;
      if (kept.length > 0) {
        const pTok = tokensOf(kept[kept.length - 1]);
        const maxL = Math.max(pTok.length, sTok.length);
        const minL = Math.min(pTok.length, sTok.length);
        if (minL / maxL >= 0.65) {
          const counts = /* @__PURE__ */ new Map();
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
        if (sTok.length >= 2 && pTok.length >= sTok.length && pTok.join(" ").includes(sTok.join(" "))) {
          continue;
        }
      }
      kept.push(seg);
    }
    return kept.join(" ").trim();
  };
  let words = dedupeSentences(cleaned).split(" ").filter(Boolean);
  let changed = true;
  let guard = 0;
  while (changed && guard < 12) {
    changed = false;
    guard += 1;
    const maxK = Math.floor(words.length / 2);
    for (let k = maxK; k >= 2; k--) {
      const next = [];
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
            const useSecond = /[.!?]$/.test(secondLast) && !/[.!?]$/.test(firstLast) || /[,;:—-]$/.test(firstLast) && !/[,;:—-]$/.test(secondLast);
            const chosen = useSecond ? words.slice(i + k, i + 2 * k) : words.slice(i, i + k);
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
  const out = [];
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
  return dedupeSentences(out.join(" ").trim());
}
async function transcribeAudioWithGemini(apiKey, base64Audio, rawMimeType, options) {
  const cleanData = base64Audio.includes(",") ? base64Audio.split(",")[1].trim() : base64Audio.trim();
  if (!cleanData || cleanData.length < 64) {
    throw new Error("Recording was empty or too short. Please speak clearly and try again.");
  }
  const mimeType = normalizeMimeType(rawMimeType);
  const ai = new GoogleGenAI4({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
  const isMath = options?.mode === "math";
  const languageHint = options?.language ? `Preferred language/accent hint: ${options.language}. ` : "";
  const antiLoopRule = "Never repeat or duplicate words or phrases, and do not loop on background noise or echo.";
  const promptText = isMath ? `${languageHint}Transcribe the attached speech recording accurately verbatim into clean text with proper punctuation. Preserve all spoken numbers, variables (x, y, z, theta, pi), fractions, exponents ("squared", "cubed", "to the power of"), square roots, integrals, derivatives, chemical formulas, and physics units accurately. ${antiLoopRule} If there is no intelligible speech (only silence or background noise), respond with exactly "[NO_SPEECH]". Output ONLY the transcription text with no preamble or quotes.` : `${languageHint}Transcribe the attached speech recording accurately verbatim with natural punctuation and spelling. Understand diverse global accents clearly (including Nigerian/West African, British, American, Indian, etc.) as well as academic, STEM, and everyday terms. ${antiLoopRule} If there is no intelligible speech (only silence or background noise), respond with exactly "[NO_SPEECH]". Output ONLY the transcription text with no preamble or quotes.`;
  const audioPart = {
    inlineData: {
      mimeType,
      data: cleanData
    }
  };
  const candidateModels = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  let lastError = null;
  for (const model of candidateModels) {
    try {
      const config = {};
      if (model === "gemini-4-hydrogen") {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel4.LOW };
      } else {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel4.MINIMAL };
      }
      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents: { parts: [audioPart, { text: promptText }] },
          config
        }),
        new Promise(
          (_, reject) => setTimeout(() => reject(new Error(`Transcription timeout on ${model}`)), 9e3)
        )
      ]);
      const transcript = String(response?.text || "").trim();
      if (!transcript) {
        continue;
      }
      if (transcript === "[NO_SPEECH]" || /^\[?no[_\s-]?speech\]?$/i.test(transcript) || /^(\d{1,2}:)?\d{1,2}:\d{2}(\.\d+)?$/.test(transcript)) {
        return "";
      }
      return collapseRepeatedTranscriptLoops(transcript);
    } catch (err) {
      lastError = err;
      console.warn(`[api/transcribe] Model ${model} failed:`, err?.message || err);
    }
  }
  throw lastError || new Error("Unable to transcribe audio right now.");
}
async function handler4(req, res) {
  if (applyCorsHeaders4(req, res)) return;
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method Not Allowed" });
  }
  try {
    const body = parseBody(req);
    const audioBase64 = String(body.audioBase64 || body.audioData || "");
    const audioMimeType = String(body.audioMimeType || body.mimeType || "audio/webm");
    const language = body.language ? String(body.language) : void 0;
    const mode = body.mode === "math" ? "math" : "general";
    if (!audioBase64) {
      return sendJson(res, 400, { error: "No audio recording provided." });
    }
    const apiKey = resolveApiKey2(req);
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      return sendJson(res, 503, { error: "Server AI configuration missing (GEMINI_API_KEY)." });
    }
    const transcript = await transcribeAudioWithGemini(apiKey, audioBase64, audioMimeType, {
      language,
      mode
    });
    if (!transcript) {
      return sendJson(res, 200, {
        success: true,
        transcript: "",
        noSpeech: true
      });
    }
    return sendJson(res, 200, {
      success: true,
      transcript,
      noSpeech: false
    });
  } catch (err) {
    console.error("[api/transcribe] error:", err);
    const msg = err?.message || "Failed to transcribe audio recording.";
    const status = msg.includes("empty or too short") ? 400 : 500;
    return sendJson(res, status, { error: msg });
  }
}

// server/handlers/handwriting.ts
import { GoogleGenAI as GoogleGenAI5, ThinkingLevel as ThinkingLevel5 } from "@google/genai";
function repairCorruptedLatex3(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b").replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f").replace(/\u000c/g, "");
  s = s.replace(/\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g, "\\t");
  s = s.replace(/\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g, "\\r");
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject3(value) {
  if (typeof value === "string") return repairCorruptedLatex3(value);
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject3(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRepairLatexInObject3(v);
    return out;
  }
  return value;
}
function preEscapeJsonLatex3(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") return full;
    if (nextChar === "u") return /^[0-9a-fA-F]{4}$/.test(src.slice(offset + 2, offset + 6)) ? full : "\\\\u";
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? "\\\\b" : full;
    if (nextChar === "f") return /^(?:rac|orall|lat|rown)\b/.test(tail) ? "\\\\f" : full;
    if (nextChar === "t") return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? "\\\\t" : full;
    if (nextChar === "r") return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? "\\\\r" : full;
    if (nextChar === "n") return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? "\\\\n" : full;
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson3(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex3(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject3(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject3(JSON.parse(txt));
    } catch {
      return deepRepairLatexInObject3(JSON.parse(txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\")));
    }
  }
}
function applyCors(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") res.sendStatus(200);
    else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function sendJson2(res, status, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
function parseBody2(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}
function isValidApiKey3(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey3(req, body) {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  const headerKey = req?.headers?.["x-gemini-key"] || req?.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  return envCandidates.map(isValidApiKey3).find(Boolean) || isValidApiKey3(headerKey) || isValidApiKey3(body?.apiKey) || "";
}
function normalizeImageMime(rawMime, dataUri) {
  let mime = "";
  if (dataUri && dataUri.startsWith("data:")) {
    const m = dataUri.match(/^data:([^;,\s]+)/i);
    if (m?.[1]) mime = m[1];
  }
  if (!mime) mime = rawMime || "image/jpeg";
  mime = mime.trim().toLowerCase().split(";")[0].trim();
  if (mime === "image/jpg") return "image/jpeg";
  if (!mime.startsWith("image/")) return "image/jpeg";
  return mime;
}
async function generateJson(apiKey, contents, timeoutMs = 14e3) {
  const ai = new GoogleGenAI5({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
  const models = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  let lastError = null;
  for (const model of models) {
    try {
      const config = { responseMimeType: "application/json" };
      if (model === "gemini-3.5-flash-lite" || model === "gemini-helium") {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel5.MINIMAL };
        config.temperature = 0.1;
      } else if (model === "gemini-4-hydrogen") {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel5.LOW };
      }
      const response = await Promise.race([
        ai.models.generateContent({ model, contents, config }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout waiting for ${model}`)), timeoutMs))
      ]);
      const parsed = repairAndParseJson3(response.text);
      if (!parsed || !parsed.recognizedText && !parsed.recognizedLatex) {
        throw new Error(`Model ${model} returned empty OCR recognition.`);
      }
      if (!parsed.recognizedText && parsed.recognizedLatex) {
        parsed.recognizedText = parsed.recognizedLatex;
      }
      if (!parsed.recognizedLatex && parsed.recognizedText) {
        parsed.recognizedLatex = parsed.recognizedText;
      }
      if (!Array.isArray(parsed.steps)) {
        parsed.steps = [];
      }
      return parsed;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("AI service temporarily unavailable.");
}
async function handler5(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") return sendJson2(res, 405, { error: "Method Not Allowed" });
  try {
    const body = parseBody2(req);
    const apiKey = resolveApiKey3(req, body);
    if (!apiKey) {
      return sendJson2(res, 503, {
        error: "Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy."
      });
    }
    const imageBase64 = String(body.imageBase64 || body.imageData || "").trim();
    const mimeType = normalizeImageMime(String(body.mimeType || "image/jpeg"), imageBase64);
    const note = String(body.note || "").trim();
    if (!imageBase64) {
      return sendJson2(res, 400, { error: "Please upload or draw an equation image to recognize." });
    }
    const cleanData = (imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64).trim();
    if (!cleanData || cleanData.length < 64) {
      return sendJson2(res, 400, { error: "The equation image was empty or invalid. Please try again." });
    }
    const prompt = `
Transcribe and solve what is handwritten in this image with high accuracy (equations, fractions, roots, powers, integrals, summations, Greek letters, matrices, chemical/physics formulas, scientific notation, OR handwritten text/word problems).
Carefully distinguish visually similar handwritten characters (e.g., 2 vs z, 5 vs s, + vs t, x vs \xD7, 1 vs l, 0 vs O, - vs =).
${note ? `Student hint: "${note}"` : ""}

Return ONLY valid JSON with concise steps (2\u20134 short lines):
{
  "recognizedText": "Exact plain transcription of all handwritten words, numbers, or formulas",
  "recognizedLatex": "Accurate LaTeX if mathematical/scientific (use \\frac, \\sqrt, \\int, \\sum, ^, \\text{...} for words), or clean \\text{...} if plain text",
  "evaluableExpression": "Pure ASCII arithmetic expression if a direct numerical calculation exists, else empty string",
  "detectedSymbols": ["Fractions", "Powers"],
  "confidenceNotes": "Short note only if a symbol/letter is ambiguous, else empty string",
  "steps": ["Step 1...", "Step 2..."],
  "finalAnswerLatex": "Solved result or concise summary in LaTeX",
  "finalAnswerPlain": "Plain text final answer or summary"
}
`.trim();
    const recognized = await generateJson(
      apiKey,
      [{ text: prompt }, { inlineData: { mimeType, data: cleanData } }],
      28e3
    );
    return sendJson2(res, 200, { success: true, recognition: recognized });
  } catch (err) {
    const msg = err?.message || "Failed to recognize handwritten mathematics.";
    const is503 = msg.includes("503") || msg.includes("high demand") || msg.includes("UNAVAILABLE");
    const isKeyErr = msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED");
    const status = is503 ? 503 : isKeyErr ? 502 : 500;
    const friendly = isKeyErr ? "The configured AI API key was rejected. Please verify server environment configuration." : is503 ? "The AI vision model is temporarily busy. Please tap Recognize & Solve again." : msg;
    return sendJson2(res, status, { error: friendly });
  }
}

// server/handlers/whiteboard.ts
import { GoogleGenAI as GoogleGenAI6, ThinkingLevel as ThinkingLevel6 } from "@google/genai";
function repairCorruptedLatex4(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b").replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f").replace(/\u000c/g, "");
  s = s.replace(/\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g, "\\t");
  s = s.replace(/\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g, "\\r");
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject4(value) {
  if (typeof value === "string") return repairCorruptedLatex4(value);
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject4(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRepairLatexInObject4(v);
    return out;
  }
  return value;
}
function preEscapeJsonLatex4(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") return full;
    if (nextChar === "u") return /^[0-9a-fA-F]{4}$/.test(src.slice(offset + 2, offset + 6)) ? full : "\\\\u";
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? "\\\\b" : full;
    if (nextChar === "f") return /^(?:rac|orall|lat|rown)\b/.test(tail) ? "\\\\f" : full;
    if (nextChar === "t") return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? "\\\\t" : full;
    if (nextChar === "r") return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? "\\\\r" : full;
    if (nextChar === "n") return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? "\\\\n" : full;
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson4(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex4(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject4(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject4(JSON.parse(txt));
    } catch {
      return deepRepairLatexInObject4(JSON.parse(txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\")));
    }
  }
}
function applyCors2(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") res.sendStatus(200);
    else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function sendJson3(res, status, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
function parseBody3(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}
function isValidApiKey4(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey4(req, body) {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  const headerKey = req?.headers?.["x-gemini-key"] || req?.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  return envCandidates.map(isValidApiKey4).find(Boolean) || isValidApiKey4(headerKey) || isValidApiKey4(body?.apiKey) || "";
}
async function generateJson2(apiKey, contents, timeoutMs = 12e3) {
  const ai = new GoogleGenAI6({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
  const models = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  let lastError = null;
  for (const model of models) {
    try {
      const config = { responseMimeType: "application/json" };
      if (model === "gemini-4-hydrogen") config.thinkingConfig = { thinkingLevel: ThinkingLevel6.LOW };
      else config.thinkingConfig = { thinkingLevel: ThinkingLevel6.MINIMAL };
      const response = await Promise.race([
        ai.models.generateContent({ model, contents, config }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout waiting for ${model}`)), timeoutMs))
      ]);
      return repairAndParseJson4(response.text);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("AI service temporarily unavailable.");
}
async function handler6(req, res) {
  if (applyCors2(req, res)) return;
  if (req.method !== "POST") return sendJson3(res, 405, { error: "Method Not Allowed" });
  try {
    const body = parseBody3(req);
    const apiKey = resolveApiKey4(req, body);
    if (!apiKey) {
      return sendJson3(res, 503, {
        error: "Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy."
      });
    }
    const topic = String(body.topic || body.prompt || "").trim();
    if (!topic) return sendJson3(res, 400, { error: "Please enter a problem or concept for the AI Whiteboard." });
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
    const lesson = await generateJson2(apiKey, [{ text: prompt }], 35e3);
    return sendJson3(res, 200, { success: true, boardLesson: lesson });
  } catch (err) {
    return sendJson3(res, 500, { error: err?.message || "Failed to generate AI Whiteboard steps." });
  }
}

// server/handlers/socratic.ts
import { GoogleGenAI as GoogleGenAI7, ThinkingLevel as ThinkingLevel7 } from "@google/genai";
function repairCorruptedLatex5(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b").replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f").replace(/\u000c/g, "");
  s = s.replace(/\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g, "\\t");
  s = s.replace(/\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g, "\\r");
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject5(value) {
  if (typeof value === "string") return repairCorruptedLatex5(value);
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject5(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRepairLatexInObject5(v);
    return out;
  }
  return value;
}
function preEscapeJsonLatex5(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") return full;
    if (nextChar === "u") return /^[0-9a-fA-F]{4}$/.test(src.slice(offset + 2, offset + 6)) ? full : "\\\\u";
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? "\\\\b" : full;
    if (nextChar === "f") return /^(?:rac|orall|lat|rown)\b/.test(tail) ? "\\\\f" : full;
    if (nextChar === "t") return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? "\\\\t" : full;
    if (nextChar === "r") return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? "\\\\r" : full;
    if (nextChar === "n") return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? "\\\\n" : full;
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson5(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex5(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject5(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject5(JSON.parse(txt));
    } catch {
      return deepRepairLatexInObject5(JSON.parse(txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\")));
    }
  }
}
function applyCors3(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") res.sendStatus(200);
    else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function sendJson4(res, status, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
function parseBody4(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}
function isValidApiKey5(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey5(req, body) {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  const headerKey = req?.headers?.["x-gemini-key"] || req?.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  return envCandidates.map(isValidApiKey5).find(Boolean) || isValidApiKey5(headerKey) || isValidApiKey5(body?.apiKey) || "";
}
async function generateJson3(apiKey, contents, timeoutMs = 12e3) {
  const ai = new GoogleGenAI7({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
  const models = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  let lastError = null;
  for (const model of models) {
    try {
      const config = { responseMimeType: "application/json" };
      if (model === "gemini-4-hydrogen") config.thinkingConfig = { thinkingLevel: ThinkingLevel7.LOW };
      else config.thinkingConfig = { thinkingLevel: ThinkingLevel7.MINIMAL };
      const response = await Promise.race([
        ai.models.generateContent({ model, contents, config }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout waiting for ${model}`)), timeoutMs))
      ]);
      return repairAndParseJson5(response.text);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("AI service temporarily unavailable.");
}
async function handler7(req, res) {
  if (applyCors3(req, res)) return;
  if (req.method !== "POST") return sendJson4(res, 405, { error: "Method Not Allowed" });
  try {
    const body = parseBody4(req);
    const apiKey = resolveApiKey5(req, body);
    if (!apiKey) {
      return sendJson4(res, 503, {
        error: "Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy."
      });
    }
    const problem = String(body.problem || "").trim();
    const mode = String(body.mode || "start");
    const studentAttempt = String(body.studentAttempt || "").trim();
    const hintLevel = Number(body.hintLevel || 1);
    const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
    if (!problem) return sendJson4(res, 400, { error: "Please enter a problem for Socratic tutoring." });
    const conversationSummary = history.map((h) => `${h.role === "student" ? "Student" : "Tutor"}: ${h.content}`).join("\n");
    const prompt = `
You are a patient, brilliant Socratic STEM Tutor.
Problem: "${problem}"
Current Mode: "${mode}"
Requested Hint Level (1=gentle nudge, 2=formula/strategy clue, 3=near-complete setup): ${hintLevel}
${studentAttempt ? `Student's Attempt / Response: "${studentAttempt}"` : ""}
${conversationSummary ? `Recent Dialogue:
${conversationSummary}` : ""}

STRICT PEDAGOGICAL RULES:
- If mode is "start", "next_hint", or "check_attempt": DO NOT reveal the final numerical or symbolic answer! Guide the student with a sharp Socratic question, check if their attempt is on the right track (or gently spot any algebraic/unit mistake), and give a progressive hint matching hintLevel.
- ONLY if mode is "reveal_solution": Provide the complete step-by-step worked solution and final answer!
- Format math expressions cleanly with $...$ and $$...$$ LaTeX.

Return ONLY valid JSON:
{
  "feedback": "Encouraging response evaluating student's attempt or setting up the step (without spoiling answer unless mode=reveal_solution)",
  "guidingQuestion": "One targeted Socratic question for the student to think about next",
  "hint": "Progressive hint for level ${hintLevel} (empty if reveal_solution)",
  "isAttemptCorrect": false,
  "solvedCompletely": false,
  "fullSolution": {
    "formula": "",
    "steps": [],
    "finalAnswer": "",
    "conceptTakeaway": ""
  }
}
`.trim();
    const socratic = await generateJson3(apiKey, [{ text: prompt }], 35e3);
    return sendJson4(res, 200, { success: true, socratic });
  } catch (err) {
    return sendJson4(res, 500, { error: err?.message || "Failed to generate Socratic tutor response." });
  }
}

// server/handlers/research.ts
import { GoogleGenAI as GoogleGenAI8, ThinkingLevel as ThinkingLevel8 } from "@google/genai";
function repairCorruptedLatex6(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b").replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f").replace(/\u000c/g, "");
  s = s.replace(/\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g, "\\t");
  s = s.replace(/\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g, "\\r");
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject6(value) {
  if (typeof value === "string") return repairCorruptedLatex6(value);
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject6(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRepairLatexInObject6(v);
    return out;
  }
  return value;
}
function preEscapeJsonLatex6(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") return full;
    if (nextChar === "u") return /^[0-9a-fA-F]{4}$/.test(src.slice(offset + 2, offset + 6)) ? full : "\\\\u";
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? "\\\\b" : full;
    if (nextChar === "f") return /^(?:rac|orall|lat|rown)\b/.test(tail) ? "\\\\f" : full;
    if (nextChar === "t") return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? "\\\\t" : full;
    if (nextChar === "r") return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? "\\\\r" : full;
    if (nextChar === "n") return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? "\\\\n" : full;
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson6(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex6(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject6(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject6(JSON.parse(txt));
    } catch {
      return deepRepairLatexInObject6(JSON.parse(txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\")));
    }
  }
}
function applyCors4(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") res.sendStatus(200);
    else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function sendJson5(res, status, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
function parseBody5(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}
function isValidApiKey6(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey6(req, body) {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  const headerKey = req?.headers?.["x-gemini-key"] || req?.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  return envCandidates.map(isValidApiKey6).find(Boolean) || isValidApiKey6(headerKey) || isValidApiKey6(body?.apiKey) || "";
}
async function generateJson4(apiKey, contents, timeoutMs = 12e3) {
  const ai = new GoogleGenAI8({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
  const models = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  let lastError = null;
  for (const model of models) {
    try {
      const config = { responseMimeType: "application/json" };
      if (model === "gemini-4-hydrogen") config.thinkingConfig = { thinkingLevel: ThinkingLevel8.LOW };
      else config.thinkingConfig = { thinkingLevel: ThinkingLevel8.MINIMAL };
      const response = await Promise.race([
        ai.models.generateContent({ model, contents, config }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout waiting for ${model}`)), timeoutMs))
      ]);
      return repairAndParseJson6(response.text);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("AI service temporarily unavailable.");
}
async function handler8(req, res) {
  if (applyCors4(req, res)) return;
  if (req.method !== "POST") return sendJson5(res, 405, { error: "Method Not Allowed" });
  try {
    const body = parseBody5(req);
    const apiKey = resolveApiKey6(req, body);
    if (!apiKey) {
      return sendJson5(res, 503, {
        error: "Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy."
      });
    }
    const query = String(body.query || body.topic || "").trim();
    const discipline = String(body.discipline || "Physics & General Science").trim();
    if (!query) return sendJson5(res, 400, { error: "Please enter a scientific law, theory, discovery, or experiment." });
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
    const research = await generateJson4(apiKey, [{ text: prompt }], 4e4);
    return sendJson5(res, 200, { success: true, research });
  } catch (err) {
    return sendJson5(res, 500, { error: err?.message || "Failed to generate scientific research brief." });
  }
}

// server/handlers/document-tutor.ts
import { GoogleGenAI as GoogleGenAI9, ThinkingLevel as ThinkingLevel9 } from "@google/genai";
function repairCorruptedLatex7(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b").replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f").replace(/\u000c/g, "");
  s = s.replace(/\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g, "\\t");
  s = s.replace(/\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g, "\\r");
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject7(value) {
  if (typeof value === "string") return repairCorruptedLatex7(value);
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject7(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRepairLatexInObject7(v);
    return out;
  }
  return value;
}
function preEscapeJsonLatex7(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") return full;
    if (nextChar === "u") return /^[0-9a-fA-F]{4}$/.test(src.slice(offset + 2, offset + 6)) ? full : "\\\\u";
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? "\\\\b" : full;
    if (nextChar === "f") return /^(?:rac|orall|lat|rown)\b/.test(tail) ? "\\\\f" : full;
    if (nextChar === "t") return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? "\\\\t" : full;
    if (nextChar === "r") return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? "\\\\r" : full;
    if (nextChar === "n") return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? "\\\\n" : full;
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson7(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex7(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject7(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject7(JSON.parse(txt));
    } catch {
      return deepRepairLatexInObject7(JSON.parse(txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\")));
    }
  }
}
function applyCors5(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") res.sendStatus(200);
    else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function sendJson6(res, status, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
function parseBody6(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}
function isValidApiKey7(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey7(req, body) {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  const headerKey = req?.headers?.["x-gemini-key"] || req?.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  return envCandidates.map(isValidApiKey7).find(Boolean) || isValidApiKey7(headerKey) || isValidApiKey7(body?.apiKey) || "";
}
async function generateJson5(apiKey, contents, timeoutMs = 14e3) {
  const ai = new GoogleGenAI9({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
  const models = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  let lastError = null;
  for (const model of models) {
    try {
      const config = { responseMimeType: "application/json" };
      if (model === "gemini-4-hydrogen") config.thinkingConfig = { thinkingLevel: ThinkingLevel9.LOW };
      else config.thinkingConfig = { thinkingLevel: ThinkingLevel9.MINIMAL };
      const response = await Promise.race([
        ai.models.generateContent({ model, contents, config }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout waiting for ${model}`)), timeoutMs))
      ]);
      return repairAndParseJson7(response.text);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("AI service temporarily unavailable.");
}
async function handler9(req, res) {
  if (applyCors5(req, res)) return;
  if (req.method !== "POST") return sendJson6(res, 405, { error: "Method Not Allowed" });
  try {
    const body = parseBody6(req);
    const apiKey = resolveApiKey7(req, body);
    if (!apiKey) {
      return sendJson6(res, 503, {
        error: "Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy."
      });
    }
    const action = String(body.action || "summarize");
    const fileName = String(body.fileName || "Uploaded Document");
    const pages = Array.isArray(body.pages) ? body.pages : [];
    const query = String(body.query || "").trim();
    const targetSection = String(body.targetSection || "").trim();
    if (pages.length === 0) return sendJson6(res, 400, { error: "Please upload and extract a document first." });
    let combinedContext = "";
    const MAX_CHARS = 48e3;
    for (const p of pages) {
      const snippet = `
[Page ${p.pageNumber}]
${String(p.text || "").trim()}
`;
      if (combinedContext.length + snippet.length > MAX_CHARS) {
        combinedContext += `
[Document truncated after Page ${p.pageNumber - 1} due to context size]`;
        break;
      }
      combinedContext += snippet;
    }
    const prompt = `
You are SmartSolve AI Document Tutor analyzing "${fileName}" (${pages.length} total pages).
Every excerpt below is labeled with [Page N]. Cite specific page numbers in brackets like [Page 3] whenever summarizing, explaining, or answering! Never fabricate page numbers or content not supported by the uploaded text.

Action Requested: "${action}"
${query ? `Student Question: "${query}"` : ""}
${targetSection ? `Selected Section / Difficult Passage: "${targetSection}"` : ""}

UPLOADED DOCUMENT TEXT:
${combinedContext}

Return ONLY valid JSON:
{
  "title": "Action result title",
  "citationsUsed": [1, 2],
  "summarySections": [
    {
      "heading": "Chapter / Section title",
      "pageRange": "e.g. Pages 1\u20133",
      "summary": "Clear academic summary citing [Page N]",
      "keyTakeaways": ["Point 1 [Page N]", "Point 2 [Page N]"]
    }
  ],
  "answer": "Detailed answer or plain-language explanation with LaTeX ($...$) and [Page N] references",
  "generatedQuestions": [
    {
      "question": "Practice or exam question derived strictly from document",
      "pageRef": "Page N",
      "answer": "Model answer & explanation citing [Page N]"
    }
  ]
}
`.trim();
    const tutorResult = await generateJson5(apiKey, [{ text: prompt }], 4e4);
    return sendJson6(res, 200, { success: true, result: tutorResult });
  } catch (err) {
    return sendJson6(res, 500, { error: err?.message || "Failed to analyze uploaded document." });
  }
}

// server/handlers/voice-math.ts
import { GoogleGenAI as GoogleGenAI10, ThinkingLevel as ThinkingLevel10 } from "@google/genai";
function repairCorruptedLatex8(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b").replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f").replace(/\u000c/g, "");
  s = s.replace(/\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g, "\\t");
  s = s.replace(/\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g, "\\r");
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject8(value) {
  if (typeof value === "string") return repairCorruptedLatex8(value);
  if (Array.isArray(value)) return value.map((item) => deepRepairLatexInObject8(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRepairLatexInObject8(v);
    return out;
  }
  return value;
}
function preEscapeJsonLatex8(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") return full;
    if (nextChar === "u") return /^[0-9a-fA-F]{4}$/.test(src.slice(offset + 2, offset + 6)) ? full : "\\\\u";
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") return /^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail) ? "\\\\b" : full;
    if (nextChar === "f") return /^(?:rac|orall|lat|rown)\b/.test(tail) ? "\\\\f" : full;
    if (nextChar === "t") return /^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail) ? "\\\\t" : full;
    if (nextChar === "r") return /^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail) ? "\\\\r" : full;
    if (nextChar === "n") return /^(?:eq|abla|u|eg|ot)\b/.test(tail) ? "\\\\n" : full;
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson8(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) txt = match[0];
  const preEscaped = preEscapeJsonLatex8(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject8(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject8(JSON.parse(txt));
    } catch {
      return deepRepairLatexInObject8(JSON.parse(txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\")));
    }
  }
}
function applyCors6(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  } else if (!origin) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") {
      res.sendStatus(200);
    } else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function sendJson7(res, status, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
function parseBody7(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}
function normalizeAudioMime(raw) {
  let mime = String(raw || "audio/webm").trim().toLowerCase();
  if (mime.includes(";")) mime = mime.split(";")[0].trim();
  if (mime === "audio/x-m4a" || mime === "audio/m4a") return "audio/mp4";
  if (mime === "audio/x-wav") return "audio/wav";
  if (mime === "audio/mp3") return "audio/mpeg";
  return mime || "audio/webm";
}
function isValidApiKey8(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey8(req, body) {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  const headerKey = req?.headers?.["x-gemini-key"] || req?.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  return envCandidates.map(isValidApiKey8).find(Boolean) || isValidApiKey8(headerKey) || isValidApiKey8(body?.apiKey) || "";
}
function collapseRepeatedTranscriptLoops2(raw) {
  const cleaned = String(raw || "").replace(/^["“]|["”]$/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const normalize = (w) => w.toLowerCase().replace(/^[.,!?;:"'()\[\]{}]+|[.,!?;:"'()\[\]{}]+$/g, "");
  const hasAlpha = (w) => /[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF]/.test(w);
  const tokensOf = (s) => s.split(/\s+/).map(normalize).filter(Boolean);
  const dedupeSentences = (txt) => {
    const segs = txt.split(/(?<=[.!?;\n])\s+/).map((s) => s.trim()).filter(Boolean);
    if (segs.length <= 1) return txt;
    const kept = [];
    for (const seg of segs) {
      const sTok = tokensOf(seg);
      if (sTok.length === 0) continue;
      if (kept.length > 0) {
        const pTok = tokensOf(kept[kept.length - 1]);
        const maxL = Math.max(pTok.length, sTok.length);
        const minL = Math.min(pTok.length, sTok.length);
        if (minL / maxL >= 0.65) {
          const counts = /* @__PURE__ */ new Map();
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
        if (sTok.length >= 2 && pTok.length >= sTok.length && pTok.join(" ").includes(sTok.join(" "))) {
          continue;
        }
      }
      kept.push(seg);
    }
    return kept.join(" ").trim();
  };
  let words = dedupeSentences(cleaned).split(" ").filter(Boolean);
  let changed = true;
  let guard = 0;
  while (changed && guard < 12) {
    changed = false;
    guard += 1;
    const maxK = Math.floor(words.length / 2);
    for (let k = maxK; k >= 2; k--) {
      const next = [];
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
            const useSecond = /[.!?]$/.test(secondLast) && !/[.!?]$/.test(firstLast) || /[,;:—-]$/.test(firstLast) && !/[,;:—-]$/.test(secondLast);
            const chosen = useSecond ? words.slice(i + k, i + 2 * k) : words.slice(i, i + k);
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
  const out = [];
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
  return dedupeSentences(out.join(" ").trim());
}
async function transcribeAudioForMath(apiKey, cleanAudioData, mimeType) {
  const ai = new GoogleGenAI10({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
  const audioPart = { inlineData: { mimeType, data: cleanAudioData } };
  const textPrompt = 'Transcribe this speech recording accurately verbatim into clean text. Preserve all spoken numbers, variables (x, y, z, theta, pi), fractions, exponents, square roots, integrals, derivatives, chemical formulas, and physics units accurately. Never repeat or duplicate words or phrases, and do not loop on background noise or echo. If there is no intelligible speech, output exactly "[NO_SPEECH]". Output ONLY the transcription text.';
  const models = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  for (const model of models) {
    try {
      const config = {};
      if (model === "gemini-4-hydrogen") config.thinkingConfig = { thinkingLevel: ThinkingLevel10.LOW };
      else config.thinkingConfig = { thinkingLevel: ThinkingLevel10.MINIMAL };
      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents: { parts: [audioPart, { text: textPrompt }] },
          config
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), 9e3))
      ]);
      const text = String(response?.text || "").trim();
      if (!text) continue;
      if (text === "[NO_SPEECH]" || /^\[?no[_\s-]?speech\]?$/i.test(text) || /^(\d{1,2}:)?\d{1,2}:\d{2}(\.\d+)?$/.test(text)) {
        return "";
      }
      return collapseRepeatedTranscriptLoops2(text);
    } catch {
    }
  }
  return "";
}
async function generateJson6(apiKey, contents, timeoutMs = 12e3) {
  const ai = new GoogleGenAI10({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
  const models = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
  let lastError = null;
  for (const model of models) {
    try {
      const config = { responseMimeType: "application/json" };
      if (model === "gemini-4-hydrogen") config.thinkingConfig = { thinkingLevel: ThinkingLevel10.LOW };
      else config.thinkingConfig = { thinkingLevel: ThinkingLevel10.MINIMAL };
      const response = await Promise.race([
        ai.models.generateContent({ model, contents, config }),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout waiting for ${model}`)), timeoutMs))
      ]);
      return repairAndParseJson8(response.text);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("AI service temporarily unavailable.");
}
async function handler10(req, res) {
  if (applyCors6(req, res)) return;
  if (req.method !== "POST") return sendJson7(res, 405, { error: "Method Not Allowed" });
  try {
    const apiKey = resolveApiKey8(req);
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      return sendJson7(res, 503, { error: "Server AI configuration missing (GEMINI_API_KEY)." });
    }
    const body = parseBody7(req);
    let transcript = String(body.transcript || "").trim();
    const audioBase64 = body.audioBase64 ? String(body.audioBase64) : "";
    const audioMimeType = normalizeAudioMime(body.audioMimeType);
    if (!transcript && !audioBase64) {
      return sendJson7(res, 400, { error: "Please speak or record a mathematical question." });
    }
    const cleanAudioData = audioBase64 ? audioBase64.includes(",") ? audioBase64.split(",")[1].trim() : audioBase64.trim() : "";
    if (!transcript && (!cleanAudioData || cleanAudioData.length < 64)) {
      return sendJson7(res, 400, { error: "The voice recording was too short or empty. Please speak clearly and try again." });
    }
    if (cleanAudioData && !transcript) {
      const heard = await transcribeAudioForMath(apiKey, cleanAudioData, audioMimeType);
      if (heard) {
        transcript = heard;
      }
    }
    const prompt = `
Convert this spoken mathematics or science request into exact mathematical notation and solve it cleanly.
${transcript ? `Spoken Transcript: "${transcript}"` : "Audio recording attached."}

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
    const contents = [{ text: prompt }];
    if (cleanAudioData) {
      contents.push({ inlineData: { mimeType: audioMimeType, data: cleanAudioData } });
    }
    const parsed = await generateJson6(apiKey, contents, 35e3);
    if (parsed.spokenInterpretation) {
      parsed.spokenInterpretation = collapseRepeatedTranscriptLoops2(String(parsed.spokenInterpretation));
    }
    if (!parsed.spokenInterpretation && transcript) {
      parsed.spokenInterpretation = collapseRepeatedTranscriptLoops2(transcript);
    }
    return sendJson7(res, 200, {
      success: true,
      transcript: parsed.spokenInterpretation || collapseRepeatedTranscriptLoops2(transcript),
      result: parsed
    });
  } catch (err) {
    return sendJson7(res, 500, { error: err?.message || "Failed to parse spoken mathematical expression." });
  }
}

// server/handlers/animals.ts
import { GoogleGenAI as GoogleGenAI11, ThinkingLevel as ThinkingLevel11 } from "@google/genai";
function applyCors7(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") allowed = true;
      else if (parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader("Vary", "Origin");
  if (origin && allowed) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (!origin) res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-gemini-key");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req?.method === "OPTIONS") {
    if (typeof res.sendStatus === "function") res.sendStatus(200);
    else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}
function sendJson8(res, status, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
function parseBody8(req) {
  const raw = req?.body;
  if (raw && typeof raw === "object" && !Buffer.isBuffer(raw)) return raw;
  const str = Buffer.isBuffer(raw) ? raw.toString("utf8") : typeof raw === "string" ? raw : "";
  if (str) {
    try {
      return JSON.parse(str);
    } catch {
      return {};
    }
  }
  return {};
}
function isValidApiKey9(val) {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s || s === "MY_GEMINI_API_KEY" || s === "YOUR_GEMINI_API_KEY" || s.length < 16) return "";
  return s;
}
function resolveApiKey9(req, body) {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  const headerKey = req?.headers?.["x-gemini-key"] || req?.headers?.["authorization"]?.replace(/^Bearer\s+/i, "") || "";
  return envCandidates.map(isValidApiKey9).find(Boolean) || isValidApiKey9(headerKey) || isValidApiKey9(body?.apiKey) || "";
}
var COMMON_ANIMAL_HINTS = [
  [["bat", "bats", "chiroptera"], { common: "Bats (Order Chiroptera)", scientific: "Chiroptera", rank: "Order", category: "mammals", className: "Mammalia", order: "Chiroptera", family: "Multiple (21 Families)", habitat: "Caves, hollow trees, forests & roosts worldwide", diet: "Insectivorous, frugivorous, nectarivorous, piscivorous & 3 hematophagous species" }],
  [["vampire bat", "common vampire bat"], { common: "Common Vampire Bat", scientific: "Desmodus rotundus", rank: "Species", category: "mammals", className: "Mammalia", order: "Chiroptera", family: "Phyllostomidae", habitat: "Neotropical forests, savannas & caves", diet: "Hematophagous (mammalian & avian blood)" }],
  [["flying fox", "large flying fox", "fruit bat"], { common: "Large Flying Fox", scientific: "Pteropus vampyrus", rank: "Species", category: "mammals", className: "Mammalia", order: "Chiroptera", family: "Pteropodidae", habitat: "Southeast Asian rainforests & mangroves", diet: "Frugivorous & nectarivorous" }],
  [["spider", "spiders", "araneae"], { common: "Spiders (Order Araneae)", scientific: "Araneae", rank: "Order", category: "arachnids", className: "Arachnida", order: "Araneae", family: "Multiple (132+ Families)", habitat: "Terrestrial ecosystems worldwide", diet: "Obligate carnivores & insectivores" }],
  [["tarantula", "tarantulas", "theraphosidae"], { common: "Tarantulas (Family Theraphosidae)", scientific: "Theraphosidae", rank: "Family", category: "arachnids", className: "Arachnida", order: "Araneae", family: "Theraphosidae", habitat: "Tropical forests, deserts & burrows worldwide", diet: "Carnivorous (insects, small vertebrates)" }],
  [["black widow", "southern black widow"], { common: "Southern Black Widow", scientific: "Latrodectus mactans", rank: "Species", category: "arachnids", className: "Arachnida", order: "Araneae", family: "Theridiidae", habitat: "Warm temperate crevices, shrubs & sheds", diet: "Insectivorous predator" }],
  [["mexican redknee tarantula", "redknee tarantula"], { common: "Mexican Redknee Tarantula", scientific: "Brachypelma hamorii", rank: "Species", category: "arachnids", className: "Arachnida", order: "Araneae", family: "Theraphosidae", habitat: "Semi-arid scrublands & burrows of Pacific Mexico", diet: "Carnivorous (insects, small vertebrates)" }],
  [["peacock spider", "maratus volans"], { common: "Peacock Spider", scientific: "Maratus volans", rank: "Species", category: "arachnids", className: "Arachnida", order: "Araneae", family: "Salticidae", habitat: "Coastal heath & woodlands of eastern Australia", diet: "Diurnal visual insectivore" }],
  [["goliath birdeater", "theraphosa blondi"], { common: "Goliath Birdeater", scientific: "Theraphosa blondi", rank: "Species", category: "arachnids", className: "Arachnida", order: "Araneae", family: "Theraphosidae", habitat: "Amazonian upland rainforest burrows", diet: "Carnivorous (large insects, frogs, small rodents)" }],
  [["scorpion", "scorpions", "scorpiones"], { common: "Scorpions (Order Scorpiones)", scientific: "Scorpiones", rank: "Order", category: "arachnids", className: "Arachnida", order: "Scorpiones", family: "Multiple (23 Families)", habitat: "Deserts, savannas, tropical forests & caves", diet: "Nocturnal carnivores (arthropods & small vertebrates)" }],
  [["emperor scorpion"], { common: "Emperor Scorpion", scientific: "Pandinus imperator", rank: "Species", category: "arachnids", className: "Arachnida", order: "Scorpiones", family: "Scorpionidae", habitat: "West African humid forest floors & burrows", diet: "Carnivorous (termites, arthropods, small lizards)" }],
  [["bear", "bears", "ursidae"], { common: "Bears (Family Ursidae)", scientific: "Ursidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "Arctic ice, boreal forests, temperate mountains & tropical forests", diet: "Omnivorous, hypercarnivorous (Polar bear), and folivorous (Giant panda)" }],
  [["brown bear"], { common: "Brown Bear", scientific: "Ursus arctos", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "Temperate forests, tundra & alpine meadows", diet: "Omnivorous (berries, salmon, roots, mammals)" }],
  [["polar bear"], { common: "Polar Bear", scientific: "Ursus maritimus", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "Circumpolar Arctic pack ice & coastal tundra", diet: "Hypercarnivore (ringed & bearded seals)" }],
  [["black bear", "american black bear"], { common: "American Black Bear", scientific: "Ursus americanus", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "North American temperate & boreal forests", diet: "Omnivorous (berries, acorns, insects, fish)" }],
  [["sun bear"], { common: "Sun Bear", scientific: "Helarctos malayanus", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "Southeast Asian tropical rainforests", diet: "Omnivorous (honey, termites, fruit)" }],
  [["sloth bear"], { common: "Sloth Bear", scientific: "Melursus ursinus", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "Indian Subcontinent & Sri Lankan forests and grasslands", diet: "Myrmecophagous (termites, ants, fruits)" }],
  [["spectacled bear", "andean bear"], { common: "Spectacled Bear", scientific: "Tremarctos ornatus", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "Andean cloud forests & paramo grasslands", diet: "Omnivorous frugivore (bromeliads, palm fruits)" }],
  [["lion", "lions"], { common: "Lion", scientific: "Panthera leo", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "African savannas & Gir forest scrublands", diet: "Apex carnivore (ungulates such as zebra, wildebeest & buffalo)" }],
  [["sea lion", "california sea lion"], { common: "California Sea Lion", scientific: "Zalophus californianus", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Otariidae", habitat: "Eastern North Pacific coastal waters & rocky rookeries", diet: "Piscivorous marine carnivore (squid, anchovies, rockfish)" }],
  [["mountain lion", "cougar", "puma"], { common: "Cougar (Mountain Lion)", scientific: "Puma concolor", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Americas from Yukon mountains to Patagonian Andes", diet: "Obligate carnivore (deer, elk, guanaco)" }],
  [["big cats", "cat", "cats", "felines", "felid", "felids", "felidae"], { common: "Cats (Family Felidae)", scientific: "Felidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Forests, savannas, deserts, mountains & human habitats worldwide", diet: "Obligate hypercarnivores" }],
  [["sardine", "sardines", "pilchard", "pilchards"], { common: "European Pilchard (Sardine)", scientific: "Sardina pilchardus", category: "fish", className: "Actinopterygii", order: "Clupeiformes", family: "Clupeidae", habitat: "Temperate coastal & pelagic marine waters", diet: "Planktivorous filter-feeder (copepods & diatoms)" }],
  [["anchovy", "anchovies"], { common: "European Anchovy", scientific: "Engraulis encrasicolus", category: "fish", className: "Actinopterygii", order: "Clupeiformes", family: "Engraulidae", habitat: "Coastal marine & brackish waters", diet: "Zooplankton & phytoplankton filter-feeder" }],
  [["salmon"], { common: "Salmon & Trout (Family Salmonidae)", scientific: "Salmonidae", rank: "Family", category: "fish", className: "Actinopterygii", order: "Salmoniformes", family: "Salmonidae", habitat: "Northern temperate oceans & freshwater spawning rivers", diet: "Carnivorous (crustaceans, small fish, aquatic insects)" }],
  [["atlantic salmon"], { common: "Atlantic Salmon", scientific: "Salmo salar", rank: "Species", category: "fish", className: "Actinopterygii", order: "Salmoniformes", family: "Salmonidae", habitat: "North Atlantic ocean & freshwater spawning rivers", diet: "Carnivorous (crustaceans, small fish, aquatic insects)" }],
  [["tuna", "tunas"], { common: "Tunas & Mackerels (Family Scombridae)", scientific: "Scombridae", rank: "Family", category: "fish", className: "Actinopterygii", order: "Scombriformes", family: "Scombridae", habitat: "Pelagic open ocean waters worldwide", diet: "Carnivorous (herring, mackerel, sardines, squid)" }],
  [["bluefin tuna", "atlantic bluefin tuna"], { common: "Atlantic Bluefin Tuna", scientific: "Thunnus thynnus", rank: "Species", category: "fish", className: "Actinopterygii", order: "Scombriformes", family: "Scombridae", habitat: "Pelagic North Atlantic & Mediterranean waters", diet: "Carnivorous (fish, squid, crustaceans)" }],
  [["tilapia"], { common: "Nile Tilapia", scientific: "Oreochromis niloticus", category: "fish", className: "Actinopterygii", order: "Cichliformes", family: "Cichlidae", habitat: "Freshwater rivers, lakes & shallow lagoons", diet: "Omnivorous (algae, plankton, aquatic plants)" }],
  [["catfish", "catfishes", "siluriformes"], { common: "Catfishes (Order Siluriformes)", scientific: "Siluriformes", rank: "Order", category: "fish", className: "Actinopterygii", order: "Siluriformes", family: "Multiple (30+ Families)", habitat: "Freshwater rivers, lakes, caves & coastal seas worldwide", diet: "Omnivorous & predatory bottom-feeders" }],
  [["electric eel", "electric eels", "electrophorus electricus", "electrophorus"], { common: "Electric Eel", scientific: "Electrophorus electricus", rank: "Species", category: "fish", className: "Actinopterygii", order: "Gymnotiformes", family: "Gymnotidae", habitat: "Freshwater rivers, floodplains & muddy tributaries of the Amazon and Orinoco basins", diet: "Carnivorous electrogenic predator (fish, amphibians, aquatic invertebrates)" }],
  [["mackerel", "mackerels"], { common: "Mackerels (Genus Scomber)", scientific: "Scomber", rank: "Genus", category: "fish", className: "Actinopterygii", order: "Scombriformes", family: "Scombridae", habitat: "Temperate pelagic ocean waters", diet: "Zooplankton & small pelagic fish" }],
  [["shark", "sharks", "selachimorpha"], { common: "Sharks (Clade Selachimorpha)", scientific: "Selachimorpha", rank: "Order", category: "fish", className: "Chondrichthyes", order: "Multiple (8 Orders)", family: "Multiple (34+ Families)", habitat: "Coastal, coral reef, pelagic & deep-sea marine waters worldwide", diet: "Predatory carnivores & planktivorous filter-feeders" }],
  [["great white shark"], { common: "Great White Shark", scientific: "Carcharodon carcharias", rank: "Species", category: "fish", className: "Chondrichthyes", order: "Lamniformes", family: "Lamnidae", habitat: "Temperate & subtropical coastal and offshore seas", diet: "Apex marine carnivore (pinnipeds, fish, sea turtles)" }],
  [["ray", "rays", "stingray", "stingrays", "batoidea"], { common: "Rays & Skates (Superorder Batoidea)", scientific: "Batoidea", rank: "Order", category: "fish", className: "Chondrichthyes", order: "Myliobatiformes & allies", family: "Multiple Families", habitat: "Coastal seafloors, coral reefs, pelagic seas & tropical rivers", diet: "Crustaceans, mollusks, small fish & plankton" }],
  [["whale", "whales", "cetacea"], { common: "Whales & Dolphins (Infraorder Cetacea)", scientific: "Cetacea", rank: "Order", category: "mammals", className: "Mammalia", order: "Artiodactyla (Cetacea)", family: "Multiple (14 Families)", habitat: "Oceans & select tropical river systems worldwide", diet: "Baleen filter-feeders & toothed marine predators" }],
  [["blue whale"], { common: "Blue Whale", scientific: "Balaenoptera musculus", rank: "Species", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Balaenopteridae", habitat: "Open oceanic waters worldwide", diet: "Baleen filter-feeder (Antarctic krill)" }],
  [["dolphin", "dolphins", "delphinidae"], { common: "Oceanic Dolphins (Family Delphinidae)", scientific: "Delphinidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Delphinidae", habitat: "Temperate & tropical coastal and pelagic oceans", diet: "Carnivorous (fish, squid, crustaceans)" }],
  [["seal", "seals", "pinniped", "pinnipeds"], { common: "Seals & Sea Lions (Clade Pinnipedia)", scientific: "Pinnipedia", rank: "Order", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Phocidae, Otariidae & Odobenidae", habitat: "Polar, temperate & coastal oceans worldwide", diet: "Marine carnivores (fish, squid, krill)" }],
  [["tiger", "tigers"], { common: "Tiger", scientific: "Panthera tigris", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Tropical forests, taiga & mangrove swamps of Asia", diet: "Apex carnivore (deer, wild boar, gaur)" }],
  [["leopard", "leopards"], { common: "Leopard", scientific: "Panthera pardus", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Savannas, rainforests & mountain ranges", diet: "Opportunistic ambush carnivore" }],
  [["cheetah", "cheetahs"], { common: "Cheetah", scientific: "Acinonyx jubatus", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Open grasslands & semi-arid savannas", diet: "Cursorial carnivore (gazelles, impalas, hares)" }],
  [["jaguar", "jaguars"], { common: "Jaguar", scientific: "Panthera onca", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Neotropical rainforests & wetlands", diet: "Apex carnivore (capybara, caiman, peccaries)" }],
  [["elephant", "elephants"], { common: "Elephants (Family Elephantidae)", scientific: "Elephantidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Proboscidea", family: "Elephantidae", habitat: "Sub-Saharan savannas, forests & Asian tropical woodlands", diet: "Herbivorous browser & grazer" }],
  [["giraffe", "giraffes"], { common: "Giraffe", scientific: "Giraffa camelopardalis", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Giraffidae", habitat: "Sub-Saharan African savannas & open woodlands", diet: "Herbivorous browser (Acacia leaves & shoots)" }],
  [["zebra", "zebras"], { common: "Plains & Mountain Zebras (Genus Equus)", scientific: "Equus quagga", category: "mammals", className: "Mammalia", order: "Perissodactyla", family: "Equidae", habitat: "Eastern & Southern African grasslands", diet: "Herbivorous grazer" }],
  [["hippopotamus", "hippo", "hippos"], { common: "Hippopotamus", scientific: "Hippopotamus amphibius", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Hippopotamidae", habitat: "Sub-Saharan rivers, lakes & wetlands", diet: "Semi-aquatic nocturnal herbivorous grazer" }],
  [["rhinoceros", "rhino", "rhinos"], { common: "Rhinoceroses (Family Rhinocerotidae)", scientific: "Rhinocerotidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Perissodactyla", family: "Rhinocerotidae", habitat: "African savannas & Asian tropical grasslands/forests", diet: "Herbivorous grazer & browser" }],
  [["dog", "dogs", "canid", "canids", "canidae"], { common: "Dogs, Wolves & Foxes (Family Canidae)", scientific: "Canidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Canidae", habitat: "Tundra, forests, grasslands, deserts & urban areas across all continents", diet: "Omnivorous & hypercarnivorous predators" }],
  [["domestic dog", "puppy", "pet dog", "canis lupus familiaris"], { common: "Domestic Dog", scientific: "Canis lupus familiaris", rank: "Subspecies", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Canidae", habitat: "Global human-associated & feral environments", diet: "Omnivorous carnivore" }],
  [["domestic cat", "house cat", "kitten", "pet cat", "felis catus"], { common: "Domestic Cat", scientific: "Felis catus", rank: "Species", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Global human-associated habitats", diet: "Obligate carnivore" }],
  [["wolf", "wolves"], { common: "Gray Wolf", scientific: "Canis lupus", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Canidae", habitat: "Tundra, boreal forests, steppes & mountains", diet: "Pack-hunting carnivore" }],
  [["fox", "foxes", "vulpes"], { common: "True Foxes (Genus Vulpes)", scientific: "Vulpes", rank: "Genus", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Canidae", habitat: "Forests, tundra, deserts & grasslands across continents", diet: "Omnivorous (rodents, birds, insects, berries)" }],
  [["panda", "giant panda"], { common: "Giant Panda", scientific: "Ailuropoda melanoleuca", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "Montane bamboo forests of central China", diet: "Specialized herbivore (99% bamboo)" }],
  [["gorilla", "gorillas"], { common: "Gorillas (Genus Gorilla)", scientific: "Gorilla", rank: "Genus", category: "mammals", className: "Mammalia", order: "Primates", family: "Hominidae", habitat: "Central African montane & lowland rainforests", diet: "Herbivorous (foliage, stems, fruits)" }],
  [["chimpanzee", "chimpanzees", "chimp"], { common: "Chimpanzee", scientific: "Pan troglodytes", category: "mammals", className: "Mammalia", order: "Primates", family: "Hominidae", habitat: "West & Central African rainforests and savannas", diet: "Omnivorous frugivore" }],
  [["ape", "apes", "hominidae"], { common: "Great Apes (Family Hominidae)", scientific: "Hominidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Primates", family: "Hominidae", habitat: "African & Southeast Asian tropical rainforests", diet: "Omnivorous & frugivorous" }],
  [["monkey", "monkeys"], { common: "Monkeys (Infraorder Simiiformes)", scientific: "Simiiformes", rank: "Order", category: "mammals", className: "Mammalia", order: "Primates", family: "Multiple Families", habitat: "Neotropical, African & Asian forests and savannas", diet: "Omnivorous (fruit, leaves, seeds, insects)" }],
  [["kangaroo", "kangaroos"], { common: "Kangaroos & Wallabies (Family Macropodidae)", scientific: "Macropodidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Diprotodontia", family: "Macropodidae", habitat: "Australian grasslands, woodlands & arid outback", diet: "Herbivorous grazers" }],
  [["koala", "koalas"], { common: "Koala", scientific: "Phascolarctos cinereus", category: "mammals", className: "Mammalia", order: "Diprotodontia", family: "Phascolarctidae", habitat: "Eucalyptus woodlands of eastern Australia", diet: "Folivorous (eucalyptus leaves)" }],
  [["horse", "horses", "equidae"], { common: "Horses, Zebras & Asses (Family Equidae)", scientific: "Equidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Perissodactyla", family: "Equidae", habitat: "Grasslands, steppes, savannas & semi-deserts", diet: "Herbivorous grazers" }],
  [["domestic horse", "pony", "equus ferus caballus"], { common: "Domestic Horse", scientific: "Equus ferus caballus", rank: "Subspecies", category: "mammals", className: "Mammalia", order: "Perissodactyla", family: "Equidae", habitat: "Grasslands, steppes & domestic pastures", diet: "Herbivorous grazer" }],
  [["cow", "cows", "cattle"], { common: "Domestic Cattle", scientific: "Bos taurus", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Bovidae", habitat: "Grasslands & agricultural pastures", diet: "Herbivorous ruminant grazer" }],
  [["goat", "goats"], { common: "Goats & Ibex (Genus Capra)", scientific: "Capra", rank: "Genus", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Bovidae", habitat: "Mountains, cliffs & scrublands across Eurasia & Africa", diet: "Herbivorous browsers" }],
  [["sheep"], { common: "Sheep & Bighorns (Genus Ovis)", scientific: "Ovis", rank: "Genus", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Bovidae", habitat: "Mountains, steppes & upland pastures", diet: "Herbivorous grazers" }],
  [["rabbit", "rabbits", "oryctolagus", "sylvilagus"], { common: "Rabbits (Family Leporidae)", scientific: "Leporidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Lagomorpha", family: "Leporidae", habitat: "Meadows, burrows, scrublands & woodlands worldwide", diet: "Herbivorous (grasses, clover, bark)", photoTaxon: "Oryctolagus cuniculus", wikipediaTitle: "Rabbit", strictFocus: { includeCommonTerms: ["rabbit", "cottontail", "tapeti", "pygmy"], includeGenera: ["oryctolagus", "sylvilagus", "brachylagus", "nesolagus", "romerolagus", "caprolagus", "bunolagus", "pentalagus", "poelagus", "pronolagus"], excludeCommonTerms: ["hare", "jackrabbit", "pika"], excludeGenera: ["lepus", "ochotona"], relatedSuggestions: [{ commonName: "European Hare", scientificName: "Lepus europaeus", rank: "Species", relationship: "Closely related lagomorph (Genus Lepus) in Family Leporidae", iucnStatus: "LC" }, { commonName: "Arctic Hare", scientificName: "Lepus arcticus", rank: "Species", relationship: "Closely related polar hare in Family Leporidae", iucnStatus: "LC" }, { commonName: "American Pika", scientificName: "Ochotona princeps", rank: "Species", relationship: "Related alpine lagomorph (Family Ochotonidae)", iucnStatus: "LC" }] } }],
  [["deer", "cervidae"], { common: "Deer (Family Cervidae)", scientific: "Cervidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Cervidae", habitat: "Temperate woodlands, tundra & tropical forests", diet: "Herbivorous browser & grazer" }],
  [["camel", "camels", "camelidae"], { common: "Camels & Llamas (Family Camelidae)", scientific: "Camelidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Camelidae", habitat: "Arid deserts of Africa & Asia and Andean highlands", diet: "Herbivorous desert & montane browsers" }],
  [["bird", "birds", "aves"], { common: "Birds (Class Aves)", scientific: "Aves", rank: "Order", category: "birds", className: "Aves", order: "Multiple (40+ Orders)", family: "Multiple (250+ Families)", habitat: "Every continent, ocean, desert & rainforest worldwide", diet: "Carnivorous, insectivorous, frugivorous, nectarivorous & omnivorous" }],
  [["fish", "fishes", "actinopterygii"], { common: "Ray-Finned Fishes (Class Actinopterygii)", scientific: "Actinopterygii", rank: "Order", category: "fish", className: "Actinopterygii", order: "Multiple Orders", family: "Multiple (450+ Families)", habitat: "Freshwater rivers, lakes, coral reefs & deep oceans globally", diet: "Carnivorous, herbivorous, omnivorous & filter-feeding" }],
  [["mammal", "mammals", "mammalia"], { common: "Mammals (Class Mammalia)", scientific: "Mammalia", rank: "Order", category: "mammals", className: "Mammalia", order: "Multiple Orders", family: "Multiple (150+ Families)", habitat: "Terrestrial, aerial & marine biomes worldwide", diet: "Carnivorous, herbivorous, insectivorous & omnivorous" }],
  [["reptile", "reptiles", "reptilia"], { common: "Reptiles (Class Reptilia)", scientific: "Reptilia", rank: "Order", category: "reptiles", className: "Reptilia", order: "Squamata, Testudines & Crocodilia", family: "Multiple Families", habitat: "Deserts, rainforests, wetlands & tropical oceans", diet: "Carnivorous, insectivorous, herbivorous & omnivorous" }],
  [["amphibian", "amphibians", "amphibia"], { common: "Amphibians (Class Amphibia)", scientific: "Amphibia", rank: "Order", category: "amphibians", className: "Amphibia", order: "Anura, Urodela & Gymnophiona", family: "Multiple Families", habitat: "Freshwater streams, ponds, wetlands & humid forests", diet: "Insectivorous & carnivorous" }],
  [["insect", "insects", "insecta"], { common: "Insects (Class Insecta)", scientific: "Insecta", rank: "Order", category: "insects", className: "Insecta", order: "Multiple (28+ Orders)", family: "Multiple (1,000+ Families)", habitat: "All terrestrial & freshwater ecosystems worldwide", diet: "Herbivorous, predatory, pollinating & detritivorous" }],
  [["eagle", "eagles"], { common: "Eagles", scientific: "Aquila", rank: "Family", category: "birds", className: "Aves", order: "Accipitriformes", family: "Accipitridae (True, Sea, Harpy & Serpent Eagles)", habitat: "Mountains, coastlines, lakes, savannas & rainforest canopies worldwide", diet: "Apex diurnal avian predators (mammals, fish, birds & reptiles)", photoTaxon: "Aquila chrysaetos", wikipediaTitle: "Eagle", approxSpeciesCount: 68, strictFocus: { includeCommonTerms: ["eagle", "hawk-eagle", "hawk eagle", "sea-eagle", "sea eagle", "fish-eagle", "fish eagle", "serpent-eagle", "serpent eagle", "snake-eagle", "snake eagle", "bateleur"], includeGenera: ["aquila", "haliaeetus", "ichthyophaga", "icthyophaga", "harpia", "harpyopsis", "morphnus", "pithecophaga", "spizaetus", "nisaetus", "lophotriorchis", "polemaetus", "stephanoaetus", "lophaetus", "hieraaetus", "clanga", "circaetus", "terathopius", "spilornis", "eutriorchis", "ictinaetus", "harpyhaliaetus", "uroaetus"], excludeCommonTerms: ["kite", "hawk", "goshawk", "sparrowhawk", "falcon", "kestrel", "merlin", "hobby", "caracara", "harrier", "buzzard", "honey-buzzard", "honey buzzard", "vulture", "griffon", "osprey", "owl", "condor", "shikra", "baza", "bat hawk"], excludeGenera: ["milvus", "elanus", "ictinia", "haliastur", "rostrhamus", "chelictinia", "chondrohierax", "accipiter", "astur", "buteo", "parabuteo", "circus", "gyps", "torgos", "aegypius", "gypaetus", "neophron", "gypohierax", "trigonoceps", "pernis", "macheiramphus", "geranospiza", "leucopternis", "falco", "pandion"], relatedSuggestions: [{ commonName: "Peregrine Falcon", scientificName: "Falco peregrinus", rank: "Species", relationship: "Related raptorial bird (Order Falconiformes, Family Falconidae)", iucnStatus: "LC" }, { commonName: "Red Kite", scientificName: "Milvus milvus", rank: "Species", relationship: "Related kite raptor in Family Accipitridae", iucnStatus: "LC" }, { commonName: "Red-tailed Hawk", scientificName: "Buteo jamaicensis", rank: "Species", relationship: "Related buteonine hawk in Family Accipitridae", iucnStatus: "LC" }, { commonName: "Osprey", scientificName: "Pandion haliaetus", rank: "Species", relationship: "Closely related fish-hunting raptor (Family Pandionidae)", iucnStatus: "LC" }, { commonName: "Griffon Vulture", scientificName: "Gyps fulvus", rank: "Species", relationship: "Related Old World vulture in Family Accipitridae", iucnStatus: "LC" }, { commonName: "Northern Goshawk", scientificName: "Astur gentilis", rank: "Species", relationship: "Related woodland hawk in Family Accipitridae", iucnStatus: "LC" }] } }],
  [["hawk", "hawks"], { common: "Hawks", scientific: "Accipiter", rank: "Family", category: "birds", className: "Aves", order: "Accipitriformes", family: "Accipitridae (True & Buteonine Hawks)", habitat: "Forests, woodlands, savannas, scrublands & mountains worldwide", diet: "Diurnal avian & terrestrial carnivores", photoTaxon: "Buteo jamaicensis", wikipediaTitle: "Hawk", strictFocus: { includeCommonTerms: ["hawk", "goshawk", "sparrowhawk", "shikra", "buzzard"], includeGenera: ["accipiter", "astur", "buteo", "parabuteo", "tachyspiza", "aerospiza", "geranospiza", "leucopternis", "buteogallus", "macheiramphus", "melierax", "micronisus"], excludeCommonTerms: ["eagle", "kite", "falcon", "kestrel", "vulture", "osprey", "harrier", "owl"], excludeGenera: ["aquila", "haliaeetus", "milvus", "elanus", "falco", "gyps", "pandion", "circus", "harpia", "pithecophaga", "spilornis"], relatedSuggestions: [{ commonName: "Golden Eagle", scientificName: "Aquila chrysaetos", rank: "Species", relationship: "Related apex raptor in Family Accipitridae", iucnStatus: "LC" }, { commonName: "Red Kite", scientificName: "Milvus milvus", rank: "Species", relationship: "Related soaring kite in Family Accipitridae", iucnStatus: "LC" }, { commonName: "Peregrine Falcon", scientificName: "Falco peregrinus", rank: "Species", relationship: "Convergent aerial raptor in Order Falconiformes", iucnStatus: "LC" }] } }],
  [["kite", "kites"], { common: "Kites", scientific: "Milvus", rank: "Family", category: "birds", className: "Aves", order: "Accipitriformes", family: "Accipitridae (Milvine & Elanine Kites)", habitat: "Open woodlands, wetlands, grasslands & coasts worldwide", diet: "Small vertebrates, large insects, fish & carrion", photoTaxon: "Milvus milvus", wikipediaTitle: "Kite (bird)", strictFocus: { includeCommonTerms: ["kite"], includeGenera: ["milvus", "elanus", "ictinia", "haliastur", "rostrhamus", "chelictinia", "chondrohierax", "elano\xEFdes", "elanoides", "gampsonyx", "helotarsus", "lophoictinia", "hamirostra"], excludeCommonTerms: ["eagle", "hawk", "goshawk", "sparrowhawk", "falcon", "kestrel", "vulture", "osprey", "harrier", "buzzard"], excludeGenera: ["aquila", "haliaeetus", "accipiter", "buteo", "falco", "gyps", "pandion", "circus"], relatedSuggestions: [{ commonName: "Bald Eagle", scientificName: "Haliaeetus leucocephalus", rank: "Species", relationship: "Closely related sea eagle in Family Accipitridae", iucnStatus: "LC" }, { commonName: "Cooper\u2019s Hawk", scientificName: "Astur cooperii", rank: "Species", relationship: "Related woodland raptor in Family Accipitridae", iucnStatus: "LC" }, { commonName: "Common Kestrel", scientificName: "Falco tinnunculus", rank: "Species", relationship: "Hover-hunting falcon in Order Falconiformes", iucnStatus: "LC" }] } }],
  [["vulture", "vultures"], { common: "Vultures", scientific: "Gyps", rank: "Family", category: "birds", className: "Aves", order: "Accipitriformes & Cathartiformes", family: "Accipitridae & Cathartidae", habitat: "Savannas, mountain cliffs, steppes & open plains", diet: "Obligate scavengers (carrion)", photoTaxon: "Gyps fulvus", wikipediaTitle: "Vulture", strictFocus: { includeCommonTerms: ["vulture", "griffon", "lammergeier", "condor"], includeGenera: ["gyps", "torgos", "aegypius", "gypaetus", "neophron", "gypohierax", "trigonoceps", "necrosyrtes", "sarcogyps", "cathartes", "coragyps", "vultur", "gymnogyps", "sarcoramphus"], excludeCommonTerms: ["eagle", "hawk", "kite", "falcon", "osprey", "harrier", "buzzard"], relatedSuggestions: [{ commonName: "Golden Eagle", scientificName: "Aquila chrysaetos", rank: "Species", relationship: "Related raptor in Order Accipitriformes", iucnStatus: "LC" }, { commonName: "Red Kite", scientificName: "Milvus milvus", rank: "Species", relationship: "Related scavenging raptor in Family Accipitridae", iucnStatus: "LC" }] } }],
  [["falcon", "falcons", "falconidae"], { common: "Falcons (Family Falconidae)", scientific: "Falconidae", rank: "Family", category: "birds", className: "Aves", order: "Falconiformes", family: "Falconidae", habitat: "Cliffs, steppes, deserts, forests & cities worldwide", diet: "Aerial predatory carnivores", photoTaxon: "Falco peregrinus", wikipediaTitle: "Falcon", strictFocus: { excludeCommonTerms: ["eagle", "hawk", "kite", "vulture", "osprey", "owl", "buzzard"], excludeGenera: ["aquila", "haliaeetus", "buteo", "accipiter", "milvus", "gyps", "pandion"], relatedSuggestions: [{ commonName: "Golden Eagle", scientificName: "Aquila chrysaetos", rank: "Species", relationship: "Convergent raptor in Order Accipitriformes", iucnStatus: "LC" }, { commonName: "Red-tailed Hawk", scientificName: "Buteo jamaicensis", rank: "Species", relationship: "Convergent soaring hawk in Family Accipitridae", iucnStatus: "LC" }, { commonName: "Red Kite", scientificName: "Milvus milvus", rank: "Species", relationship: "Convergent aerial raptor in Family Accipitridae", iucnStatus: "LC" }] } }],
  [["golden eagle"], { common: "Golden Eagle", scientific: "Aquila chrysaetos", rank: "Species", category: "birds", className: "Aves", order: "Accipitriformes", family: "Accipitridae", habitat: "Mountains, cliffs & open moorlands", diet: "Apex avian predator (mammals & birds)" }],
  [["bald eagle"], { common: "Bald Eagle", scientific: "Haliaeetus leucocephalus", rank: "Species", category: "birds", className: "Aves", order: "Accipitriformes", family: "Accipitridae", habitat: "North American rivers, lakes & coastlines", diet: "Piscivorous & opportunistic raptor" }],
  [["owl", "owls", "strigiformes"], { common: "Owls (Order Strigiformes)", scientific: "Strigiformes", rank: "Order", category: "birds", className: "Aves", order: "Strigiformes", family: "Tytonidae & Strigidae", habitat: "Forests, deserts, tundra & farmlands worldwide", diet: "Nocturnal carnivores (rodents, birds, insects)" }],
  [["barn owl"], { common: "Barn Owl", scientific: "Tyto alba", rank: "Species", category: "birds", className: "Aves", order: "Strigiformes", family: "Tytonidae", habitat: "Open countryside, farmlands & woodlands", diet: "Nocturnal carnivore (small rodents)" }],
  [["penguin", "penguins", "sphenisciformes"], { common: "Penguins (Order Sphenisciformes)", scientific: "Sphenisciformes", rank: "Order", category: "birds", className: "Aves", order: "Sphenisciformes", family: "Spheniscidae", habitat: "Southern Hemisphere coasts, subantarctic islands & pack ice", diet: "Piscivorous marine divers (fish, krill, squid)" }],
  [["emperor penguin"], { common: "Emperor Penguin", scientific: "Aptenodytes forsteri", rank: "Species", category: "birds", className: "Aves", order: "Sphenisciformes", family: "Spheniscidae", habitat: "Antarctic pack ice & Southern Ocean", diet: "Piscivorous (fish, krill, squid)" }],
  [["parrot", "parrots", "psittaciformes"], { common: "Parrots (Order Psittaciformes)", scientific: "Psittaciformes", rank: "Order", category: "birds", className: "Aves", order: "Psittaciformes", family: "Multiple (Psittacidae, Cacatuidae, Strigopidae)", habitat: "Tropical & subtropical forests and savannas", diet: "Frugivorous & granivorous (nuts, seeds, fruit)" }],
  [["scarlet macaw"], { common: "Scarlet Macaw", scientific: "Ara macao", rank: "Species", category: "birds", className: "Aves", order: "Psittaciformes", family: "Psittacidae", habitat: "Neotropical humid evergreen forests", diet: "Frugivorous & granivorous (nuts, seeds, fruit)" }],
  [["chicken", "chickens", "hen", "rooster"], { common: "Red Junglefowl (Chicken)", scientific: "Gallus gallus", category: "birds", className: "Aves", order: "Galliformes", family: "Phasianidae", habitat: "Tropical forests & global farmlands", diet: "Omnivorous (seeds, insects, grain)" }],
  [["duck", "ducks"], { common: "Ducks (Family Anatidae)", scientific: "Anas", rank: "Family", category: "birds", className: "Aves", order: "Anseriformes", family: "Anatidae", habitat: "Freshwater wetlands, ponds, lakes, rivers & coasts", diet: "Omnivorous aquatic foragers & dabblers", photoTaxon: "Anas platyrhynchos", wikipediaTitle: "Duck", strictFocus: { includeCommonTerms: ["duck", "mallard", "teal", "pintail", "wigeon", "shoveler", "pochard", "scaup", "eider", "scoter", "merganser", "goldeneye", "gadwall", "scoter"], excludeCommonTerms: ["goose", "swan", "screamer"], excludeGenera: ["anser", "branta", "cygnus", "coscoroba", "chen"], relatedSuggestions: [{ commonName: "Mute Swan", scientificName: "Cygnus olor", rank: "Species", relationship: "Closely related waterfowl in Family Anatidae", iucnStatus: "LC" }, { commonName: "Greylag Goose", scientificName: "Anser anser", rank: "Species", relationship: "Closely related waterfowl in Family Anatidae", iucnStatus: "LC" }] } }],
  [["mallard", "mallard duck"], { common: "Mallard Duck", scientific: "Anas platyrhynchos", rank: "Species", category: "birds", className: "Aves", order: "Anseriformes", family: "Anatidae", habitat: "Wetlands, ponds, lakes & rivers", diet: "Omnivorous dabbling feeder" }],
  [["crocodile", "crocodiles", "crocodylidae"], { common: "True Crocodiles (Family Crocodylidae)", scientific: "Crocodylidae", rank: "Family", category: "reptiles", className: "Reptilia", order: "Crocodilia", family: "Crocodylidae", habitat: "Tropical & subtropical rivers, estuaries & coastal wetlands", diet: "Apex semi-aquatic ambush carnivores", photoTaxon: "Crocodylus niloticus", wikipediaTitle: "Crocodile", strictFocus: { excludeCommonTerms: ["alligator", "caiman", "gharial"], excludeGenera: ["alligator", "caiman", "melanosuchus", "paleosuchus", "gavialis", "tomistoma"], relatedSuggestions: [{ commonName: "American Alligator", scientificName: "Alligator mississippiensis", rank: "Species", relationship: "Related crocodilian (Family Alligatoridae)", iucnStatus: "LC" }, { commonName: "Gharial", scientificName: "Gavialis gangeticus", rank: "Species", relationship: "Related fish-eating crocodilian (Family Gavialidae)", iucnStatus: "CR" }] } }],
  [["alligator", "alligators", "alligatoridae"], { common: "Alligators & Caimans (Family Alligatoridae)", scientific: "Alligatoridae", rank: "Family", category: "reptiles", className: "Reptilia", order: "Crocodilia", family: "Alligatoridae", habitat: "Freshwater marshes, swamps, rivers & lakes of the Americas & China", diet: "Semi-aquatic carnivores", photoTaxon: "Alligator mississippiensis", wikipediaTitle: "Alligator", strictFocus: { excludeCommonTerms: ["crocodile", "gharial"], excludeGenera: ["crocodylus", "osteolaemus", "mecistops", "gavialis"], relatedSuggestions: [{ commonName: "Nile Crocodile", scientificName: "Crocodylus niloticus", rank: "Species", relationship: "Related true crocodile (Family Crocodylidae)", iucnStatus: "LC" }, { commonName: "Saltwater Crocodile", scientificName: "Crocodylus porosus", rank: "Species", relationship: "Largest living crocodilian (Family Crocodylidae)", iucnStatus: "LC" }] } }],
  [["nile crocodile"], { common: "Nile Crocodile", scientific: "Crocodylus niloticus", rank: "Species", category: "reptiles", className: "Reptilia", order: "Crocodilia", family: "Crocodylidae", habitat: "Freshwater rivers, lakes & marshes of Africa", diet: "Apex semi-aquatic ambush carnivore" }],
  [["lizard", "lizards", "lacertilia"], { common: "Lizards (Suborder Lacertilia)", scientific: "Lacertilia", rank: "Order", category: "reptiles", className: "Reptilia", order: "Squamata", family: "Multiple (30+ Families)", habitat: "Deserts, rainforest canopies, rocky outcrops & coastal islands", diet: "Insectivorous, carnivorous & herbivorous" }],
  [["snake", "snakes", "serpentes"], { common: "Snakes (Suborder Serpentes)", scientific: "Serpentes", rank: "Order", category: "reptiles", className: "Reptilia", order: "Squamata (Serpentes)", family: "Multiple (20+ Families)", habitat: "Terrestrial, arboreal, fossorial & marine habitats worldwide", diet: "Obligate carnivores" }],
  [["king cobra", "ophiophagus hannah"], { common: "King Cobra", scientific: "Ophiophagus hannah", rank: "Species", category: "reptiles", className: "Reptilia", order: "Squamata", family: "Elapidae", habitat: "South & Southeast Asian forests and bamboo thickets", diet: "Carnivorous ophiophage (other snakes)" }],
  [["tortoise", "tortoises", "testudinidae"], { common: "Tortoises (Family Testudinidae)", scientific: "Testudinidae", rank: "Family", category: "reptiles", className: "Reptilia", order: "Testudines", family: "Testudinidae", habitat: "Arid scrublands, savannas, grasslands & islands", diet: "Terrestrial herbivores", photoTaxon: "Chelonoidis nigra", wikipediaTitle: "Tortoise", strictFocus: { excludeCommonTerms: ["sea turtle", "terrapin", "slider", "softshell", "snapping turtle", "pond turtle"], relatedSuggestions: [{ commonName: "Green Sea Turtle", scientificName: "Chelonia mydas", rank: "Species", relationship: "Related marine chelonian in Order Testudines", iucnStatus: "EN" }, { commonName: "Common Snapping Turtle", scientificName: "Chelydra serpentina", rank: "Species", relationship: "Related freshwater turtle in Order Testudines", iucnStatus: "LC" }] } }],
  [["turtle", "turtles", "testudines"], { common: "Turtles (Order Testudines)", scientific: "Testudines", rank: "Order", category: "reptiles", className: "Reptilia", order: "Testudines", family: "Multiple (14 Families)", habitat: "Oceans, freshwater rivers, wetlands & coastal reefs", diet: "Herbivorous, omnivorous & carnivorous species", photoTaxon: "Chelonia mydas", wikipediaTitle: "Turtle", strictFocus: { excludeCommonTerms: ["tortoise"], excludeGenera: ["testudo", "gopherus", "geochelone", "chelonoidis", "centrochelys", "aldabrachelys", "stigmochelys"], relatedSuggestions: [{ commonName: "Gal\xE1pagos Giant Tortoise", scientificName: "Chelonoidis niger", rank: "Species", relationship: "Terrestrial tortoise relative (Family Testudinidae)", iucnStatus: "EN" }] } }],
  [["green sea turtle"], { common: "Green Sea Turtle", scientific: "Chelonia mydas", rank: "Species", category: "reptiles", className: "Reptilia", order: "Testudines", family: "Cheloniidae", habitat: "Tropical & subtropical coastal seagrass meadows", diet: "Herbivorous (seagrasses & marine algae)" }],
  [["frog", "frogs", "anura"], { common: "Frogs (Order Anura)", scientific: "Anura", rank: "Order", category: "amphibians", className: "Amphibia", order: "Anura", family: "Multiple Frog Families (Ranidae, Hylidae, Dendrobatidae, etc.)", habitat: "Freshwater wetlands, rainforest canopies & temperate ponds", diet: "Insectivorous & carnivorous", photoTaxon: "Agalychnis callidryas", wikipediaTitle: "Frog", strictFocus: { excludeCommonTerms: ["toad"], excludeGenera: ["bufo", "anaxyrus", "rhinella", "incilius", "duttaphrynus"], relatedSuggestions: [{ commonName: "Common Toad", scientificName: "Bufo bufo", rank: "Species", relationship: "Closely related anuran amphibian (Family Bufonidae)", iucnStatus: "LC" }, { commonName: "Axolotl", scientificName: "Ambystoma mexicanum", rank: "Species", relationship: "Related amphibian in Order Urodela", iucnStatus: "CR" }] } }],
  [["red-eyed tree frog"], { common: "Red-eyed Tree Frog", scientific: "Agalychnis callidryas", rank: "Species", category: "amphibians", className: "Amphibia", order: "Anura", family: "Hylidae", habitat: "Neotropical lowland rainforest canopies", diet: "Insectivorous" }],
  [["octopus", "octopuses", "octopoda"], { common: "Octopuses (Order Octopoda)", scientific: "Octopoda", rank: "Order", category: "invertebrates", className: "Cephalopoda", order: "Octopoda", family: "Octopodidae & allies", habitat: "Coral reefs, intertidal zones & abyssal seafloors", diet: "Carnivorous (crabs, bivalves, fish)" }],
  [["crab", "crabs", "brachyura"], { common: "True Crabs (Infraorder Brachyura)", scientific: "Brachyura", rank: "Order", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Multiple (90+ Families)", habitat: "Coral reefs, rocky shores, mangroves, freshwater & deep ocean", diet: "Omnivorous scavengers & predators", photoTaxon: "Brachyura", wikipediaTitle: "Crab", strictFocus: { excludeCommonTerms: ["porcupine", "horseshoe crab", "hermit crab", "king crab", "macaque", "mongoose"], excludeGenera: ["hystrix", "camaroptera", "chaetura", "poecilodryas", "pitta", "mordella", "limulus", "birgus", "pagurus"] } }],
  [["blue crab", "atlantic blue crab", "callinectes sapidus"], { common: "Atlantic Blue Crab", scientific: "Callinectes sapidus", rank: "Species", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Portunidae", habitat: "Western Atlantic estuaries, seagrass beds & brackish lagoons", diet: "Omnivorous predator & scavenger (bivalves, fish, detritus)" }],
  [["coconut crab", "robber crab", "birgus latro"], { common: "Coconut Crab", scientific: "Birgus latro", rank: "Species", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Coenobitidae", habitat: "Indo-Pacific coastal forests & coral atolls", diet: "Omnivorous (coconuts, fruits, carrion, crabs)" }],
  [["japanese spider crab", "spider crab", "macrocheira kaempferi"], { common: "Japanese Spider Crab", scientific: "Macrocheira kaempferi", rank: "Species", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Inachidae", habitat: "Deep continental shelf waters around Japan", diet: "Omnivorous scavenger & shellfish predator" }],
  [["red king crab", "king crab", "paralithodes camtschaticus"], { common: "Red King Crab", scientific: "Paralithodes camtschaticus", rank: "Species", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Lithodidae", habitat: "Cold subarctic North Pacific & Barents seafloors", diet: "Omnivorous benthic predator (echinoderms, bivalves, worms)" }],
  [["hermit crab", "hermit crabs", "paguroidea"], { common: "Hermit Crabs (Superfamily Paguroidea)", scientific: "Paguroidea", rank: "Order", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Paguridae & Coenobitidae", habitat: "Tidal pools, coral reefs & tropical coastal forests", diet: "Omnivorous scavengers & detritivores" }],
  [["horseshoe crab", "horseshoe crabs", "limulus polyphemus"], { common: "Atlantic Horseshoe Crab", scientific: "Limulus polyphemus", rank: "Species", category: "invertebrates", className: "Merostomata", order: "Xiphosura", family: "Limulidae", habitat: "Shallow coastal sandy bays & mudflats", diet: "Benthic worms, clams & algae" }],
  [["snow crab", "chionoecetes opilio"], { common: "Snow Crab", scientific: "Chionoecetes opilio", rank: "Species", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Oregoniidae", habitat: "Cold North Atlantic & North Pacific continental shelves", diet: "Benthic invertebrates & polychaetes" }],
  [["fiddler crab", "fiddler crabs", "uca"], { common: "Fiddler Crabs (Genus Uca)", scientific: "Uca", rank: "Genus", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Ocypodidae", habitat: "Intertidal mudflats, salt marshes & mangrove swamps", diet: "Detritivores (microalgae & sediment microbes)" }],
  [["jellyfish", "scyphozoa"], { common: "True Jellyfish (Class Scyphozoa)", scientific: "Scyphozoa", rank: "Order", category: "invertebrates", className: "Scyphozoa", order: "Multiple Orders", family: "Multiple Families", habitat: "Coastal waters & open pelagic oceans worldwide", diet: "Carnivorous (zooplankton, crustaceans, small fish)" }],
  [["butterfly", "butterflies"], { common: "Butterflies (Clade Rhopalocera)", scientific: "Rhopalocera", rank: "Order", category: "insects", className: "Insecta", order: "Lepidoptera", family: "Papilionidae, Nymphalidae, Pieridae, Lycaenidae, Hesperiidae", habitat: "Meadows, tropical forests & alpine tundra worldwide", diet: "Larvae: host plants; Adults: nectar" }],
  [["monarch butterfly"], { common: "Monarch Butterfly", scientific: "Danaus plexippus", rank: "Species", category: "insects", className: "Insecta", order: "Lepidoptera", family: "Nymphalidae", habitat: "Meadows, prairies & highland overwintering forests", diet: "Herbivorous (milkweed host plants & nectar)" }],
  [["bee", "bees", "anthophila"], { common: "Bees (Clade Anthophila)", scientific: "Anthophila", rank: "Family", category: "insects", className: "Insecta", order: "Hymenoptera", family: "Multiple (7 Families: Apidae, Megachilidae, etc.)", habitat: "Meadows, forests, deserts & agricultural landscapes worldwide", diet: "Nectar & pollen" }],
  [["honey bee", "honeybee", "western honey bee"], { common: "Western Honey Bee", scientific: "Apis mellifera", rank: "Species", category: "insects", className: "Insecta", order: "Hymenoptera", family: "Apidae", habitat: "Meadows, orchards & woodlands", diet: "Nectar & pollen" }],
  [["ant", "ants", "formicidae"], { common: "Ants (Family Formicidae)", scientific: "Formicidae", rank: "Family", category: "insects", className: "Insecta", order: "Hymenoptera", family: "Formicidae", habitat: "Terrestrial soils, forests, deserts & canopies worldwide", diet: "Omnivorous, predatory, fungivorous & nectarivorous" }],
  [["wasp", "wasps", "vespidae"], { common: "Wasps & Hornets (Family Vespidae)", scientific: "Vespidae", rank: "Family", category: "insects", className: "Insecta", order: "Hymenoptera", family: "Vespidae", habitat: "Forests, meadows, savannas & urban habitats worldwide", diet: "Adults: nectar; Larvae: predatory insects" }],
  [["praying mantis", "mantis", "mantises"], { common: "Mantises (Order Mantodea)", scientific: "Mantodea", rank: "Order", category: "insects", className: "Insecta", order: "Mantodea", family: "Multiple (33 Families)", habitat: "Meadows, tropical canopies & warm shrublands", diet: "Ambush insectivores & carnivores" }],
  [["dragonfly", "dragonflies"], { common: "Dragonflies (Infraorder Anisoptera)", scientific: "Anisoptera", rank: "Order", category: "insects", className: "Insecta", order: "Odonata", family: "Aeshnidae, Libellulidae, Gomphidae & allies", habitat: "Freshwater ponds, marshes, streams & wetlands", diet: "Aerial insectivores" }],
  [["beetle", "beetles", "coleoptera"], { common: "Beetles (Order Coleoptera)", scientific: "Coleoptera", rank: "Order", category: "insects", className: "Insecta", order: "Coleoptera", family: "Multiple (180+ Families)", habitat: "Every terrestrial & freshwater habitat outside polar ice", diet: "Herbivorous, predatory, fungivorous & saprophagous" }],
  [["stag beetle"], { common: "European Stag Beetle", scientific: "Lucanus cervus", rank: "Species", category: "insects", className: "Insecta", order: "Coleoptera", family: "Lucanidae", habitat: "Deciduous oak woodlands", diet: "Larvae: decaying wood; Adults: tree sap" }],
  [["amur leopard", "panthera pardus orientalis"], { common: "Amur Leopard", scientific: "Panthera pardus orientalis", rank: "Subspecies", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Temperate broadleaf & mixed forests of the Russian Far East", diet: "Apex carnivore (roe deer, sika deer, wild boar)" }],
  [["siberian tiger", "amur tiger", "panthera tigris altaica"], { common: "Siberian (Amur) Tiger", scientific: "Panthera tigris altaica", rank: "Subspecies", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Boreal birch & Korean pine taiga forests", diet: "Apex carnivore (red deer, wild boar, moose)" }],
  [["snow leopard", "panthera uncia"], { common: "Snow Leopard", scientific: "Panthera uncia", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "High alpine & subalpine mountain ranges of Central Asia", diet: "Apex mountain carnivore (blue sheep, ibex, marmots)" }],
  [["mountain gorilla", "gorilla beringei beringei"], { common: "Mountain Gorilla", scientific: "Gorilla beringei beringei", rank: "Subspecies", category: "mammals", className: "Mammalia", order: "Primates", family: "Hominidae", habitat: "High-altitude Virunga & Bwindi cloud forests", diet: "Herbivorous (leaves, shoots, stems, bark)" }],
  [["grizzly bear", "ursus arctos horribilis"], { common: "Grizzly Bear", scientific: "Ursus arctos horribilis", rank: "Subspecies", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Ursidae", habitat: "North American montane forests, meadows & tundra", diet: "Omnivorous (salmon, berries, roots, ungulates)" }],
  [["axolotl", "ambystoma mexicanum"], { common: "Axolotl", scientific: "Ambystoma mexicanum", category: "amphibians", className: "Amphibia", order: "Urodela", family: "Ambystomatidae", habitat: "Freshwater lakes & canals of Xochimilco, Mexico", diet: "Carnivorous (worms, aquatic insects, small fish)" }],
  [["peregrine falcon", "falco peregrinus"], { common: "Peregrine Falcon", scientific: "Falco peregrinus", category: "birds", className: "Aves", order: "Falconiformes", family: "Falconidae", habitat: "Cliffs, coasts, tundra & urban skyscrapers worldwide", diet: "Avian carnivore (medium-sized birds caught mid-air)" }],
  [["mantis shrimp", "odontodactylus scyllarus"], { common: "Peacock Mantis Shrimp", scientific: "Odontodactylus scyllarus", category: "invertebrates", className: "Malacostraca", order: "Stomatopoda", family: "Odontodactylidae", habitat: "Tropical Indo-Pacific coral reef burrows", diet: "Carnivorous crusher (crabs, snails, bivalves)" }],
  [["dinosaur", "dinosaurs", "dinosauria"], { common: "Non-Avian Dinosaurs (Clade Dinosauria)", scientific: "Dinosauria", rank: "Order", category: "extinct", className: "Reptilia (Dinosauria)", order: "Saurischia & Ornithischia", family: "Multiple Families", habitat: "Mesozoic terrestrial continents globally (Triassic\u2013Cretaceous)", diet: "Herbivores, omnivores & apex theropod carnivores", isExtinct: true }],
  [["tyrannosaurus", "t rex", "t-rex", "tyrannosaurus rex"], { common: "Tyrannosaurus rex", scientific: "Tyrannosaurus rex", rank: "Species", category: "extinct", className: "Reptilia (Dinosauria)", order: "Saurischia", family: "Tyrannosauridae", habitat: "Late Cretaceous floodplains of western North America", diet: "Apex theropod carnivore", isExtinct: true }],
  [["triceratops"], { common: "Triceratops horridus", scientific: "Triceratops horridus", rank: "Species", category: "extinct", className: "Reptilia (Dinosauria)", order: "Ornithischia", family: "Ceratopsidae", habitat: "Late Cretaceous coastal plains of North America", diet: "Herbivorous browser", isExtinct: true }],
  [["woolly mammoth", "mammoth", "mammuthus primigenius"], { common: "Woolly Mammoth", scientific: "Mammuthus primigenius", rank: "Species", category: "extinct", className: "Mammalia", order: "Proboscidea", family: "Elephantidae", habitat: "Pleistocene mammoth steppe across Eurasia & North America", diet: "Herbivorous grazer (steppe grasses & sedges)", isExtinct: true }],
  [["dodo", "raphus cucullatus"], { common: "Dodo", scientific: "Raphus cucullatus", rank: "Species", category: "extinct", className: "Aves", order: "Columbiformes", family: "Columbidae", habitat: "Dry coastal forests of Mauritius", diet: "Frugivorous (fallen fruits, seeds, roots)", isExtinct: true }],
  [["tasmanian tiger", "thylacine", "thylacinus cynocephalus"], { common: "Thylacine (Tasmanian Tiger)", scientific: "Thylacinus cynocephalus", rank: "Species", category: "extinct", className: "Mammalia", order: "Dasyuromorphia", family: "Thylacinidae", habitat: "Eucalyptus forests, wetlands & grasslands of Tasmania", diet: "Carnivorous marsupial predator", isExtinct: true }],
  [["megalodon", "otodus megalodon"], { common: "Megalodon", scientific: "Otodus megalodon", rank: "Species", category: "extinct", className: "Chondrichthyes", order: "Lamniformes", family: "Otodontidae", habitat: "Miocene\u2013Pliocene warm & temperate oceans globally", diet: "Apex marine carnivore (baleen whales, seals)", isExtinct: true }],
  [["smilodon", "saber toothed tiger", "saber-toothed tiger"], { common: "Saber-toothed Cat (Smilodon fatalis)", scientific: "Smilodon fatalis", rank: "Species", category: "extinct", className: "Mammalia", order: "Carnivora", family: "Felidae", habitat: "Pleistocene grasslands & woodlands of the Americas", diet: "Apex ambush carnivore (bison, horses, ground sloths)", isExtinct: true }],
  [["boar", "wild boar", "sus scrofa"], { common: "Wild Boar", scientific: "Sus scrofa", rank: "Species", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Suidae", habitat: "Temperate woodlands, reedbeds & scrublands across Eurasia & North Africa", diet: "Omnivorous rooter (roots, acorns, tubers, small animals)" }],
  [["pig", "pigs", "hog", "hogs", "suidae"], { common: "Pigs & Boars (Family Suidae)", scientific: "Suidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Suidae", habitat: "Forests, savannas, shrublands & agricultural habitats", diet: "Omnivorous rooters and foragers" }],
  [["hare", "hares", "lepus"], { common: "Hares & Jackrabbits (Genus Lepus)", scientific: "Lepus", rank: "Genus", category: "mammals", className: "Mammalia", order: "Lagomorpha", family: "Leporidae", habitat: "Open grasslands, steppes, deserts & Arctic tundra", diet: "Herbivorous (grasses, twigs, bark, herbs)" }],
  [["hart", "stag", "red deer"], { common: "Red Deer", scientific: "Cervus elaphus", rank: "Species", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Cervidae", habitat: "European & Asian woodlands, moorlands and mountain meadows", diet: "Herbivorous grazer & browser" }],
  [["rat", "rats", "rattus"], { common: "Typical Rats (Genus Rattus)", scientific: "Rattus", rank: "Genus", category: "mammals", className: "Mammalia", order: "Rodentia", family: "Muridae", habitat: "Forests, grasslands, islands & urban habitats worldwide", diet: "Omnivorous opportunists" }],
  [["mouse", "mice", "house mouse"], { common: "House Mouse", scientific: "Mus musculus", rank: "Species", category: "mammals", className: "Mammalia", order: "Rodentia", family: "Muridae", habitat: "Meadows, scrublands & human dwellings globally", diet: "Omnivorous granivore (seeds, grains, insects)" }],
  [["mite", "mites", "acari"], { common: "Mites & Ticks (Subclass Acari)", scientific: "Acari", rank: "Order", category: "arachnids", className: "Arachnida", order: "Acari", family: "Multiple Families", habitat: "Soil, leaf litter, freshwater, marine & host ecosystems globally", diet: "Detritivorous, phytophagous, predatory & parasitic" }],
  [["crow", "crows", "raven", "ravens", "corvus"], { common: "Crows & Ravens (Genus Corvus)", scientific: "Corvus", rank: "Genus", category: "birds", className: "Aves", order: "Passeriformes", family: "Corvidae", habitat: "Forests, coastlines, cities & mountains worldwide", diet: "Highly intelligent omnivorous opportunists" }],
  [["fowl", "pheasant", "pheasants", "phasianidae"], { common: "Pheasants, Fowl & Partridges (Family Phasianidae)", scientific: "Phasianidae", rank: "Family", category: "birds", className: "Aves", order: "Galliformes", family: "Phasianidae", habitat: "Woodlands, grasslands, alpine slopes & farmlands", diet: "Seeds, grains, berries, shoots & insects" }],
  [["swan", "swans", "cygnus"], { common: "Swans (Genus Cygnus)", scientific: "Cygnus", rank: "Genus", category: "birds", className: "Aves", order: "Anseriformes", family: "Anatidae", habitat: "Lakes, slow rivers, wetlands & coastal estuaries", diet: "Herbivorous aquatic dabblers" }],
  [["goose", "geese", "anser"], { common: "True Geese (Genus Anser)", scientific: "Anser", rank: "Genus", category: "birds", className: "Aves", order: "Anseriformes", family: "Anatidae", habitat: "Wetlands, marshes, tundra & coastal meadows", diet: "Herbivorous grazers" }],
  [["toad", "toads", "bufonidae"], { common: "True Toads (Family Bufonidae)", scientific: "Bufonidae", rank: "Family", category: "amphibians", className: "Amphibia", order: "Anura", family: "Bufonidae", habitat: "Forests, grasslands, deserts & gardens worldwide (except Australia/polar)", diet: "Insectivorous" }],
  [["otter", "otters", "lutrinae"], { common: "Otters (Subfamily Lutrinae)", scientific: "Lutrinae", rank: "Family", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Mustelidae", habitat: "Freshwater rivers, lakes & coastal kelp forests", diet: "Piscivorous & crustacean predators" }],
  [["moose", "alces alces"], { common: "Moose (Eurasian Elk)", scientific: "Alces alces", rank: "Species", category: "mammals", className: "Mammalia", order: "Artiodactyla", family: "Cervidae", habitat: "Boreal forests, wetlands & taiga across the Northern Hemisphere", diet: "Herbivorous browser (willow, birch, aquatic macrophytes)" }],
  [["hyena", "hyenas", "hyaenidae"], { common: "Hyenas (Family Hyaenidae)", scientific: "Hyaenidae", rank: "Family", category: "mammals", className: "Mammalia", order: "Carnivora", family: "Hyaenidae", habitat: "African savannas, open woodlands & semi-arid steppes", diet: "Apex carnivores, bone-crushing scavengers & termitivores" }],
  [["python", "pythons", "pythonidae"], { common: "Pythons (Family Pythonidae)", scientific: "Pythonidae", rank: "Family", category: "reptiles", className: "Reptilia", order: "Squamata", family: "Pythonidae", habitat: "Rainforests, savannas & woodlands of Africa, Asia & Australia", diet: "Non-venomous ambush constrictor carnivores" }],
  [["cobra", "cobras", "naja"], { common: "True Cobras (Genus Naja)", scientific: "Naja", rank: "Genus", category: "reptiles", className: "Reptilia", order: "Squamata", family: "Elapidae", habitat: "Savannas, forests & farmlands of Africa and Asia", diet: "Venomous carnivores (rodents, amphibians, birds, other snakes)" }],
  [["squid", "squids", "teuthida"], { common: "Squids (Superorder Decapodiformes)", scientific: "Teuthida", rank: "Order", category: "invertebrates", className: "Cephalopoda", order: "Oegopsida & Myopsida", family: "Multiple Families", habitat: "Pelagic, coastal & abyssal oceans globally", diet: "Carnivorous (fish, crustaceans, other cephalopods)" }],
  [["lobster", "lobsters", "nephropidae"], { common: "True Lobsters (Family Nephropidae)", scientific: "Nephropidae", rank: "Family", category: "invertebrates", className: "Malacostraca", order: "Decapoda", family: "Nephropidae", habitat: "Rocky & muddy benthic ocean seafloors", diet: "Omnivorous carnivores & scavengers" }]
];
var COMMON_PLANT_HINTS = [
  [["mango", "mangoes", "mangos", "mangifera indica"], { common: "Mango", scientific: "Mangifera indica", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Anacardiaceae", habitat: "Tropical & subtropical lowland orchards and monsoon forests", diet: "Photosynthetic evergreen fruit tree (Fleshy stone fruit / drupe)", wikipediaTitle: "Mango" }],
  [["apple", "apples", "malus domestica"], { common: "Apple", scientific: "Malus domestica", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Temperate orchards & upland deciduous woodlands", diet: "Photosynthetic deciduous tree (Crisp pome fruit)", wikipediaTitle: "Apple" }],
  [["banana", "bananas", "musa acuminata"], { common: "Banana", scientific: "Musa acuminata", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Liliopsida", order: "Zingiberales", family: "Musaceae", habitat: "Humid tropical lowlands & rainforest margins", diet: "Photosynthetic giant herbaceous monocot (Botanical berry)", wikipediaTitle: "Banana" }],
  [["plantain", "plantains"], { common: "Cooking Banana (Plantain)", scientific: "Musa \xD7 paradisiaca", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Liliopsida", order: "Zingiberales", family: "Musaceae", habitat: "Humid tropical regions of Africa, Asia & Latin America", diet: "Photosynthetic giant herbaceous plant (Starchy fruit)", wikipediaTitle: "Plantain" }],
  [["orange", "oranges", "sweet orange", "citrus sinensis"], { common: "Sweet Orange", scientific: "Citrus \xD7 sinensis", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Rutaceae", habitat: "Subtropical & Mediterranean citrus groves", diet: "Photosynthetic evergreen tree (Hesperidium citrus fruit)", photoTaxon: "Citrus sinensis", wikipediaTitle: "Orange (fruit)" }],
  [["strawberry", "strawberries", "fragaria ananassa"], { common: "Garden Strawberry", scientific: "Fragaria \xD7 ananassa", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Temperate meadows & cultivated berry fields", diet: "Photosynthetic stoloniferous herb (Accessory aggregate fruit)", photoTaxon: "Fragaria ananassa", wikipediaTitle: "Strawberry" }],
  [["pineapple", "pineapples", "ananas comosus"], { common: "Pineapple", scientific: "Ananas comosus", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Liliopsida", order: "Poales", family: "Bromeliaceae", habitat: "Tropical savannas & warm well-drained plantations", diet: "CAM-photosynthetic terrestrial bromeliad (Coalesced multiple fruit)", wikipediaTitle: "Pineapple" }],
  [["watermelon", "watermelons", "citrullus lanatus"], { common: "Watermelon", scientific: "Citrullus lanatus", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Cucurbitales", family: "Cucurbitaceae", habitat: "Warm sandy river valleys & sunlit fields", diet: "Photosynthetic trailing vine (Pepo berry fruit)", wikipediaTitle: "Watermelon" }],
  [["avocado", "avocados", "persea americana"], { common: "Avocado", scientific: "Persea americana", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Laurales", family: "Lauraceae", habitat: "Subtropical & tropical montane cloud forests", diet: "Photosynthetic evergreen tree (Single-seeded lipid-rich berry)", wikipediaTitle: "Avocado" }],
  [["papaya", "papayas", "pawpaw", "carica papaya"], { common: "Papaya", scientific: "Carica papaya", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Brassicales", family: "Caricaceae", habitat: "Tropical lowlands & humid forest edges", diet: "Photosynthetic fast-growing herbaceous tree (Fleshy berry)", wikipediaTitle: "Papaya" }],
  [["guava", "guavas", "psidium guajava"], { common: "Common Guava", scientific: "Psidium guajava", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Myrtales", family: "Myrtaceae", habitat: "Tropical & subtropical woodlands and orchards", diet: "Photosynthetic evergreen shrub/tree (Aromatic berry)", wikipediaTitle: "Guava" }],
  [["coconut", "coconuts", "coconut palm", "cocos nucifera"], { common: "Coconut Palm", scientific: "Cocos nucifera", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Liliopsida", order: "Arecales", family: "Arecaceae", habitat: "Tropical sandy coastlines & oceanic islands", diet: "Photosynthetic feather palm (Fibrous drupe)", wikipediaTitle: "Coconut" }],
  [["grape", "grapes", "vitis vinifera"], { common: "Common Grapevine", scientific: "Vitis vinifera", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Vitales", family: "Vitaceae", habitat: "Mediterranean & temperate sunlit hillsides and vineyards", diet: "Photosynthetic climbing woody vine (True botanical berry)", wikipediaTitle: "Grape" }],
  [["pomegranate", "pomegranates", "punica granatum"], { common: "Pomegranate", scientific: "Punica granatum", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Myrtales", family: "Lythraceae", habitat: "Semi-arid Mediterranean, Iranian & South Asian orchards", diet: "Photosynthetic deciduous shrub/tree (Aril-filled berry)", wikipediaTitle: "Pomegranate" }],
  [["cherry", "cherries", "sweet cherry", "prunus avium"], { common: "Sweet Cherry", scientific: "Prunus avium", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Temperate deciduous woodlands & orchards", diet: "Photosynthetic deciduous tree (Stone drupe)", wikipediaTitle: "Cherry" }],
  [["peach", "peaches", "prunus persica"], { common: "Peach", scientific: "Prunus persica", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Warm temperate orchards & valleys", diet: "Photosynthetic deciduous tree (Velvety stone drupe)", wikipediaTitle: "Peach" }],
  [["pear", "pears", "pyrus communis"], { common: "European Pear", scientific: "Pyrus communis", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Temperate European & Asian orchards", diet: "Photosynthetic deciduous tree (Pome fruit)", wikipediaTitle: "Pear" }],
  [["plum", "plums", "prunus domestica"], { common: "European Plum", scientific: "Prunus domestica", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Temperate orchards & hedgerows", diet: "Photosynthetic deciduous tree (Stone drupe)", wikipediaTitle: "Plum" }],
  [["lemon", "lemons", "citrus limon"], { common: "Lemon", scientific: "Citrus limon", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Rutaceae", habitat: "Subtropical & Mediterranean frost-free groves", diet: "Photosynthetic evergreen citrus tree (Acidic hesperidium)", wikipediaTitle: "Lemon" }],
  [["lime", "limes", "key lime", "citrus aurantiifolia"], { common: "Key Lime", scientific: "Citrus \xD7 aurantiifolia", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Rutaceae", habitat: "Tropical & warm subtropical citrus orchards", diet: "Photosynthetic evergreen citrus tree (Hesperidium fruit)", photoTaxon: "Citrus aurantiifolia", wikipediaTitle: "Key lime" }],
  [["kiwifruit", "kiwi fruit", "actinidia deliciosa"], { common: "Kiwifruit", scientific: "Actinidia deliciosa", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Ericales", family: "Actinidiaceae", habitat: "Temperate montane forests & trellised orchards", diet: "Photosynthetic deciduous woody vine (Fuzzy botanical berry)", wikipediaTitle: "Kiwifruit" }],
  [["fig", "figs", "ficus carica"], { common: "Common Fig", scientific: "Ficus carica", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Moraceae", habitat: "Mediterranean & Middle Eastern rocky hillsides and orchards", diet: "Photosynthetic deciduous tree (Syconium multiple fruit)", wikipediaTitle: "Fig" }],
  [["date palm", "dates", "date fruit", "phoenix dactylifera"], { common: "Date Palm", scientific: "Phoenix dactylifera", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Liliopsida", order: "Arecales", family: "Arecaceae", habitat: "Arid desert oases of North Africa & the Middle East", diet: "Photosynthetic desert palm (Sweet stone drupe)", wikipediaTitle: "Date palm" }],
  [["blueberry", "blueberries", "vaccinium corymbosum"], { common: "Northern Highbush Blueberry", scientific: "Vaccinium corymbosum", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Ericales", family: "Ericaceae", habitat: "Acidic bogs, heathlands & cool temperate berry farms", diet: "Photosynthetic deciduous shrub (True botanical berry)", wikipediaTitle: "Blueberry" }],
  [["raspberry", "raspberries", "rubus idaeus"], { common: "Red Raspberry", scientific: "Rubus idaeus", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Cool temperate forest clearings & hedgerows", diet: "Photosynthetic thorny bramble (Aggregate drupelet fruit)", wikipediaTitle: "Raspberry" }],
  [["blackberry", "blackberries", "rubus fruticosus"], { common: "Blackberry", scientific: "Rubus fruticosus", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Temperate woodland margins & scrub", diet: "Photosynthetic bramble shrub (Aggregate drupelet fruit)", wikipediaTitle: "Blackberry" }],
  [["passion fruit", "passionfruit", "passiflora edulis"], { common: "Passion Fruit", scientific: "Passiflora edulis", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Malpighiales", family: "Passifloraceae", habitat: "Subtropical & tropical forests and trellises", diet: "Photosynthetic tendril-climbing vine (Aromatic berry)", wikipediaTitle: "Passiflora edulis" }],
  [["dragon fruit", "dragonfruit", "pitaya", "selenicereus undatus"], { common: "Dragon Fruit (Pitaya)", scientific: "Selenicereus undatus", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Caryophyllales", family: "Cactaceae", habitat: "Tropical dry forests & warm sunlit trellises", diet: "CAM-photosynthetic climbing cactus (Night-blooming berry)", wikipediaTitle: "Pitaya" }],
  [["lychee", "litchi", "litchi chinensis"], { common: "Lychee", scientific: "Litchi chinensis", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Sapindaceae", habitat: "Subtropical humid river valleys of southern China & Asia", diet: "Photosynthetic evergreen tree (Arillate drupe)", wikipediaTitle: "Lychee" }],
  [["jackfruit", "artocarpus heterophyllus"], { common: "Jackfruit", scientific: "Artocarpus heterophyllus", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Moraceae", habitat: "Tropical evergreen forests of South & Southeast Asia", diet: "Photosynthetic cauliflorous tree (Largest tree-borne syncarp fruit)", wikipediaTitle: "Jackfruit" }],
  [["soursop", "graviola", "annona muricata"], { common: "Soursop (Graviola)", scientific: "Annona muricata", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Magnoliales", family: "Annonaceae", habitat: "Humid Neotropical & tropical lowland orchards", diet: "Photosynthetic broadleaf evergreen tree (Spiny syncarp fruit)", wikipediaTitle: "Soursop" }],
  [["cashew", "cashew apple", "anacardium occidentale"], { common: "Cashew Tree", scientific: "Anacardium occidentale", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Anacardiaceae", habitat: "Tropical coastal savannas & sandy woodlands", diet: "Photosynthetic evergreen tree (Drupe nut & fleshy cashew apple)", wikipediaTitle: "Cashew" }],
  [["cocoa", "cacao", "theobroma cacao"], { common: "Cacao Tree (Cocoa)", scientific: "Theobroma cacao", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Malvales", family: "Malvaceae", habitat: "Shaded understory of humid tropical rainforests", diet: "Photosynthetic understory tree (Cauliflorous cacao pods)", wikipediaTitle: "Theobroma cacao" }],
  [["tomato", "tomatoes", "solanum lycopersicum"], { common: "Tomato", scientific: "Solanum lycopersicum", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Solanales", family: "Solanaceae", habitat: "Warm sunlit gardens, Andean foothills & greenhouses", diet: "Photosynthetic herbaceous vine (Botanical berry)", wikipediaTitle: "Tomato" }],
  [["cucumber", "cucumbers", "cucumis sativus"], { common: "Cucumber", scientific: "Cucumis sativus", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Cucurbitales", family: "Cucurbitaceae", habitat: "Warm cultivated trellises & tropical foothills", diet: "Photosynthetic creeping vine (Cylindrical pepo berry)", wikipediaTitle: "Cucumber" }],
  [["pumpkin", "pumpkins", "cucurbita pepo"], { common: "Pumpkin & Squash", scientific: "Cucurbita pepo", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Cucurbitales", family: "Cucurbitaceae", habitat: "Sunny temperate & subtropical agricultural fields", diet: "Photosynthetic trailing vine (Large ribbed pepo fruit)", wikipediaTitle: "Pumpkin" }],
  [["grapefruit", "grapefruits", "citrus paradisi"], { common: "Grapefruit", scientific: "Citrus \xD7 paradisi", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Rutaceae", habitat: "Subtropical Caribbean & warm coastal groves", diet: "Photosynthetic evergreen citrus tree (Large hesperidium)", photoTaxon: "Citrus paradisi", wikipediaTitle: "Grapefruit" }],
  [["tangerine", "mandarin", "mandarin orange", "citrus reticulata"], { common: "Mandarin Orange & Tangerine", scientific: "Citrus reticulata", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Rutaceae", habitat: "Subtropical Asian & Mediterranean orchards", diet: "Photosynthetic evergreen citrus tree (Easy-peel hesperidium)", wikipediaTitle: "Mandarin orange" }],
  [["melon", "cantaloupe", "muskmelon", "cucumis melo"], { common: "Cantaloupe (Muskmelon)", scientific: "Cucumis melo", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Cucurbitales", family: "Cucurbitaceae", habitat: "Warm arid-sunny valleys & sandy soils", diet: "Photosynthetic trailing vine (Aromatic pepo fruit)", wikipediaTitle: "Muskmelon" }],
  [["apricot", "apricots", "prunus armeniaca"], { common: "Apricot", scientific: "Prunus armeniaca", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Continental temperate valleys & sunny hillsides", diet: "Photosynthetic deciduous tree (Golden stone drupe)", wikipediaTitle: "Apricot" }],
  [["durian", "durio zibethinus"], { common: "Durian", scientific: "Durio zibethinus", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Malvales", family: "Malvaceae", habitat: "Equatorial Southeast Asian rainforests & orchards", diet: "Photosynthetic emergent rainforest tree (Thorned aromatic capsule fruit)", wikipediaTitle: "Durian" }],
  [["rambutan", "nephelium lappaceum"], { common: "Rambutan", scientific: "Nephelium lappaceum", rank: "Species", kingdom: "Plantae", category: "fruits", className: "Magnoliopsida", order: "Sapindales", family: "Sapindaceae", habitat: "Humid equatorial Southeast Asian lowlands", diet: "Photosynthetic tropical tree (Hairy red aril fruit)", wikipediaTitle: "Rambutan" }],
  [["sunflower", "sunflowers", "common sunflower", "helianthus annuus"], { common: "Common Sunflower", scientific: "Helianthus annuus", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Asterales", family: "Asteraceae", habitat: "Sun-drenched North American prairies & global farmlands", diet: "Photosynthetic annual heliotropic forb", wikipediaTitle: "Common sunflower" }],
  [["venus flytrap", "dionaea muscipula"], { common: "Venus Flytrap", scientific: "Dionaea muscipula", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Caryophyllales", family: "Droseraceae", habitat: "Nitrogen-poor subtropical coastal bogs of the Carolinas", diet: "Photosynthetic carnivorous plant (supplements nitrogen via insects)", wikipediaTitle: "Venus flytrap" }],
  [["aloe vera", "aloe", "aloe barbadensis"], { common: "Aloe Vera", scientific: "Aloe vera", rank: "Species", kingdom: "Plantae", category: "plants", className: "Liliopsida", order: "Asparagales", family: "Asphodelaceae", habitat: "Arid rocky slopes, dry scrublands & desert gardens", diet: "CAM-photosynthetic drought-tolerant leaf succulent", wikipediaTitle: "Aloe vera" }],
  [["baobab", "african baobab", "adansonia digitata"], { common: "African Baobab", scientific: "Adansonia digitata", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Malvales", family: "Malvaceae", habitat: "Sub-Saharan African dry savannas & bushveld", diet: "Photosynthetic deciduous pachycaul tree", wikipediaTitle: "Adansonia digitata" }],
  [["oak", "english oak", "oak tree", "quercus robur"], { common: "English Oak", scientific: "Quercus robur", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Fagales", family: "Fagaceae", habitat: "Temperate European broadleaf forests & parklands", diet: "Photosynthetic deciduous canopy tree (Acorn-bearing)", wikipediaTitle: "Quercus robur" }],
  [["rose", "roses", "rosa"], { common: "Roses (Genus Rosa)", scientific: "Rosa", rank: "Genus", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Rosales", family: "Rosaceae", habitat: "Temperate thickets, hedgerows & gardens worldwide", diet: "Photosynthetic perennial woody shrubs & climbers", wikipediaTitle: "Rose" }],
  [["hibiscus", "hibiscus rosa-sinensis"], { common: "Shoe-black Plant (Hibiscus)", scientific: "Hibiscus rosa-sinensis", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Malvales", family: "Malvaceae", habitat: "Tropical & subtropical sunlit gardens and forest margins", diet: "Photosynthetic evergreen flowering shrub", wikipediaTitle: "Hibiscus rosa-sinensis" }],
  [["orchid", "orchids", "orchidaceae"], { common: "Orchids (Family Orchidaceae)", scientific: "Orchidaceae", rank: "Family", kingdom: "Plantae", category: "plants", className: "Liliopsida", order: "Asparagales", family: "Orchidaceae", habitat: "Tropical rainforest canopies (epiphytic) & temperate meadows globally", diet: "Photosynthetic with obligate mycorrhizal seedling symbiosis", wikipediaTitle: "Orchid" }],
  [["bamboo", "bamboos", "bambusoideae"], { common: "Bamboo (Subfamily Bambusoideae)", scientific: "Bambusoideae", rank: "Family", kingdom: "Plantae", category: "plants", className: "Liliopsida", order: "Poales", family: "Poaceae", habitat: "Subtropical & tropical montane forests of Asia, Africa & the Americas", diet: "Fast-growing photosynthetic woody grass", wikipediaTitle: "Bamboo" }],
  [["cactus", "cacti", "cactaceae"], { common: "Cacti (Family Cactaceae)", scientific: "Cactaceae", rank: "Family", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Caryophyllales", family: "Cactaceae", habitat: "Arid deserts & semi-arid scrublands of the Americas", diet: "CAM-photosynthetic stem succulents", wikipediaTitle: "Cactus" }],
  [["lavender", "lavandula angustifolia"], { common: "English Lavender", scientific: "Lavandula angustifolia", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Lamiales", family: "Lamiaceae", habitat: "Rocky sunny Mediterranean mountains & dry chalk slopes", diet: "Photosynthetic aromatic perennial subshrub", wikipediaTitle: "Lavandula angustifolia" }],
  [["neem", "neem tree", "azadirachta indica"], { common: "Neem Tree", scientific: "Azadirachta indica", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Sapindales", family: "Meliaceae", habitat: "Semi-arid tropical savannas & dry deciduous forests", diet: "Photosynthetic drought-hardy evergreen mahogany-family tree", wikipediaTitle: "Azadirachta indica" }],
  [["moringa", "moringa oleifera", "drumstick tree"], { common: "Moringa (Drumstick Tree)", scientific: "Moringa oleifera", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Brassicales", family: "Moringaceae", habitat: "Semi-arid tropical & subtropical foothills and savannas", diet: "Photosynthetic fast-growing deciduous tree", wikipediaTitle: "Moringa oleifera" }],
  [["cassava", "yuca", "manihot esculenta"], { common: "Cassava", scientific: "Manihot esculenta", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Malpighiales", family: "Euphorbiaceae", habitat: "Tropical & subtropical farms across Africa, South America & Asia", diet: "Photosynthetic woody shrub storing starch in root tubers", wikipediaTitle: "Cassava" }],
  [["maize", "corn", "zea mays"], { common: "Maize (Corn)", scientific: "Zea mays", rank: "Species", kingdom: "Plantae", category: "plants", className: "Liliopsida", order: "Poales", family: "Poaceae", habitat: "Temperate & tropical agricultural plains globally", diet: "C4-photosynthetic annual cereal grass", wikipediaTitle: "Maize" }],
  [["rice", "oryza sativa"], { common: "Asian Rice", scientific: "Oryza sativa", rank: "Species", kingdom: "Plantae", category: "plants", className: "Liliopsida", order: "Poales", family: "Poaceae", habitat: "Flooded river deltas, terraced paddies & warm wetlands", diet: "Photosynthetic semi-aquatic cereal grass", wikipediaTitle: "Rice" }],
  [["coffee", "coffee plant", "coffea arabica"], { common: "Arabica Coffee Plant", scientific: "Coffea arabica", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Gentianales", family: "Rubiaceae", habitat: "Shaded tropical highland cloud forests (1,000\u20132,000 m)", diet: "Photosynthetic understory evergreen shrub (Cherry drupe berries)", wikipediaTitle: "Coffea arabica" }],
  [["lotus", "sacred lotus", "nelumbo nucifera"], { common: "Sacred Lotus", scientific: "Nelumbo nucifera", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Proteales", family: "Nelumbonaceae", habitat: "Calm freshwater ponds, lakes & river floodplains", diet: "Photosynthetic aquatic perennial herb", wikipediaTitle: "Nelumbo nucifera" }],
  [["tulip", "tulips", "tulipa"], { common: "Tulips (Genus Tulipa)", scientific: "Tulipa", rank: "Genus", kingdom: "Plantae", category: "plants", className: "Liliopsida", order: "Liliales", family: "Liliaceae", habitat: "Central Asian steppes, mountain slopes & temperate gardens", diet: "Photosynthetic spring-blooming bulbous perennial", wikipediaTitle: "Tulip" }],
  [["dandelion", "dandelions", "taraxacum officinale"], { common: "Common Dandelion", scientific: "Taraxacum officinale", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Asterales", family: "Asteraceae", habitat: "Temperate meadows, lawns, roadsides & pastures worldwide", diet: "Photosynthetic herbaceous taproot perennial", wikipediaTitle: "Taraxacum officinale" }],
  [["fern", "ferns", "polypodiopsida"], { common: "Ferns (Class Polypodiopsida)", scientific: "Polypodiopsida", rank: "Order", kingdom: "Plantae", category: "plants", className: "Polypodiopsida", order: "Polypodiales", family: "Multiple Families", habitat: "Moist shaded forest floors, ravines & cloud-forest epiphytic branches", diet: "Photosynthetic vascular spore-reproducing plants", wikipediaTitle: "Fern" }],
  [["pine", "pine tree", "pinus"], { common: "Pines (Genus Pinus)", scientific: "Pinus", rank: "Genus", kingdom: "Plantae", category: "plants", className: "Pinopsida", order: "Pinales", family: "Pinaceae", habitat: "Northern Hemisphere boreal, montane & coastal forests", diet: "Photosynthetic evergreen resinous conifers", wikipediaTitle: "Pine" }],
  [["giant sequoia", "sequoiadendron giganteum"], { common: "Giant Sequoia", scientific: "Sequoiadendron giganteum", rank: "Species", kingdom: "Plantae", category: "plants", className: "Pinopsida", order: "Pinales", family: "Cupressaceae", habitat: "Western slopes of the Sierra Nevada mountains, California", diet: "Photosynthetic ancient conifer (world\u2019s largest single tree by volume)", wikipediaTitle: "Sequoiadendron giganteum" }],
  [["ginkgo", "ginkgo biloba", "maidenhair tree"], { common: "Ginkgo Biloba", scientific: "Ginkgo biloba", rank: "Species", kingdom: "Plantae", category: "plants", className: "Ginkgoopsida", order: "Ginkgoales", family: "Ginkgoaceae", habitat: "Temperate montane valleys & ancient temple groves", diet: "Photosynthetic living-fossil gymnosperm tree", wikipediaTitle: "Ginkgo biloba" }],
  [["sensitive plant", "mimosa pudica", "touch-me-not"], { common: "Sensitive Plant (Touch-Me-Not)", scientific: "Mimosa pudica", rank: "Species", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Fabales", family: "Fabaceae", habitat: "Sunny tropical roadsides, meadows & forest clearings", diet: "Photosynthetic thigmonastic nitrogen-fixing herb", wikipediaTitle: "Mimosa pudica" }],
  [["pitcher plant", "tropical pitcher plant", "nepenthes"], { common: "Tropical Pitcher Plants (Genus Nepenthes)", scientific: "Nepenthes", rank: "Genus", kingdom: "Plantae", category: "plants", className: "Magnoliopsida", order: "Caryophyllales", family: "Nepenthaceae", habitat: "Nutrient-poor tropical rainforests & mossy cloud peaks", diet: "Photosynthetic carnivorous pitfall-trap vines", wikipediaTitle: "Nepenthes" }],
  [["monstera", "swiss cheese plant", "monstera deliciosa"], { common: "Monstera Deliciosa", scientific: "Monstera deliciosa", rank: "Species", kingdom: "Plantae", category: "plants", className: "Liliopsida", order: "Alismatales", family: "Araceae", habitat: "Humid Central American tropical rainforest trunks", diet: "Photosynthetic hemiepiphytic climbing vine (edible spadix fruit)", wikipediaTitle: "Monstera deliciosa" }]
];
function resolveCommonAnimalHint(rawQuery) {
  const q = rawQuery.trim().toLowerCase().replace(/[^a-z\s-]/g, "");
  if (!q || q.length < 2) return null;
  const variants = /* @__PURE__ */ new Set([q]);
  if (q.endsWith("ies") && q.length > 4) {
    variants.add(`${q.slice(0, -3)}y`);
  }
  if (q.endsWith("es") && q.length > 4) {
    variants.add(q.slice(0, -2));
  }
  if (q.endsWith("s") && q.length > 3) {
    variants.add(q.slice(0, -1));
  } else {
    variants.add(`${q}s`);
    variants.add(`${q}es`);
  }
  for (const [keys, hint] of COMMON_ANIMAL_HINTS) {
    if (keys.some((k) => variants.has(k))) return hint;
  }
  return null;
}
function resolveCommonPlantHint(rawQuery, allowHomonymKiwi = false) {
  const q = rawQuery.trim().toLowerCase().replace(/[^a-z\s-]/g, "");
  if (!q || q.length < 2) return null;
  if (allowHomonymKiwi && (q === "kiwi" || q === "kiwis")) {
    return COMMON_PLANT_HINTS.find(([keys]) => keys.includes("kiwifruit"))?.[1] || null;
  }
  const variants = /* @__PURE__ */ new Set([q]);
  if (q.endsWith("ies") && q.length > 4) {
    variants.add(`${q.slice(0, -3)}y`);
  }
  if (q.endsWith("es") && q.length > 4) {
    variants.add(q.slice(0, -2));
  }
  if (q.endsWith("s") && q.length > 3) {
    variants.add(q.slice(0, -1));
  } else {
    variants.add(`${q}s`);
    variants.add(`${q}es`);
  }
  for (const [keys, hint] of COMMON_PLANT_HINTS) {
    if (keys.some((k) => variants.has(k))) return hint;
  }
  return null;
}
function extractCleanEnglishVernacular(record, sciFallback) {
  const candidates = [];
  if (Array.isArray(record?.vernacularNames)) {
    for (const v of record.vernacularNames) {
      const lang = String(v?.language || "").trim().toLowerCase();
      if ((lang === "eng" || lang === "en") && v?.vernacularName) {
        candidates.push(String(v.vernacularName).trim());
      }
    }
  }
  if (record?.vernacularName) {
    const raw = String(record.vernacularName).trim();
    if (/^[A-Za-z0-9\s'’.,()-]+$/.test(raw)) {
      candidates.push(raw);
    }
  }
  for (const c of candidates) {
    if (c && /^[A-Za-z0-9\s'’.,()-]+$/.test(c)) {
      return c;
    }
  }
  return sciFallback;
}
function filterSpeciesByFocus(items, hint) {
  if (!hint?.strictFocus || !Array.isArray(items) || items.length === 0) {
    return { matching: items || [], excludedAsRelated: [] };
  }
  const { includeCommonTerms, includeGenera, excludeCommonTerms, excludeGenera } = hint.strictFocus;
  const incGenusSet = new Set((includeGenera || []).map((g) => g.toLowerCase()));
  const excGenusSet = new Set((excludeGenera || []).map((g) => g.toLowerCase()));
  const hasToken = (text, term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z])${escaped}(s|es)?($|[^a-z])`, "i").test(text);
  };
  const matching = [];
  const excludedAsRelated = [];
  for (const item of items) {
    const sci = String(item.scientificName || "").trim();
    const common = String(item.commonName || "").trim();
    const genus = String(item.genus || sci.split(/\s+/)[0] || "").trim().toLowerCase();
    const searchable = `${common} ${sci}`.toLowerCase();
    if (excGenusSet.has(genus)) {
      excludedAsRelated.push(item);
      continue;
    }
    const matchesAllowedGenus = incGenusSet.has(genus);
    const matchesAllowedCommon = Array.isArray(includeCommonTerms) && includeCommonTerms.some((t) => hasToken(common, t));
    if (matchesAllowedGenus) {
      matching.push(item);
      continue;
    }
    if (!matchesAllowedCommon && Array.isArray(excludeCommonTerms) && excludeCommonTerms.some((t) => hasToken(common, t))) {
      excludedAsRelated.push(item);
      continue;
    }
    if (incGenusSet.size > 0 || includeCommonTerms && includeCommonTerms.length > 0) {
      if (!matchesAllowedCommon && !(Array.isArray(includeCommonTerms) && includeCommonTerms.some((t) => hasToken(searchable, t)))) {
        excludedAsRelated.push(item);
        continue;
      }
    }
    matching.push(item);
  }
  return { matching, excludedAsRelated };
}
function mergeRelatedSuggestions(existing = [], hint, excludedItems = []) {
  const map = /* @__PURE__ */ new Map();
  const seenCommon = /* @__PURE__ */ new Set();
  const addUnique = (entry) => {
    const sci = String(entry?.scientificName || "").trim();
    const common = String(entry?.commonName || sci).trim();
    if (!sci) return;
    const sciKey = sci.toLowerCase();
    const comKey = common.toLowerCase().replace(/[’']/g, "");
    if (map.has(sciKey) || comKey && comKey !== sciKey && seenCommon.has(comKey)) return;
    map.set(sciKey, {
      scientificName: sci,
      commonName: common,
      rank: entry.rank || "Species",
      relationship: String(entry.relationship || "Closely related taxon"),
      iucnStatus: String(entry.iucnStatus || "LC"),
      wikipediaUrl: entry.wikipediaUrl,
      imageUrl: entry.imageUrl
    });
    if (comKey) seenCommon.add(comKey);
  };
  for (const rel of Array.isArray(existing) ? existing : []) {
    addUnique(rel);
  }
  if (hint?.strictFocus?.relatedSuggestions) {
    for (const s of hint.strictFocus.relatedSuggestions) {
      addUnique(s);
    }
  }
  for (const ex of excludedItems) {
    if (map.size >= 8) break;
    const sci = String(ex?.scientificName || "").trim();
    const common = String(ex?.commonName || "").trim();
    if (!sci || !common || common === sci || !/^[A-Za-z0-9\s'’.,()-]+$/.test(common)) continue;
    addUnique({
      scientificName: sci,
      commonName: common,
      rank: "Species",
      relationship: `Related species in ${ex.family || hint?.family || "the same taxonomic group"}`,
      iucnStatus: ex.iucnStatus || "LC"
    });
  }
  return Array.from(map.values()).slice(0, 8);
}
var DOSSIER_CACHE = /* @__PURE__ */ new Map();
var MEDIA_CACHE = /* @__PURE__ */ new Map();
var VIDEO_CACHE = /* @__PURE__ */ new Map();
var SUGGEST_CACHE = /* @__PURE__ */ new Map();
var ALL_SPECIES_CACHE = /* @__PURE__ */ new Map();
var AUDIO_CACHE = /* @__PURE__ */ new Map();
var GEO_RANGE_CACHE = /* @__PURE__ */ new Map();
var ATLAS_DOSSIER_CACHE = /* @__PURE__ */ new Map();
function getCached(map, key) {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    map.delete(key);
    return null;
  }
  return hit.value;
}
function setCached(map, key, value, ttlMs, maxEntries = 300) {
  if (map.size >= maxEntries) {
    const firstKey = map.keys().next().value;
    if (firstKey !== void 0) map.delete(firstKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}
var WIKI_FETCH_HEADERS = {
  "User-Agent": "SciVerse-AnimalEncyclopedia/1.0 (https://sciverse.app)",
  "Api-User-Agent": "SciVerse-AnimalEncyclopedia/1.0 (https://sciverse.app)",
  Accept: "application/json"
};
var MODEL_COOLDOWN_UNTIL = /* @__PURE__ */ new Map();
function isModelQuotaCooled(model) {
  const until = MODEL_COOLDOWN_UNTIL.get(model);
  if (!until) return false;
  if (Date.now() > until) {
    MODEL_COOLDOWN_UNTIL.delete(model);
    return false;
  }
  return true;
}
function recordModelFailure(context, model, err) {
  const msg = String(err?.message || err || "");
  const isQuota = /429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit/i.test(msg) || Number(err?.status) === 429;
  if (isQuota) {
    MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 15 * 60 * 1e3);
    console.warn(`[Animals API] ${context} ${model} quota-limited (429); cooling down fallback.`);
    return;
  }
  console.warn(`[Animals API] ${context} ${model} failed: ${msg.slice(0, 120)}`);
}
async function fetchJsonWithTimeout(url, timeoutMs = 2400) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: WIKI_FETCH_HEADERS });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function queryGbifSingleTerm(term, hint, kingdom = "Animalia") {
  const encoded = encodeURIComponent(term);
  const higherTaxonKey = kingdom === "Plantae" ? 6 : 1;
  const targetKingdomLower = kingdom.toLowerCase();
  const [vernacularData, searchData, matchData, suggestData] = await Promise.all([
    fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/search?q=${encoded}&qField=VERNACULAR&highertaxonKey=${higherTaxonKey}&status=ACCEPTED&limit=8`,
      3500
    ),
    fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/search?q=${encoded}&highertaxonKey=${higherTaxonKey}&status=ACCEPTED&limit=10`,
      3500
    ),
    fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/match?name=${encoded}&kingdom=${kingdom}&verbose=true`,
      3500
    ),
    fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/suggest?q=${encoded}&highertaxonKey=${higherTaxonKey}&limit=6`,
      3500
    )
  ]);
  const termLower = term.trim().toLowerCase();
  const termWords = termLower.split(/[\s-]+/).filter((w) => w.length >= 2);
  const expectedClassLower = (hint?.className || "").trim().toLowerCase();
  const expectedOrderLower = (hint?.order || "").trim().toLowerCase();
  const isGroupExpected = Boolean(hint?.rank && ["Order", "Family", "Genus"].includes(hint.rank));
  const isSingleScientificLookup = Boolean(hint?.scientific && hint.scientific.toLowerCase() === termLower && !termLower.includes(" "));
  const matchesExpectedClass = (item) => {
    if (!hint) return true;
    const cls = String(item.class || "").trim().toLowerCase();
    const ord = String(item.order || "").trim().toLowerCase();
    if (expectedClassLower && cls && !expectedClassLower.includes(cls) && !cls.includes(expectedClassLower)) {
      if (expectedOrderLower && ord && (expectedOrderLower.includes(ord) || ord.includes(expectedOrderLower))) return true;
      return false;
    }
    return true;
  };
  const matchesTermStrictly = (item) => {
    if (!matchesExpectedClass(item)) return false;
    const canonLower = String(item.canonicalName || item.scientificName || "").trim().toLowerCase();
    const itemRank = String(item.rank || "").toUpperCase();
    if (isSingleScientificLookup && (itemRank === "SPECIES" || itemRank === "SUBSPECIES" || itemRank === "VARIETY") && canonLower.includes(` ${termLower}`)) {
      return false;
    }
    const names = [
      item.canonicalName,
      item.scientificName,
      item.vernacularName,
      ...Array.isArray(item.vernacularNames) ? item.vernacularNames.map((v) => v.vernacularName) : []
    ].filter(Boolean).map((s) => String(s).toLowerCase());
    if (names.length === 0) return false;
    return names.some((n) => {
      if (n === termLower || n.startsWith(termLower)) return true;
      const tokens = n.split(/[\s(),/-]+/).filter(Boolean);
      return termWords.some((tw) => tokens.some((tok) => tok === tw || tw.length >= 4 && tok.startsWith(tw)));
    });
  };
  const vernResults = (Array.isArray(vernacularData?.results) ? vernacularData.results : []).filter(matchesTermStrictly);
  const rawResults = (Array.isArray(searchData?.results) ? searchData.results : []).filter(matchesTermStrictly);
  const suggestResults = (Array.isArray(suggestData) ? suggestData : []).filter(matchesTermStrictly);
  const mergedResults = [...vernResults, ...rawResults, ...suggestResults];
  const animalResults = mergedResults.filter(
    (item) => ((item.kingdom || "").toLowerCase() === targetKingdomLower || !item.kingdom) && matchesExpectedClass(item)
  );
  let primary = null;
  const acceptedMatchRanks = /* @__PURE__ */ new Set([
    "SUBSPECIES",
    "VARIETY",
    "SPECIES",
    "GENUS",
    "FAMILY",
    "ORDER",
    "INFRAORDER",
    "SUBORDER",
    "SUPERFAMILY",
    "CLASS"
  ]);
  const matchCandidates = [
    ...matchData ? [matchData] : [],
    ...Array.isArray(matchData?.alternatives) ? matchData.alternatives : []
  ];
  const exactMatchHit = matchCandidates.find((m) => {
    const mr = String(m?.rank || "").toUpperCase();
    const mc = String(m?.canonicalName || m?.scientificName || "").trim().toLowerCase();
    return m?.matchType === "EXACT" && acceptedMatchRanks.has(mr) && (m?.kingdom || "").toLowerCase() === targetKingdomLower && mc === termLower && matchesExpectedClass(m);
  });
  if (exactMatchHit) {
    primary = {
      ...exactMatchHit,
      key: exactMatchHit.key || exactMatchHit.usageKey
    };
  }
  if (!primary && animalResults.length > 0) {
    primary = animalResults.find((r) => String(r.canonicalName || "").trim().toLowerCase() === termLower) || null;
  }
  if (!primary && vernResults.length > 0 && !isGroupExpected) {
    primary = vernResults.find((r) => String(r.vernacularName || "").trim().toLowerCase() === termLower) || vernResults.find((r) => (r.rank || "").toUpperCase() === "SPECIES") || vernResults.find((r) => (r.rank || "").toUpperCase() === "SUBSPECIES") || vernResults[0];
  }
  if (!primary && animalResults.length > 0) {
    primary = isGroupExpected ? animalResults.find((r) => ["ORDER", "INFRAORDER", "SUBORDER", "SUPERFAMILY", "FAMILY", "GENUS"].includes((r.rank || "").toUpperCase())) || animalResults.find((r) => (r.canonicalName || r.scientificName || "").toLowerCase() !== targetKingdomLower) || null : animalResults.find((r) => (r.rank || "").toUpperCase() === "SPECIES") || animalResults.find((r) => (r.rank || "").toUpperCase() === "GENUS") || animalResults.find((r) => (r.rank || "").toUpperCase() === "SUBSPECIES") || animalResults.find((r) => (r.canonicalName || r.scientificName || "").toLowerCase() !== targetKingdomLower) || null;
  }
  return { primary, animalResults };
}
async function queryGbifAnimals(query, hint, kingdom = "Animalia") {
  const candidates = [query];
  if (hint) {
    candidates.unshift(hint.scientific);
  } else if (query.toLowerCase().endsWith("s") && query.length > 4) {
    candidates.push(query.slice(0, -1));
  }
  let primary = null;
  let animalResults = [];
  for (const term of candidates) {
    const res = await queryGbifSingleTerm(term, hint, kingdom);
    if (res.animalResults.length > 0) animalResults = res.animalResults;
    if (res.primary) {
      primary = res.primary;
      break;
    }
  }
  let childrenSubspecies = [];
  if (primary?.key && Number(primary.key) > 1) {
    const pRank = String(primary.rank || "").toUpperCase();
    const isHigherGroup = ["CLASS", "ORDER", "FAMILY", "GENUS"].includes(pRank);
    const [childData, spData] = await Promise.all([
      fetchJsonWithTimeout(`https://api.gbif.org/v1/species/${primary.key}/children?limit=40`, 3e3),
      isHigherGroup ? fetchJsonWithTimeout(
        `https://api.gbif.org/v1/species/search?highertaxonKey=${primary.key}&rank=SPECIES&status=ACCEPTED&limit=50`,
        3200
      ) : Promise.resolve(null)
    ]);
    const collected = /* @__PURE__ */ new Map();
    if (Array.isArray(spData?.results)) {
      const targetKingdomLower = kingdom.toLowerCase();
      for (const s of spData.results) {
        if (s?.taxonomicStatus === "SYNONYM" || s?.kingdom && String(s.kingdom).toLowerCase() !== targetKingdomLower) continue;
        const sci = String(s.canonicalName || s.scientificName || "").trim();
        if (!sci) continue;
        const enVern = extractCleanEnglishVernacular(s, sci);
        collected.set(sci.toLowerCase(), {
          scientificName: sci,
          canonicalName: enVern,
          commonName: enVern !== sci ? enVern : void 0,
          rank: "SPECIES"
        });
      }
    }
    if (Array.isArray(childData?.results)) {
      for (const c of childData.results) {
        if (c?.taxonomicStatus === "SYNONYM") continue;
        const sci = String(c.canonicalName || c.scientificName || "").trim();
        if (!sci) continue;
        const rUpper = String(c.rank || "SUBSPECIES").toUpperCase();
        if (isHigherGroup && rUpper !== "SPECIES") continue;
        if (!collected.has(sci.toLowerCase())) {
          collected.set(sci.toLowerCase(), {
            scientificName: sci,
            canonicalName: String(c.vernacularName || sci),
            commonName: c.vernacularName ? String(c.vernacularName) : void 0,
            rank: rUpper
          });
        }
      }
    }
    childrenSubspecies = Array.from(collected.values()).slice(0, 50);
  }
  const suggestions = animalResults.slice(0, 6).map((item) => {
    const enVern = Array.isArray(item.vernacularNames) ? item.vernacularNames.find((v) => !v.language || v.language === "eng")?.vernacularName || item.vernacularNames[0]?.vernacularName || "" : item.vernacularName || "";
    return {
      scientificName: String(item.canonicalName || item.scientificName || ""),
      vernacularName: String(enVern),
      rank: String(item.rank || "SPECIES"),
      family: item.family,
      className: item.class
    };
  });
  return { primary, childrenSubspecies, suggestions };
}
var ANIMALIA_ICONIC_TAXA = /* @__PURE__ */ new Set([
  "animalia",
  "mammalia",
  "aves",
  "reptilia",
  "amphibia",
  "actinopterygii",
  "chondrichthyes",
  "insecta",
  "arachnida",
  "mollusca",
  "protozoa"
]);
var PLANTAE_ICONIC_TAXA = /* @__PURE__ */ new Set(["plantae"]);
var NON_ANIMAL_ARTICLE_PATTERN = /\b(electrostatic generator|electrometer|physics device|capacitor|voltmeter|electrical apparatus|programming language|software framework|web framework|operating system|software company|technology company|consumer electronics|smartphone|iphone|macintosh|telecommunications company|mobile network|clothing brand|fashion brand|soft drink|cocktail|record label|automobile|sports car|luxury car|car manufacturer|pickup truck|fighter aircraft|airliner|missile|spacecraft|baseball|cricket bat|construction crane|typeface|font family|fictional character|video game|board game|card game|album by|song by|studio album|television series|comic book|municipality in|commune in|village in|census-designated)\b/i;
function isBiologicalAnimalSummary(summary, _cleanSci) {
  if (!summary || summary.type === "disambiguation") return false;
  if (summary.type === "https://mediawiki.org/wiki/HyperSwitch/errors/not_found") return false;
  const desc = String(summary.description || "").toLowerCase();
  const extract = String(summary.extract || "").toLowerCase();
  const text = `${summary.title || ""} ${desc} ${extract}`.toLowerCase();
  if (NON_ANIMAL_ARTICLE_PATTERN.test(desc) || NON_ANIMAL_ARTICLE_PATTERN.test(extract.slice(0, 360))) {
    return false;
  }
  const bioKeywords = /\b(species|subspecies|genus|family|order|phylum|kingdom|animalia|animal|mammal|bird|reptile|amphibian|fish|eel|shark|ray|insect|spider|arachnid|crustacean|mollusk|worm|coral|extinct|dinosaur|carnivore|herbivore|omnivore|endemic|native to|habitat|taxonomy|wildlife|fauna|marine|freshwater|predator|prey|genus of|plantae|plant|tree|shrub|herb|flower|flowering plant|angiosperm|gymnosperm|fruit|edible fruit|berry|drupe|pome|citrus|botanical|botany|cultivar|perennial|annual|succulent|fern|moss|vine|palm|flora|deciduous|evergreen|photosynthesis|carnivorous plant)\b/i;
  return bioKeywords.test(text);
}
async function verifyImageUrlLive(url, timeoutMs = 1200) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let resp = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "User-Agent": "SciVerse-AnimalEncyclopedia/1.0" }
    });
    if (!resp.ok || resp.status === 405 || resp.status === 403) {
      resp = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: ctrl.signal,
        headers: { "User-Agent": "SciVerse-AnimalEncyclopedia/1.0", Range: "bytes=0-1024" }
      });
    }
    const ct = (resp.headers.get("content-type") || "").toLowerCase();
    return resp.ok && (ct.startsWith("image/") || /\.(jpg|jpeg|png|webp)(\?|$)/i.test(url));
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
var NON_PHOTO_ARTWORK_PATTERN = /\b(drawing|sketch|illustration|painting|engraving|woodcut|lithograph|etching|cartoon|anime|manga|vector|clipart|watercolor|caricature|comic|diagram|schematic|cladogram|phylogeny|range_map|distribution_map|chart|logo|icon|emblem|flag|coat of arms|coat_of_arms|stamp|coin|plush|toy|lego|3d render|cgi|ai generated|midjourney|dall-e)\b/i;
async function fetchAccurateTaxonMedia(scientificName, commonName, rank, includeGallery = false, isExtinct = false, kingdom = "Animalia") {
  const isPlantKingdom = kingdom === "Plantae";
  const allowedIconicTaxa = isPlantKingdom ? PLANTAE_ICONIC_TAXA : ANIMALIA_ICONIC_TAXA;
  const cacheKey = `media_v6|${kingdom.toLowerCase()}|${scientificName.trim().toLowerCase()}|${(rank || "").toLowerCase()}|${isExtinct ? "ex" : "lv"}`;
  const cached = getCached(MEDIA_CACHE, cacheKey);
  if (cached && (!includeGallery || cached.galleryImages && cached.galleryImages.length > 0)) {
    return cached;
  }
  const cleanSci = (scientificName || "").replace(/\s*\([^)]*\)\s*/g, " ").trim();
  const cleanCommon = (commonName || "").replace(/\s*\([^)]*\)\s*/g, " ").trim();
  const isSubspecies = rank === "Subspecies" || cleanSci.split(/\s+/).length >= 3;
  const isInvalidNonTaxonName = /^(list of|lists of|outline of|index of|there are|this is|these are|those are|verified taxon)/i.test(cleanSci) || /^(list of|lists of|outline of|index of)/i.test(cleanCommon);
  if (isInvalidNonTaxonName) {
    return {
      wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent((cleanCommon || cleanSci || "Animalia").replace(/\s+/g, "_"))}`
    };
  }
  let wikipediaUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
    (cleanSci || cleanCommon || "Animalia").replace(/\s+/g, "_")
  )}`;
  const photoCandidates = [];
  const seenPhotoUrls = /* @__PURE__ */ new Set();
  const addPhotoCandidate = (url, source, score, trustedHost = false, caption, sourceUrl) => {
    const clean = String(url || "").trim();
    if (!clean || !/^https?:\/\//i.test(clean) || seenPhotoUrls.has(clean)) return;
    if (/(\.svg$|\.svg\?|placeholder|noimage|default_icon|blank\.png)/i.test(clean)) return;
    if (NON_PHOTO_ARTWORK_PATTERN.test(clean)) return;
    seenPhotoUrls.add(clean);
    photoCandidates.push({ url: clean, source, score, trustedHost, caption, sourceUrl });
  };
  const sciLower = cleanSci.toLowerCase();
  const sciTokens = sciLower.split(/\s+/).filter((t) => t.length >= 3);
  const binomialLower = sciTokens.length >= 2 ? `${sciTokens[0]} ${sciTokens[1]}` : "";
  const commonBareLower = cleanCommon.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const commonPhraseRegex = commonBareLower.length >= 3 ? new RegExp(`(^|[^a-z])${escapeRegex(commonBareLower).replace(/\s+/g, "[-\\s_]+")}(e?s)?($|[^a-z])`, "i") : null;
  const NON_TAXON_ENGLISH_STOPWORDS = /* @__PURE__ */ new Set([
    "there",
    "these",
    "those",
    "this",
    "that",
    "they",
    "are",
    "were",
    "was",
    "have",
    "has",
    "been",
    "list",
    "lists",
    "outline",
    "index",
    "mammals",
    "animals",
    "birds",
    "verified",
    "taxon",
    "some",
    "many",
    "most"
  ]);
  const matchesExactTaxonInText = (hay) => {
    const h = hay.toLowerCase();
    if (sciTokens.length === 0 || sciTokens.every((t) => NON_TAXON_ENGLISH_STOPWORDS.has(t))) return false;
    if (sciTokens.length >= 3) {
      return h.includes(sciLower);
    }
    if (sciTokens.length === 2) {
      return h.includes(binomialLower);
    }
    if (sciTokens.length === 1) {
      if (NON_TAXON_ENGLISH_STOPWORDS.has(sciTokens[0])) return false;
      const tokenRe = new RegExp(`(^|[^a-z])${escapeRegex(sciTokens[0])}(s)?($|[^a-z])`, "i");
      if (!tokenRe.test(h)) return false;
      if (sciTokens[0] === "brachyura" && /\b(hystrix|camaroptera|chaetura|poecilodryas|pitta|mordella)\s+brachyura\b/i.test(h)) {
        return false;
      }
      return true;
    }
    return false;
  };
  const hasCompetingPhotoAnimal = (hay) => {
    const h = hay.toLowerCase();
    if (commonBareLower === "tiger" && /\b(tiger shark|tiger beetle|tiger salamander|tiger snake|tiger moth|tiger prawn|tasmanian tiger|saber-?tooth)\b/i.test(h)) return true;
    if (commonBareLower === "lion" && /\b(sea lion|mountain lion|antlion|lionfish|lion's mane|dandelion)\b/i.test(h)) return true;
    if ((commonBareLower === "gray wolf" || commonBareLower === "wolf") && /\b(maned wolf|aardwolf|wolf spider|tasmanian wolf|painted wolf|ethiopian wolf|familiaris|domestic dog)\b/i.test(h)) return true;
    if (sciLower === "canis lupus dingo" && /\b(familiaris|domestic dog|domači pes|domaci pes)\b/i.test(h)) return true;
    if (commonBareLower === "leopard" && /\b(snow leopard|clouded leopard|leopard seal|leopard cat|leopard frog|leopard gecko|leopard shark)\b/i.test(h)) return true;
    if ((commonBareLower === "giant panda" || commonBareLower === "panda") && /\b(red panda|lesser panda|ailurus fulgens)\b/i.test(h)) return true;
    if ((commonBareLower === "domestic cat" || commonBareLower === "cat") && /\b(catfish|caterpillar|fishing cat|leopard cat|serval|caracal)\b/i.test(h)) return true;
    if (commonBareLower === "fox" && /\b(flying fox|fox terrier|fox squirrel|fox snake)\b/i.test(h)) return true;
    if ((sciLower === "brachyura" || commonBareLower.includes("true crabs") || commonBareLower === "crab" || commonBareLower === "crabs") && /\b(hystrix|porcupine|camaroptera|chaetura|poecilodryas|pitta|mordella|macaque|macaca|crab nebula|crabapple|apple crab)\b/i.test(h)) return true;
    if (isPlantKingdom) {
      if ((commonBareLower === "apple" || sciLower === "malus domestica") && /\b(iphone|macintosh|ipad|apple store|apple inc|crabapple|pineapple|thorn apple|custard apple|rose apple|cashew apple|apple snail)\b/i.test(h)) return true;
      if ((commonBareLower.includes("orange") || sciLower.includes("sinensis")) && /\b(orange telecom|orange s\.a\.|mock orange|osage orange|orange butterfly|orange tip)\b/i.test(h)) return true;
      if ((commonBareLower === "banana" || sciLower === "musa acuminata") && /\b(banana slug|banana spider|banana quit)\b/i.test(h)) return true;
      if ((commonBareLower === "mango" || sciLower === "mangifera indica") && /\b(mango hummingbird|anthracothorax|mango fashion)\b/i.test(h)) return true;
      if ((commonBareLower === "pineapple" || sciLower === "ananas comosus") && /\b(pineapplefish|pineapple fish)\b/i.test(h)) return true;
    }
    return false;
  };
  const openverseQuery = cleanSci ? isSubspecies || cleanSci.includes(" ") ? `"${cleanSci}"` : isPlantKingdom ? `${cleanSci} plant botanical` : `${cleanSci} animal wildlife` : isPlantKingdom ? `${cleanCommon} fruit plant botanical` : `${cleanCommon} animal wildlife`;
  let wikiSciSummary = null;
  let inatData = null;
  let inatObsData = null;
  let openverseData = null;
  let gbifMediaData = null;
  let wikiCommonSummaryEarly = null;
  if (!includeGallery) {
    [wikiSciSummary, inatData] = await Promise.all([
      cleanSci ? fetchJsonWithTimeout(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          cleanSci.replace(/\s+/g, "_")
        )}`,
        1400
      ) : Promise.resolve(null),
      cleanSci ? fetchJsonWithTimeout(
        `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanSci)}&per_page=3&is_active=true`,
        1400
      ) : Promise.resolve(null)
    ]);
    const hasWikiQuick = wikiSciSummary && isBiologicalAnimalSummary(wikiSciSummary, cleanSci) && Boolean(wikiSciSummary?.thumbnail?.source || wikiSciSummary?.originalimage?.source);
    const hasInatQuick = Array.isArray(inatData?.results) && inatData.results.some(
      (t) => String(t?.name || "").trim().toLowerCase() === sciLower && Boolean(t?.default_photo?.medium_url || t?.default_photo?.url)
    );
    if (!hasWikiQuick && !hasInatQuick) {
      [inatObsData, gbifMediaData, openverseData, wikiCommonSummaryEarly] = await Promise.all([
        cleanSci ? fetchJsonWithTimeout(
          `https://api.inaturalist.org/v1/observations?taxon_name=${encodeURIComponent(
            cleanSci
          )}&photos=true&quality_grade=research&per_page=4`,
          1200
        ) : Promise.resolve(null),
        cleanSci ? fetchJsonWithTimeout(
          `https://api.gbif.org/v1/occurrence/search?scientificName=${encodeURIComponent(
            cleanSci
          )}&mediaType=StillImage&limit=4`,
          1200
        ) : Promise.resolve(null),
        openverseQuery ? fetchJsonWithTimeout(
          `https://api.openverse.org/v1/images/?q=${encodeURIComponent(openverseQuery)}&page_size=4&mature=false`,
          1200
        ) : Promise.resolve(null),
        cleanCommon && !isSubspecies && commonBareLower !== sciLower ? fetchJsonWithTimeout(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
            cleanCommon.replace(/\s+/g, "_")
          )}`,
          1200
        ) : Promise.resolve(null)
      ]);
    }
  } else {
    [wikiSciSummary, inatData, inatObsData, openverseData, gbifMediaData] = await Promise.all([
      cleanSci ? fetchJsonWithTimeout(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          cleanSci.replace(/\s+/g, "_")
        )}`,
        1700
      ) : Promise.resolve(null),
      cleanSci ? fetchJsonWithTimeout(
        `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanSci)}&per_page=5&is_active=true`,
        1700
      ) : Promise.resolve(null),
      cleanSci ? fetchJsonWithTimeout(
        `https://api.inaturalist.org/v1/observations?taxon_name=${encodeURIComponent(
          cleanSci
        )}&photos=true&quality_grade=research&per_page=6`,
        1700
      ) : Promise.resolve(null),
      openverseQuery ? fetchJsonWithTimeout(
        `https://api.openverse.org/v1/images/?q=${encodeURIComponent(openverseQuery)}&page_size=6&mature=false`,
        1700
      ) : Promise.resolve(null),
      cleanSci ? fetchJsonWithTimeout(
        `https://api.gbif.org/v1/occurrence/search?scientificName=${encodeURIComponent(
          cleanSci
        )}&mediaType=StillImage&limit=6`,
        1700
      ) : Promise.resolve(null)
    ]);
  }
  let hasBiologicalWikiUrl = false;
  let sciWikiRejectedAsNonAnimal = false;
  if (wikiSciSummary) {
    if (isBiologicalAnimalSummary(wikiSciSummary, cleanSci)) {
      hasBiologicalWikiUrl = true;
      const pageUrl = wikiSciSummary?.content_urls?.desktop?.page || wikiSciSummary?.content_urls?.mobile?.page;
      if (pageUrl) wikipediaUrl = String(pageUrl);
      const wikiTitleLower = String(wikiSciSummary?.title || "").toLowerCase();
      const wikiExtractLower = String(wikiSciSummary?.extract || "").toLowerCase();
      const subspeciesConfirmed = !isSubspecies || wikiExtractLower.includes(sciLower) || commonBareLower.length >= 4 && (wikiTitleLower.includes(commonBareLower) || wikiExtractLower.includes(commonBareLower));
      const thumb = wikiSciSummary?.thumbnail?.source || wikiSciSummary?.originalimage?.source;
      if (thumb && subspeciesConfirmed && !hasCompetingPhotoAnimal(`${wikiTitleLower} ${wikiExtractLower.slice(0, 180)}`)) {
        addPhotoCandidate(
          String(thumb),
          "Wikipedia",
          960,
          true,
          `${cleanCommon || cleanSci} \u2014 verified species reference photograph`,
          wikipediaUrl
        );
      }
    } else if (wikiSciSummary?.type !== "disambiguation" && wikiSciSummary?.extract) {
      sciWikiRejectedAsNonAnimal = true;
    }
  }
  let inatExactTaxonId = null;
  let inatExactIconicLower = "";
  if (Array.isArray(inatData?.results)) {
    const exactTaxon = inatData.results.find(
      (t) => String(t?.name || "").trim().toLowerCase() === sciLower && (!t?.iconic_taxon_name || allowedIconicTaxa.has(String(t.iconic_taxon_name).toLowerCase())) && (t?.default_photo?.medium_url || t?.default_photo?.url || t?.wikipedia_url)
    );
    if (exactTaxon) {
      if (exactTaxon?.id) inatExactTaxonId = Number(exactTaxon.id);
      inatExactIconicLower = String(exactTaxon?.iconic_taxon_name || "").trim().toLowerCase();
      const photo = exactTaxon.default_photo?.medium_url || exactTaxon.default_photo?.url;
      const inatTaxonUrl = exactTaxon?.id ? `https://www.inaturalist.org/taxa/${exactTaxon.id}` : "https://www.inaturalist.org";
      if (photo) {
        addPhotoCandidate(
          String(photo).replace("/square.", "/medium."),
          "iNaturalist",
          950,
          true,
          `${cleanCommon || cleanSci} \u2014 curated iNaturalist taxon photograph`,
          inatTaxonUrl
        );
      }
      if (!hasBiologicalWikiUrl && exactTaxon.wikipedia_url) {
        const inatWiki = String(exactTaxon.wikipedia_url).replace(/^http:\/\//i, "https://");
        const inatSlug = inatWiki.split("/wiki/")[1]?.toLowerCase() || "";
        const sciSlugLower = cleanSci.replace(/\s+/g, "_").toLowerCase();
        if (!sciWikiRejectedAsNonAnimal || inatSlug && inatSlug !== sciSlugLower) {
          wikipediaUrl = inatWiki;
          hasBiologicalWikiUrl = true;
        }
      }
    }
  }
  if (Array.isArray(inatObsData?.results)) {
    let obsCount = 0;
    for (const obs of inatObsData.results) {
      const obsTaxonName = String(obs?.taxon?.name || "").trim().toLowerCase();
      const obsIconic = String(obs?.taxon?.iconic_taxon_name || "").toLowerCase();
      if (obsIconic && !allowedIconicTaxa.has(obsIconic)) continue;
      if (hasCompetingPhotoAnimal(obsTaxonName)) continue;
      if (inatExactTaxonId && Array.isArray(obs?.taxon?.ancestor_ids) && !obs.taxon.ancestor_ids.includes(inatExactTaxonId) && Number(obs?.taxon?.id) !== inatExactTaxonId) {
        continue;
      }
      if (inatExactIconicLower && inatExactIconicLower !== "animalia" && inatExactIconicLower !== "plantae" && obsIconic && obsIconic !== inatExactIconicLower) {
        continue;
      }
      if (isSubspecies) {
        if (obsTaxonName !== sciLower) continue;
      } else if (sciTokens.length === 2) {
        if (obsTaxonName !== sciLower && !obsTaxonName.startsWith(`${binomialLower} `)) continue;
      } else if (sciTokens.length === 1) {
        if (!obsTaxonName) continue;
        if (obsTaxonName.includes(" ") && obsTaxonName.endsWith(` ${sciLower}`) && !obsTaxonName.startsWith(`${sciLower} `)) {
          continue;
        }
      }
      const photos = Array.isArray(obs?.photos) ? obs.photos : [];
      const firstPhoto = photos[0]?.url;
      if (firstPhoto) {
        const upgraded = String(firstPhoto).replace("/square.", "/medium.").replace("/thumb.", "/medium.");
        const exactMatch = obsTaxonName === sciLower;
        const placeStr = obs?.place_guess ? `observed at ${String(obs.place_guess).slice(0, 60)}` : "wild habitat sighting";
        const obsUrl = obs?.uri ? String(obs.uri) : "https://www.inaturalist.org";
        addPhotoCandidate(
          upgraded,
          "iNaturalist Wild Observation",
          exactMatch ? 920 - obsCount * 10 : 860 - obsCount * 10,
          true,
          `Research-grade wild observation (${placeStr})`,
          obsUrl
        );
        obsCount += 1;
        if (obsCount >= 2) break;
      }
    }
  }
  if (Array.isArray(gbifMediaData?.results)) {
    let gbifCount = 0;
    const expectedGbifKingdomLower = kingdom.toLowerCase();
    for (const occ of gbifMediaData.results) {
      if ((occ?.kingdom || "").toLowerCase() !== expectedGbifKingdomLower) continue;
      const occSpeciesLower = String(occ?.species || "").trim().toLowerCase();
      const occSciLower = String(occ?.scientificName || "").trim().toLowerCase();
      if (isSubspecies) {
        if (!occSciLower.includes(sciLower)) continue;
      } else if (sciTokens.length === 2) {
        if (occSpeciesLower !== binomialLower && !occSciLower.startsWith(binomialLower)) continue;
      } else if (sciTokens.length === 1) {
        const hierarchyMatches = [occ?.genus, occ?.family, occ?.order, occ?.class].some(
          (v) => String(v || "").trim().toLowerCase() === sciLower
        );
        if (!hierarchyMatches) continue;
      }
      const basis = String(occ?.basisOfRecord || "").toUpperCase();
      const isPreserved = basis.includes("PRESERVED") || basis.includes("FOSSIL") || basis.includes("MATERIAL");
      if (isPreserved && !isExtinct) continue;
      const mediaArr = Array.isArray(occ?.media) ? occ.media : [];
      for (const m of mediaArr) {
        if (m?.type !== "StillImage") continue;
        const mUrl = String(m?.identifier || "").trim().replace(/^http:\/\//i, "https://");
        if (!mUrl || /\.(mp3|m4a|wav|ogg|svg|pdf)(\?|$)/i.test(mUrl)) continue;
        if (/\b(label|tag|jar|slide|map|chart|footprint|scat|feces|museum_specimen)\b/i.test(mUrl)) continue;
        const occUrl = occ?.key ? `https://www.gbif.org/occurrence/${occ.key}` : "https://www.gbif.org";
        addPhotoCandidate(
          mUrl,
          "GBIF Occurrence",
          740 - gbifCount * 15,
          false,
          occ?.country ? `Field record in ${occ.country}` : "GBIF biodiversity StillImage record",
          occUrl
        );
        gbifCount += 1;
        break;
      }
      if (gbifCount >= 2) break;
    }
  }
  const BAD_OPENVERSE_PHOTO_PATTERN = /\b(diagram|schematic|map|distribution|chart|logo|icon|emblem|flag|coat of arms|stamp|coin|plush|toy|lego|cartoon|illustration|drawing|sketch|painting|watercolor|engraving|woodcut|car|sedan|suv|automobile|electrometer|electrostatic|generator|apparatus|capacitor|museum plaque|signboard|statue|sculpture|bronze|figurine|taxidermy|mounted|poster|shirt|tattoo|mascot|graffiti|mural|wallpaper|meme|collage|gun|rifle|firearm|trailer|bowling|baseball|basketball|phone)\b/i;
  if (photoCandidates.length === 0 && Array.isArray(openverseData?.results)) {
    for (const ov of openverseData.results) {
      const ovUrl = String(ov?.url || ov?.thumbnail || "").trim();
      const ovTitle = String(ov?.title || "").toLowerCase();
      const ovTags = Array.isArray(ov?.tags) ? ov.tags.map((t) => String(t?.name || "")).join(" ").toLowerCase() : "";
      const hay = `${ovTitle} ${ovTags}`;
      if (BAD_OPENVERSE_PHOTO_PATTERN.test(hay)) continue;
      if (!isExtinct && /\b(skull|skeleton|bone|fossil)\b/i.test(hay)) continue;
      if (hasCompetingPhotoAnimal(hay)) continue;
      if (ov?.width && ov?.height && (ov.width < 180 || ov.height < 140)) continue;
      const hasSci = matchesExactTaxonInText(hay);
      const hasCommon = Boolean(commonPhraseRegex && commonPhraseRegex.test(ovTitle));
      const hasBioWord = isPlantKingdom ? /\b(plant|plants|tree|trees|fruit|fruits|berry|flower|flowers|blossom|leaf|leaves|botan|flora|orchard|harvest|species|nature|seed)\b/i.test(hay) : /\b(animal|wildlife|species|nature|zoo|bird|mammal|fish|eel|reptile|frog|insect|spider|crab|fauna|habitat)\b/i.test(hay);
      if (hasSci && hasBioWord || hasCommon && hasBioWord) {
        addPhotoCandidate(
          ovUrl,
          "Openverse Natural Photography",
          hasSci ? 700 : 560,
          false,
          ov?.title ? String(ov.title).slice(0, 120) : `${cleanCommon || cleanSci} photograph`,
          ov?.foreign_landing_url ? String(ov.foreign_landing_url) : void 0
        );
      }
    }
  }
  if ((photoCandidates.length === 0 || !hasBiologicalWikiUrl) && cleanCommon && !isSubspecies && commonBareLower !== sciLower) {
    const wikiCommonSummary = wikiCommonSummaryEarly || (includeGallery ? await fetchJsonWithTimeout(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        cleanCommon.replace(/\s+/g, "_")
      )}`,
      1600
    ) : null);
    if (wikiCommonSummary && isBiologicalAnimalSummary(wikiCommonSummary, cleanSci || cleanCommon)) {
      const titleLower = String(wikiCommonSummary?.title || "").toLowerCase();
      const extractLower = String(wikiCommonSummary?.extract || "").toLowerCase();
      const matchesScientific = matchesExactTaxonInText(extractLower) && !hasCompetingPhotoAnimal(`${titleLower} ${extractLower.slice(0, 180)}`);
      if (matchesScientific) {
        const pageUrl = wikiCommonSummary?.content_urls?.desktop?.page;
        if (pageUrl) {
          wikipediaUrl = String(pageUrl);
          hasBiologicalWikiUrl = true;
        }
        const thumb = wikiCommonSummary?.thumbnail?.source || wikiCommonSummary?.originalimage?.source;
        if (thumb) {
          addPhotoCandidate(String(thumb), "Wikipedia", 890, true);
        }
      }
    }
  }
  if ((photoCandidates.length === 0 || !hasBiologicalWikiUrl) && cleanSci && !isSubspecies) {
    const searchQ = cleanSci.includes(" ") ? `"${cleanSci}"` : isPlantKingdom ? `"${cleanSci}" (plant OR tree OR fruit OR flower OR genus OR species)` : `"${cleanSci}" (species OR genus OR animal OR fish OR eel OR bird OR mammal OR reptile OR insect)`;
    const wikiSearchData = await fetchJsonWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        searchQ
      )}&gsrlimit=3&prop=pageimages|info|extracts&exintro=1&explaintext=1&exchars=400&piprop=thumbnail&pithumbsize=640&inprop=url&format=json&origin=*`,
      includeGallery ? 1700 : 1200
    );
    const pages = wikiSearchData?.query?.pages ? Object.values(wikiSearchData.query.pages) : [];
    for (const pg of pages) {
      const pgTitle = String(pg?.title || "");
      const pgTitleLower = pgTitle.toLowerCase();
      if (/^(list of|outline of|index of)|(\b(hybrid|liger|tigon|national park|sanctuary|reserve|zoo|attack|mythology|heraldry|constellation|zodiac|film|series)\b)/i.test(pgTitle)) {
        continue;
      }
      const fakeSummary = { title: pg?.title, extract: pg?.extract };
      if (!isBiologicalAnimalSummary(fakeSummary, cleanSci)) continue;
      const introSnippet = String(pg?.extract || "").slice(0, 220).toLowerCase();
      if (hasCompetingPhotoAnimal(`${pgTitleLower} ${introSnippet}`)) continue;
      const matchesTitleOrLead = pgTitleLower === sciLower || commonBareLower.length >= 3 && pgTitleLower === commonBareLower || matchesExactTaxonInText(introSnippet);
      if (matchesTitleOrLead) {
        if (pg?.fullurl && !hasBiologicalWikiUrl) {
          wikipediaUrl = String(pg.fullurl);
          hasBiologicalWikiUrl = true;
        }
        if (pg?.thumbnail?.source) {
          addPhotoCandidate(String(pg.thumbnail.source), "Wikipedia", 820, true);
        }
        if (photoCandidates.length > 0 && hasBiologicalWikiUrl) break;
      }
    }
  }
  if (photoCandidates.length === 0 && cleanSci) {
    const commonsQuery = cleanSci.includes(" ") ? `"${cleanSci}"` : isPlantKingdom ? `"${cleanSci}" (plant OR tree OR fruit OR flower OR botany)` : `"${cleanSci}" (animal OR species OR fish OR eel OR bird OR mammal OR reptile OR insect OR spider OR wildlife)`;
    const commonsData = await fetchJsonWithTimeout(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        commonsQuery
      )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=640&format=json&origin=*`,
      2400
    );
    const files = commonsData?.query?.pages ? Object.values(commonsData.query.pages) : [];
    for (const file of files) {
      const titleLower = String(file?.title || "").toLowerCase();
      const info = Array.isArray(file?.imageinfo) ? file.imageinfo[0] : null;
      const descLower = String(info?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").toLowerCase();
      const mime = String(info?.mime || "").toLowerCase();
      const candidateUrl = info?.thumburl || info?.url;
      const isRasterPhoto = mime === "image/jpeg" || mime === "image/png" || mime === "image/webp";
      const isBadDiagram = /(device|apparatus|generator|electrometer|electrostatic|circuit|schematic|map|range|distribution|cladogram|diagram|chart|stamp|coin|coat of arms|flag|icon|logo|skeleton_diagram|drawing|sketch|engraving|painting|illustration|cartoon|statue|sculpture|taxidermy)/i.test(
        `${titleLower} ${descLower}`
      );
      if (hasCompetingPhotoAnimal(`${titleLower} ${descLower}`)) continue;
      const titleOrDescMatchesSci = matchesExactTaxonInText(`${titleLower} ${descLower}`);
      if (isRasterPhoto && !isBadDiagram && candidateUrl && titleOrDescMatchesSci) {
        addPhotoCandidate(
          String(candidateUrl),
          "Wikimedia Commons",
          680,
          true,
          info?.extmetadata?.ObjectName?.value ? String(info.extmetadata.ObjectName.value).replace(/<[^>]+>/g, "").slice(0, 110) : `${cleanCommon || cleanSci} photograph`,
          `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(file?.title || ""))}`
        );
      }
    }
  }
  photoCandidates.sort((a, b) => b.score - a.score);
  const verifiedGallery = [];
  const addedHostUrls = /* @__PURE__ */ new Set();
  const sliceCandidates = photoCandidates.slice(0, includeGallery ? 7 : 3);
  const verificationFlags = await Promise.all(
    sliceCandidates.map((cand) => cand.trustedHost ? Promise.resolve(true) : verifyImageUrlLive(cand.url, 1100))
  );
  for (let i = 0; i < sliceCandidates.length; i++) {
    if (!verificationFlags[i]) continue;
    const cand = sliceCandidates[i];
    const dedupeBase = cand.url.split("?")[0];
    if (addedHostUrls.has(dedupeBase)) continue;
    addedHostUrls.add(dedupeBase);
    verifiedGallery.push({
      url: cand.url,
      caption: cand.caption || `${cleanCommon || cleanSci} \u2014 verified natural photograph`,
      sourceName: cand.source,
      sourceUrl: cand.sourceUrl
    });
    if (!includeGallery && verifiedGallery.length >= 1) break;
    if (verifiedGallery.length >= 4) break;
  }
  if (verifiedGallery.length === 0 && photoCandidates[0]) {
    const trusted = photoCandidates.find((c) => c.trustedHost);
    if (trusted) {
      verifiedGallery.push({
        url: trusted.url,
        caption: trusted.caption || `${cleanCommon || cleanSci} \u2014 verified natural photograph`,
        sourceName: trusted.source,
        sourceUrl: trusted.sourceUrl
      });
    }
  }
  const imageUrl = verifiedGallery[0]?.url;
  const imageSource = verifiedGallery[0]?.sourceName;
  const result = {
    wikipediaUrl,
    imageUrl,
    imageSource,
    galleryImages: verifiedGallery.length > 0 ? verifiedGallery : void 0
  };
  setCached(MEDIA_CACHE, cacheKey, result, 60 * 60 * 1e3, 800);
  return result;
}
function normalizeWikimediaUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("//")) return `https:${s}`;
  return s;
}
function normalizeValidTaxonRank(val) {
  const clean = (val || "").replace(/\s*\([^)]*\)\s*/g, " ").trim();
  if (!clean || clean.length < 3) return void 0;
  const low = clean.toLowerCase();
  if (low === "unknown" || low === "loading..." || low === "animalia" || low === "various" || low.startsWith("multiple") || low.includes("incertae")) {
    return void 0;
  }
  return clean;
}
var TAXON_VIDEO_CATEGORIES = {
  elephantidae: ["Videos of Loxodonta africana", "Videos of Elephas maximus", "Videos of elephants"],
  loxodonta_africana: ["Videos of Loxodonta africana", "Videos of elephants"],
  elephas_maximus: ["Videos of Elephas maximus", "Videos of elephants"],
  aquila_chrysaetos: ["Videos of Aquila chrysaetos"],
  aquila: ["Videos of Aquila chrysaetos", "Videos of Aquila"],
  accipitridae: ["Videos of Haliaeetus leucocephalus", "Videos of Aquila chrysaetos"],
  haliaeetus_leucocephalus: ["Videos of Haliaeetus leucocephalus"],
  falco_peregrinus: ["Videos of Falco peregrinus"],
  panthera_tigris: ["Videos of Panthera tigris"],
  panthera_leo: ["Videos of Panthera leo"],
  balaenoptera_musculus: ["Videos of Balaenoptera musculus"],
  orcinus_orca: ["Videos of Orcinus orca"],
  anura: ["Videos of frogs", "Videos of Rana temporaria"],
  bufonidae: ["Videos of Bufonidae", "Videos of Bufo bufo", "Videos of frogs"],
  strigiformes: ["Videos of owls", "Videos of Tyto alba"],
  formicidae: ["Videos of Formicidae", "Videos of ants"],
  araneae: ["Videos of Araneae", "Videos of Salticidae", "Videos of spiders"],
  chiroptera: ["Videos of Chiroptera", "Videos of bats"],
  canidae: ["Videos of wolves", "Videos of Canis lupus", "Videos of Vulpes vulpes"],
  canis_lupus: ["Videos of wolves", "Videos of Canis lupus", "Videos of Canis lupus lupus"],
  canis_lupus_familiaris: ["Videos of dogs", "Videos of Canis lupus familiaris"],
  anatidae: ["Videos of ducks", "Videos of Anas platyrhynchos"],
  anas_platyrhynchos: ["Videos of ducks", "Videos of Anas platyrhynchos"],
  felidae: ["Videos of Panthera leo", "Videos of Panthera tigris", "Videos of Felidae"],
  felis_catus: ["Videos of Felis silvestris catus", "Videos of cats"],
  ursidae: ["Videos of Ursus arctos", "Videos of Ursus maritimus", "Videos of Ursidae"],
  selachimorpha: ["Videos of sharks", "Videos of Carcharodon carcharias"],
  carcharhiniformes: ["Videos of Carcharhinus melanopterus", "Videos of sharks"],
  lamniformes: ["Videos of Carcharodon carcharias", "Videos of sharks"],
  serpentes: ["Videos of Serpentes", "Videos of Natrix natrix", "Videos of snakes"],
  aves: ["Videos of Haliaeetus leucocephalus", "Videos of birds"],
  actinopterygii: ["Videos of Amphiprion", "Videos of Salmo trutta", "Videos of fish"],
  mammalia: ["Videos of Panthera leo", "Videos of Loxodonta africana", "Videos of mammals"],
  reptilia: ["Videos of Chelonia mydas", "Videos of Crocodylus niloticus", "Videos of reptiles"],
  amphibia: ["Videos of frogs", "Videos of Salamandra salamandra", "Videos of amphibians"],
  insecta: ["Videos of Apis mellifera", "Videos of Danaus plexippus", "Videos of insects"],
  crocodilia: ["Videos of Crocodylus niloticus", "Videos of Alligator mississippiensis"],
  testudines: ["Videos of Chelonia mydas", "Videos of Testudines", "Videos of turtles"],
  cetacea: ["Videos of Megaptera novaeangliae", "Videos of Orcinus orca", "Videos of Delphinidae"],
  cephalopoda: ["Videos of Octopus vulgaris", "Videos of octopuses"],
  brachyura: ["Videos of Brachyura", "Videos of Carcinus maenas", "Videos of Ocypode"],
  decapoda: ["Videos of Brachyura", "Videos of Decapoda"],
  lepidoptera: ["Videos of Danaus plexippus", "Videos of Papilio machaon", "Videos of butterflies"],
  coleoptera: ["Videos of Coleoptera", "Videos of beetles"],
  hymenoptera: ["Videos of Apis mellifera", "Videos of Formicidae"],
  electrophorus: ["Videos of Electrophorus electricus", "Videos of Gymnotiformes"],
  electrophorus_electricus: ["Videos of Electrophorus electricus", "Videos of Gymnotiformes"],
  gymnotiformes: ["Videos of Electrophorus electricus", "Videos of Gymnotiformes"],
  gymnotidae: ["Videos of Electrophorus electricus", "Videos of Gymnotiformes"],
  dionaea_muscipula: ["Videos of Dionaea muscipula", "Videos of carnivorous plants"],
  helianthus_annuus: ["Videos of Helianthus annuus", "Videos of sunflowers"],
  mangifera_indica: ["Videos of Mangifera indica", "Videos of mangoes"],
  malus_domestica: ["Videos of Malus domestica", "Videos of apples"],
  musa_acuminata: ["Videos of bananas", "Videos of Musa"],
  fragaria_ananassa: ["Videos of strawberries", "Videos of Fragaria"],
  ananas_comosus: ["Videos of pineapples", "Videos of Ananas comosus"],
  aloe_vera: ["Videos of Aloe vera"],
  adansonia_digitata: ["Videos of Adansonia digitata", "Videos of baobab trees"]
};
async function fetchAccurateTaxonVideo(scientificName, commonName, wikipediaUrl, options) {
  const cleanSci = (scientificName || "").replace(/\s*\([^)]*\)\s*/g, " ").trim();
  const cleanCommon = (commonName || "").replace(/\s*\([^)]*\)\s*/g, " ").trim();
  if (/^(list of|lists of|outline of|index of|there are|this is|these are|verified taxon)/i.test(cleanSci) || /^(list of|lists of|outline of|index of)/i.test(cleanCommon)) {
    return { found: false };
  }
  const familyClean = normalizeValidTaxonRank(options?.family);
  const orderClean = normalizeValidTaxonRank(options?.order);
  const rankClean = (options?.rank || "").trim().toLowerCase();
  const cacheKey = `v12|${cleanSci.toLowerCase()}|${cleanCommon.toLowerCase()}|${rankClean}|${(familyClean || "").toLowerCase()}|${(orderClean || "").toLowerCase()}|${(options?.kingdom || "").toLowerCase()}|${options?.isExtinct ? "ex" : "lv"}|${options?.isFallbackAttempt ? "fb" : "top"}|${(wikipediaUrl || "").toLowerCase()}`;
  const cached = getCached(VIDEO_CACHE, cacheKey);
  if (cached) return cached;
  const universalBadPattern = /(\b(topsy|execution|electrocution|edison|189\d|190\d|191\d|silent film|archival film|newsreel|protest|demonstration|rally|parade|speech|interview|spoken_article|pronunciation|musical|song|lyrics|trailer|video_game|video game|gameplay|planet zoo|zoo tycoon|cookie run|cartoon|news_report|wedding|concert|festival|fireworks|traffic|president|obama|trump|biden|white house|west wing|congress|senate|parliament|election|politics|weekly address|lecture|talk|seminar|panel|spectrogram|waveform|solar system|universe|size comparison|lego|minecraft|plush|toy|unboxing|bilateral loading|anterior prehension|kinematics|reconstruction of|referred specimen|milker|milking|venom extraction|wearing a necklace|necklace|software|programming|gentoo|linux|emacs|calibre|plugin|compiler|source code|javascript|c\+\+|java|django|flask|portage|equery|mandelbrot|plaque|signboard|signage|visitor center|exhibit sign|museum label|range_map|distribution_map|cladogram|phylogeny|electrometer|electrostatic|henley|acmq|de queiroz|electrophorus_device|electrophorus device|van de graaff|tesla coil|voltmeter|ammeter|oscilloscope|capacitor|resistor|transistor|pendulum|automobile|sports car|sedan|suv|aircraft|fighter jet|f-?15\s+eagle|spacecraft|missile|quadcopter|vs\.?\s+drones?|eagle nebula|philadelphia eagles|dominion\s*\(2018\)|earthlings|full documentary|music video|album|mixtape|ambient drone|zoo tours|prehistoric park|walking with|t\.?\s*rex arms|shooting|firearms|rifle|drills|ammunition|tier list|top 10|for sale|whatsapp|telegram|iphone|ipad|macintosh|apple store|apple inc)\b|продается|продажа|контакты на сайте|купить|зоопарк|en-.*\.ogg|\.mid$|\.flac$)/i;
  const LAB_EXPERIMENT_VIDEO_PATTERN = /\b(effects[- ]of|in[- ]situ testing|electric[- ]field|electroreception|ablation|multisensory|sensory testing|supplementary video|supplementary movie|preliminary trials|strike behavior|ncomms|behavioral assay|lab experiment)\b/i;
  const BIO_CONTEXT_VIDEO_PATTERN = /\b(animal|animals|species|subspecies|genus|family|order|wildlife|wild|zoo|aquarium|tank|pond|river|reef|ocean|forest|habitat|nature|fish|fishes|eel|eels|electricus|prey|forag|swim|swimm|hunting|feed|mammal|bird|reptile|amphibian|shark|snake|spider|insect|ant|bee|bat|bear|wolf|fox|lion|tiger|leopard|cat|dog|frog|owl|eagle|hawk|falcon|whale|dolphin|turtle|elephant|crocodile|penguin|duck|rabbit|octopus|badger|caracal|serval|cheetah|jaguar|seal|panda|plant|plants|tree|trees|fruit|fruits|flower|flowers|blossom|bloom|leaf|leaves|seed|germinat|pollinat|botan|flora|orchard|harvest|mango|apple|banana|orange|strawberry|pineapple|watermelon|avocado|sunflower|flytrap|cactus|aloe|baobab)\b/i;
  const livingExclude3dPattern = /\b(surface rendering|volume rendering|3d model|3d_model|3d mesh|micro-ct|microct|ct scan|ct_scan|tomography|segmentation|fluoroscopy|x-ray|xray|radiograph|embryo|dissection|taxidermy|skeleton|skull|fossil|preserved specimen|alcohol specimen|museum specimen|pinned specimen|transform|field museum|modeled fish|electric field potential|sagittal|mathematical model)\b/i;
  const sciLower = cleanSci.toLowerCase();
  const sciUnderscore = sciLower.replace(/\s+/g, "_");
  const sciTokens = sciLower.split(/\s+/).filter((w) => w.length >= 3);
  const binomialLower = sciTokens.length >= 2 ? `${sciTokens[0]} ${sciTokens[1]}` : "";
  const isGroupTaxon = rankClean === "order" || rankClean === "family" || rankClean === "genus" || rankClean === "" && sciTokens.length === 1;
  const isSubspecies = rankClean === "subspecies" || sciTokens.length >= 3;
  const commonCleanBare = cleanCommon.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const commonBareLower = commonCleanBare.toLowerCase();
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exactCommonRegex = commonBareLower.length >= 3 && !/^(cats|dogs|ants|bats|bears|birds|fish|fishes|snakes|sharks|frogs|owls|spiders|ray-finned fishes|mammals|reptiles|amphibians|insects)$/i.test(
    commonBareLower
  ) ? new RegExp(`(^|[^a-z])${escapeRegExp(commonBareLower).replace(/\s+/g, "[-\\s_]+")}(e?s)?($|[^a-z])`, "i") : null;
  const hasExactSciMatch = (hay) => {
    if (!cleanSci) return false;
    if (isSubspecies) return hay.includes(sciLower);
    if (sciTokens.length >= 2) {
      return hay.includes(binomialLower);
    }
    if (sciTokens.length === 1) {
      return new RegExp(`(^|[^a-z])${escapeRegExp(sciTokens[0])}(s)?($|[^a-z])`, "i").test(hay);
    }
    return false;
  };
  const hasExactCommonMatch = (hay) => {
    if (!exactCommonRegex) return false;
    return exactCommonRegex.test(hay);
  };
  const mapPlayableMime = (rawMime, url) => {
    const m = rawMime.toLowerCase();
    const u = url.toLowerCase();
    if (!url || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
    if (m.includes("webm") || u.endsWith(".webm")) return "video/webm";
    if (m.includes("quicktime") || u.endsWith(".mov")) return "video/quicktime";
    if (m.includes("mp4") || u.endsWith(".mp4")) return "video/mp4";
    return null;
  };
  const sortPlayableSources = (list) => {
    const hasUniversal = list.some((s) => s.mime === "video/mp4" || s.mime === "video/webm");
    const filtered = hasUniversal ? list.filter((s) => s.mime !== "video/quicktime") : list;
    filtered.sort((a, b) => {
      const aTrans = a.isTranscode ? 2e3 : 0;
      const bTrans = b.isTranscode ? 2e3 : 0;
      const aMime = a.mime === "video/mp4" ? 900 : a.mime === "video/webm" ? 600 : 100;
      const bMime = b.mime === "video/mp4" ? 900 : b.mime === "video/webm" ? 600 : 100;
      const aRes = !a.height ? 80 : a.height >= 360 && a.height <= 720 ? 300 + (720 - Math.abs(480 - a.height)) * 0.2 : a.height < 360 ? 150 + a.height * 0.2 : 120;
      const bRes = !b.height ? 80 : b.height >= 360 && b.height <= 720 ? 300 + (720 - Math.abs(480 - b.height)) * 0.2 : b.height < 360 ? 150 + b.height * 0.2 : 120;
      return bTrans + bMime + bRes - (aTrans + aMime + aRes);
    });
    return filtered.map(({ isTranscode: _t, ...rest }) => rest);
  };
  const isTargetEagleGroup = (sciLower === "aquila" || sciLower === "accipitridae" || /\beagles?\b/i.test(commonBareLower)) && !/\b(hawk|goshawk|sparrowhawk|kite|buzzard|falcon|kestrel|osprey|vulture|harrier)\b/i.test(
    `${sciLower} ${commonBareLower}`
  );
  const isTargetSharkGroup = sciLower === "selachimorpha" || sciLower === "carcharhiniformes" || sciLower === "lamniformes" || /\bsharks?\b/i.test(commonBareLower);
  const isAnimalMismatch = (titleLower, haystack) => {
    if (universalBadPattern.test(haystack)) return true;
    if (LAB_EXPERIMENT_VIDEO_PATTERN.test(haystack)) return true;
    if (!options?.isExtinct && livingExclude3dPattern.test(haystack)) return true;
    if (commonBareLower === "tiger" && /\b(tiger shark|tiger beetle|tiger salamander|tiger snake|tiger moth|tiger prawn|tasmanian tiger|thylacine|saber-?tooth)\b/i.test(haystack)) return true;
    if (commonBareLower === "lion" && /\b(sea lion|mountain lion|antlion|lionfish|lion's mane|dandelion)\b/i.test(haystack)) return true;
    if ((commonBareLower === "leopard" || sciLower === "panthera pardus") && /\b(snow leopard|clouded leopard|leopard seal|leopard cat|leopard frog|leopard gecko|leopard shark|uncia)\b/i.test(haystack)) return true;
    if ((commonBareLower === "giant panda" || commonBareLower === "panda") && /\b(red panda|lesser panda|ailurus fulgens)\b/i.test(haystack)) return true;
    if (commonBareLower === "fishing cat" || sciLower === "prionailurus viverrinus") {
      if (!haystack.includes("viverrinus") && !haystack.includes("fishing cat") && !haystack.includes("fishing_cat")) return true;
      if ((titleLower.includes("wild cat") || titleLower.includes("wild-cat") || haystack.includes("\u0434\u0438\u043A\u0438\u0439 \u043A\u043E\u0442")) && !titleLower.includes("fishing") && !titleLower.includes("viverrinus")) return true;
    }
    if (sciLower === "ursus maritimus" && !haystack.includes("ursus maritimus") && !haystack.includes("polar bear") && !haystack.includes("polar_bear")) return true;
    if (sciLower.startsWith("canis lupus") && sciLower !== "canis lupus familiaris") {
      if (/\b(familiaris|domači pes|domaci pes|domestic dog|dog swimming|puppy|sheltie|yorkshire|malamute|poodle|bulldog|chihuahua|breed)\b/i.test(haystack)) {
        return true;
      }
    }
    if ((commonBareLower === "gray wolf" || sciLower === "canis lupus") && /\b(maned wolf|aardwolf|wolf spider|painted wolf|ethiopian wolf|chrysocyon|lycaon|simensis)\b/i.test(haystack)) {
      return true;
    }
    if (sciLower === "aquila" && /\b(haliaeetus|bald eagle|white-tailed eagle|harpy eagle|harpia)\b/i.test(haystack) && !/\baquila\b/i.test(titleLower)) {
      return true;
    }
    if ((sciLower === "brachyura" || commonBareLower.includes("true crabs") || commonBareLower === "crab" || commonBareLower === "crabs") && /\b(hystrix|porcupine|camaroptera|chaetura|poecilodryas|pitta|mordella|macaque|macaca|mongoose|crab nebula|crabapple|crab-eating)\b/i.test(haystack)) {
      return true;
    }
    if (isTargetEagleGroup && /\b(goshawk|sparrowhawk|accipiter\s+gentilis|accipiter\s+nisus|kestrel|falcon|falco|buzzard|buteo|kite|milvus|osprey|pandion|vulture|gyps|harrier|circus)\b/i.test(
      haystack
    ) && !/\b(eagle|aquila|haliaeetus|harpia)\b/i.test(titleLower)) {
      return true;
    }
    if (isTargetSharkGroup && /\b(ray\b|rays\b|stingray|manta|skate\b|chimaera|dolphin|whale\s+watcher)\b/i.test(titleLower) && !/\b(whale shark|shark)\b/i.test(titleLower)) {
      return true;
    }
    if ((sciLower === "formicidae" || /\bant\b|\bants\b/i.test(commonBareLower)) && /(spider|phidippus|salticidae|arachnid|long.jawed)/i.test(haystack)) {
      return true;
    }
    if (sciLower === "canidae" && /\b(sheltie|yorkshire|malamute|poodle|bulldog|chihuahua|breed)\b/i.test(haystack)) {
      return true;
    }
    if ((sciLower.includes("desmodus") || sciLower === "chiroptera" || /\bbat\b|\bbats\b/i.test(commonBareLower)) && /\b(ocelot|leopardus|dead calf|cougar|cattle)\b/i.test(titleLower)) {
      return true;
    }
    if ((sciLower === "serpentes" || sciLower.startsWith("python") || /\bsnake\b/i.test(commonBareLower)) && /\b(gentoo|portage|equery|emacs|calibre|programming|source code|tutorial|mandelbrot|anaconda)\b/i.test(haystack)) {
      return true;
    }
    if (sciLower === "actinopterygii" && /\b(shark|osprey|eagle|bird|bear|river)\b/i.test(titleLower)) return true;
    if (sciLower === "aves" && /\bsquirrel/i.test(haystack) && !titleLower.includes("bird")) return true;
    return false;
  };
  const candidateMap = /* @__PURE__ */ new Map();
  const addCandidate = (cand) => {
    const existing = candidateMap.get(cand.key);
    if (!existing || cand.score > existing.score) {
      candidateMap.set(cand.key, cand);
    }
  };
  const parseCommonsPages = (pages, tier, requireTitleOrCatMatch, requireSciOrCommon) => {
    for (const p of pages) {
      const titleRaw = String(p?.title || "");
      const titleClean = titleRaw.replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
      const titleLower = titleClean.toLowerCase();
      const vi = Array.isArray(p?.videoinfo) ? p.videoinfo[0] : null;
      if (!vi) continue;
      const rawDesc = String(vi?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
      const cats = Array.isArray(p?.categories) ? p.categories.map((c) => String(c?.title || "").replace(/^Category:/i, "")).join(", ") : "";
      const catsLower = cats.toLowerCase();
      const descLower = rawDesc.toLowerCase();
      const haystack = `${titleLower} ${descLower} ${catsLower}`;
      if (isAnimalMismatch(titleLower, haystack)) continue;
      if (tier !== "commons_category" && sciTokens.length === 1 && !BIO_CONTEXT_VIDEO_PATTERN.test(haystack)) {
        continue;
      }
      const titleOrCatHay = `${titleLower} ${catsLower}`;
      const hasScientificTitleOrCat = hasExactSciMatch(titleOrCatHay);
      const hasCommonTitleOrCat = hasExactCommonMatch(titleOrCatHay);
      if (requireTitleOrCatMatch && !hasScientificTitleOrCat && !hasCommonTitleOrCat) {
        continue;
      }
      if (requireSciOrCommon && !hasExactSciMatch(haystack) && !hasExactCommonMatch(haystack)) {
        continue;
      }
      const playableSources = [];
      const seenUrls = /* @__PURE__ */ new Set();
      for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
        const url = normalizeWikimediaUrl(d?.src || "").split("?")[0];
        const mappedMime = mapPlayableMime(String(d?.type || ""), url);
        if (!mappedMime || seenUrls.has(url)) continue;
        seenUrls.add(url);
        playableSources.push({
          url,
          mime: mappedMime,
          width: d?.width ? Number(d.width) : void 0,
          height: d?.height ? Number(d.height) : void 0,
          isTranscode: true
        });
      }
      const mainUrl = normalizeWikimediaUrl(vi?.url || "").split("?")[0];
      const mainMapped = mapPlayableMime(String(vi?.mime || ""), mainUrl);
      if (mainMapped && !seenUrls.has(mainUrl)) {
        seenUrls.add(mainUrl);
        playableSources.push({
          url: mainUrl,
          mime: mainMapped,
          width: vi?.width ? Number(vi.width) : void 0,
          height: vi?.height ? Number(vi.height) : void 0,
          isTranscode: false
        });
      }
      if (playableSources.length === 0) continue;
      const sorted = sortPlayableSources(playableSources);
      let score = tier === "commons_category" ? 320 : 0;
      if (hasExactSciMatch(titleLower)) score += 700;
      if (hasExactSciMatch(catsLower)) score += 500;
      if (hasExactSciMatch(descLower)) score += 320;
      if (hasExactCommonMatch(titleLower)) score += 380;
      else if (hasExactCommonMatch(descLower)) score += 140;
      if (/(zoo|park|reserve|wild|nature|wildlife|forest|reef|river|savanna|national park|diving)/i.test(haystack)) score += 80;
      if (/(eat|kill|carcass|butterfly|dead)/i.test(haystack)) score -= 90;
      if (sorted.some((s) => s.mime === "video/mp4" || s.mime === "video/webm")) score += 60;
      const duration = typeof vi?.duration === "number" ? Math.round(vi.duration) : void 0;
      const baseCaption = rawDesc ? rawDesc.slice(0, 180) : titleClean;
      addCandidate({
        key: titleLower,
        title: titleClean,
        caption: baseCaption,
        desc: rawDesc.slice(0, 260),
        categories: cats.slice(0, 220),
        duration,
        tier,
        score,
        exactMatch: Boolean(hasScientificTitleOrCat || hasCommonTitleOrCat),
        sources: sorted.slice(0, 4)
      });
    }
  };
  const catTitles = [];
  const mappedCats = TAXON_VIDEO_CATEGORIES[sciUnderscore] || [];
  for (const mc of mappedCats) {
    if (!catTitles.includes(mc)) catTitles.push(mc);
  }
  if (cleanSci) {
    const exactCat = `Videos of ${cleanSci}`;
    if (!catTitles.includes(exactCat)) catTitles.push(exactCat);
  }
  if (isSubspecies && sciTokens.length >= 3 && sciLower !== "canis lupus dingo" && sciLower !== "canis lupus familiaris") {
    const parentBinomial = `${sciTokens[0].charAt(0).toUpperCase() + sciTokens[0].slice(1)} ${sciTokens[1]}`;
    const parentCat = `Videos of ${parentBinomial}`;
    if (!catTitles.includes(parentCat)) catTitles.push(parentCat);
  }
  const slugCandidates = [];
  if (wikipediaUrl && wikipediaUrl.includes("wikipedia.org/wiki/")) {
    const rawSlug = wikipediaUrl.split("/wiki/")[1]?.split("#")[0]?.split("?")[0];
    if (rawSlug) slugCandidates.push(decodeURIComponent(rawSlug));
  }
  if (cleanSci) {
    const sciSlug = cleanSci.replace(/\s+/g, "_");
    if (!slugCandidates.includes(sciSlug)) slugCandidates.push(sciSlug);
  }
  if (cleanCommon && commonBareLower !== sciLower) {
    const commonSlug = cleanCommon.replace(/\s+/g, "_");
    if (!slugCandidates.includes(commonSlug)) slugCandidates.push(commonSlug);
  }
  const skipMediaListTaxa = /* @__PURE__ */ new Set([
    "aquila",
    "accipitridae",
    "falconidae",
    "anatidae",
    "selachimorpha",
    "carcharhiniformes",
    "lamniformes",
    "serpentes",
    "felidae",
    "canidae",
    "felis catus",
    "elephantidae",
    "ursidae",
    "cetacea",
    "delphinidae",
    "cheloniidae",
    "testudines",
    "crocodilia",
    "anura",
    "strigiformes",
    "araneae",
    "chiroptera",
    "insecta",
    "aves",
    "mammalia",
    "reptilia",
    "amphibia",
    "actinopterygii",
    "brachyura",
    "decapoda"
  ]);
  const BROAD_CLASS_VIDEO_QUERIES = {
    brachyura: { query: '"Pachygrapsus marmoratus" OR "Gecarcinus lateralis" OR "Carcinus maenas" filetype:video' },
    decapoda: { query: '"Pachygrapsus marmoratus" OR "Carcinus maenas" OR "Homarus" filetype:video' },
    aquila: { query: '"Aquila chrysaetos" OR "Aquila heliaca" OR "Aquila audax" filetype:video' },
    accipitridae: { query: '"Haliaeetus leucocephalus" OR "Aquila chrysaetos" filetype:video' },
    anatidae: { query: '"Anas platyrhynchos" filetype:video' },
    actinopterygii: { query: "intitle:fish OR intitle:coral OR intitle:trout OR intitle:clownfish filetype:video" },
    aves: { query: '"Aquila chrysaetos" OR "Haliaeetus" OR "Falco peregrinus" filetype:video' },
    mammalia: { query: '"Panthera leo" OR "Loxodonta africana" OR "Ursus arctos" filetype:video' },
    reptilia: { query: '"Crocodylus niloticus" OR "Chelonia mydas" OR "Ophiophagus hannah" filetype:video' },
    amphibia: { query: "intitle:frog OR intitle:toad OR intitle:salamander filetype:video" },
    anura: { query: '"Rana temporaria" OR "Bufo bufo" OR intitle:frog filetype:video' },
    strigiformes: { query: '"Tyto alba" OR "Bubo bubo" OR "Strix aluco" OR intitle:owl filetype:video' },
    elephantidae: { query: '"Loxodonta africana" OR "Elephas maximus" filetype:video' },
    electrophorus: { query: '"Electrophorus electricus" OR "Electric eel" filetype:video' },
    electrophorus_electricus: { query: '"Electrophorus electricus" OR "Electric eel" filetype:video' },
    insecta: { query: '"Apis mellifera" OR "Danaus plexippus" OR "Formica rufa" filetype:video' },
    canidae: { query: '"Vulpes vulpes" OR "Canis lupus lupus" OR "Wolves in Yellowstone" filetype:video' },
    canis_lupus: { query: '"Canis lupus" -familiaris filetype:video' },
    ursidae: { query: '"Ursus arctos" OR "Ursus maritimus" filetype:video' },
    felidae: { query: '"Panthera leo" OR "Panthera tigris" OR "Panthera pardus" filetype:video' },
    felis_catus: { query: '"Cat lapping water" OR "Cat scratching" OR "Felis catus" filetype:video' },
    formicidae: { query: '"Formica rufa" OR "Atta cephalotes" OR "Solenopsis invicta" filetype:video' },
    selachimorpha: { query: '"Carcharhinus melanopterus" OR "Rhincodon typus" OR "Cage diving with great white sharks" filetype:video' },
    carcharodon_carcharias: { query: '"Cage diving" "white shark" OR "Carcharodon carcharias" filetype:video' },
    serpentes: { query: '"Ophiophagus hannah" OR "Natrix natrix" OR "Crotalus" OR "Vipera berus" filetype:video' },
    araneae: { query: '"Salticidae" OR "Phidippus regius" OR "Neriene" OR "Brachypelma" filetype:video' },
    chiroptera: { query: '"Myotis" OR "Pteropus" filetype:video' }
  };
  const isPlantVideoTarget = (options?.kingdom || "").toLowerCase() === "plantae" || options?.category === "fruits" || options?.category === "plants";
  const commonsSearchSpecs = [];
  const broadOverride = BROAD_CLASS_VIDEO_QUERIES[sciUnderscore];
  if (broadOverride) {
    commonsSearchSpecs.push({
      query: broadOverride.query,
      requireTitleOrCatMatch: false,
      requireSciOrCommon: false
    });
  } else if (cleanSci) {
    commonsSearchSpecs.push({
      query: `"${cleanSci}" filetype:video`,
      requireTitleOrCatMatch: true,
      requireSciOrCommon: false
    });
    if (isSubspecies && sciTokens.length >= 3 && sciLower !== "canis lupus dingo" && sciLower !== "canis lupus familiaris") {
      commonsSearchSpecs.push({
        query: `"${binomialLower}" filetype:video`,
        requireTitleOrCatMatch: true,
        requireSciOrCommon: false
      });
    } else if (exactCommonRegex) {
      commonsSearchSpecs.push({
        query: isPlantVideoTarget ? `"${commonCleanBare}" (plant OR tree OR fruit OR flower OR botany OR harvest OR nature) filetype:video` : `"${commonCleanBare}" (wildlife OR animal OR nature OR zoo OR wild) filetype:video`,
        requireTitleOrCatMatch: true,
        requireSciOrCommon: true
      });
    }
  } else if (exactCommonRegex) {
    commonsSearchSpecs.push({
      query: isPlantVideoTarget ? `"${commonCleanBare}" (plant OR tree OR fruit OR flower OR botany) filetype:video` : `"${commonCleanBare}" (wildlife OR animal OR nature) filetype:video`,
      requireTitleOrCatMatch: true,
      requireSciOrCommon: true
    });
  }
  const primarySlug = slugCandidates[0];
  const [catResults, primaryWikiBundle, searchResults] = await Promise.all([
    Promise.all(
      catTitles.slice(0, 3).map(
        (ct) => fetchJsonWithTimeout(
          `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(
            `Category:${ct}`
          )}&gcmtype=file&gcmlimit=10&prop=videoinfo|categories&viprop=url|mime|derivatives|size|extmetadata&cllimit=12&format=json&origin=*`,
          2100
        )
      )
    ),
    !skipMediaListTaxa.has(sciLower) && primarySlug ? Promise.all([
      fetchJsonWithTimeout(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(primarySlug)}`,
        1600
      ),
      fetchJsonWithTimeout(
        `https://en.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(primarySlug)}`,
        1800
      )
    ]) : Promise.resolve([null, null]),
    Promise.all(
      commonsSearchSpecs.slice(0, 2).map(async (spec) => {
        const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
          spec.query
        )}&gsrlimit=8&prop=videoinfo|categories&viprop=url|mime|derivatives|size|extmetadata&cllimit=10&format=json&origin=*`;
        const commonsData = await fetchJsonWithTimeout(commonsUrl, 2100);
        return { spec, pages: Object.values(commonsData?.query?.pages || {}) };
      })
    )
  ]);
  for (const data of catResults) {
    const pages = Object.values(data?.query?.pages || {});
    if (pages.length > 0) {
      parseCommonsPages(pages, "commons_category", false, false);
    }
  }
  let verifiedBiologicalWikiUrl;
  const [slugSummary, mediaList] = primaryWikiBundle;
  if (primarySlug && slugSummary && isBiologicalAnimalSummary(slugSummary, cleanSci || cleanCommon)) {
    verifiedBiologicalWikiUrl = slugSummary?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(primarySlug)}`;
    const items = Array.isArray(mediaList?.items) ? mediaList.items : [];
    for (const item of items) {
      if (item?.type !== "video" || !Array.isArray(item?.sources) || item.sources.length === 0) continue;
      const itemTitle = String(item?.title || "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ");
      const itemTitleLower = itemTitle.toLowerCase();
      const itemCaption = String(item?.caption?.text || "").trim();
      const hay = `${itemTitle} ${itemCaption}`.toLowerCase();
      if (isAnimalMismatch(itemTitleLower, hay)) continue;
      if (!hasExactSciMatch(hay) && !hasExactCommonMatch(hay)) continue;
      const playableSources = [];
      for (const s of item.sources || []) {
        const url = normalizeWikimediaUrl(s?.url || "").split("?")[0];
        const mappedMime = mapPlayableMime(String(s?.mime || ""), url);
        if (!mappedMime) continue;
        const isTranscode = url.includes("/transcoded/");
        playableSources.push({
          url,
          mime: mappedMime,
          width: s?.width ? Number(s.width) : void 0,
          height: s?.height ? Number(s.height) : void 0,
          isTranscode
        });
      }
      if (playableSources.length === 0) continue;
      let score = 200;
      if (hasExactSciMatch(hay)) score += 450;
      if (hasExactCommonMatch(hay)) score += 260;
      if (playableSources.some((s) => s.mime === "video/webm" || s.mime === "video/mp4")) score += 120;
      if (/(hunt|kill|dead|carcass|eating.*butterfly)/i.test(hay)) score -= 80;
      addCandidate({
        key: itemTitleLower,
        title: itemTitle,
        caption: itemCaption || itemTitle || `${cleanCommon || cleanSci} wildlife video clip`,
        desc: itemCaption,
        categories: `Wikipedia article: ${primarySlug.replace(/_/g, " ")}`,
        tier: "wikipedia_media",
        score,
        exactMatch: Boolean(hasExactSciMatch(hay) || hasExactCommonMatch(hay)),
        sources: sortPlayableSources(playableSources).slice(0, 4)
      });
    }
  }
  for (const { spec, pages } of searchResults) {
    if (pages.length > 0) {
      parseCommonsPages(pages, "commons_search", spec.requireTitleOrCatMatch, spec.requireSciOrCommon);
    }
  }
  const bestPreFallbackScore = Array.from(candidateMap.values()).reduce((m, c) => Math.max(m, c.score), -999);
  if (!options?.isExtinct && (candidateMap.size === 0 || bestPreFallbackScore < 420) && (cleanSci || exactCommonRegex)) {
    const iaQuery = cleanSci.includes(" ") ? `(title:("${cleanSci}") OR (title:("${commonCleanBare || cleanSci}") AND (wildlife OR animal OR nature OR wild))) AND mediatype:(movies)` : `(title:("${cleanSci}") OR (title:("${commonCleanBare || cleanSci}") AND (wildlife OR animal OR nature OR wild))) AND mediatype:(movies)`;
    const [iaSearchRes, gbifVidRes] = await Promise.all([
      fetchJsonWithTimeout(
        `https://archive.org/advancedsearch.php?q=${encodeURIComponent(iaQuery)}&fl[]=identifier,title,description,subject,collection&sort[]=downloads+desc&rows=6&output=json`,
        1900
      ),
      cleanSci ? fetchJsonWithTimeout(
        `https://api.gbif.org/v1/occurrence/search?scientificName=${encodeURIComponent(cleanSci)}&mediaType=MovingImage&limit=6`,
        1900
      ) : Promise.resolve(null)
    ]);
    const expectedVideoKingdomLower = isPlantVideoTarget ? "plantae" : "animalia";
    if (Array.isArray(gbifVidRes?.results)) {
      for (const occ of gbifVidRes.results) {
        if ((occ?.kingdom || "").toLowerCase() !== expectedVideoKingdomLower) continue;
        const occSpeciesLower = String(occ?.species || "").trim().toLowerCase();
        const occSci = String(occ?.scientificName || "").trim();
        const occSciLower = occSci.toLowerCase();
        if (isSubspecies) {
          if (!occSciLower.includes(sciLower)) continue;
        } else if (sciTokens.length === 2) {
          if (occSpeciesLower !== binomialLower && !occSciLower.startsWith(binomialLower)) continue;
        } else {
          continue;
        }
        const occCommon = String(occ?.vernacularName || cleanCommon || occSci).trim();
        const occHay = `${occSci} ${occCommon} ${occ?.locality || ""} ${occ?.country || ""}`.toLowerCase();
        if (isAnimalMismatch(occSciLower, occHay)) continue;
        const mediaArr = Array.isArray(occ?.media) ? occ.media : [];
        for (const m of mediaArr) {
          if (m?.type !== "MovingImage") continue;
          const mUrl = String(m?.identifier || "").trim().replace(/^http:\/\//i, "https://");
          if (!mUrl || /\.(m4a|mp3|wav|ogg|flac|aac|wma)(\?|$)/i.test(mUrl)) continue;
          const mapped = mapPlayableMime(String(m?.format || ""), mUrl);
          if (!mapped) continue;
          addCandidate({
            key: `gbif_vid_${mUrl}`,
            title: `${occCommon} (${occSci})`,
            caption: `${occCommon} (${occSci}) field wildlife recording${occ?.country ? ` in ${occ.country}` : ""} (GBIF)`,
            desc: `GBIF MovingImage occurrence record for ${occSci}${occ?.locality ? ` at ${occ.locality}` : ""}`,
            categories: `GBIF MovingImage, ${occSci}`,
            tier: "gbif_video",
            score: 650,
            exactMatch: true,
            sources: [{ url: mUrl, mime: mapped }]
          });
        }
      }
    }
    const iaDocs = Array.isArray(iaSearchRes?.response?.docs) ? iaSearchRes.response.docs : [];
    const filteredIaDocs = iaDocs.filter((doc) => {
      const id = String(doc?.identifier || "").trim();
      const title = String(doc?.title || "").trim();
      if (!id || !title) return false;
      const titleLow = title.toLowerCase();
      const desc = Array.isArray(doc?.description) ? doc.description.join(" ") : String(doc?.description || "");
      const subj = Array.isArray(doc?.subject) ? doc.subject.join(" ") : String(doc?.subject || "");
      const coll = Array.isArray(doc?.collection) ? doc.collection.join(" ") : String(doc?.collection || "");
      const hay = `${title} ${desc} ${subj} ${coll}`.toLowerCase();
      if (isAnimalMismatch(titleLow, hay)) return false;
      const titleMatchesTarget = hasExactSciMatch(titleLow) || hasExactCommonMatch(titleLow);
      if (!titleMatchesTarget) return false;
      const hasBioCue = BIO_CONTEXT_VIDEO_PATTERN.test(hay) || /\b(flickr|biodiversity|wildlife|taxonomy)\b/i.test(hay);
      return hasBioCue;
    }).slice(0, 3);
    if (filteredIaDocs.length > 0) {
      await Promise.all(
        filteredIaDocs.map(async (doc) => {
          const id = String(doc.identifier);
          const metaRes = await fetchJsonWithTimeout(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, 2600);
          const files = Array.isArray(metaRes?.result) ? metaRes.result : [];
          const playable = [];
          for (const f of files) {
            const name = String(f?.name || "");
            const sizeBytes = Number(f?.size || 0);
            if (!name || /\.(thumb|gif|jpg|png|xml|sqlite|txt|srt)$/i.test(name)) continue;
            if (sizeBytes > 85e6) continue;
            const lowerName = name.toLowerCase();
            let mime = null;
            if (lowerName.endsWith(".mp4")) mime = "video/mp4";
            else if (lowerName.endsWith(".webm")) mime = "video/webm";
            if (!mime) continue;
            const streamUrl = `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(name).replace(/%2F/g, "/")}`;
            playable.push({
              url: streamUrl,
              mime,
              isTranscode: String(f?.source || "").toLowerCase() === "derivative"
            });
          }
          if (playable.length === 0) return;
          const sortedPlayable = sortPlayableSources(playable);
          const titleClean = String(doc.title || id).replace(/\s+/g, " ").trim();
          const descRaw = (Array.isArray(doc?.description) ? doc.description.join(" ") : String(doc?.description || "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          const subjRaw = (Array.isArray(doc?.subject) ? doc.subject.join(", ") : String(doc?.subject || "")).trim();
          const titleLow = titleClean.toLowerCase();
          let score = 460;
          if (hasExactSciMatch(titleLow)) score += 300;
          if (hasExactCommonMatch(titleLow)) score += 200;
          if (id.startsWith("Flickr-")) score += 120;
          addCandidate({
            key: `ia_${id}`,
            title: titleClean,
            caption: `${titleClean} (Internet Archive)`,
            desc: descRaw.slice(0, 260),
            categories: `Internet Archive${subjRaw ? `: ${subjRaw.slice(0, 140)}` : ""}`,
            tier: "internet_archive",
            score,
            exactMatch: true,
            sources: sortedPlayable.slice(0, 3)
          });
        })
      );
    }
  }
  const sortedCandidates = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score).slice(0, 6);
  let chosen = null;
  let aiCaption;
  let aiRejectedAll = false;
  if (sortedCandidates.length > 0) {
    const topDirect = sortedCandidates[0];
    const hasExactCommonsCategoryTitleMatch = topDirect.tier === "commons_category" && hasExactSciMatch(topDirect.title.toLowerCase()) && topDirect.score >= 900;
    if (hasExactCommonsCategoryTitleMatch) {
      chosen = topDirect;
    } else {
      const judgeKey = options?.apiKey || process.env.GEMINI_API_KEY || "";
      if (judgeKey && !isModelQuotaCooled("gemini-3.1-flash-lite")) {
        try {
          const ai = new GoogleGenAI11({ apiKey: judgeKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
          const listText = sortedCandidates.map(
            (c, idx) => `[${idx}] Title: "${c.title}" | Source: ${c.tier} | Categories: ${c.categories || "none"} | Desc: ${c.desc || "none"}${c.duration ? ` | Duration: ${c.duration}s` : ""}`
          ).join("\n");
          const judgePrompt = `You are a strict zoological video curator for a scientific Animal Encyclopedia.
Target Taxon: "${cleanCommon || cleanSci}" (Scientific name: "${cleanSci}"${rankClean ? `, Rank: ${rankClean}` : ""}${familyClean ? `, Family: ${familyClean}` : ""}${orderClean ? `, Order: ${orderClean}` : ""}${options?.isExtinct ? ", EXTINCT TAXON" : ", LIVING ANIMAL"}).

Select the SINGLE best candidate video index [0..${sortedCandidates.length - 1}] that ACTUALLY depicts the target ${options?.isExtinct ? "extinct animal (verified fossil/museum clip, NEVER a TV show trailer or gun/company homonym)" : "exact real living animal"}.

STRICT REJECTION RULES \u2014 NEVER select candidates that are:
1. Historical cruelty/circus/execution films (e.g., 1903 Execution of Topsy, Edison silent films).
2. 3D computer surface renderings, CT/MRI/volume meshes, diagrams, or skeletal models (for living animals).
3. Zoo tour vlogs, multi-animal documentaries, TV trailers, pet sale advertisements, museum signs, or visitor tours.
4. Name homonyms or non-animal objects/brands/weapons/software/places/people (e.g., T.REX ARMS shooting drills, Jaguar car, Python code, Crane machine, baseball bat).
5. A DIFFERENT animal species \u2014 even if closely related in the same genus/family (e.g., domestic dog instead of dingo/wolf; leopard cat instead of fishing cat; hummingbird Florisuga mellivora instead of honey badger Mellivora; lion instead of cheetah; spider eating an ant when target is Ant).
6. Lab experiment / electrophysiology / behavioral trial videos.

If NONE of the candidates reliably show the exact target animal, set "bestIndex": null.

Candidates:
${listText}

Return ONLY valid JSON:
{"bestIndex": number | null, "caption": "Concise 6-14 word English description of what is shown in the selected wildlife video"}`;
          const callPromise = ai.models.generateContent({
            model: "gemini-3.1-flash-lite",
            contents: [{ text: judgePrompt }],
            config: {
              responseMimeType: "application/json",
              thinkingConfig: { thinkingLevel: ThinkingLevel11.MINIMAL },
              temperature: 0,
              maxOutputTokens: 200
            }
          });
          callPromise.catch(() => {
          });
          const judgeRes = await Promise.race([
            callPromise,
            new Promise((_, rej) => setTimeout(() => rej(new Error("Video judge timeout")), 2800))
          ]);
          const parsedJudge = safeParseJson(judgeRes?.text);
          if (parsedJudge && Object.prototype.hasOwnProperty.call(parsedJudge, "bestIndex")) {
            if (parsedJudge.bestIndex === null) {
              aiRejectedAll = true;
            } else if (typeof parsedJudge.bestIndex === "number" && Number.isInteger(parsedJudge.bestIndex) && parsedJudge.bestIndex >= 0 && parsedJudge.bestIndex < sortedCandidates.length) {
              chosen = sortedCandidates[parsedJudge.bestIndex];
              if (typeof parsedJudge.caption === "string" && parsedJudge.caption.trim().length > 4) {
                aiCaption = parsedJudge.caption.trim();
              }
            }
          }
        } catch (err) {
          recordModelFailure("Video Judge", "gemini-3.1-flash-lite", err);
        }
      }
      if (!chosen && !aiRejectedAll) {
        const top = sortedCandidates[0];
        if (top && (top.tier === "commons_category" || top.exactMatch && top.score >= 520)) {
          chosen = top;
        }
      }
    }
  }
  if (chosen) {
    const rawCap = aiCaption || chosen.caption || `${cleanCommon || cleanSci} wildlife video clip`;
    const finalCaption = options?.fallbackRankLabel ? `${options.fallbackRankLabel}: ${rawCap}` : rawCap;
    const resolvedWiki = verifiedBiologicalWikiUrl || wikipediaUrl || (cleanSci ? `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanSci.replace(/\s+/g, "_"))}` : void 0);
    const videoSourceLabel = chosen.tier === "internet_archive" ? "Internet Archive" : chosen.tier === "gbif_video" ? "GBIF Occurrence" : chosen.tier === "wikipedia_media" ? "Wikipedia" : "Wikimedia Commons";
    const result = {
      found: true,
      videoUrl: chosen.sources[0].url,
      videoCaption: finalCaption,
      videoSource: videoSourceLabel,
      videoSources: chosen.sources,
      wikipediaUrl: resolvedWiki,
      matchType: options?.isFallbackAttempt ? "group_fallback" : "direct"
    };
    setCached(VIDEO_CACHE, cacheKey, result, 60 * 60 * 1e3, 500);
    return result;
  }
  const SAFE_HOMOGENEOUS_FAMILIES = /* @__PURE__ */ new Set([
    "felidae",
    "ursidae",
    "elephantidae",
    "giraffidae",
    "spheniscidae",
    "rhinocerotidae",
    "hippopotamidae",
    "cheloniidae",
    "delphinidae",
    "falconidae",
    "crocodylidae",
    "formicidae",
    "apidae",
    "strigidae",
    "tytonidae",
    "balaenopteridae",
    "phocidae",
    "otariidae",
    "anatidae"
  ]);
  if (!options?.isFallbackAttempt) {
    const fallbackSteps = [];
    const seenFb = /* @__PURE__ */ new Set([sciLower]);
    if (isSubspecies && sciTokens.length >= 3 && sciLower !== "canis lupus dingo" && sciLower !== "canis lupus familiaris") {
      const parentSpecies = `${sciTokens[0].charAt(0).toUpperCase() + sciTokens[0].slice(1)} ${sciTokens[1]}`;
      if (!seenFb.has(parentSpecies.toLowerCase())) {
        seenFb.add(parentSpecies.toLowerCase());
        fallbackSteps.push({ sci: parentSpecies, rank: "Species", label: `Parent species (${parentSpecies})` });
      }
    } else if (isGroupTaxon && familyClean && !seenFb.has(familyClean.toLowerCase()) && SAFE_HOMOGENEOUS_FAMILIES.has(familyClean.toLowerCase())) {
      seenFb.add(familyClean.toLowerCase());
      fallbackSteps.push({ sci: familyClean, rank: "Family", label: `Related ${familyClean} family clip` });
    }
    if (fallbackSteps.length > 0) {
      const fallbackResults = await Promise.all(
        fallbackSteps.slice(0, 1).map(
          (step) => fetchAccurateTaxonVideo(step.sci, step.common, void 0, {
            rank: step.rank,
            category: options?.category,
            isExtinct: options?.isExtinct,
            apiKey: options?.apiKey,
            isFallbackAttempt: true,
            fallbackRankLabel: step.label
          })
        )
      );
      const fb = fallbackResults.find((r) => r.found);
      if (fb) {
        const fbResult = {
          ...fb,
          wikipediaUrl: wikipediaUrl || (cleanSci ? `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanSci.replace(/\s+/g, "_"))}` : fb.wikipediaUrl),
          matchType: "group_fallback"
        };
        setCached(VIDEO_CACHE, cacheKey, fbResult, 60 * 60 * 1e3, 500);
        return fbResult;
      }
    }
  }
  const emptyResult = { found: false };
  setCached(VIDEO_CACHE, cacheKey, emptyResult, 2 * 60 * 1e3, 500);
  return emptyResult;
}
var BIO_IMG_HEADERS = {
  "User-Agent": "SciVerse-AnatomyLab/2.0 (https://sciverse.app)",
  Accept: "application/json"
};
var BIO_ASTRONOMY_PATTERN = /\b(black\s*hole|galaxy|galaxies|nebula|planet|planets|mars|jupiter|saturn|venus|mercury|uranus|neptune|pluto|solar\s+system|sun|moon|eclipse|supernova|comet|asteroid|telescope|hubble|james\s+webb|jwst|astronaut|space|cosmos|milky\s+way|exoplanet|star|stars)\b/i;
var BIO_ANATOMY_PATTERN = /\b(anatomy|physiology|organ|organs|tissue|histology|microscop|cell|mitochondri|chloroplast|ribosome|golgi|endoplasmic|lysosome|nucleus|membrane|dna|rna|chromosome|mitosis|meiosis|heart|cardiac|atrium|ventricle|valve|aorta|artery|arteries|vein|veins|capillary|capillaries|blood\s+flow|circulation|lung|lungs|alveoli|trachea|bronch|diaphragm|respirat|brain|cerebrum|cerebellum|medulla|neuron|synapse|axon|dendrite|myelin|spinal\s+cord|nervous\s+system|kidney|renal|nephron|glomerulus|bowman|ureter|bladder|liver|hepatic|gallbladder|bile|stomach|gastric|oesophagus|esophagus|intestine|duodenum|ileum|villi|colon|pancreas|insulin|spleen|bone|skeletal|femur|humerus|skull|cranium|ribcage|vertebra|spine|cartilage|joint|marrow|muscle|muscular|sarcomere|actin|myosin|biceps|triceps|tendon|ligament|endocrine|pituitary|thyroid|adrenal|lymph|lymphatic|immune|eye|retina|cornea|ear|cochlea|skin|integument|epidermis|dermis|reproduct|ovary|uterus|placenta|testis|sperm|flower|stamen|stoma|xylem|phloem|photosynthesis)\b/i;
var BAD_BIO_IMAGE_PATTERN = /\b(icon|logo|favicon|flag of|coat of arms|emblem|seal of|signature|qr code|barcode|placeholder|blank map|locator map|album cover|movie poster|screenshot|ui mockup|wikimedia logo|commons-logo|disambig|ai-generated|midjourney|dall-e|stable diffusion|woodcut|ancient chinese|etching|caricature|cartoon)\b/i;
async function fetchJsonSafe2(url, timeoutMs = 3e3) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: BIO_IMG_HEADERS });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function fetchTextSafe(url, timeoutMs = 2800) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": BIO_IMG_HEADERS["User-Agent"] } });
    if (!r.ok) return "";
    return await r.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}
function normalizeMediaCdnUrl2(rawUrl) {
  const u = String(rawUrl || "").trim();
  if (!u) return "";
  if (/^https?:\/\/[^/]*wikimedia\.org/i.test(u)) {
    return u.replace(/^http:\/\//i, "https://").split("?")[0];
  }
  return u.replace(/^http:\/\//i, "https://");
}
function isTrustedFastCdn2(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "upload.wikimedia.org" || host === "thumb.wikimedia.org" || host === "openi.nlm.nih.gov" || host === "iiif.wellcomecollection.org" || host.endsWith(".inaturalist.org") || host === "inaturalist-open-data.s3.amazonaws.com" || host === "images-assets.nasa.gov";
  } catch {
    return false;
  }
}
async function verifyLiveImageUrl2(url, timeoutMs = 2200) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (isTrustedFastCdn2(url)) return true;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SciVerseAnatomyLab/2.0; https://sciverse.app)"
      }
    });
    if (r.ok) {
      const ct = (r.headers.get("content-type") || "").toLowerCase();
      if (ct.startsWith("image/") || !ct) return true;
    }
    if (r.status === 405 || r.status === 403) {
      const ctrl2 = new AbortController();
      const t2 = setTimeout(() => ctrl2.abort(), 1600);
      try {
        const rg = await fetch(url, {
          method: "GET",
          redirect: "follow",
          signal: ctrl2.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; SciVerseAnatomyLab/2.0; https://sciverse.app)",
            Range: "bytes=0-1023"
          }
        });
        const ct2 = (rg.headers.get("content-type") || "").toLowerCase();
        return rg.ok && (ct2.startsWith("image/") || !ct2);
      } finally {
        clearTimeout(t2);
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
function extractFilenameFromUrl2(url) {
  try {
    const pathname = decodeURIComponent(new URL(url).pathname);
    const segs = pathname.split("/").filter(Boolean);
    const last = segs[segs.length - 1] || "";
    const clean = last.replace(/^\d+px-/, "");
    return clean.replace(/_/g, " ").trim();
  } catch {
    return "";
  }
}
function classifyScientificMediaType2(meta) {
  const mime = (meta.mime || "").toLowerCase();
  const text = `${meta.title || ""} ${meta.fileName || ""} ${meta.description || ""} ${meta.url || ""}`.toLowerCase();
  const isSvgDerived = mime === "image/svg+xml" || /\.svg(?:\/|\?|$|\.)/i.test(meta.url || "");
  if (/\b(microscop|micrograph|afm\b|atomic force|histolog|h&e|hematoxylin|eosin|stained|immunofluorescen|confocal|scanning electron|transmission electron|\bsem\b|\btem\b|smear|magnification|\b\d{2,4}x\b)\b/i.test(
    text
  )) {
    return "Microscopic Image";
  }
  if (isSvgDerived || /\b(diagram|schematic|scheme|pathway|cycle|chart|labeled|labelled|numlabels|esquema|flowchart|cross[- ]section)\b/i.test(
    text
  )) {
    return "Anatomical Diagram";
  }
  if (/\b(3d|three[- ]dimensional|volumetric|surface\s+rendering|bodyparts3d|anatomography|vtk|mesh|segmented\s+3d|cad\s+model|anatomical\s+model)\b/i.test(
    text
  )) {
    return "3D Render / Model";
  }
  if (/\b(autopsy|dissect|cadaver|specimen|gross\s+anatomy|real\s+human|photo\b|photograph|endoscop|laparoscop|coronary\s+vessels|mri\b|radiograph|x-ray)\b/i.test(
    text
  ) && !/\b(diagram|schema|schematic|openstax|blausen|vector|illustration|drawing|sketch|exterior\s+view)\b/i.test(text)) {
    return "Real Photograph";
  }
  if (!/\b(photo|photograph|autopsy|dissect|cadaver)\b/i.test(`${meta.title || ""} ${meta.fileName || ""}`) && (/\b(openstax|blausen|gray'?s|illustration|artwork|plate|drawing|painted|nci\s+visuals|medical\s+art|anterior\s+exterior\s+view|posterior\s+view|internal\s+anatomy)\b/i.test(
    text
  ) || (meta.sourceName || "").includes("OpenStax") || (meta.sourceName || "").includes("Wellcome"))) {
    return "Medical Illustration";
  }
  if ((meta.sourceName || "").includes("iNaturalist") || (meta.sourceName || "").includes("NASA")) {
    return "Real Photograph";
  }
  if (mime === "image/png" || /\.png(\?|$)/i.test(meta.url || "")) {
    if (/\b(anatomy|structure|system|organ|cell|bone|muscle|nephron|heart|kidney|brain|lung|liver)\b/i.test(text)) {
      return "Anatomical Diagram";
    }
  }
  return "Real Photograph";
}
async function gatherScientificImageCandidates2(searchQuery, kind, options) {
  const cleanQ = searchQuery.trim();
  if (!cleanQ) return [];
  const allowDiagrams = kind === "anatomy" || kind === "science" || kind === "general" || kind === "nature";
  const isAstro = BIO_ASTRONOMY_PATTERN.test(cleanQ);
  const isMedicalOrBio = kind === "anatomy" || BIO_ANATOMY_PATTERN.test(cleanQ);
  const coreTerm = cleanQ.replace(/\b(anatomy|labelled|labeled|diagram|illustration|microscope|real|specimen)\b/gi, "").trim() || cleanQ;
  const ANATOMY_STOP_WORDS = /* @__PURE__ */ new Set([
    "human",
    "body",
    "organ",
    "system",
    "structure",
    "anatomy",
    "physiology",
    "diagram",
    "labelled",
    "labeled",
    "illustration",
    "picture",
    "photo",
    "image",
    "microscope",
    "microscopic",
    "real",
    "specimen",
    "compare",
    "versus"
  ]);
  const rawTokens = coreTerm.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const keyTokens = rawTokens.filter((w) => !ANATOMY_STOP_WORDS.has(w));
  const activeTokens = keyTokens.length > 0 ? keyTokens : rawTokens;
  const STEM_SYNONYMS = {
    heart: ["cardiac", "coronary", "ventricle", "atrium", "myocard", "aorta"],
    kidney: ["renal", "nephron", "glomerul"],
    nephron: ["kidney", "renal", "glomerul", "tubule", "bowman"],
    lung: ["pulmonary", "alveol", "bronch", "respirat", "trachea", "pleura"],
    lungs: ["pulmonary", "alveol", "bronch", "respirat", "trachea"],
    brain: ["cerebr", "cerebell", "encephal", "cortex", "medulla"],
    liver: ["hepat", "biliary"],
    stomach: ["gastric", "pylor", "fundus"],
    bone: ["oste", "femur", "skelet", "trabecul", "marrow", "perioste"],
    femur: ["femoral", "thigh", "bone"],
    muscle: ["myofibril", "sarcomere", "actin", "myosin", "striated", "biceps"],
    artery: ["arterial", "aorta", "tunica"],
    arteries: ["arterial", "artery", "aorta"],
    vein: ["venous", "vena"],
    veins: ["venous", "vein", "vena"],
    neuron: ["axon", "dendrite", "synapse", "myelin", "soma"],
    skin: ["epidermis", "dermis", "integument", "melanocyte"]
  };
  const expandedStems = new Set(activeTokens);
  for (const tok of activeTokens) {
    const syns = STEM_SYNONYMS[tok];
    if (syns) syns.forEach((s) => expandedStems.add(s));
  }
  const openStaxQuery = isMedicalOrBio ? options?.preferDiagram ? `${coreTerm} (OpenStax OR Blausen)` : `${coreTerm} OpenStax` : "";
  const [
    wikiExactData,
    wikiSearchData,
    commonsData,
    commonsOpenStaxData,
    openiData,
    wellcomeData,
    openverseData,
    inatData,
    nasaData
  ] = await Promise.all([
    fetchJsonSafe2(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        coreTerm
      )}&redirects=1&prop=pageimages|info|extracts&exintro=1&explaintext=1&exchars=220&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`,
      1700
    ),
    fetchJsonSafe2(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        coreTerm
      )}&gsrlimit=4&prop=pageimages|info|extracts&exintro=1&explaintext=1&exchars=220&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`,
      1700
    ),
    fetchJsonSafe2(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        cleanQ
      )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`,
      1900
    ),
    openStaxQuery ? fetchJsonSafe2(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        openStaxQuery
      )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`,
      1900
    ) : Promise.resolve(null),
    isMedicalOrBio ? fetchJsonSafe2(
      `https://openi.nlm.nih.gov/api/search?query=${encodeURIComponent(coreTerm)}&m=1&n=6`,
      1800
    ) : Promise.resolve(null),
    isMedicalOrBio ? fetchJsonSafe2(
      `https://api.wellcomecollection.org/catalogue/v2/works?query=${encodeURIComponent(
        coreTerm
      )}&workType=q&pageSize=5`,
      1700
    ) : Promise.resolve(null),
    fetchJsonSafe2(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(coreTerm)}&page_size=5`,
      1600
    ),
    kind === "animal" || kind === "nature" ? fetchJsonSafe2(
      `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanQ)}&per_page=4&is_active=true`,
      1600
    ) : Promise.resolve(null),
    isAstro ? fetchJsonSafe2(
      `https://images-api.nasa.gov/search?q=${encodeURIComponent(cleanQ)}&media_type=image`,
      1600
    ) : Promise.resolve(null)
  ]);
  const candidates = [];
  const seenUrls = /* @__PURE__ */ new Set();
  const seenFileStems = /* @__PURE__ */ new Set();
  const pushCand = (cand) => {
    const cleanUrl = normalizeMediaCdnUrl2(cand.url);
    if (!cleanUrl || !/^https:\/\//i.test(cleanUrl) || seenUrls.has(cleanUrl)) return;
    if (BAD_BIO_IMAGE_PATTERN.test(`${cand.title} ${cand.fileName} ${cand.description} ${cleanUrl}`)) return;
    const rawFileKey = cand.fileName.replace(/^File:/i, "").replace(/\.(svg|png|jpe?g|webp|gif)+$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (rawFileKey.length > 8 && seenFileStems.has(rawFileKey)) return;
    const mediaType = cand.mediaType || classifyScientificMediaType2({
      mime: cand.mime,
      title: cand.title,
      fileName: cand.fileName,
      description: cand.description,
      sourceName: cand.sourceName,
      url: cleanUrl
    });
    const titleAndFile = `${cand.title} ${cand.fileName}`.toLowerCase();
    const fullMeta = `${titleAndFile} ${cand.description}`.toLowerCase();
    let titleMatches = 0;
    let bodyMatches = 0;
    for (const stem of expandedStems) {
      if (titleAndFile.includes(stem)) titleMatches++;
      else if (fullMeta.includes(stem)) bodyMatches++;
    }
    const totalMatches = titleMatches + bodyMatches;
    let adjustedScore = cand.score;
    if (titleMatches > 0) adjustedScore += 150 + titleMatches * 45;
    else if (bodyMatches > 0) adjustedScore += 40;
    else if (activeTokens.length > 0) adjustedScore -= 550;
    if (isMedicalOrBio && !/\b(dog|canine|cat|feline|rat|mouse|frog|pig|horse|cow)\b/i.test(cleanQ) && /\b(dog'?s?|canine|feline|equine|bovine|porcine|veterinary|murine)\b/i.test(fullMeta)) {
      adjustedScore -= 240;
    }
    if (isMedicalOrBio && !/\b(leaf|leaves|plant|insect|fly|wing|diptera|moth|beetle|botan)\b/i.test(cleanQ) && /\b(wing\s+veins?|canacidae|diptera|venation|entomolog|leaf\s+vein|petiole|dicot|monocot)\b/i.test(fullMeta)) {
      adjustedScore -= 600;
    }
    if (options?.preferDiagram && (mediaType === "Anatomical Diagram" || mediaType === "Medical Illustration")) {
      adjustedScore += 110;
    }
    if (options?.preferPhoto && (mediaType === "Real Photograph" || mediaType === "Microscopic Image")) {
      adjustedScore += 110;
    }
    seenUrls.add(cleanUrl);
    if (rawFileKey.length > 8) seenFileStems.add(rawFileKey);
    candidates.push({ ...cand, url: cleanUrl, mediaType, score: adjustedScore, _matchedTokens: totalMatches });
  };
  if (Array.isArray(inatData?.results)) {
    for (const t of inatData.results) {
      const photo = t?.default_photo?.medium_url || t?.default_photo?.url;
      if (!photo) continue;
      const common = t?.preferred_common_name || t?.name || cleanQ;
      const sci = t?.name || "";
      pushCand({
        url: String(photo),
        fileName: `${common} ${sci}`.trim(),
        title: `${common}${sci && sci !== common ? ` (${sci})` : ""}`,
        description: `Authentic biological taxon photograph (${t?.iconic_taxon_name || "Nature"})`,
        sourceName: "iNaturalist",
        sourceUrl: t?.wikipedia_url || (t?.id ? `https://www.inaturalist.org/taxa/${t.id}` : void 0),
        mediaType: "Real Photograph",
        score: kind === "animal" ? 940 : 815
      });
    }
  }
  if (Array.isArray(nasaData?.collection?.items)) {
    for (const item of nasaData.collection.items.slice(0, 5)) {
      const link = Array.isArray(item?.links) ? item.links.find((l) => l?.href && (l?.render === "image" || /\.(jpg|jpeg|png)$/i.test(l.href))) : null;
      const meta = Array.isArray(item?.data) ? item.data[0] : null;
      if (!link?.href || !meta?.title) continue;
      const nasaId = meta?.nasa_id || "";
      pushCand({
        url: String(link.href),
        fileName: String(meta.title),
        title: String(meta.title),
        description: String(meta.description || meta.title).slice(0, 220),
        sourceName: "NASA",
        sourceUrl: nasaId ? `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}` : "https://images.nasa.gov",
        score: 915
      });
    }
  }
  const consumeCommonsResult = (dataObj, bonusScore) => {
    const commonsFiles = dataObj?.query?.pages ? Object.values(dataObj.query.pages) : [];
    for (const file of commonsFiles) {
      const info = Array.isArray(file?.imageinfo) ? file.imageinfo[0] : null;
      if (!info) continue;
      const mime = String(info?.mime || "").toLowerCase();
      const isRaster = mime === "image/jpeg" || mime === "image/png" || mime === "image/webp";
      const isDiagramSvg = allowDiagrams && mime === "image/svg+xml" && Boolean(info?.thumburl);
      if (!isRaster && !isDiagramSvg) continue;
      const url = info?.thumburl || info?.url;
      if (!url) continue;
      const w = Number(info?.thumbwidth || info?.width || 0);
      const h = Number(info?.thumbheight || info?.height || 0);
      if (w && w < 220 || h && h < 160) continue;
      const title = String(file?.title || "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
      const desc = String(info?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
      const artist = String(info?.extmetadata?.Artist?.value || info?.extmetadata?.Credit?.value || "").replace(/<[^>]+>/g, " ").trim();
      if (kind === "animal" && /\b(map|range|distribution|cladogram|phylogeny|apparatus|electrometer|generator|circuit)\b/i.test(
        `${title} ${desc}`
      )) {
        continue;
      }
      const combinedMeta = `${title} ${desc} ${artist}`.toLowerCase();
      let sourceLabel = "Wikimedia Commons";
      if (/\bopenstax\b/i.test(combinedMeta)) sourceLabel = "OpenStax \xB7 Wikimedia Commons";
      else if (/\bblausen\b/i.test(combinedMeta)) sourceLabel = "Blausen Medical \xB7 Wikimedia Commons";
      else if (/\bnational cancer institute\b|\bnci\b/i.test(combinedMeta)) sourceLabel = "NCI Visuals \xB7 Wikimedia Commons";
      else if (/\bcenters for disease control\b|\bcdc\b/i.test(combinedMeta)) sourceLabel = "CDC PHIL \xB7 Wikimedia Commons";
      pushCand({
        url: String(url),
        fileName: title,
        title,
        description: desc || title,
        sourceName: sourceLabel,
        sourceUrl: info?.descriptionurl ? String(info.descriptionurl) : void 0,
        mime,
        score: (isDiagramSvg && (kind === "anatomy" || kind === "nature" || kind === "science") ? 875 : 840) + bonusScore
      });
    }
  };
  consumeCommonsResult(commonsOpenStaxData, 35);
  consumeCommonsResult(commonsData, 0);
  if (Array.isArray(openiData?.list)) {
    for (const item of openiData.list) {
      const relImg = item?.imgLarge || item?.imgThumb;
      if (!relImg) continue;
      const fullImgUrl = String(relImg).startsWith("http") ? String(relImg) : `https://openi.nlm.nih.gov${String(relImg).startsWith("/") ? "" : "/"}${relImg}`;
      const cap = String(item?.image?.caption || item?.imgType || item?.title || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240);
      const title = String(item?.title || coreTerm).replace(/<[^>]+>/g, " ").trim();
      const pmcUrl = item?.pmc_url ? String(item.pmc_url).replace(/^http:\/\//i, "https://") : item?.pmcid ? `https://pmc.ncbi.nlm.nih.gov/articles/PMC${item.pmcid}/` : "https://openi.nlm.nih.gov";
      pushCand({
        url: fullImgUrl,
        fileName: `${title} ${cap.slice(0, 60)}`,
        title,
        description: cap || title,
        sourceName: "NIH Open-i (NLM / PMC)",
        sourceUrl: pmcUrl,
        score: 855
      });
    }
  }
  if (Array.isArray(wellcomeData?.results)) {
    for (const work of wellcomeData.results) {
      const rawThumb = work?.thumbnail?.url;
      if (!rawThumb) continue;
      const cleanThumb = String(rawThumb).replace(/\/full\/\d+,\//i, "/full/800,/");
      const title = String(work?.title || coreTerm).trim();
      const desc = String(work?.description || title).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
      pushCand({
        url: cleanThumb,
        fileName: title,
        title,
        description: desc,
        sourceName: "Wellcome Collection",
        sourceUrl: work?.id ? `https://wellcomecollection.org/works/${work.id}` : "https://wellcomecollection.org",
        score: 825
      });
    }
  }
  const exactPages = wikiExactData?.query?.pages ? Object.values(wikiExactData.query.pages) : [];
  for (const pg of exactPages) {
    if (pg?.missing !== void 0) continue;
    const thumb = pg?.thumbnail?.source;
    if (!thumb) continue;
    const w = Number(pg?.thumbnail?.width || 0);
    const h = Number(pg?.thumbnail?.height || 0);
    if (w && w < 180 || h && h < 140) continue;
    const title = String(pg?.title || "");
    const fileName = extractFilenameFromUrl2(String(thumb));
    const extract = String(pg?.extract || "").slice(0, 200);
    pushCand({
      url: String(thumb),
      fileName,
      title,
      description: extract || title,
      sourceName: "Wikipedia",
      sourceUrl: pg?.fullurl ? String(pg.fullurl) : void 0,
      score: 900
    });
  }
  const wikiPages = wikiSearchData?.query?.pages ? Object.values(wikiSearchData.query.pages) : [];
  for (const pg of wikiPages) {
    const thumb = pg?.thumbnail?.source;
    if (!thumb) continue;
    const w = Number(pg?.thumbnail?.width || 0);
    const h = Number(pg?.thumbnail?.height || 0);
    if (w && w < 180 || h && h < 140) continue;
    const title = String(pg?.title || "");
    const fileName = extractFilenameFromUrl2(String(thumb));
    const extract = String(pg?.extract || "").slice(0, 200);
    pushCand({
      url: String(thumb),
      fileName,
      title,
      description: extract || title,
      sourceName: "Wikipedia",
      sourceUrl: pg?.fullurl ? String(pg.fullurl) : void 0,
      score: 790
    });
  }
  if (Array.isArray(openverseData?.results)) {
    for (const item of openverseData.results) {
      const url = item?.url || item?.thumbnail;
      if (!url) continue;
      const w = Number(item?.width || 0);
      const h = Number(item?.height || 0);
      if (w && w < 240 || h && h < 180) continue;
      const title = String(item?.title || "").trim();
      const sourceLabel = item?.source ? `Openverse \xB7 ${item.source}` : "Openverse";
      const isFlickr = String(item?.source || "").toLowerCase() === "flickr";
      pushCand({
        url: String(url),
        fileName: title || extractFilenameFromUrl2(String(url)),
        title: title || cleanQ,
        description: title || cleanQ,
        sourceName: sourceLabel,
        sourceUrl: item?.foreign_landing_url ? String(item.foreign_landing_url) : void 0,
        score: isMedicalOrBio && isFlickr ? 690 : 765
      });
    }
  }
  const relevantOnly = candidates.filter((c) => c._matchedTokens > 0);
  const pool = relevantOnly.length >= 2 ? relevantOnly : candidates;
  return pool.sort((a, b) => b.score - a.score).slice(0, 14).map(({ _matchedTokens: _m, ...rest }) => rest);
}
async function searchEducationalAnatomyVideos(topicQuery, maxVideos = 3) {
  const cleanTopic = topicQuery.replace(/\b(anatomy|diagram|labelled|labeled|photo|image|picture|show me|how does|work)\b/gi, "").trim();
  if (!cleanTopic || cleanTopic.length < 2) return [];
  const searchTerms = Array.from(
    /* @__PURE__ */ new Set([`${cleanTopic} anatomy filetype:video`, `${cleanTopic} filetype:video`])
  );
  const [vidResA, vidResB] = await Promise.all(
    searchTerms.map(
      (q) => fetchJsonSafe2(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
          q
        )}&gsrlimit=5&prop=videoinfo&viprop=url|mime|size|derivatives|extmetadata&format=json&origin=*`,
        2600
      )
    )
  );
  const pagesMap = /* @__PURE__ */ new Map();
  for (const resObj of [vidResA, vidResB]) {
    const pages = Object.values(resObj?.query?.pages || {});
    for (const p of pages) {
      if (p?.title && !pagesMap.has(p.title)) {
        pagesMap.set(p.title, p);
      }
    }
  }
  const coreTokens = cleanTopic.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const videos = [];
  const mapMime = (rawMime, rawUrl) => {
    const m = rawMime.toLowerCase();
    const u = rawUrl.toLowerCase();
    if (!u || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
    if (m.includes("mp4") || u.endsWith(".mp4")) return "video/mp4";
    if (m.includes("webm") || u.endsWith(".webm")) return "video/webm";
    if (m.includes("quicktime") || u.endsWith(".mov")) return "video/quicktime";
    return null;
  };
  for (const pg of pagesMap.values()) {
    const vi = Array.isArray(pg?.videoinfo) ? pg.videoinfo[0] : null;
    if (!vi) continue;
    const rawTitle = String(pg.title || "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
    const desc = String(vi?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const combinedText = `${rawTitle} ${desc}`.toLowerCase();
    if (coreTokens.length > 0 && !coreTokens.some((tok) => combinedText.includes(tok))) {
      continue;
    }
    const rawSources = [];
    const seen = /* @__PURE__ */ new Set();
    for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
      const srcUrl = normalizeMediaCdnUrl2(d?.src || "");
      const mapped = mapMime(String(d?.type || ""), srcUrl);
      if (!mapped || seen.has(srcUrl)) continue;
      seen.add(srcUrl);
      rawSources.push({
        url: srcUrl,
        mime: mapped,
        width: d?.width ? Number(d.width) : void 0,
        height: d?.height ? Number(d.height) : void 0,
        isTranscode: true
      });
    }
    const mainUrl = normalizeMediaCdnUrl2(vi?.url || "");
    const mainMapped = mapMime(String(vi?.mime || ""), mainUrl);
    if (mainMapped && !seen.has(mainUrl)) {
      seen.add(mainUrl);
      rawSources.push({
        url: mainUrl,
        mime: mainMapped,
        width: vi?.width ? Number(vi.width) : void 0,
        height: vi?.height ? Number(vi.height) : void 0,
        isTranscode: false
      });
    }
    if (rawSources.length === 0) continue;
    rawSources.sort((a, b) => {
      const aTrans = a.isTranscode ? 2e3 : 0;
      const bTrans = b.isTranscode ? 2e3 : 0;
      const aMime = a.mime === "video/mp4" ? 900 : a.mime === "video/webm" ? 600 : 100;
      const bMime = b.mime === "video/mp4" ? 900 : b.mime === "video/webm" ? 600 : 100;
      const aRes = !a.height ? 80 : a.height >= 360 && a.height <= 720 ? 250 + a.height * 0.2 : 120;
      const bRes = !b.height ? 80 : b.height >= 360 && b.height <= 720 ? 250 + b.height * 0.2 : 120;
      return bTrans + bMime + bRes - (aTrans + aMime + aRes);
    });
    const finalSources = rawSources.map(({ isTranscode: _t, ...rest }) => rest).slice(0, 3);
    const titleLower = rawTitle.toLowerCase();
    const isMedicalAnimation = /\b(anatomyka|blausen|kenhub|animation|3d|flow through|action potential)\b/i.test(
      combinedText
    );
    const isClinicalMri = /\b(mri|ultrasound|echocardiogram|ct\b|endoscop|doppler|fluoroscop|angiogram)\b/i.test(
      combinedText
    );
    const isMicroscopy = /\b(microscop|mitosis|streaming|cell|histolog|perfusion)\b/i.test(combinedText);
    const hasAnatomicalContext = /\b(anatomy|anatomical|physiology|organ|human|medical|clinical|cardiac|ventricle|atrium|pulmonary|vascular|artery|vein|nephron|kidney|femur|bone|skeleton|neuron|brain|muscle|sarcomere|biology|morphology|dissection)\b/i.test(
      combinedText
    );
    const looksLikeEntertainmentOrMovie = /\b(film|movie|cinema|silent film|trailer|music video|hero|romance|drama|comedy|19[0-8]\d|actor|actress|directed by|screenplay|box office|song)\b/i.test(
      combinedText
    ) || /\(\d{4}\)/.test(rawTitle);
    if (looksLikeEntertainmentOrMovie && !hasAnatomicalContext && !isClinicalMri && !isMedicalAnimation) {
      continue;
    }
    const videoKind = isClinicalMri ? "Clinical / MRI Footage" : isMedicalAnimation ? "3D Anatomy Animation" : isMicroscopy ? "Microscopy Footage" : "Educational Video";
    const sourceName = /\bblausen\b/i.test(combinedText) ? "Blausen Medical \xB7 Wikimedia Commons" : /\bkenhub\b/i.test(combinedText) ? "Kenhub \xB7 Wikimedia Commons" : /\bopenstax\b/i.test(combinedText) ? "OpenStax \xB7 Wikimedia Commons" : "Wikimedia Commons";
    let score = 100;
    if (titleLower.includes(cleanTopic.toLowerCase())) score += 80;
    if (hasAnatomicalContext) score += 140;
    if (isMedicalAnimation || isClinicalMri || isMicroscopy) score += 110;
    if (!hasAnatomicalContext && !isClinicalMri && !isMedicalAnimation && !isMicroscopy) score -= 90;
    if (/\b(pronunciation|spoken wikipedia)\b/i.test(combinedText)) score -= 250;
    if (score < 80) continue;
    videos.push({
      title: rawTitle,
      description: desc ? desc.slice(0, 190) : `${videoKind} illustrating ${cleanTopic}.`,
      sourceName,
      originalUrl: vi?.descriptionurl ? String(vi.descriptionurl) : `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(pg.title || ""))}`,
      videoUrl: finalSources[0].url,
      videoSources: finalSources,
      videoKind,
      _score: score
    });
  }
  return videos.sort((a, b) => b._score - a._score).slice(0, maxVideos).map(({ _score: _s, ...v }) => v);
}
var BIOLOGY_MEDIA_CONFIG = {
  human_anatomy_full: {
    wikipediaSlug: "Human_body",
    medlineQuery: "human body anatomy",
    imageFiles: [
      "File:Anatomical Male Figure Showing Heart, Lungs, and Main Arteries.jpg",
      "File:Skeletal muscles homo sapiens.JPG"
    ],
    videoFiles: ["File:Real-time MRI - Thorax.ogv", "File:Skeleton by Anatomyka.webm"],
    imageLabel: "Human body thoracic & systemic vascular anatomy plate",
    videoLabel: "Real-time MRI of beating human heart, breathing lungs & diaphragm inside chest",
    extraSearchTerm: "Human body anatomy OpenStax"
  },
  human_heart: {
    wikipediaSlug: "Heart",
    medlineQuery: "heart anatomy",
    imageFiles: [
      "File:2000 Human Heart Photo.jpg",
      "File:Humhrt2.jpg",
      "File:2008 Internal Anatomy of the HeartN.jpg"
    ],
    videoFiles: ["File:Real-time MRI - Thorax.ogv", "File:Flow through the Heart.webm"],
    imageLabel: "Real anatomical human heart photograph & internal chambers",
    videoLabel: "Real-time cardiac MRI & blood flow animation through the human heart",
    extraSearchTerm: "Human heart chambers valves OpenStax"
  },
  respiratory_system: {
    wikipediaSlug: "Lung",
    medlineQuery: "lungs respiratory system",
    imageFiles: ["File:Poumons2.jpg", "File:Heart-and-lungs.jpg"],
    videoFiles: ["File:Real-time MRI - Thorax.ogv", "File:CT-Thorax-5.0-B70f.ogg", "File:Meet the lungs.webm"],
    imageLabel: "Real anatomical human lungs & pulmonary bronchial anatomy",
    videoLabel: "Real-time thoracic MRI showing human lungs expanding & diaphragm moving",
    extraSearchTerm: "Human lungs alveoli trachea OpenStax"
  },
  skeletal_bone: {
    wikipediaSlug: "Human_skeleton",
    medlineQuery: "bones osteoporosis skeleton",
    imageFiles: ["File:Human-Skeleton.jpg", "File:Femur - anterior view2.png"],
    videoFiles: ["File:Skeleton by Anatomyka.webm"],
    imageLabel: "Real articulated human skeleton specimen photograph",
    videoLabel: "3D anatomical walkthrough of human skeletal architecture",
    extraSearchTerm: "Long bone femur compact spongy OpenStax"
  },
  muscular_anatomy: {
    wikipediaSlug: "Skeletal_muscle",
    medlineQuery: "muscle disorders skeletal muscle",
    imageFiles: ["File:Skeletal muscles homo sapiens.JPG"],
    videoFiles: [
      "File:A-Novel-Striated-Muscle-Specific-Myosin-Blocking-Drug-for-the-Study-of-Neuromuscular-Physiology-Video1.ogv"
    ],
    imageLabel: "Human skeletal musculature anterior anatomical figure",
    videoLabel: "Striated muscle fibre contraction & neuromuscular physiology video",
    extraSearchTerm: "Sarcomere skeletal muscle actin myosin OpenStax"
  },
  nervous_neuron: {
    wikipediaSlug: "Human_brain",
    medlineQuery: "brain nervous system neuron",
    imageFiles: ["File:Human brain.jpg", "File:Brain autopsy lateral view.jpg"],
    videoFiles: ["File:Action potential video (larger).ogv"],
    imageLabel: "Real human brain photograph showing gyri, sulci & cerebellum",
    videoLabel: "Action potential propagation along a neuronal membrane",
    extraSearchTerm: "Motor neuron synapse brain OpenStax"
  },
  digestive_system: {
    wikipediaSlug: "Human_digestive_system",
    medlineQuery: "digestive system stomach",
    imageFiles: ["File:GI normal.jpg"],
    videoFiles: ["File:Real-time MRI - Swallowing (Pineapple Juice).ogv"],
    imageLabel: "Clinical gastrointestinal tract & stomach anatomical visualization",
    videoLabel: "Real-time MRI of human swallowing & oesophageal peristalsis",
    extraSearchTerm: "Human digestive system stomach intestines OpenStax"
  },
  nephron: {
    wikipediaSlug: "Kidney",
    medlineQuery: "kidneys nephron",
    imageFiles: ["File:Anatomy and physiology of animals Dissected kidney.jpg", "File:Kidney anatomy model.jpg"],
    videoFiles: ["File:Fetal kidney perfusion and fetal breathing activity.ogv"],
    imageLabel: "Real dissected mammalian kidney showing cortex, medulla & renal pelvis",
    videoLabel: "Clinical Doppler ultrasound of kidney renal perfusion",
    extraSearchTerm: "Nephron kidney glomerulus OpenStax"
  },
  animal_cell: {
    wikipediaSlug: "Mitosis",
    medlineQuery: "cell biology genes",
    imageFiles: ["File:Mitosis-fluorescent.jpg", "File:Typical human cell.tif"],
    videoFiles: ["File:Mitosis drosophila larva.ogv"],
    imageLabel: "Fluorescence microscopy of eukaryotic animal cell nuclei & microtubules",
    videoLabel: "Live time-lapse microscopy of eukaryotic mitotic cell division",
    extraSearchTerm: "Animal cell organelles mitochondria OpenStax"
  },
  plant_cell: {
    wikipediaSlug: "Plant_cell",
    medlineQuery: "plant cell chloroplasts",
    imageFiles: ["File:Plagiomnium affine laminazellen.jpeg"],
    videoFiles: ["File:Video- Cytoplasmic Streaming in Egeria densa.webm"],
    imageLabel: "Light micrograph of living plant cells packed with green chloroplasts",
    videoLabel: "Live light microscopy of cytoplasmic streaming & chloroplast movement in plant cells",
    extraSearchTerm: "Plant cell structure diagram"
  },
  flower_reproduction: {
    wikipediaSlug: "Pollination",
    medlineQuery: "angiosperm flower anatomy",
    imageFiles: ["File:Magnolia grandiflora - flower 1.jpg"],
    videoFiles: ["File:Slow Motion Bee Flight - Close-up video of honey bees.webm", "File:Polinizaci\xF3n de un girasol.webm"],
    imageLabel: "Real flowering angiosperm showing stamens, carpels & petals",
    videoLabel: "Slow-motion close-up of honey bee pollination on flowers",
    extraSearchTerm: "Flower anatomy diagram stamen carpel"
  },
  leaf_flower: {
    wikipediaSlug: "Stoma",
    medlineQuery: "plant leaf stomata",
    imageFiles: ["File:Tomato leaf stomate 1-color.jpg"],
    videoFiles: ["File:Travel Deep Inside a Leaf - Annotated Version - California Academy of Sciences.webm"],
    imageLabel: "Colorized electron micrograph of an open leaf stoma and guard cells",
    videoLabel: "Microscopic journey inside leaf mesophyll, chloroplasts & stomata",
    extraSearchTerm: "Leaf cross section diagram"
  }
};
var BIO_MEDIA_CACHE = /* @__PURE__ */ new Map();
var ANATOMY_DOSSIER_CACHE = /* @__PURE__ */ new Map();
function decodeXmlEntities(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'");
}
function stripTags(s) {
  return decodeXmlEntities(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
async function fetchMedlinePlusTopic(query) {
  const xml = await fetchTextSafe(
    `https://wsearch.nlm.nih.gov/ws/query?db=healthTopics&term=${encodeURIComponent(query)}&retmax=2`,
    1700
  );
  if (!xml) return null;
  const docMatch = xml.match(/<document[^>]*url="([^"]+)"[^>]*>([\s\S]*?)<\/document>/i);
  if (!docMatch) return null;
  const url = docMatch[1];
  const inner = docMatch[2];
  const titleMatch = inner.match(/<content name="title">([\s\S]*?)<\/content>/i);
  const summaryMatch = inner.match(/<content name="FullSummary">([\s\S]*?)<\/content>/i);
  const orgMatch = inner.match(/<content name="organizationName">([\s\S]*?)<\/content>/i);
  return {
    url,
    title: titleMatch ? stripTags(titleMatch[1]) : void 0,
    summary: summaryMatch ? stripTags(summaryMatch[1]).slice(0, 850) : void 0,
    organization: orgMatch ? stripTags(orgMatch[1]) : "U.S. National Library of Medicine (MedlinePlus)"
  };
}
async function fetchWikipediaAnatomySummary(query) {
  const directPromise = fetchJsonSafe2(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query.trim().replace(/ /g, "_"))}`,
    1600
  );
  const searchPromise = fetchJsonSafe2(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      `${query}`
    )}&srlimit=3&format=json&origin=*`,
    1600
  );
  const directSum = await directPromise;
  const directExtract = String(directSum?.extract || "").trim();
  if (directExtract && directSum?.type !== "disambiguation") {
    return {
      title: String(directSum?.title || query),
      extract: directExtract.slice(0, 900),
      url: String(
        directSum?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(String(directSum?.title || query).replace(/ /g, "_"))}`
      ),
      thumb: directSum?.thumbnail?.source ? normalizeMediaCdnUrl2(String(directSum.thumbnail.source)) : void 0
    };
  }
  const searchData = await searchPromise;
  const hits = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
  const candidateTitles = hits.map((h) => String(h.title || "")).filter((t) => t && t.toLowerCase() !== query.trim().toLowerCase()).slice(0, 2);
  if (candidateTitles.length === 0) return null;
  const fallbackSums = await Promise.all(
    candidateTitles.map(
      (t) => fetchJsonSafe2(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, "_"))}`,
        1600
      )
    )
  );
  for (let i = 0; i < fallbackSums.length; i++) {
    const sum = fallbackSums[i];
    const extract = String(sum?.extract || "").trim();
    if (!extract || sum?.type === "disambiguation") continue;
    const t = candidateTitles[i];
    return {
      title: String(sum?.title || t),
      extract: extract.slice(0, 900),
      url: String(
        sum?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(String(sum?.title || t).replace(/ /g, "_"))}`
      ),
      thumb: sum?.thumbnail?.source ? normalizeMediaCdnUrl2(String(sum.thumbnail.source)) : void 0
    };
  }
  return null;
}
function matchLabModelForAnatomyQuery(q) {
  const s = q.toLowerCase();
  if (/\b(heart|atrium|ventricle|aorta|mitral|tricuspid|coronary|cardiac|pericard)\b/.test(s)) return "human_heart";
  if (/\b(lung|lungs|alveoli|trachea|bronch|diaphragm|pleura|respirat)\b/.test(s)) return "respiratory_system";
  if (/\b(femur|humerus|tibia|fibula|radius|ulna|rib|sternum|skull|cranium|spine|vertebra|pelvis|bone|skeleton|marrow|cartilage)\b/.test(s))
    return "skeletal_bone";
  if (/\b(biceps|triceps|sarcomere|actin|myosin|muscle|muscular|tendon|deltoid|quadricep)\b/.test(s))
    return "muscular_anatomy";
  if (/\b(brain|cerebrum|cerebellum|medulla|neuron|synapse|axon|dendrite|myelin|spinal\s+cord|nerve|nervous)\b/.test(s))
    return "nervous_neuron";
  if (/\b(stomach|liver|gallbladder|pancreas|oesophagus|esophagus|intestine|ileum|duodenum|colon|digestive|villi)\b/.test(s))
    return "digestive_system";
  if (/\b(kidney|nephron|glomerulus|bowman|renal|henle|ureter|urinary)\b/.test(s)) return "nephron";
  if (/\b(animal cell|mitochondri|nucleus|golgi|lysosome|endoplasmic|ribosome|plasma membrane)\b/.test(s))
    return "animal_cell";
  if (/\b(plant cell|chloroplast|vacuole|cell wall|plasmodesma)\b/.test(s)) return "plant_cell";
  if (/\b(flower|petal|stamen|anther|ovary|ovule|stigma|pollen)\b/.test(s)) return "flower_reproduction";
  if (/\b(leaf|stomata|stoma|guard cell|palisade|xylem|phloem|mesophyll)\b/.test(s)) return "leaf_flower";
  if (/\b(human body|integument|skin|torso|artery|arteries|vein|veins|vascular|circulation)\b/.test(s))
    return "human_anatomy_full";
  return void 0;
}
async function fetchEnhancedBiologySpecimenMedia(specimenId) {
  const key = specimenId.trim().toLowerCase();
  const cached = getCached(BIO_MEDIA_CACHE, key);
  if (cached) return cached;
  const cfg = BIOLOGY_MEDIA_CONFIG[key] || BIOLOGY_MEDIA_CONFIG.human_anatomy_full;
  const titles = [...cfg.imageFiles, ...cfg.videoFiles];
  const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
    titles.join("|")
  )}&prop=imageinfo|videoinfo&iiprop=url|mime|extmetadata&iiurlwidth=900&viprop=url|mime|derivatives|extmetadata&format=json&origin=*`;
  const [data, multiCands, extraVideos, medline] = await Promise.all([
    fetchJsonSafe2(commonsUrl, 2400),
    gatherScientificImageCandidates2(cfg.extraSearchTerm, "anatomy"),
    searchEducationalAnatomyVideos(cfg.wikipediaSlug.replace(/_/g, " "), 3),
    fetchMedlinePlusTopic(cfg.medlineQuery)
  ]);
  const pages = Object.values(data?.query?.pages || {});
  const byTitle = /* @__PURE__ */ new Map();
  for (const p of pages) {
    if (p?.title && p?.missing === void 0) {
      byTitle.set(String(p.title).toLowerCase(), p);
    }
  }
  let imageUrl;
  let imageCaption = cfg.imageLabel;
  const galleryImages = [];
  const seenImgUrls = /* @__PURE__ */ new Set();
  for (const imgTitle of cfg.imageFiles) {
    const pg = byTitle.get(imgTitle.toLowerCase());
    const ii = Array.isArray(pg?.imageinfo) ? pg.imageinfo[0] : null;
    const candidate = ii?.thumburl || ii?.url;
    if (!candidate) continue;
    const cleanImgUrl = normalizeMediaCdnUrl2(String(candidate));
    const rawDesc = String(ii?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const mime = String(ii?.mime || "");
    const caption = rawDesc && rawDesc.length > 8 ? `${cfg.imageLabel} \u2014 ${rawDesc.slice(0, 140)}` : cfg.imageLabel;
    if (!imageUrl) {
      imageUrl = cleanImgUrl;
      imageCaption = caption;
    }
    if (!seenImgUrls.has(cleanImgUrl)) {
      seenImgUrls.add(cleanImgUrl);
      galleryImages.push({
        url: cleanImgUrl,
        caption,
        sourceName: "Wikimedia Commons",
        sourceUrl: ii?.descriptionurl ? String(ii.descriptionurl) : void 0,
        mediaType: classifyScientificMediaType2({
          mime,
          title: imgTitle,
          description: rawDesc,
          sourceName: "Wikimedia Commons",
          url: cleanImgUrl
        })
      });
    }
  }
  const remainingCands = multiCands.filter((c) => !seenImgUrls.has(c.url)).slice(0, 8);
  const verifyFlags = await Promise.all(remainingCands.map((c) => verifyLiveImageUrl2(c.url, 1100)));
  for (let i = 0; i < remainingCands.length; i++) {
    if (galleryImages.length >= 6) break;
    if (!verifyFlags[i]) continue;
    const c = remainingCands[i];
    if (seenImgUrls.has(c.url)) continue;
    seenImgUrls.add(c.url);
    galleryImages.push({
      url: c.url,
      caption: c.description && c.description !== c.title ? `${c.title} \u2014 ${c.description.slice(0, 110)}` : c.title,
      sourceName: c.sourceName,
      sourceUrl: c.sourceUrl,
      mediaType: c.mediaType
    });
  }
  const mapBioMime = (rawMime, rawUrl) => {
    const m = rawMime.toLowerCase();
    const u = rawUrl.toLowerCase();
    if (!u || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
    if (m.includes("mp4") || u.endsWith(".mp4")) return "video/mp4";
    if (m.includes("webm") || u.endsWith(".webm")) return "video/webm";
    if (m.includes("quicktime") || u.endsWith(".mov")) return "video/quicktime";
    return null;
  };
  let primaryVideoSources = [];
  const videos = [];
  const seenVideoUrls = /* @__PURE__ */ new Set();
  for (const vidTitle of cfg.videoFiles) {
    const pg = byTitle.get(vidTitle.toLowerCase());
    const vi = Array.isArray(pg?.videoinfo) ? pg.videoinfo[0] : null;
    if (!vi) continue;
    const rawSources = [];
    const seen = /* @__PURE__ */ new Set();
    for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
      const srcUrl = normalizeMediaCdnUrl2(d?.src || "");
      const mapped = mapBioMime(String(d?.type || ""), srcUrl);
      if (!mapped || seen.has(srcUrl)) continue;
      seen.add(srcUrl);
      rawSources.push({
        url: srcUrl,
        mime: mapped,
        width: d?.width ? Number(d.width) : void 0,
        height: d?.height ? Number(d.height) : void 0,
        isTranscode: true
      });
    }
    const mainUrl = normalizeMediaCdnUrl2(vi?.url || "");
    const mainMapped = mapBioMime(String(vi?.mime || ""), mainUrl);
    if (mainMapped && !seen.has(mainUrl)) {
      seen.add(mainUrl);
      rawSources.push({
        url: mainUrl,
        mime: mainMapped,
        width: vi?.width ? Number(vi.width) : void 0,
        height: vi?.height ? Number(vi.height) : void 0,
        isTranscode: false
      });
    }
    if (rawSources.length > 0) {
      rawSources.sort((a, b) => {
        const aTrans = a.isTranscode ? 2e3 : 0;
        const bTrans = b.isTranscode ? 2e3 : 0;
        const aMime = a.mime === "video/mp4" ? 900 : a.mime === "video/webm" ? 600 : 100;
        const bMime = b.mime === "video/mp4" ? 900 : b.mime === "video/webm" ? 600 : 100;
        const aRes = !a.height ? 80 : a.height >= 360 && a.height <= 720 ? 250 + a.height * 0.2 : 120;
        const bRes = !b.height ? 80 : b.height >= 360 && b.height <= 720 ? 250 + b.height * 0.2 : 120;
        return bTrans + bMime + bRes - (aTrans + aMime + aRes);
      });
      const sorted = rawSources.map(({ isTranscode: _t, ...rest }) => rest).slice(0, 4);
      if (primaryVideoSources.length === 0) primaryVideoSources = sorted;
      const cleanTitle = vidTitle.replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
      const rawDesc = String(vi?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      seenVideoUrls.add(sorted[0].url);
      videos.push({
        title: cleanTitle,
        description: rawDesc ? rawDesc.slice(0, 180) : cfg.videoLabel,
        sourceName: "Wikimedia Commons",
        originalUrl: vi?.descriptionurl ? String(vi.descriptionurl) : `https://commons.wikimedia.org/wiki/${encodeURIComponent(vidTitle)}`,
        videoUrl: sorted[0].url,
        videoSources: sorted,
        videoKind: /mri|ultrasound|ct/i.test(cleanTitle) ? "Clinical / MRI Footage" : "Educational Anatomy Video"
      });
    }
  }
  for (const ev of extraVideos) {
    if (videos.length >= 4) break;
    if (ev.videoUrl && seenVideoUrls.has(ev.videoUrl)) continue;
    if (ev.videoUrl) seenVideoUrls.add(ev.videoUrl);
    videos.push(ev);
  }
  const wikipediaUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(cfg.wikipediaSlug)}`;
  const citations = [
    ...medline?.url ? [{ name: "MedlinePlus (NIH / NLM)", url: medline.url, note: medline.title || "Authoritative medical overview" }] : [],
    { name: "OpenStax Anatomy & Physiology", url: "https://openstax.org/details/books/anatomy-and-physiology-2e", note: "Peer-reviewed textbook illustrations" },
    { name: "NIH Open-i Biomedical Library", url: `https://openi.nlm.nih.gov/gridquery?q=${encodeURIComponent(cfg.medlineQuery)}`, note: "PubMed Central figures & clinical images" },
    { name: "Wikipedia Reference", url: wikipediaUrl, note: "Encyclopedic reference article" }
  ];
  const result = {
    success: true,
    specimenId: key,
    imageUrl,
    imageCaption,
    videoUrl: primaryVideoSources[0]?.url,
    videoSources: primaryVideoSources,
    videoCaption: cfg.videoLabel,
    wikipediaUrl,
    wikimediaVideoSearchUrl: `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
      `${cfg.wikipediaSlug.replace(/_/g, " ")} filetype:video`
    )}&title=Special:MediaSearch&type=video`,
    galleryImages,
    videos,
    citations
  };
  setCached(BIO_MEDIA_CACHE, key, result, 60 * 60 * 1e3, 60);
  return result;
}
async function searchHumanAnatomyDossier(rawQuery, apiKey) {
  const query = rawQuery.trim();
  const cacheKey = query.toLowerCase();
  const cached = getCached(ANATOMY_DOSSIER_CACHE, cacheKey);
  if (cached) return cached;
  const isCellOrPlant = /\b(cell|mitochondri|chloroplast|ribosome|golgi|lysosome|nucleus|plant|leaf|stoma|flower)\b/i.test(
    query
  );
  const aiDossierPromise = apiKey ? (async () => {
    try {
      const ai = new GoogleGenAI11({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } }
      });
      const prompt = `You are a professor of human anatomy, clinical physiology, and medical education (following OpenStax Anatomy & Physiology, Gray's Anatomy, and NIH/MedlinePlus medical consensus).

Provide a rigorous, scientifically accurate dossier for the anatomical or biological search:
Query: "${query}"

STRICT ACCURACY & CONCISENESS RULES:
- Cite/align ONLY with medically verified OpenStax, Gray's Anatomy, and NIH MedlinePlus anatomy, location, physiological mechanisms, and clinical disorders.
- NEVER invent structures or unverified statistics. If the term spans multiple variants or is not an anatomical structure, state that clearly in "accuracyNote".
- Keep "howItWorks" sequential (step 1, step 2, step 3...) explaining the physiological flow clearly. Keep each text field crisp and high-yield (1\u20132 dense sentences).

Return ONLY valid JSON:
{
  "name": "Standard anatomical name (e.g. 'Human Heart', 'Femur', 'Kidney & Nephron')",
  "latinOrMedicalName": "Accepted Terminologia Anatomica Latin/clinical term (e.g. 'Cor')",
  "category": "Organ" | "Body System" | "Bone" | "Muscle" | "Tissue" | "Vessel / Nerve" | "Cell / Structure" | "Region",
  "system": "Primary physiological system (e.g. 'Cardiovascular System')",
  "overview": "2 crisp sentences summarizing what this structure is and why it is vital.",
  "anatomicalStructure": "Crisp description of macroscopic chambers/layers/landmarks and histological tissue composition.",
  "location": "Precise anatomical position, boundaries, planes, and adjacent organs.",
  "functions": ["Primary function 1", "Primary function 2", "Primary function 3", "Primary function 4"],
  "howItWorks": [
    "Step 1: Sequential physiological mechanism...",
    "Step 2: ...",
    "Step 3: ...",
    "Step 4: ..."
  ],
  "bloodSupplyAndInnervation": "Key arterial supply, venous/lymphatic drainage, and autonomic/somatic nerve supply.",
  "relatedOrgansAndSystems": [
    { "name": "Related organ/structure", "relationship": "How they work together" }
  ],
  "commonDisorders": [
    { "name": "Disorder name", "summary": "Brief clinical pathophysiology" }
  ],
  "relatedTopics": ["Topic 1", "Topic 2", "Topic 3", "Topic 4"],
  "accuracyNote": "Grounded in OpenStax Anatomy & Physiology, NIH MedlinePlus, and Terminologia Anatomica consensus."
}`;
      const models = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
      for (const model of models) {
        if (isModelQuotaCooled(model)) continue;
        try {
          const config = { responseMimeType: "application/json", maxOutputTokens: 1350 };
          if (model === "gemini-3.1-flash-lite") {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel11.MINIMAL };
            config.temperature = 0.2;
          } else {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel11.LOW };
          }
          const callPromise = ai.models.generateContent({
            model,
            contents: [{ text: prompt }],
            config
          });
          callPromise.catch(() => {
          });
          const response = await Promise.race([
            callPromise,
            new Promise((_, rej) => setTimeout(() => rej(new Error("Anatomy AI timeout")), 10500))
          ]);
          const rawTxt = String(response?.text || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
          const jsonMatch = rawTxt.match(/\{[\s\S]*\}/);
          const parsed = JSON.parse((jsonMatch ? jsonMatch[0] : rawTxt).replace(/,\s*([}\]])/g, "$1"));
          if (parsed && parsed.overview && Array.isArray(parsed.functions)) {
            return parsed;
          }
        } catch (err) {
          recordModelFailure("Anatomy", model, err);
        }
      }
    } catch {
    }
    return null;
  })() : Promise.resolve(null);
  const matchedLabModelId = matchLabModelForAnatomyQuery(query);
  const labCfg = matchedLabModelId ? BIOLOGY_MEDIA_CONFIG[matchedLabModelId] : void 0;
  const curatedVideoPromise = labCfg?.videoFiles?.length ? (async () => {
    try {
      const url = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        labCfg.videoFiles.join("|")
      )}&prop=videoinfo&viprop=url|mime|derivatives|extmetadata&format=json&origin=*`;
      const data = await fetchJsonSafe2(url, 1700);
      const pages = Object.values(data?.query?.pages || {});
      const out = [];
      const mapMime = (rawMime, rawUrl) => {
        const m = rawMime.toLowerCase();
        const u = rawUrl.toLowerCase();
        if (!u || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
        if (m.includes("mp4") || u.endsWith(".mp4")) return "video/mp4";
        if (m.includes("webm") || u.endsWith(".webm")) return "video/webm";
        if (m.includes("quicktime") || u.endsWith(".mov")) return "video/quicktime";
        return null;
      };
      for (const pg of pages) {
        const vi = Array.isArray(pg?.videoinfo) ? pg.videoinfo[0] : null;
        if (!vi) continue;
        const rawSources = [];
        const seen = /* @__PURE__ */ new Set();
        for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
          const srcUrl = normalizeMediaCdnUrl2(d?.src || "");
          const mapped = mapMime(String(d?.type || ""), srcUrl);
          if (!mapped || seen.has(srcUrl)) continue;
          seen.add(srcUrl);
          rawSources.push({ url: srcUrl, mime: mapped, width: d?.width ? Number(d.width) : void 0, height: d?.height ? Number(d.height) : void 0, isTranscode: true });
        }
        const mainUrl = normalizeMediaCdnUrl2(vi?.url || "");
        const mainMapped = mapMime(String(vi?.mime || ""), mainUrl);
        if (mainMapped && !seen.has(mainUrl)) {
          seen.add(mainUrl);
          rawSources.push({ url: mainUrl, mime: mainMapped, width: vi?.width ? Number(vi.width) : void 0, height: vi?.height ? Number(vi.height) : void 0, isTranscode: false });
        }
        if (rawSources.length === 0) continue;
        rawSources.sort((a, b) => (b.isTranscode ? 2e3 : 0) + (b.mime === "video/mp4" ? 900 : 600) - ((a.isTranscode ? 2e3 : 0) + (a.mime === "video/mp4" ? 900 : 600)));
        const sorted = rawSources.map(({ isTranscode: _t, ...rest }) => rest).slice(0, 3);
        const cleanTitle = String(pg.title || "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
        out.push({
          title: cleanTitle,
          description: labCfg.videoLabel,
          sourceName: "Wikimedia Commons",
          originalUrl: vi?.descriptionurl ? String(vi.descriptionurl) : `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(pg.title || ""))}`,
          videoUrl: sorted[0].url,
          videoSources: sorted,
          videoKind: /mri|ultrasound|ct/i.test(cleanTitle) ? "Clinical / MRI Footage" : "3D Anatomy Animation"
        });
      }
      return out;
    } catch {
      return [];
    }
  })() : Promise.resolve([]);
  const [wiki, medline, photoCands, diagramCands, searchedVideos, curatedVideos, aiDossier] = await Promise.all([
    fetchWikipediaAnatomySummary(query),
    fetchMedlinePlusTopic(isCellOrPlant ? query : `${query} human anatomy`),
    gatherScientificImageCandidates2(
      isCellOrPlant ? query : `${query} human anatomy`,
      "anatomy",
      { preferPhoto: true }
    ),
    gatherScientificImageCandidates2(
      isCellOrPlant ? `${query} diagram` : `${query} anatomy labelled diagram`,
      "anatomy",
      { preferDiagram: true }
    ),
    searchEducationalAnatomyVideos(query, 4),
    curatedVideoPromise,
    aiDossierPromise
  ]);
  const videos = [];
  const seenVidUrls = /* @__PURE__ */ new Set();
  for (const v of [...curatedVideos, ...searchedVideos]) {
    if (videos.length >= 4) break;
    if (v.videoUrl && seenVidUrls.has(v.videoUrl)) continue;
    if (v.videoUrl) seenVidUrls.add(v.videoUrl);
    videos.push(v);
  }
  const balancedCands = [];
  const seenUrls = /* @__PURE__ */ new Set();
  const sortedPhotos = [...photoCands].sort((a, b) => b.score - a.score);
  const sortedDiagrams = [...diagramCands].sort((a, b) => b.score - a.score);
  const maxLen = Math.max(sortedPhotos.length, sortedDiagrams.length);
  for (let i = 0; i < maxLen; i++) {
    if (sortedPhotos[i] && !seenUrls.has(sortedPhotos[i].url)) {
      seenUrls.add(sortedPhotos[i].url);
      balancedCands.push(sortedPhotos[i]);
    }
    if (sortedDiagrams[i] && !seenUrls.has(sortedDiagrams[i].url)) {
      seenUrls.add(sortedDiagrams[i].url);
      balancedCands.push(sortedDiagrams[i]);
    }
  }
  const verifyBatch = balancedCands.slice(0, 10);
  const liveFlags = await Promise.all(verifyBatch.map((c) => verifyLiveImageUrl2(c.url, 1100)));
  const images = [];
  for (let i = 0; i < verifyBatch.length; i++) {
    if (images.length >= 6) break;
    if (!liveFlags[i]) continue;
    const c = verifyBatch[i];
    images.push({
      url: c.url,
      caption: c.description && c.description.toLowerCase() !== c.title.toLowerCase() ? `${c.title} \u2014 ${c.description.slice(0, 120)}` : c.title,
      sourceName: c.sourceName,
      sourceUrl: c.sourceUrl,
      mediaType: c.mediaType
    });
  }
  if (images.length === 0 && wiki?.thumb) {
    images.push({
      url: wiki.thumb,
      caption: wiki.title,
      sourceName: "Wikipedia",
      sourceUrl: wiki.url,
      mediaType: classifyScientificMediaType2({ title: wiki.title, url: wiki.thumb })
    });
  }
  const encQuery = encodeURIComponent(query);
  const citations = [
    ...medline?.url ? [{ name: "MedlinePlus (NIH / National Library of Medicine)", url: medline.url, note: medline.title }] : [
      {
        name: "MedlinePlus Search (NIH / NLM)",
        url: `https://vsearch.nlm.nih.gov/vivisimo/cgi-bin/query-meta?v%3Aproject=medlineplus&query=${encQuery}`,
        note: "Consumer health & anatomy topics"
      }
    ],
    {
      name: "OpenStax Anatomy & Physiology (2e)",
      url: "https://openstax.org/details/books/anatomy-and-physiology-2e",
      note: "Peer-reviewed university anatomy textbook"
    },
    {
      name: "NIH / PubMed Central Open-i",
      url: `https://openi.nlm.nih.gov/gridquery?q=${encQuery}`,
      note: "Biomedical imagery & open-access articles"
    },
    {
      name: "Wellcome Collection",
      url: `https://wellcomecollection.org/works?query=${encQuery}`,
      note: "Medical history & scientific image archive"
    },
    {
      name: "NCBI Bookshelf / StatPearls",
      url: `https://www.ncbi.nlm.nih.gov/books/?term=${encQuery}`,
      note: "Clinical anatomy peer-reviewed reference"
    },
    {
      name: "Wikipedia",
      url: wiki?.url || `https://en.wikipedia.org/wiki/${encodeURIComponent(query.replace(/\s+/g, "_"))}`,
      note: wiki?.title || "General anatomical reference"
    }
  ];
  const fallbackName = wiki?.title || query.replace(/\b\w/g, (c) => c.toUpperCase());
  const dossier = {
    name: aiDossier?.name || fallbackName,
    latinOrMedicalName: aiDossier?.latinOrMedicalName || "Human Anatomy Reference",
    category: aiDossier?.category || "Organ",
    system: aiDossier?.system || "Human Body System",
    overview: aiDossier?.overview || wiki?.extract || medline?.summary || `${fallbackName} is an essential human biological structure studied in anatomy and physiology.`,
    anatomicalStructure: aiDossier?.anatomicalStructure || wiki?.extract || "Inspect the verified anatomical diagrams, histological micrographs, and photographs below for tissue organization and structural landmarks.",
    location: aiDossier?.location || "Located within its corresponding anatomical compartment; see the cross-sectional diagrams and MedlinePlus links for regional boundaries.",
    functions: Array.isArray(aiDossier?.functions) && aiDossier.functions.length > 0 ? aiDossier.functions : [
      `Maintains specialized physiological homeostasis associated with ${fallbackName}.`,
      "Integrates vascular perfusion, cellular metabolism, and systemic coordination."
    ],
    howItWorks: Array.isArray(aiDossier?.howItWorks) && aiDossier.howItWorks.length > 0 ? aiDossier.howItWorks : [
      `Step 1: Structural tissues of ${fallbackName} receive oxygenated arterial blood and neural signals.`,
      "Step 2: Specialized cells execute biochemical, mechanical, or transport processes.",
      "Step 3: Products, waste metabolites, or nervous impulses are routed to connected target organs."
    ],
    bloodSupplyAndInnervation: aiDossier?.bloodSupplyAndInnervation,
    relatedOrgansAndSystems: Array.isArray(aiDossier?.relatedOrgansAndSystems) && aiDossier.relatedOrgansAndSystems.length > 0 ? aiDossier.relatedOrgansAndSystems.slice(0, 6) : [
      { name: "Human Heart", relationship: "Supplies systemic oxygenated blood" },
      { name: "Human Brain", relationship: "Regulates neural control and feedback" }
    ],
    commonDisorders: Array.isArray(aiDossier?.commonDisorders) && aiDossier.commonDisorders.length > 0 ? aiDossier.commonDisorders.slice(0, 6) : [
      {
        name: `${fallbackName} Clinical Reference`,
        summary: "Consult linked NIH MedlinePlus and NCBI StatPearls citations below for clinical conditions and diagnostics."
      }
    ],
    relatedTopics: Array.isArray(aiDossier?.relatedTopics) && aiDossier.relatedTopics.length > 0 ? aiDossier.relatedTopics.slice(0, 6) : ["Heart", "Lungs", "Kidney", "Human Brain", "Skeletal Muscle"],
    matchedLabModelId,
    accuracyNote: aiDossier?.accuracyNote || "Cross-checked against MedlinePlus (NIH), Wikipedia, OpenStax Anatomy & Physiology, and Wikimedia Commons biomedical media.",
    images,
    videos,
    citations
  };
  setCached(ANATOMY_DOSSIER_CACHE, cacheKey, dossier, 30 * 60 * 1e3, 120);
  return dossier;
}
async function queryWikipediaAnimal(query, kingdom = "Animalia") {
  const searchSuffix = kingdom === "Plantae" ? "plant fruit species botany" : "animal species";
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    `${query} ${searchSuffix}`
  )}&srlimit=6&format=json&origin=*`;
  const searchData = await fetchJsonWithTimeout(searchUrl, 3500);
  const hits = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
  if (hits.length === 0) return null;
  const BAD_WIKI_BINOMIAL_FIRST = /^(the|a|an|there|these|those|this|that|they|its|their|our|his|her|some|many|most|more|several|few|all|both|each|every|other|such|about|around|during|although|however|within|among|between|under|over|after|before|unlike|while|since|because|despite|unless|until|when|where|which|who|what|with|from|into|through|across|along|above|below|near|here|one|two|three|four|five|adult|male|female|young|juvenile|list|lists|national|united|northern|southern|eastern|western|central|south|north|east|west|african|asian|european|american|australian|malaysian|indian|chinese|japanese|british|royal|great|giant|common|little|lesser|large|small|true|false|new|old)$/i;
  const BAD_WIKI_BINOMIAL_SECOND = /^(are|is|was|were|be|been|being|have|has|had|do|does|did|can|could|will|would|shall|should|may|might|must|of|in|on|at|to|for|with|by|from|as|into|like|than|over|after|under|between|among|and|or|but|that|this|these|those|body|head|tail|shell|carapace|legs|wings|eyes|teeth|claws|color|size|weight|length|range|habitat|diet|name|term|word|order|family|genus|group|species|animals|mammals|birds|fish|crabs|insects|wildlife|fauna|recorded|native|found|known)$/i;
  for (const hit of hits.slice(0, 5)) {
    const title = String(hit.title || "").trim();
    if (!title) continue;
    if (/^(list of|lists of|outline of|index of|category:|template:|wikipedia:|portal:)/i.test(title)) continue;
    if (/(\(disambiguation\)|\b(fauna of|flora of|mammals of|birds of|reptiles of|amphibians of|fishes of|wildlife of|national park|zoological park|safari park|botanical garden|sanctuary|reserve|museum|mythology|heraldry|film|album|band|novel|video game)\b)/i.test(title)) {
      continue;
    }
    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      title.replace(/ /g, "_")
    )}`;
    const summary = await fetchJsonWithTimeout(summaryUrl, 3e3);
    if (!isBiologicalAnimalSummary(summary, query)) continue;
    const extract = String(summary?.extract || "").trim();
    if (!extract || /^this is a list of/i.test(extract)) continue;
    let validBinomial;
    const parenMatches = extract.matchAll(/\(\s*([A-Z][a-z]{2,}\s+[a-z]{3,}(?:\s+[a-z]{3,})?)\s*\)/g);
    for (const pm of parenMatches) {
      const parts = pm[1].split(/\s+/);
      if (!BAD_WIKI_BINOMIAL_FIRST.test(parts[0]) && !BAD_WIKI_BINOMIAL_SECOND.test(parts[1])) {
        validBinomial = pm[1];
        break;
      }
    }
    return {
      title: String(summary?.title || title),
      extract,
      binomial: validBinomial
    };
  }
  return null;
}
function mapClassToCategory(className, orderName, isExtinct, kingdomName, queryHint) {
  if (isExtinct) return "extinct";
  const k = (kingdomName || "").toLowerCase();
  const c = (className || "").toLowerCase();
  const o = (orderName || "").toLowerCase();
  const qh = (queryHint || "").toLowerCase();
  if (k === "plantae" || /\b(magnoliopsida|liliopsida|polypodiopsida|pinopsida|ginkgoopsida|cycadopsida|bryopsida)\b/.test(c)) {
    if (/\b(fruit|fruits|berry|berries|drupe|pome|hesperidium|pepo|citrus|mango|apple|banana|plantain|orange|strawberry|pineapple|watermelon|avocado|papaya|guava|coconut|grape|pomegranate|cherry|peach|pear|plum|lemon|lime|kiwifruit|fig|date palm|blueberry|raspberry|blackberry|passion fruit|dragon fruit|pitaya|lychee|jackfruit|soursop|durian|rambutan|tomato|cucumber|pumpkin|grapefruit|tangerine|mandarin|melon|cantaloupe|apricot|mangifera|malus|musa|fragaria|ananas|citrullus|persea|carica|psidium|cocos|vitis|punica|prunus|pyrus|actinidia|vaccinium|rubus|passiflora|litchi|artocarpus|annona|durio|nephelium)\b/i.test(
      `${c} ${o} ${qh}`
    )) {
      return "fruits";
    }
    return "plants";
  }
  if (c.includes("mammal")) return "mammals";
  if (c.includes("aves") || c.includes("bird")) return "birds";
  if (c.includes("reptil") || c.includes("squamata") || c.includes("testudin") || c.includes("crocod") || c.includes("dinosaur")) return "reptiles";
  if (c.includes("amphib")) return "amphibians";
  if (c.includes("chondrichth") || c.includes("actinoptery") || c.includes("teleost") || c.includes("elasmobranch") || c.includes("fish")) return "fish";
  if (c.includes("arachn") || o.includes("araneae") || o.includes("scorpiones")) return "arachnids";
  if (c.includes("insect") || c.includes("hexapod")) return "insects";
  return "invertebrates";
}
function safeParseJson(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*/);
  if (match) txt = match[0];
  const lastBrace = txt.lastIndexOf("}");
  if (lastBrace !== -1) {
    txt = txt.slice(0, lastBrace + 1);
  }
  try {
    return JSON.parse(txt.replace(/,\s*([}\]])/g, "$1"));
  } catch {
    try {
      return JSON.parse(
        txt.replace(/,\s*([}\]])/g, "$1").replace(/[\u0000-\u001F]+/g, " ").replace(/\\(?!["\\/bfnrtu])/g, "\\\\")
      );
    } catch {
      return {};
    }
  }
}
function mapAudioMime(rawMime, rawUrl) {
  const m = rawMime.toLowerCase();
  const u = rawUrl.toLowerCase();
  if (!u || /\.(mid|midi|kar|pdf|djvu)(\?|$)/i.test(u)) return null;
  if (m.includes("mpeg") || m.includes("mp3") || /\.mp3(\?|$)/i.test(u)) return "audio/mpeg";
  if (m.includes("wav") || /\.wav(\?|$)/i.test(u)) return "audio/wav";
  if (m.includes("ogg") || m.includes("vorbis") || m.includes("opus") || /\.(ogg|oga|opus)(\?|$)/i.test(u)) return "audio/ogg";
  if (m.includes("mp4") || m.includes("aac") || /\.(m4a|aac)(\?|$)/i.test(u)) return "audio/mp4";
  if (m.includes("flac") || /\.flac(\?|$)/i.test(u)) return "audio/flac";
  if (m.includes("webm")) return "audio/webm";
  return null;
}
async function searchWikimediaAudioTracks(searchQueries, maxTracks, options) {
  const results = await Promise.all(
    searchQueries.slice(0, 3).map(
      (q) => fetchJsonSafe2(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
          q
        )}&gsrlimit=7&prop=imageinfo&iiprop=url|mime|extmetadata&format=json&origin=*`,
        2200
      )
    )
  );
  const tracks = [];
  const seenUrls = /* @__PURE__ */ new Set();
  const skipPattern = /\b(pronunciation|spoken wikipedia|ll-q|en-us-|en-uk-|en-gb-|en-au-|de-|fr-|es-|ru-|it-|nl-|audio article|anthem|symphony|sonata|ringtone|midi|sfx game)\b/i;
  for (const resObj of results) {
    const pages = Object.values(resObj?.query?.pages || {});
    for (const pg of pages) {
      const ii = Array.isArray(pg?.imageinfo) ? pg.imageinfo[0] : null;
      if (!ii?.url) continue;
      const cleanUrl = normalizeMediaCdnUrl2(String(ii.url));
      if (!cleanUrl || seenUrls.has(cleanUrl)) continue;
      const mime = mapAudioMime(String(ii.mime || ""), cleanUrl);
      if (!mime) continue;
      const rawTitle = String(pg.title || "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
      const desc = String(ii?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const artist = String(ii?.extmetadata?.Artist?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const combined = `${rawTitle} ${desc}`.toLowerCase();
      if (skipPattern.test(combined) || /^en[-_]/i.test(rawTitle)) continue;
      if (options?.requireAnyToken && options.requireAnyToken.length > 0) {
        const matched = options.requireAnyToken.some((tok) => tok.length >= 3 && combined.includes(tok.toLowerCase()));
        if (!matched) continue;
      }
      let score = mime === "audio/mpeg" ? 120 : mime === "audio/wav" ? 105 : 95;
      if (options?.isAnatomy) {
        if (/\b(heart|lub|s1|s2|murmur|auscultation|breath|vesicular|lung|bronch|wheeze|crackle|bowel|peristalsis|cardiac)\b/i.test(combined)) {
          score += 120;
        }
      } else {
        if (/\b(call|song|howl|roar|chirp|vocal|sound|singing|bark|cry|chant)\b/i.test(combined)) {
          score += 90;
        }
      }
      seenUrls.add(cleanUrl);
      tracks.push({
        id: `wm_${Buffer.from(cleanUrl).toString("base64").slice(0, 14)}`,
        title: rawTitle.slice(0, 90),
        url: cleanUrl,
        mime,
        sourceName: "Wikimedia Commons Audio",
        sourceUrl: ii?.descriptionurl ? String(ii.descriptionurl) : `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(pg.title || ""))}`,
        description: desc ? desc.slice(0, 180) : rawTitle,
        recorder: artist ? artist.slice(0, 80) : void 0,
        _score: score
      });
    }
  }
  return tracks.sort((a, b) => b._score - a._score).slice(0, maxTracks).map(({ _score: _s, ...t }) => t);
}
async function fetchBioAudioLibrary(params) {
  const key = `audio_v1|${params.mode}|${(params.specimenId || "").toLowerCase()}|${(params.scientificName || "").toLowerCase()}|${(params.commonName || "").toLowerCase()}|${params.gbifKey || ""}`;
  const cached = getCached(AUDIO_CACHE, key);
  if (cached) return cached;
  if (params.mode === "anatomy") {
    const label = `${params.specimenId || ""} ${params.commonName || ""}`.toLowerCase();
    let queries2 = ["normal heart sounds auscultation filetype:audio", "heart sound lub dub filetype:audio"];
    let fallbackSearch = "heart sounds auscultation filetype:audio";
    if (/(lung|respirat|trachea|bronch|alveol|diaphragm)/i.test(label)) {
      queries2 = [
        "vesicular breath sounds filetype:audio",
        "normal lung sounds auscultation filetype:audio",
        "wheeze crackles breath sounds filetype:audio"
      ];
      fallbackSearch = "lung breath sounds auscultation filetype:audio";
    } else if (/(digest|stomach|intestin|bowel|abdom)/i.test(label)) {
      queries2 = [
        "bowel sounds filetype:audio",
        "borborygmi abdominal sounds filetype:audio",
        "normal heart sounds auscultation filetype:audio"
      ];
      fallbackSearch = "bowel sounds auscultation filetype:audio";
    } else if (/(heart|cardiac|aorta|ventricle|atrium|full|body)/i.test(label)) {
      queries2 = [
        "normal heart sounds filetype:audio",
        "heart murmur auscultation filetype:audio",
        "vesicular breath sounds filetype:audio"
      ];
      fallbackSearch = "heart sounds auscultation filetype:audio";
    } else if (params.commonName && params.commonName.length > 2) {
      queries2 = [
        `${params.commonName} auscultation filetype:audio`,
        `${params.commonName} sound filetype:audio`,
        "normal heart sounds filetype:audio"
      ];
      fallbackSearch = `${params.commonName} sound filetype:audio`;
    }
    const tracks = await searchWikimediaAudioTracks(queries2, 5, { isAnatomy: true });
    const result2 = {
      tracks,
      searchUrl: `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(fallbackSearch)}&title=Special:MediaSearch&type=audio`
    };
    setCached(AUDIO_CACHE, key, result2, 30 * 60 * 1e3, 200);
    return result2;
  }
  const sci = String(params.scientificName || "").trim();
  const common = String(params.commonName || "").replace(/\s*\([^)]*\)/g, "").trim();
  const tokens = `${sci} ${common}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !["order", "family", "class", "genus", "subspecies", "species"].includes(w));
  let resolvedKey = params.gbifKey;
  if (!resolvedKey && sci) {
    const m = await fetchJsonSafe2(
      `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(sci)}&kingdom=Animalia`,
      1600
    );
    if (Number(m?.usageKey) > 1 && m?.matchType !== "NONE") {
      resolvedKey = Number(m.usageKey);
    }
  }
  const queries = Array.from(
    /* @__PURE__ */ new Set([
      ...sci ? [`${sci} filetype:audio`] : [],
      ...common ? [`${common} call filetype:audio`, `${common} sound filetype:audio`] : []
    ])
  ).slice(0, 3);
  const [gbifSoundData, wmTracks] = await Promise.all([
    resolvedKey ? fetchJsonSafe2(
      `https://api.gbif.org/v1/occurrence/search?taxonKey=${resolvedKey}&mediaType=Sound&limit=10`,
      2200
    ) : Promise.resolve(null),
    queries.length > 0 ? searchWikimediaAudioTracks(queries, 4, { requireAnyToken: tokens }) : Promise.resolve([])
  ]);
  const gbifTracks = [];
  const seen = new Set(wmTracks.map((t) => t.url));
  const occResults = Array.isArray(gbifSoundData?.results) ? gbifSoundData.results : [];
  for (const occ of occResults) {
    const mediaList = Array.isArray(occ?.media) ? occ.media : [];
    for (const med of mediaList) {
      const rawUrl = String(med?.identifier || "").trim();
      const mime = mapAudioMime(String(med?.format || ""), rawUrl);
      if (!rawUrl || !mime || !/^https?:\/\//i.test(rawUrl) || seen.has(rawUrl)) continue;
      seen.add(rawUrl);
      const place = [occ?.locality, occ?.country].filter(Boolean).join(", ");
      gbifTracks.push({
        id: `gbif_snd_${occ.key || gbifTracks.length}`,
        title: med?.title ? String(med.title).slice(0, 90) : `${common || sci || "Wild"} Field Recording${place ? ` \xB7 ${place}` : ""}`,
        url: rawUrl,
        mime,
        sourceName: String(med?.publisher || occ?.datasetName || "GBIF Sound Occurrence").slice(0, 50),
        sourceUrl: occ?.key ? `https://www.gbif.org/occurrence/${occ.key}` : rawUrl,
        description: [med?.description, place ? `Recorded in ${place}` : "", occ?.year ? `Year: ${occ.year}` : ""].filter(Boolean).join(" \xB7 ") || `Verified wild audio recording for ${common || sci}.`,
        recorder: med?.creator || med?.rightsHolder || occ?.recordedBy || void 0
      });
      if (gbifTracks.length >= 4) break;
    }
    if (gbifTracks.length >= 4) break;
  }
  const combined = [...gbifTracks, ...wmTracks].slice(0, 5);
  const result = {
    tracks: combined,
    searchUrl: `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
      `${sci || common} filetype:audio`
    )}&title=Special:MediaSearch&type=audio`
  };
  setCached(AUDIO_CACHE, key, result, 30 * 60 * 1e3, 200);
  return result;
}
var REGION_DISPLAY_NAMES = typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
function formatCountryCode(code) {
  const upper = String(code || "").trim().toUpperCase();
  if (!upper || upper.length !== 2) return upper;
  try {
    return REGION_DISPLAY_NAMES?.of(upper) || upper;
  } catch {
    return upper;
  }
}
async function fetchGbifGeoRange(params) {
  const sci = String(params.scientificName || params.commonName || "").trim();
  const key = `geo_v1|${params.gbifKey || ""}|${sci.toLowerCase()}|${(params.kingdom || "").toLowerCase()}`;
  const cached = getCached(GEO_RANGE_CACHE, key);
  if (cached) return cached;
  let taxonKey = params.gbifKey && Number(params.gbifKey) > 1 ? Number(params.gbifKey) : void 0;
  if (!taxonKey && sci) {
    const kParam = params.kingdom ? `&kingdom=${encodeURIComponent(params.kingdom)}` : "";
    const matchData = await fetchJsonSafe2(
      `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(sci)}${kParam}`,
      1800
    );
    if (Number(matchData?.usageKey) > 1 && matchData?.matchType !== "NONE") {
      taxonKey = Number(matchData.usageKey);
    } else {
      const searchData = await fetchJsonSafe2(
        `https://api.gbif.org/v1/species/search?q=${encodeURIComponent(sci)}&status=ACCEPTED&limit=3`,
        1800
      );
      const firstKey = Number(searchData?.results?.[0]?.key || 0);
      if (firstKey > 1) taxonKey = firstKey;
    }
  }
  if (!taxonKey) {
    return {
      taxonKey: null,
      totalOccurrences: 0,
      points: [],
      topCountries: [],
      gbifMapUrl: `https://www.gbif.org/species/search?q=${encodeURIComponent(sci)}`
    };
  }
  const occData = await fetchJsonSafe2(
    `https://api.gbif.org/v1/occurrence/search?taxonKey=${taxonKey}&hasCoordinate=true&hasGeospatialIssue=false&limit=100&facet=country&facetLimit=10`,
    2500
  );
  const cellSeen = /* @__PURE__ */ new Set();
  const points = [];
  for (const r of Array.isArray(occData?.results) ? occData.results : []) {
    const lat = Number(r?.decimalLatitude);
    const lon = Number(r?.decimalLongitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const cellKey = `${Math.round(lat * 0.7)}_${Math.round(lon * 0.7)}`;
    if (cellSeen.has(cellKey)) continue;
    cellSeen.add(cellKey);
    points.push({
      lat: Number(lat.toFixed(3)),
      lon: Number(lon.toFixed(3)),
      country: r?.country ? String(r.country) : r?.countryCode ? formatCountryCode(String(r.countryCode)) : void 0,
      locality: r?.stateProvince || r?.locality ? String(r.stateProvince || r.locality).slice(0, 60) : void 0,
      year: typeof r?.year === "number" ? r.year : void 0
    });
    if (points.length >= 85) break;
  }
  const countryFacet = Array.isArray(occData?.facets) ? occData.facets.find((f) => f?.field === "COUNTRY") : null;
  const topCountries = (Array.isArray(countryFacet?.counts) ? countryFacet.counts : []).slice(0, 8).map((c) => ({
    code: String(c.name || ""),
    name: formatCountryCode(String(c.name || "")),
    count: Number(c.count || 0)
  })).filter((c) => c.code && c.count > 0);
  const payload = {
    taxonKey,
    totalOccurrences: Number(occData?.count || points.length || 0),
    points,
    topCountries,
    gbifMapUrl: `https://www.gbif.org/species/${taxonKey}`
  };
  setCached(GEO_RANGE_CACHE, key, payload, 30 * 60 * 1e3, 200);
  return payload;
}
async function searchBioAtlasDossier(query, realm, apiKey) {
  const cleanQ = query.trim();
  const cacheKey = `atlas_v2|${realm}|${cleanQ.toLowerCase()}`;
  const cached = getCached(ATLAS_DOSSIER_CACHE, cacheKey);
  if (cached) return cached;
  const plantHint = realm === "botany" ? resolveCommonPlantHint(cleanQ, true) : null;
  const wikiLookup = plantHint?.wikipediaTitle || plantHint?.scientific || cleanQ;
  const gbifLookup = plantHint?.photoTaxon || plantHint?.scientific || cleanQ;
  const imgLookup = plantHint?.photoTaxon || plantHint?.scientific || plantHint?.wikipediaTitle || cleanQ;
  const kingdomHint = realm === "botany" ? "Plantae" : realm === "fungi" ? "Fungi" : "";
  const gbifMatchUrl = `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(gbifLookup)}${kingdomHint ? `&kingdom=${kingdomHint}` : ""}&verbose=true`;
  const [wikiSum, gbifMatch, gbifSearch, imageCands] = await Promise.all([
    fetchWikipediaAnatomySummary(wikiLookup),
    fetchJsonSafe2(gbifMatchUrl, 2e3),
    fetchJsonSafe2(
      `https://api.gbif.org/v1/species/search?q=${encodeURIComponent(gbifLookup)}${kingdomHint ? `&highertaxonKey=${realm === "botany" ? 6 : 5}` : ""}&status=ACCEPTED&limit=6`,
      2e3
    ),
    gatherScientificImageCandidates2(imgLookup, realm === "microbiology" ? "anatomy" : "nature", { preferPhoto: true })
  ]);
  const searchPick = Array.isArray(gbifSearch?.results) ? gbifSearch.results.find((r) => {
    const k = String(r?.kingdom || "").toLowerCase();
    if (realm === "botany") return k === "plantae";
    if (realm === "fungi") return k === "fungi";
    return k !== "animalia" && k !== "plantae";
  }) || gbifSearch.results[0] : null;
  const primaryGbif = gbifMatch && gbifMatch.matchType !== "NONE" && Number(gbifMatch.usageKey) > 1 ? gbifMatch : searchPick;
  const sciName = String(
    primaryGbif?.canonicalName || primaryGbif?.scientificName || wikiSum?.title || cleanQ
  ).trim();
  const gbifKey = Number(primaryGbif?.usageKey || primaryGbif?.key || 0) > 1 ? Number(primaryGbif?.usageKey || primaryGbif?.key) : void 0;
  const fallbackKingdom = realm === "botany" ? "Plantae" : realm === "fungi" ? "Fungi" : String(primaryGbif?.kingdom || "Bacteria / Protista / Viruses");
  const baseTaxonomy = {
    kingdom: String(primaryGbif?.kingdom || fallbackKingdom),
    phylum: String(primaryGbif?.phylum || (realm === "botany" ? "Tracheophyta" : realm === "fungi" ? "Basidiomycota / Ascomycota" : "Microbial Clade")),
    className: String(primaryGbif?.class || "Verified Taxon"),
    order: String(primaryGbif?.order || "Verified Order"),
    family: String(primaryGbif?.family || "Verified Family"),
    genus: String(primaryGbif?.genus || sciName.split(/\s+/)[0] || sciName),
    species: String(primaryGbif?.species || sciName)
  };
  let aiFields = {};
  if (apiKey) {
    try {
      const ai = new GoogleGenAI11({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
      const prompt = `You are a professor of ${realm === "botany" ? "Botany & Plant Physiology" : realm === "fungi" ? "Mycology & Fungal Biology" : "Microbiology, Virology & Cellular Biology"}.
Write a strictly scientifically accurate educational profile for: "${cleanQ}" (Scientific taxon candidate: ${sciName}).
Context from Wikipedia: ${wikiSum?.extract || "N/A"}

Return ONLY valid JSON:
{
  "commonName": "Readable English name",
  "scientificName": "Accurate Latin binomial or viral/taxonomic name",
  "rank": "Species|Genus|Family|Clade|Virus",
  "category": "e.g. Vascular Angiosperm / Basidiomycete Fungus / Gram-Negative Bacterium / Bacteriophage",
  "overview": "2-3 crisp sentences describing what this organism is and why it matters.",
  "cellularAndMorphology": "Specific cell wall chemistry (cellulose/chitin/peptidoglycan/capsid), structures, spores/chloroplasts/flagella, microscopy traits.",
  "habitatOrNiche": "Native biomes, host tissue, soil substrate, or ecological conditions.",
  "ecologicalAndMedicalRole": ["Point 1", "Point 2", "Point 3"],
  "keyFacts": ["Fact 1", "Fact 2", "Fact 3"],
  "relatedTaxa": ["Related Taxon 1", "Related Taxon 2", "Related Taxon 3"]
}`;
      const models = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
      for (const model of models) {
        if (isModelQuotaCooled(model)) continue;
        try {
          const config = { responseMimeType: "application/json" };
          if (model === "gemini-3.1-flash-lite") {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel11.MINIMAL };
            config.temperature = 0.25;
          } else {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel11.LOW };
          }
          const callPromise = ai.models.generateContent({ model, contents: [{ text: prompt }], config });
          callPromise.catch(() => {
          });
          const resp = await Promise.race([
            callPromise,
            new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), 8500))
          ]);
          const parsed = safeParseJson(resp?.text);
          if (parsed?.overview && parsed?.cellularAndMorphology) {
            aiFields = parsed;
            break;
          }
        } catch (err) {
          recordModelFailure("BioAtlas", model, err);
        }
      }
    } catch {
    }
  }
  const cleanImages = [];
  const seenImg = /* @__PURE__ */ new Set();
  const addImg = (img) => {
    const clean = normalizeMediaCdnUrl2(img.url);
    if (!clean || seenImg.has(clean)) return;
    seenImg.add(clean);
    cleanImages.push({ ...img, url: clean });
  };
  if (wikiSum?.thumb) {
    addImg({
      url: wikiSum.thumb,
      caption: `${wikiSum.title} \u2014 Reference specimen plate`,
      sourceName: "Wikipedia",
      sourceUrl: wikiSum.url,
      mediaType: realm === "microbiology" ? "Microscopic Image" : "Real Photograph"
    });
  }
  for (const cand of imageCands.slice(0, 6)) {
    addImg({
      url: cand.url,
      caption: cand.description || cand.title || cleanQ,
      sourceName: cand.sourceName,
      sourceUrl: cand.sourceUrl,
      mediaType: cand.mediaType
    });
  }
  const finalSciName = String(aiFields.scientificName || sciName).trim();
  const encSci = encodeURIComponent(finalSciName);
  const wikiUrl = wikiSum?.url || `https://en.wikipedia.org/wiki/${encodeURIComponent(finalSciName.replace(/\s+/g, "_"))}`;
  const dossier = {
    id: `atlas_${realm}_${finalSciName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
    realm,
    commonName: String(aiFields.commonName || wikiSum?.title || cleanQ).trim(),
    scientificName: finalSciName,
    rank: String(aiFields.rank || primaryGbif?.rank || "Species"),
    category: String(
      aiFields.category || (realm === "botany" ? "Plantae \xB7 Botany Specimen" : realm === "fungi" ? "Fungi \xB7 Mycology Specimen" : "Microbiology Specimen")
    ),
    gbifKey,
    wikipediaUrl: wikiUrl,
    taxonomy: baseTaxonomy,
    overview: String(
      aiFields.overview || wikiSum?.extract || `${cleanQ} (${finalSciName}) is catalogued under ${baseTaxonomy.kingdom} (${baseTaxonomy.family}).`
    ),
    cellularAndMorphology: String(
      aiFields.cellularAndMorphology || (realm === "botany" ? "Eukaryotic plant cells encased in rigid cellulose cell walls with central vacuoles and chlorophyll-containing plastids." : realm === "fungi" ? "Chitin-walled eukaryotic hyphae organized into mycelium networks reproducing via specialized sexual or asexual spores." : "Microscopic cellular or viral architecture studied via differential staining, phase-contrast, or electron microscopy.")
    ),
    habitatOrNiche: String(
      aiFields.habitatOrNiche || `Natural terrestrial, aquatic, or host-associated ecosystems characteristic of Family ${baseTaxonomy.family}.`
    ),
    ecologicalAndMedicalRole: Array.isArray(aiFields.ecologicalAndMedicalRole) && aiFields.ecologicalAndMedicalRole.length > 0 ? aiFields.ecologicalAndMedicalRole.map(String) : [
      `Taxonomic lineage: Kingdom ${baseTaxonomy.kingdom}, Phylum ${baseTaxonomy.phylum}, Order ${baseTaxonomy.order}.`,
      "Plays a critical role in nutrient cycling, symbiosis, primary production, or host interaction."
    ],
    keyFacts: Array.isArray(aiFields.keyFacts) && aiFields.keyFacts.length > 0 ? aiFields.keyFacts.map(String) : [`Scientific binomial / name: ${finalSciName}`, `Catalogued in GBIF Backbone Taxonomy`],
    relatedTaxa: Array.isArray(aiFields.relatedTaxa) && aiFields.relatedTaxa.length > 0 ? aiFields.relatedTaxa.map(String) : [],
    images: cleanImages.slice(0, 6),
    citations: [
      {
        name: "GBIF Backbone Taxonomy",
        url: gbifKey ? `https://www.gbif.org/species/${gbifKey}` : `https://www.gbif.org/species/search?q=${encSci}`,
        note: gbifKey ? `Taxon key #${gbifKey}` : "Occurrence & taxonomy database"
      },
      {
        name: "Wikipedia Scientific Reference",
        url: wikiUrl,
        note: "Verified natural history article"
      },
      {
        name: realm === "microbiology" ? "NCBI Taxonomy / PubMed" : "Catalogue of Life",
        url: realm === "microbiology" ? `https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?name=${encSci}` : `https://www.catalogueoflife.org/data/search?q=${encSci}`,
        note: realm === "microbiology" ? "U.S. National Library of Medicine" : "Accepted nomenclature"
      }
    ]
  };
  setCached(ATLAS_DOSSIER_CACHE, cacheKey, dossier, 30 * 60 * 1e3, 150);
  return dossier;
}
async function handler11(req, res) {
  try {
    if (applyCors7(req, res)) return;
    if (req.method !== "POST" && req.method !== "GET") {
      return sendJson8(res, 405, { error: "Method Not Allowed" });
    }
    const body = parseBody8(req);
    const action = String(body?.action || "dossier").trim();
    const query = String(req.method === "GET" ? req.query?.q || "" : body.query || body.q || "").trim();
    const apiKey = resolveApiKey9(req, body);
    if (action === "audio") {
      const mode = body?.mode === "anatomy" ? "anatomy" : "animal";
      const audioRes = await fetchBioAudioLibrary({
        mode,
        scientificName: body?.scientificName ? String(body.scientificName) : void 0,
        commonName: body?.commonName ? String(body.commonName) : query || void 0,
        specimenId: body?.specimenId ? String(body.specimenId) : void 0,
        gbifKey: body?.gbifKey ? Number(body.gbifKey) : void 0
      });
      return sendJson8(res, 200, { success: true, ...audioRes });
    }
    if (action === "geo_range") {
      const sciName = String(body?.scientificName || query || "").trim();
      const commonName = String(body?.commonName || "").trim();
      const gbifKey = body?.gbifKey ? Number(body.gbifKey) : void 0;
      const kingdom = body?.kingdom ? String(body.kingdom) : void 0;
      if (!sciName && !commonName && !gbifKey) {
        return sendJson8(res, 400, { error: "Scientific name or GBIF key required." });
      }
      const range = await fetchGbifGeoRange({ scientificName: sciName, commonName, gbifKey, kingdom });
      return sendJson8(res, 200, { success: true, range });
    }
    if (action === "atlas_dossier") {
      const realmRaw = String(body?.realm || "botany").toLowerCase();
      const realm = realmRaw === "fungi" ? "fungi" : realmRaw === "microbiology" ? "microbiology" : "botany";
      const q = String(body?.query || query || "").trim();
      if (!q || q.length < 2) {
        return sendJson8(res, 400, { error: "Please enter a plant, fungus, bacterium, or microbe name." });
      }
      const dossier2 = await searchBioAtlasDossier(q, realm, apiKey || void 0);
      return sendJson8(res, 200, { success: true, dossier: dossier2 });
    }
    if (action === "ask") {
      const question = String(body?.question || "").trim();
      const animalName = String(body?.commonName || query || "this organism").trim();
      const sciName = String(body?.scientificName || "").trim();
      const isPlantSubject = String(body?.kingdom || "").toLowerCase() === "plantae" || body?.category === "fruits" || body?.category === "plants";
      if (!question || question.length < 2) {
        return sendJson8(res, 400, { error: "Please enter a question." });
      }
      if (!apiKey) {
        return sendJson8(res, 503, { error: "AI natural history assistant is not configured on the server." });
      }
      const ai = new GoogleGenAI11({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
      const qaPrompt = isPlantSubject ? `You are a world-class botanist, pomologist, and plant physiologist.
Plant / Fruit subject: ${animalName}${sciName ? ` (${sciName})` : ""}.
User question: "${question}"

Give a crisp, scientifically accurate, high-yield answer. Use short structured bullets or concise paragraphs (botanical fruit/plant anatomy, cultivation, pollination, nutritional & phytochemical facts, cultivars/varieties, and ecology where applicable). Keep formatting clean plain text/markdown without fluff or mentioning underlying AI models.` : `You are a world-class zoologist, wildlife biologist, and evolutionary anatomist.
Animal subject: ${animalName}${sciName ? ` (${sciName})` : ""}.
User question: "${question}"

Give a crisp, scientifically accurate, high-yield answer. Use short structured bullets or concise paragraphs (exact measurements, biology, behavior, ecology, and subspecies comparisons where applicable). Keep formatting clean plain text/markdown without fluff or mentioning underlying AI models.`;
      const qaModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
      for (const model of qaModels) {
        if (isModelQuotaCooled(model)) continue;
        try {
          const config = {};
          if (model === "gemini-3.1-flash-lite") {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel11.MINIMAL };
            config.temperature = 0.45;
          } else if (model === "gemini-4-hydrogen") {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel11.LOW };
          }
          const callPromise = ai.models.generateContent({ model, contents: [{ text: qaPrompt }], config });
          callPromise.catch(() => {
          });
          const response = await Promise.race([
            callPromise,
            new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), 12e3))
          ]);
          const answer = String(response?.text || "").trim();
          if (answer) {
            return sendJson8(res, 200, { success: true, answer });
          }
        } catch (err) {
          recordModelFailure("QA", model, err);
        }
      }
      return sendJson8(res, 502, { error: "Could not get an AI answer right now. Please try again." });
    }
    if (action === "suggest") {
      const q = query.trim().toLowerCase();
      if (q.length < 2) {
        return sendJson8(res, 200, { success: true, suggestions: [] });
      }
      const cachedSuggest = getCached(SUGGEST_CACHE, `v2|${q}`);
      if (cachedSuggest) {
        return sendJson8(res, 200, { success: true, suggestions: cachedSuggest });
      }
      const scoredLocal = [];
      const seenSci = /* @__PURE__ */ new Set();
      const splitWords = (text) => text.toLowerCase().split(/[\s(),/-]+/).filter(Boolean);
      for (const [keys, hint] of [...COMMON_ANIMAL_HINTS, ...COMMON_PLANT_HINTS]) {
        let score = 0;
        const isGroupRank = hint.rank === "Family" || hint.rank === "Order" || hint.rank === "Genus";
        if (keys.some((k) => k === q)) {
          score = 1e3 + (isGroupRank ? 150 : 0);
        } else if (keys.some((k) => splitWords(k).includes(q)) || splitWords(hint.common).includes(q) || splitWords(hint.scientific).includes(q)) {
          score = 600 + (isGroupRank ? 100 : 0);
        } else if (keys.some((k) => splitWords(k).some((w) => w.startsWith(q))) || splitWords(hint.common).some((w) => w.startsWith(q)) || splitWords(hint.scientific).some((w) => w.startsWith(q))) {
          score = 300 + (isGroupRank ? 50 : 0);
        } else if (q.length >= 4 && keys.some((k) => k.includes(q))) {
          score = 100;
        }
        if (score > 0 && !seenSci.has(hint.scientific.toLowerCase())) {
          seenSci.add(hint.scientific.toLowerCase());
          scoredLocal.push({
            score,
            item: {
              commonName: hint.common,
              scientificName: hint.scientific,
              rank: hint.rank || "Species",
              family: hint.family,
              className: hint.className,
              kingdom: hint.kingdom || "Animalia",
              category: hint.category,
              isExtinct: hint.isExtinct
            }
          });
        }
      }
      scoredLocal.sort((a, b) => b.score - a.score);
      const localSuggestions = scoredLocal.map((s) => s.item);
      if (localSuggestions.length < 5) {
        const [gbifAnimalSuggest, gbifPlantSuggest] = await Promise.all([
          fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/suggest?q=${encodeURIComponent(query)}&highertaxonKey=1&limit=6`,
            1800
          ),
          fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/suggest?q=${encodeURIComponent(query)}&highertaxonKey=6&limit=6`,
            1800
          )
        ]);
        const matchesSuggestQuery = (txt) => {
          if (!txt) return false;
          const low = txt.toLowerCase();
          return low.startsWith(q) || low.split(/[\s(),/-]+/).some((w) => w.startsWith(q));
        };
        const mergedGbifSuggest = [
          ...Array.isArray(gbifAnimalSuggest) ? gbifAnimalSuggest : [],
          ...Array.isArray(gbifPlantSuggest) ? gbifPlantSuggest : []
        ];
        for (const item of mergedGbifSuggest) {
          const sci = String(item?.canonicalName || item?.scientificName || "").trim();
          const vern = String(item?.vernacularName || "").trim();
          const itemKingdom = String(item?.kingdom || "").toLowerCase();
          if (!sci || seenSci.has(sci.toLowerCase())) continue;
          if (itemKingdom && itemKingdom !== "animalia" && itemKingdom !== "plantae") continue;
          if (!matchesSuggestQuery(sci) && !matchesSuggestQuery(vern)) continue;
          seenSci.add(sci.toLowerCase());
          localSuggestions.push({
            commonName: vern || sci,
            scientificName: sci,
            rank: String(item?.rank || "SPECIES"),
            family: item?.family,
            className: item?.class,
            kingdom: item?.kingdom || "Animalia"
          });
        }
      }
      const finalSuggestions = localSuggestions.slice(0, 8);
      setCached(SUGGEST_CACHE, `v2|${q}`, finalSuggestions, 15 * 60 * 1e3, 300);
      return sendJson8(res, 200, {
        success: true,
        suggestions: finalSuggestions
      });
    }
    if (action === "biology_media") {
      const specimenId = String(body?.specimenId || query || "human_anatomy_full").trim();
      const bioMedia = await fetchEnhancedBiologySpecimenMedia(specimenId);
      return sendJson8(res, 200, bioMedia);
    }
    if (action === "anatomy_search") {
      const anatomyQuery = String(body?.query || query || "").trim();
      if (!anatomyQuery || anatomyQuery.length < 2) {
        return sendJson8(res, 400, { error: "Please enter a body part, organ, bone, muscle, tissue, or system to inspect." });
      }
      const dossier2 = await searchHumanAnatomyDossier(anatomyQuery, apiKey || void 0);
      return sendJson8(res, 200, { success: true, dossier: dossier2 });
    }
    if (action === "video") {
      const sciName = String(body?.scientificName || query || "").trim();
      const commonName = String(body?.commonName || "").trim();
      const wikipediaUrl = body?.wikipediaUrl ? String(body.wikipediaUrl).trim() : void 0;
      const rank = body?.rank ? String(body.rank).trim() : void 0;
      const family = body?.family ? String(body.family).trim() : void 0;
      const order = body?.order ? String(body.order).trim() : void 0;
      const category = body?.category ? String(body.category).trim() : void 0;
      const kingdom = body?.kingdom ? String(body.kingdom).trim() : void 0;
      const isExtinct = Boolean(body?.isExtinct);
      if (!sciName && !commonName) {
        return sendJson8(res, 400, { error: "Scientific or common name is required." });
      }
      const videoData = await fetchAccurateTaxonVideo(sciName, commonName, wikipediaUrl, {
        rank,
        family,
        order,
        category,
        kingdom,
        isExtinct,
        apiKey: apiKey || void 0
      });
      return sendJson8(res, 200, { success: true, ...videoData });
    }
    if (action === "media_batch") {
      const taxa = Array.isArray(body?.taxa) ? body.taxa.slice(0, 24) : [];
      const wantGallery = Boolean(body?.includeGallery) && taxa.length <= 2;
      const entries = await Promise.all(
        taxa.map(async (t) => {
          const sci = String(t?.scientificName || "").trim();
          const common = String(t?.commonName || "").trim();
          const rnk = String(t?.rank || "").trim();
          if (!sci) return null;
          const hint = resolveCommonAnimalHint(common) || resolveCommonAnimalHint(sci) || resolveCommonPlantHint(common) || resolveCommonPlantHint(sci);
          const taxonKingdom = String(t?.kingdom || "").toLowerCase() === "plantae" || hint?.kingdom === "Plantae" || hint?.category === "fruits" || hint?.category === "plants" ? "Plantae" : "Animalia";
          const isGroup = ["order", "family", "genus"].includes(rnk.toLowerCase());
          const targetSci = isGroup && hint?.photoTaxon ? hint.photoTaxon : sci;
          const targetCommon = isGroup && hint?.wikipediaTitle ? hint.wikipediaTitle : common;
          const media = await fetchAccurateTaxonMedia(
            targetSci,
            targetCommon,
            rnk,
            wantGallery,
            Boolean(hint?.isExtinct),
            taxonKingdom
          );
          return { scientificName: sci, ...media };
        })
      );
      const mediaMap = {};
      for (const item of entries) {
        if (item) {
          mediaMap[item.scientificName.toLowerCase()] = {
            wikipediaUrl: item.wikipediaUrl,
            imageUrl: item.imageUrl,
            imageSource: item.imageSource,
            galleryImages: item.galleryImages
          };
        }
      }
      return sendJson8(res, 200, { success: true, mediaMap });
    }
    if (action === "all_species") {
      const animalName = String(body?.commonName || query || "").trim();
      const sciName = String(body?.scientificName || "").trim();
      const familyName = String(body?.family || "").trim();
      const orderName = String(body?.order || "").trim();
      const offset = Math.max(0, Number(body?.offset || 0) || 0);
      const limit = Math.min(50, Math.max(12, Number(body?.limit || 50) || 50));
      let gbifKey = body?.gbifKey ? Number(body.gbifKey) : void 0;
      const listHint = resolveCommonAnimalHint(animalName) || resolveCommonAnimalHint(sciName) || resolveCommonPlantHint(animalName) || resolveCommonPlantHint(sciName);
      const targetKingdom = String(body?.kingdom || "").toLowerCase() === "plantae" || listHint?.kingdom === "Plantae" ? "Plantae" : "Animalia";
      const targetKingdomLower = targetKingdom.toLowerCase();
      if (!animalName && !sciName) {
        return sendJson8(res, 400, { error: "Organism name is required to list recognized species and subspecies." });
      }
      const allCacheKey = `v4|${targetKingdomLower}|${sciName.toLowerCase()}|${animalName.toLowerCase()}|off:${offset}|lim:${limit}`;
      const cachedAll = getCached(ALL_SPECIES_CACHE, allCacheKey);
      if (cachedAll) {
        return sendJson8(res, 200, cachedAll);
      }
      const resolveValidGbifTaxonKey = async (candidates) => {
        const expanded = [];
        for (const c of candidates) {
          const clean = String(c || "").trim();
          if (!clean) continue;
          if (/selachimorpha|sharks/i.test(clean)) {
            expanded.push("Elasmobranchii", "Selachii", "Galeomorphi");
          }
          expanded.push(clean);
        }
        const seen = /* @__PURE__ */ new Set();
        for (const cand of expanded) {
          const low = cand.toLowerCase();
          if (seen.has(low)) continue;
          seen.add(low);
          const m = await fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(cand)}&kingdom=${targetKingdom}&verbose=true`,
            2e3
          );
          const mk = Number(m?.usageKey || m?.key || 0);
          const mClass = String(m?.class || "").toLowerCase();
          const hintClass = String(listHint?.className || "").toLowerCase();
          const classOk = !hintClass || !mClass || hintClass.includes(mClass) || mClass.includes(hintClass);
          if (mk > 1 && m?.matchType !== "NONE" && String(m?.rank || "").toUpperCase() !== "KINGDOM" && String(m?.kingdom || targetKingdom).toLowerCase() === targetKingdomLower && classOk) {
            return mk;
          }
          const s = await fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/search?q=${encodeURIComponent(cand)}&datasetKey=d7dddbf4-2cf0-4f39-9b2a-bb099caae36c&status=ACCEPTED&limit=6`,
            2e3
          );
          const hit = (Array.isArray(s?.results) ? s.results : []).find(
            (r) => {
              const rClass = String(r?.class || "").toLowerCase();
              const rClassOk = !hintClass || !rClass || hintClass.includes(rClass) || rClass.includes(hintClass);
              return Number(r?.key || 0) > 1 && String(r?.kingdom || "").toLowerCase() === "animalia" && String(r?.rank || "").toUpperCase() !== "KINGDOM" && rClassOk;
            }
          );
          if (hit?.key) return Number(hit.key);
        }
        return void 0;
      };
      if (gbifKey === 1) gbifKey = void 0;
      const cleanFamilyCandidate = familyName.replace(/\s*\([^)]*\)\s*/g, " ").trim();
      const hintFamilyCandidate = listHint?.family ? listHint.family.replace(/\s*\([^)]*\)\s*/g, " ").trim() : "";
      if (!gbifKey && (sciName || cleanFamilyCandidate || hintFamilyCandidate || orderName || animalName)) {
        gbifKey = await resolveValidGbifTaxonKey(
          listHint?.strictFocus ? [hintFamilyCandidate, cleanFamilyCandidate, sciName, orderName, animalName] : [sciName, cleanFamilyCandidate, orderName, animalName]
        );
      }
      const fetchGbifSpeciesPage = async (taxonKey, pageOffset, pageLimit) => {
        const gbifPage = await fetchJsonWithTimeout(
          `https://api.gbif.org/v1/species/search?highertaxonKey=${taxonKey}&rank=SPECIES&status=ACCEPTED&limit=${pageLimit}&offset=${pageOffset}`,
          3200
        );
        const results = Array.isArray(gbifPage?.results) ? gbifPage.results : [];
        const totalCount = typeof gbifPage?.count === "number" ? gbifPage.count : results.length;
        const mapped = results.filter((r) => (r?.canonicalName || r?.scientificName) && (r?.kingdom || "Animalia").toLowerCase() === "animalia").map((r) => {
          const sci = String(r.canonicalName || r.scientificName).trim();
          const cleanCommon = extractCleanEnglishVernacular(r, sci);
          return {
            scientificName: sci,
            commonName: cleanCommon,
            family: r.family ? String(r.family) : familyName || void 0,
            genus: r.genus ? String(r.genus) : sci.split(/\s+/)[0],
            region: "Verified in GBIF Backbone Taxonomy",
            summary: `Accepted Animalia species in ${r.family ? `Family ${r.family}` : sciName} (GBIF key ${r.key || taxonKey})`,
            iucnStatus: "DD",
            isPopular: false,
            wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, "_"))}`
          };
        });
        const filteredMapped = filterSpeciesByFocus(mapped, listHint);
        return { mapped: filteredMapped.matching, excluded: filteredMapped.excludedAsRelated, totalCount, endOfRecords: Boolean(gbifPage?.endOfRecords) };
      };
      if (offset > 0) {
        if (!gbifKey) {
          return sendJson8(res, 200, {
            success: true,
            speciesList: [],
            subspeciesList: [],
            relatedAnimals: [],
            hasMore: false,
            offset,
            nextOffset: offset
          });
        }
        const pageRes = await fetchGbifSpeciesPage(gbifKey, offset, limit);
        const pagedPayload = {
          success: true,
          speciesList: pageRes.mapped,
          subspeciesList: [],
          relatedAnimals: mergeRelatedSuggestions([], listHint, pageRes.excluded),
          gbifKey,
          totalSpeciesInTaxon: listHint?.approxSpeciesCount || pageRes.totalCount,
          offset,
          nextOffset: offset + limit,
          hasMore: !pageRes.endOfRecords && offset + limit < pageRes.totalCount
        };
        setCached(ALL_SPECIES_CACHE, allCacheKey, pagedPayload, 30 * 60 * 1e3, 150);
        return sendJson8(res, 200, pagedPayload);
      }
      if (!apiKey && gbifKey) {
        const pageRes = await fetchGbifSpeciesPage(gbifKey, 0, limit);
        const gbifOnlyPayload = {
          success: true,
          speciesList: pageRes.mapped,
          subspeciesList: [],
          relatedAnimals: mergeRelatedSuggestions([], listHint, pageRes.excluded),
          gbifKey,
          totalSpeciesInTaxon: listHint?.approxSpeciesCount || pageRes.totalCount,
          offset: 0,
          nextOffset: limit,
          hasMore: !pageRes.endOfRecords && limit < pageRes.totalCount
        };
        setCached(ALL_SPECIES_CACHE, allCacheKey, gbifOnlyPayload, 30 * 60 * 1e3, 150);
        return sendJson8(res, 200, gbifOnlyPayload);
      }
      if (!apiKey) {
        return sendJson8(res, 503, { error: "Zoology registry service is unavailable." });
      }
      const ai = new GoogleGenAI11({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
      const listPrompt = `You are a systematic zoologist and taxonomist using IUCN Red List, GBIF, Catalogue of Life, and Animal Diversity Web.
Target taxon: ${animalName}${sciName ? ` (${sciName})` : ""}${familyName ? `, Family: ${familyName}` : ""}${orderName ? `, Order: ${orderName}` : ""}.

STRICT TAXONOMIC & SCOPE RULES:
1. NEVER invent fictional species or subspecies.
2. STRICT ANIMAL-ONLY SCOPE: List ONLY species that strictly belong to "${animalName}" itself!
   - If the user searched "Eagles" / "eagle", list ONLY true, sea, harpy, crowned, and serpent/snake eagles (Aquila, Haliaeetus, Harpia, Pithecophaga, Spizaetus, Nisaetus, Polemaetus, Stephanoaetus, Terathopius, Circaetus, Spilornis, etc.). NEVER put kites, hawks, goshawks, sparrowhawks, buzzards, harriers, vultures, ospreys, or falcons in "speciesList" \u2014 place those in "relatedAnimals" instead!
   - Similarly, if searching Hawks -> only hawks; Kites -> only kites; Falcons -> only falcons; Ducks -> only ducks (no swans/geese); Rabbits -> only rabbits (no hares); Crocodiles -> only crocodiles (no alligators); Tortoises -> only tortoises (no sea/pond turtles).
3. Correctly distinguish SPECIES (binomial: Genus species) from SUBSPECIES (trinomial: Genus species subspecies).
4. Set "totalSpeciesInTaxon" to the true scientific count of recognized species matching "${animalName}" (e.g., Ursidae=8, Elephantidae=3, Felidae=41, Eagles=68, Panthera=5, Chiroptera=1480).
5. SPECIES LISTING RULE (<= 50 vs > 50):
   - If totalSpeciesInTaxon <= 50: list ALL recognized real species (up to 50 binomials!) organized cleanly by family and genus, setting "isPopular": true for the most widely known species.
   - If totalSpeciesInTaxon > 50: list 36\u201345 real recognized species matching "${animalName}" placing the MOST POPULAR / WELL-KNOWN species FIRST ("isPopular": true for the first 16\u201322), followed by representative recognized species organized alphabetically or by family/genus ("isPopular": false).
6. In "subspeciesList": list real formal trinomial subspecies of ${sciName || animalName} (or of the species listed above), ALWAYS setting "parentSpecies" to the exact binomial parent species and "parentCommonName" to the parent's common name. Never fabricate subspecies.
7. In "relatedAnimals": list 4-6 closely related species/lineages OUTSIDE "${animalName}" (e.g. Hawks, Kites, Falcons, Ospreys, Vultures when searching Eagles) with exact scientific names and accurate relationship labels.

Respond with ONLY valid JSON:
{
  "totalSpeciesInTaxon": 8,
  "speciesList": [
    {
      "scientificName": "Genus species",
      "commonName": "English common name",
      "family": "Taxonomic family",
      "genus": "Taxonomic genus",
      "region": "Geographic distribution",
      "summary": "1-sentence biological summary",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD",
      "isPopular": true
    }
  ],
  "subspeciesList": [
    {
      "scientificName": "Genus species subspecies",
      "commonName": "Subspecies common name",
      "parentSpecies": "Genus species",
      "parentCommonName": "Parent species common name",
      "region": "Geographic distribution",
      "distinction": "Morphological or geographic distinction",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ],
  "relatedAnimals": [
    {
      "scientificName": "Genus species",
      "commonName": "Common name",
      "rank": "Species",
      "relationship": "Exact taxonomic relationship",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ]
}`.trim();
      const [gbifPageZero, aiResponsePayload] = await Promise.all([
        gbifKey ? fetchGbifSpeciesPage(gbifKey, 0, 50) : Promise.resolve(null),
        (async () => {
          const models = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
          for (const model of models) {
            if (isModelQuotaCooled(model)) continue;
            try {
              const config = { responseMimeType: "application/json", maxOutputTokens: 5600 };
              if (model === "gemini-3.1-flash-lite") {
                config.thinkingConfig = { thinkingLevel: ThinkingLevel11.MINIMAL };
                config.temperature = 0.1;
              } else {
                config.thinkingConfig = { thinkingLevel: ThinkingLevel11.LOW };
              }
              const callPromise = ai.models.generateContent({ model, contents: [{ text: listPrompt }], config });
              callPromise.catch(() => {
              });
              const response = await Promise.race([
                callPromise,
                new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), model === "gemini-4-hydrogen" ? 18e3 : 14e3))
              ]);
              const parsed2 = safeParseJson(response.text);
              if (Array.isArray(parsed2?.speciesList) && parsed2.speciesList.length > 0 || Array.isArray(parsed2?.subspeciesList) && parsed2.subspeciesList.length > 0) {
                return parsed2;
              }
            } catch (err) {
              recordModelFailure("all_species", model, err);
            }
          }
          return null;
        })()
      ]);
      const parsed = aiResponsePayload || {};
      const rawSpecies = Array.isArray(parsed?.speciesList) ? parsed.speciesList : [];
      const rawSubs = Array.isArray(parsed?.subspeciesList) ? parsed.subspeciesList : [];
      const rawRelated = Array.isArray(parsed?.relatedAnimals) ? parsed.relatedAnimals : [];
      const speciesMap = /* @__PURE__ */ new Map();
      rawSpecies.forEach((item, idx) => {
        const sci = String(item.scientificName || item.commonName || "").trim();
        if (!sci) return;
        const key = sci.toLowerCase();
        speciesMap.set(key, {
          scientificName: sci,
          commonName: String(item.commonName || sci),
          family: item.family ? String(item.family) : familyName || void 0,
          genus: item.genus ? String(item.genus) : sci.split(/\s+/)[0],
          region: String(item.region || "Global / Regional"),
          summary: String(item.summary || item.distinction || "Recognized taxonomic species"),
          iucnStatus: String(item.iucnStatus || "LC"),
          isPopular: typeof item.isPopular === "boolean" ? item.isPopular : idx < 16,
          popularityRank: idx + 1,
          wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, "_"))}`
        });
      });
      const estimatedTotal = Number(listHint?.approxSpeciesCount || parsed?.totalSpeciesInTaxon || gbifPageZero?.totalCount || speciesMap.size) || speciesMap.size;
      if (gbifPageZero?.mapped?.length && (estimatedTotal > 50 || speciesMap.size < Math.min(50, estimatedTotal))) {
        for (const gp of gbifPageZero.mapped) {
          const sciStr = String(gp?.scientificName || "").trim();
          if (!sciStr) continue;
          const key = sciStr.toLowerCase();
          if (!speciesMap.has(key)) {
            speciesMap.set(key, gp);
          }
        }
      }
      const rawCombinedSpecies = Array.from(speciesMap.values());
      const focusSplit = filterSpeciesByFocus(rawCombinedSpecies, listHint);
      const speciesList = focusSplit.matching;
      const subspeciesList = rawSubs.map((sub) => {
        const sci = String(sub.scientificName || "").trim();
        const parts = sci.split(/\s+/);
        const inferredParent = parts.length >= 3 ? `${parts[0]} ${parts[1]}` : sciName;
        return {
          scientificName: sci,
          commonName: String(sub.commonName || sci),
          parentSpecies: String(sub.parentSpecies || inferredParent),
          parentCommonName: sub.parentCommonName ? String(sub.parentCommonName) : void 0,
          region: String(sub.region || "Regional range"),
          distinction: String(sub.distinction || "Recognized subspecies lineage"),
          iucnStatus: String(sub.iucnStatus || "LC"),
          wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, "_"))}`
        };
      });
      const baseRelated = rawRelated.map((rel) => {
        const sci = String(rel.scientificName || rel.commonName || "").trim();
        return {
          scientificName: sci,
          commonName: String(rel.commonName || sci),
          rank: rel.rank || "Species",
          relationship: String(rel.relationship || "Closely related taxon"),
          iucnStatus: String(rel.iucnStatus || "LC"),
          wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, "_"))}`
        };
      });
      const relatedAnimals = mergeRelatedSuggestions(baseRelated, listHint, [
        ...focusSplit.excludedAsRelated,
        ...gbifPageZero?.excluded || []
      ]);
      if (speciesList.length > 0 || subspeciesList.length > 0) {
        const allPayload = {
          success: true,
          speciesList,
          subspeciesList,
          relatedAnimals,
          gbifKey,
          totalSpeciesInTaxon: Math.max(estimatedTotal, speciesList.length),
          offset: 0,
          nextOffset: gbifPageZero?.mapped?.length || speciesList.length,
          hasMore: Boolean(
            gbifKey && gbifPageZero && !gbifPageZero.endOfRecords && estimatedTotal > 50 && (gbifPageZero.totalCount || 0) > limit
          )
        };
        setCached(ALL_SPECIES_CACHE, allCacheKey, allPayload, 30 * 60 * 1e3, 150);
        return sendJson8(res, 200, allPayload);
      }
      return sendJson8(res, 502, { error: "Could not retrieve full species registry right now. Please try again." });
    }
    if (!query || query.length < 2) {
      return sendJson8(res, 400, { error: "Enter an animal, fruit, or plant name (e.g. Tiger, Mango, Apple, Aloe Vera, Tyrannosaurus rex)." });
    }
    if (/^(list of|lists of|outline of|index of)\b/i.test(query.trim())) {
      return sendJson8(res, 404, {
        error: `Please search for a specific animal, fruit, plant, or taxonomic group rather than a list article ("${query}").`
      });
    }
    const dossierCacheKey = `v5|${query.trim().toLowerCase()}`;
    const cachedDossierHit = getCached(DOSSIER_CACHE, dossierCacheKey);
    if (cachedDossierHit) {
      return sendJson8(res, 200, cachedDossierHit);
    }
    let dossier = null;
    let gbifFallbackData = null;
    const animalHint = resolveCommonAnimalHint(query);
    const plantHint = animalHint ? null : resolveCommonPlantHint(query);
    const commonHint = animalHint || plantHint;
    const isPlantHint = Boolean(
      plantHint || commonHint?.kingdom === "Plantae" || commonHint?.category === "fruits" || commonHint?.category === "plants"
    );
    const earlyKingdom = isPlantHint ? "Plantae" : "Animalia";
    const effectiveQuery = commonHint ? `${query} (likely "${commonHint.common}", ${commonHint.scientific})` : query;
    const isLikelyGroupTaxon = Boolean(commonHint?.rank && ["Order", "Family", "Genus"].includes(commonHint.rank)) || /^(all\s+)?(eagles|hawks|kites|falcons|owls|sharks|whales|dolphins|bats|bears|snakes|spiders|ants|bees|beetles|frogs|toads|turtles|tortoises|crocodiles|dinosaurs|monkeys|apes|cats|dogs|canids|felids|ursids|cetaceans|raptors|primates|marsupials|rodents|penguins|parrots|ducks|rabbits|orchids|roses|cacti|ferns|pines|tulips|bamboo)$/i.test(
      query.trim()
    );
    const earlySciTarget = commonHint?.photoTaxon || commonHint?.scientific || query;
    const earlyCommonTarget = commonHint?.wikipediaTitle || commonHint?.common || query;
    const earlyRankGuess = commonHint?.rank || (query.trim().split(/\s+/).length >= 3 ? "Subspecies" : "Species");
    const earlyGbifName = commonHint?.scientific || query;
    const earlyMediaPromise = fetchAccurateTaxonMedia(
      earlySciTarget,
      earlyCommonTarget,
      earlyRankGuess,
      true,
      Boolean(commonHint?.isExtinct),
      earlyKingdom
    ).catch(() => null);
    const earlyGbifMatchPromise = fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(earlyGbifName)}&kingdom=${earlyKingdom}`,
      1600
    ).catch(() => null);
    if (apiKey) {
      const ai = new GoogleGenAI11({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
      const prompt = isPlantHint ? `
You are an expert systematic botanist, pomologist, and plant physiologist citing GBIF, Catalogue of Life, IUCN Red List, and Kew Plants of the World Online (POWO).
User search query: "${effectiveQuery}"

CRITICAL RULES:
1. Resolve "${query}" strictly to the exact botanical plant, tree, flower, herb, or fruit named (Kingdom Plantae). NEVER substitute a tech brand, telecom company, or lookalike animal (e.g., "Apple" -> Malus domestica; "Orange" -> Citrus \xD7 sinensis; "Mango" -> Mangifera indica).
2. Category must be "fruits" (edible fruits, berries, citrus, drupes, pomes, culinary fruiting vines/trees) or "plants" (trees, flowers, succulents, herbs, carnivorous plants, grasses, ferns, conifers).
3. Rank must be one of: "Order", "Family", "Genus", "Species", "Subspecies".
   - Set "totalSpeciesInTaxon" to the true integer species count (1 if Species/Subspecies; exact count for groups).
   - "subspecies": up to 6 recognized botanical subspecies, varieties, or classic cultivars ([] if none).
   - "relatedAnimals": 4 closely related plants, trees, or fruits OUTSIDE the searched species with botanical relationship descriptions.
4. Keep EVERY prose field crisp (1-2 factual sentences each). Put fruit/botanical type & photosynthesis in "diet", pollinators/seed dispersers/herbivores in "predators", plant morphology (roots, stems, leaves, flowers, fruit) in "anatomyAndMorphology", floral biology in "sexualDimorphism", and pollination/seed/harvest cycle in "reproductionAndLifecycle".

Return ONLY valid JSON:
{
  "commonName": "Primary Common Name",
  "scientificName": "Exact Botanical Scientific Name",
  "rank": "Order | Family | Genus | Species | Subspecies",
  "category": "fruits | plants",
  "isExtinct": false,
  "eraOrExtinction": "",
  "totalSpeciesInTaxon": 1,
  "parentSpecies": { "commonName": "", "scientificName": "" },
  "iucnCode": "LC | NT | VU | EN | CR | EW | EX | DD",
  "iucnLabel": "Human-readable IUCN Red List label",
  "taxonomy": {
    "kingdom": "Plantae",
    "phylum": "Tracheophyta",
    "className": "Magnoliopsida | Liliopsida | Polypodiopsida | Pinopsida | Ginkgoopsida",
    "order": "Botanical Order",
    "family": "Botanical Family",
    "genus": "Genus",
    "species": "Genus species",
    "subspecies": "",
    "recognizedSpeciesCount": 1
  },
  "habitat": "Native climate zones, soils & ecosystems",
  "distribution": "Geographical origin & global cultivation range",
  "diet": "Photosynthetic pathway (C3/C4/CAM) & botanical fruit/plant classification",
  "predators": "Pollinators, seed dispersers & natural herbivores/pests",
  "lifespan": "Annual / Perennial & tree longevity",
  "averageSize": "Typical height/canopy/fruit size (metric + imperial)",
  "maximumSize": "Maximum documented height/fruit size (metric + imperial)",
  "weightKgLb": "Typical fruit weight or mature biomass (kg/g and lb/oz)",
  "sizeWeight": "Combined botanical size & fruit weight",
  "signatureTrait": "Defining botanical flower, fruit, or physiological hallmark",
  "summary": "2 concise factual sentences on botanical classification and significance",
  "evolutionAndOrigins": "1 sentence on center of origin, wild ancestors, and domestication/evolution",
  "anatomyAndMorphology": "1-2 sentences on leaves, stems/bark, flowers, and fruit/seed anatomy",
  "sexualDimorphism": "1 sentence on floral sexuality (hermaphroditic, monoecious, or dioecious pollination structures)",
  "subspeciesDifferences": "1 sentence comparing botanical varieties or notable cultivars",
  "behaviorAndSocial": "1-2 sentences on growth habit, tropisms (heliotropism/thigmonasty), dormancy, or ecological associations",
  "communication": "1 sentence on floral scent compounds, nectar signaling, or volatile plant defenses",
  "reproductionAndLifecycle": "1-2 sentences on flowering, pollination vectors, seed dispersal & germination/fruiting cycle",
  "ecologicalRole": "1 sentence on ecosystem & human agricultural/nutritional role",
  "threats": "Key threats (climate change, blights, monoculture vulnerability, habitat loss)",
  "conservationThreats": "1 sentence on wild germplasm conservation & population status",
  "disputedClassification": "Real botanical taxonomic notes or empty string",
  "vitalStats": {
    "topSpeed": "Growth rate / maturity time",
    "biteOrStrikeForce": "Key nutrient / phytochemical highlight",
    "gestationOrIncubation": "Germination & bloom-to-harvest cycle",
    "offspringCount": "Seeds / fruits per plant or season",
    "activityPattern": "Evergreen / Deciduous / Annual / Perennial",
    "socialStructure": "Growth habit (Tree / Shrub / Vine / Herb / Succulent)",
    "populationEstimate": "Cultivation scale or wild status",
    "scientificEtymology": "Literal Latin/Greek meaning"
  },
  "adaptations": ["Adaptation 1", "Adaptation 2", "Adaptation 3"],
  "funFacts": ["Fact 1", "Fact 2", "Fact 3"],
  "subspecies": [],
  "relatedAnimals": [
    {
      "scientificName": "Genus species",
      "commonName": "Related plant/fruit common name",
      "rank": "Species",
      "relationship": "Exact botanical relationship",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ]
}
`.trim() : `
You are an expert systematic biologist, zoologist, and botanist citing IUCN Red List, GBIF, Catalogue of Life, Animal Diversity Web, and Kew Plants of the World Online.
User search query: "${effectiveQuery}"

CRITICAL RULES:
1. Resolve "${query}" strictly to the exact living or extinct biological organism/taxon named \u2014 whether an ANIMAL (mammals, birds, reptiles, amphibians, fish, insects, arachnids, invertebrates, extinct animals) OR a FRUIT / PLANT (trees, flowers, fruits, berries, herbs, succulents under Kingdom Plantae). NEVER substitute a lookalike spelling (e.g. "boar" -> Sus scrofa NEVER "bear"; "owl" -> Strigiformes NEVER "fowl") and NEVER substitute tech companies or brands (e.g. "Apple" -> Malus domestica).
2. Rank must be one of: "Order", "Family", "Genus", "Species", "Subspecies".
   - Set "totalSpeciesInTaxon" to the true integer species count (1 if Species/Subspecies; exact count for groups e.g. Ursidae=8, Felidae=41, Eagles=68, Sharks=530, Chiroptera=1480).
   - "subspecies": ${isLikelyGroupTaxon ? "[] (taxon rank is Order/Family/Genus; species list handles members)" : 'up to 6 formal trinomial subspecies (Genus species subspecies) or botanical varieties with "parentSpecies" & "parentCommonName" ([] if monotypic). Never invent subspecies.'}
   - "parentSpecies": ONLY when rank is "Subspecies".
   - "relatedAnimals": 4 closely related species/taxa OUTSIDE the searched group (e.g. Hawks, Kites, Falcons, Ospreys, Vultures when searching Eagles; related fruits/plants when searching Plantae).
   - Extinct: "isExtinct": true, "category": "extinct", "iucnCode": "EX", populate "eraOrExtinction".
   - "disputedClassification": real taxonomic debate or "".
3. SPEED & CONCISENESS: Keep EVERY prose field crisp (1-2 factual sentences each).
4. Category: "mammals" | "birds" | "reptiles" | "amphibians" | "fish" | "insects" | "arachnids" | "invertebrates" | "extinct" | "fruits" | "plants". If Kingdom Plantae, set taxonomy.kingdom="Plantae" and category="fruits" (for fruits/berries/citrus) or "plants" (for other plants/trees/flowers/herbs).

Return ONLY valid JSON:
{
  "commonName": "Primary Common Name",
  "scientificName": "Exact Scientific Name (Order, Family, Genus, Binomial, or Trinomial)",
  "rank": "Order | Family | Genus | Species | Subspecies",
  "category": "mammals | birds | reptiles | amphibians | fish | insects | arachnids | invertebrates | extinct | fruits | plants",
  "isExtinct": false,
  "eraOrExtinction": "",
  "totalSpeciesInTaxon": 1,
  "parentSpecies": { "commonName": "", "scientificName": "" },
  "iucnCode": "LC | NT | VU | EN | CR | EW | EX | DD",
  "iucnLabel": "Human-readable IUCN Red List label",
  "taxonomy": {
    "kingdom": "Animalia | Plantae",
    "phylum": "Chordata | Tracheophyta | etc.",
    "className": "Mammalia | Magnoliopsida | etc.",
    "order": "Order",
    "family": "Family",
    "genus": "Genus",
    "species": "Genus species",
    "subspecies": "",
    "recognizedSpeciesCount": 1
  },
  "habitat": "Primary natural habitats",
  "distribution": "Geographical range / regions",
  "diet": "Trophic guild & primary prey/forage (or photosynthetic pathway & fruit type for Plantae)",
  "predators": "Natural predators or apex status (or pollinators & dispersers for Plantae)",
  "lifespan": "Wild vs captive lifespan (or annual/perennial plant longevity)",
  "averageSize": "Average length/height/wingspan (metric + imperial)",
  "maximumSize": "Maximum documented length/height/wingspan (metric + imperial)",
  "weightKgLb": "Adult body mass or fruit/plant weight in metric and lb",
  "sizeWeight": "Combined size & weight in kg/lb and m/ft",
  "signatureTrait": "Defining anatomical, botanical, or behavioral hallmark",
  "summary": "2 concise factual sentences on classification and biology",
  "evolutionAndOrigins": "1 sentence on fossil ancestry and evolution",
  "anatomyAndMorphology": "1-2 sentences on anatomy, coloration, skeleton/morphology, leaves/fruit",
  "sexualDimorphism": "1 sentence comparing male vs female size/appearance (or floral biology for plants)",
  "subspeciesDifferences": "1 sentence comparing subspecies/varieties differences or monotypic note",
  "behaviorAndSocial": "1-2 sentences on behavior & social structure (or growth habit & tropisms)",
  "communication": "1 sentence on vocalizations or chemical/floral signals",
  "reproductionAndLifecycle": "1-2 sentences on mating, gestation/pollination, offspring & lifecycle",
  "ecologicalRole": "1 sentence on ecosystem role",
  "threats": "Key threats (habitat loss, poaching, climate, disease, blights)",
  "conservationThreats": "1 sentence on population trend & conservation",
  "disputedClassification": "Real taxonomic debates or empty string",
  "vitalStats": {
    "topSpeed": "e.g. 60 km/h (37 mph) or growth speed",
    "biteOrStrikeForce": "Notable metric or nutrient highlight",
    "gestationOrIncubation": "e.g. 93-112 days or bloom-to-harvest cycle",
    "offspringCount": "e.g. 2-4 offspring or seeds/fruit",
    "activityPattern": "Diurnal / Nocturnal / Evergreen / Deciduous",
    "socialStructure": "Solitary / Packs / Tree / Shrub / Vine",
    "populationEstimate": "Wild estimate or cultivation scale",
    "scientificEtymology": "Literal meaning"
  },
  "adaptations": ["Adaptation 1", "Adaptation 2", "Adaptation 3"],
  "funFacts": ["Fact 1", "Fact 2", "Fact 3"],
  "subspecies": [
    {
      "scientificName": "Genus species subspecies",
      "commonName": "Subspecies common name",
      "parentSpecies": "Genus species",
      "parentCommonName": "Parent common name",
      "region": "Distribution",
      "distinction": "Diagnostic difference",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ],
  "relatedAnimals": [
    {
      "scientificName": "Genus species",
      "commonName": "Related species common name",
      "rank": "Species",
      "relationship": "Exact taxonomic relationship",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ]
}
`.trim();
      const buildGroupSpeciesListPrompt = (targetCommon, targetSci, expectedTotal) => `
List real, scientifically recognized species strictly belonging to "${targetCommon}" (${targetSci}).
RULES:
- STRICT SCOPE: Include ONLY species strictly belonging to "${targetCommon}". For example: for Eagles include ONLY true/sea/harpy/crowned/serpent/hawk-eagles (NEVER kites, hawks, buzzards, falcons, ospreys, vultures); for Sharks ONLY true sharks (no rays/skates); for Ducks ONLY ducks (no swans/geese); for Rabbits ONLY rabbits (no hares).
- ${expectedTotal && expectedTotal <= 30 ? `This taxon has <= 30 recognized species (~${expectedTotal}). List recognized binomials concisely (up to ${expectedTotal}).` : `List 12 MOST POPULAR recognized species first ("isPopular": true on top 8, then "isPopular": false).`}
- Keep "summary" to 4-6 words. Return ONLY valid JSON:
{"totalSpeciesInTaxon": ${expectedTotal || 20}, "speciesList": [{"scientificName": "Genus species", "commonName": "Common name", "family": "Family", "genus": "Genus", "region": "Range", "summary": "Short 5-word note", "iucnStatus": "LC", "isPopular": true}]}
`.trim();
      const fetchGroupSpeciesParallel = async (targetCommon, targetSci, expectedTotal) => {
        const spPrompt = buildGroupSpeciesListPrompt(targetCommon, targetSci, expectedTotal);
        for (const model of ["gemini-3.1-flash-lite", "gemini-3.1-flash-lite", "gemini-4-hydrogen"]) {
          if (isModelQuotaCooled(model)) continue;
          try {
            const cfg = { responseMimeType: "application/json", maxOutputTokens: 2800 };
            if (model === "gemini-3.1-flash-lite") {
              cfg.thinkingConfig = { thinkingLevel: ThinkingLevel11.MINIMAL };
              cfg.temperature = 0.05;
            } else {
              cfg.thinkingConfig = { thinkingLevel: ThinkingLevel11.LOW };
            }
            const cp = ai.models.generateContent({ model, contents: [{ text: spPrompt }], config: cfg });
            cp.catch(() => {
            });
            const resp = await Promise.race([
              cp,
              new Promise((_, rej) => setTimeout(() => rej(new Error(`Species list timeout ${model}`)), 10500))
            ]);
            const parsedSp = safeParseJson(resp?.text);
            if (Array.isArray(parsedSp?.speciesList) && parsedSp.speciesList.length > 0) {
              return parsedSp;
            }
          } catch (err) {
            recordModelFailure("GroupSpecies", model, err);
          }
        }
        return null;
      };
      const earlyGroupSpeciesPromise = isLikelyGroupTaxon ? fetchGroupSpeciesParallel(
        commonHint?.common || query,
        commonHint?.scientific || query,
        commonHint?.approxSpeciesCount
      ).catch(() => null) : Promise.resolve(null);
      let parsedCore = null;
      const models = ["gemini-3.1-flash-lite", "gemini-3.1-flash-lite", "gemini-4-hydrogen"];
      for (let mIdx = 0; mIdx < models.length; mIdx++) {
        const model = models[mIdx];
        if (isModelQuotaCooled(model)) continue;
        try {
          const config = {
            responseMimeType: "application/json",
            maxOutputTokens: 2400
          };
          if (model === "gemini-3.1-flash-lite") {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel11.MINIMAL };
            config.temperature = 0.1;
          } else if (model === "gemini-4-hydrogen") {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel11.LOW };
          }
          const callPromise = ai.models.generateContent({ model, contents: [{ text: prompt }], config });
          callPromise.catch(() => {
          });
          const response = await Promise.race([
            callPromise,
            new Promise(
              (_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), model === "gemini-4-hydrogen" ? 14e3 : 12e3)
            )
          ]);
          const parsed = safeParseJson(response.text);
          if (parsed && (parsed.scientificName || parsed.commonName)) {
            parsedCore = parsed;
            break;
          }
        } catch (err) {
          recordModelFailure("Dossier", model, err);
        }
      }
      if (parsedCore) {
        const parsed = parsedCore;
        const tax = parsed.taxonomy && typeof parsed.taxonomy === "object" ? parsed.taxonomy : {};
        const sciName = String(parsed.scientificName || commonHint?.scientific || parsed.commonName || query).trim();
        const isExtinct = Boolean(parsed.isExtinct || commonHint?.isExtinct || parsed.iucnCode === "EX");
        const validRanks = /* @__PURE__ */ new Set(["Order", "Family", "Genus", "Species", "Subspecies"]);
        const normalizedRank = validRanks.has(parsed.rank) ? parsed.rank : commonHint?.rank || (sciName.split(/\s+/).length >= 3 ? "Subspecies" : "Species");
        let groupSpeciesPayload = await earlyGroupSpeciesPromise;
        if (!groupSpeciesPayload && ["Order", "Family", "Genus"].includes(normalizedRank)) {
          groupSpeciesPayload = await fetchGroupSpeciesParallel(
            String(parsed.commonName || commonHint?.common || query),
            sciName,
            Number(parsed.totalSpeciesInTaxon || tax.recognizedSpeciesCount || commonHint?.approxSpeciesCount || 0) || void 0
          ).catch(() => null);
        }
        const rawRecognizedArr = Array.isArray(groupSpeciesPayload?.speciesList) ? groupSpeciesPayload.speciesList : Array.isArray(parsed.recognizedSpecies) ? parsed.recognizedSpecies : [];
        const normalizedSubspecies = Array.isArray(parsed.subspecies) ? parsed.subspecies.filter((s) => s?.scientificName).map((s) => {
          const subSci = String(s.scientificName).trim();
          const parts = subSci.split(/\s+/);
          const inferredParent = parts.length >= 3 ? `${parts[0]} ${parts[1]}` : sciName;
          return {
            scientificName: subSci,
            commonName: String(s.commonName || subSci),
            parentSpecies: String(s.parentSpecies || inferredParent),
            parentCommonName: s.parentCommonName ? String(s.parentCommonName) : void 0,
            region: String(s.region || "Regional range"),
            distinction: String(s.distinction || "Recognized subspecies"),
            iucnStatus: String(s.iucnStatus || "LC")
          };
        }) : [];
        const normalizedRecognizedSpecies = rawRecognizedArr.filter((sp) => sp?.scientificName).map((sp, idx) => {
          const spSci = String(sp.scientificName).trim();
          const spCommon = String(sp.commonName || spSci);
          return {
            scientificName: spSci,
            commonName: spCommon,
            family: sp.family ? String(sp.family) : void 0,
            genus: sp.genus ? String(sp.genus) : spSci.split(/\s+/)[0],
            region: String(sp.region || "Global / Regional"),
            summary: String(sp.summary || "Recognized taxonomic species"),
            iucnStatus: String(sp.iucnStatus || "LC"),
            isPopular: typeof sp.isPopular === "boolean" ? sp.isPopular : idx < 12,
            popularityRank: idx + 1,
            subspecies: []
          };
        });
        const normalizedRelated = Array.isArray(parsed.relatedAnimals) ? parsed.relatedAnimals.filter((rel) => rel?.scientificName).map((rel) => ({
          scientificName: String(rel.scientificName).trim(),
          commonName: String(rel.commonName || rel.scientificName),
          rank: validRanks.has(rel.rank) ? rel.rank : "Species",
          relationship: String(rel.relationship || "Closely related species"),
          iucnStatus: String(rel.iucnStatus || "LC")
        })) : [];
        const parsedTotalSpecies = Number(
          groupSpeciesPayload?.totalSpeciesInTaxon || parsed.totalSpeciesInTaxon || tax.recognizedSpeciesCount || 0
        ) || void 0;
        const dossierFocus = filterSpeciesByFocus(normalizedRecognizedSpecies, commonHint);
        const finalRecognizedSpecies = dossierFocus.matching;
        const finalRelatedAnimals = mergeRelatedSuggestions(
          normalizedRelated,
          commonHint,
          dossierFocus.excludedAsRelated
        );
        const effectiveTotalSpecies = commonHint?.approxSpeciesCount || parsedTotalSpecies || (finalRecognizedSpecies.length > 0 ? finalRecognizedSpecies.length : void 0);
        const resolvedKingdom = String(tax.kingdom || "").toLowerCase() === "plantae" || isPlantHint || parsed.category === "fruits" || parsed.category === "plants" ? "Plantae" : String(tax.kingdom || "Animalia");
        const allowedCategorySet = /* @__PURE__ */ new Set([
          "mammals",
          "birds",
          "reptiles",
          "amphibians",
          "fish",
          "insects",
          "arachnids",
          "invertebrates",
          "extinct",
          "fruits",
          "plants"
        ]);
        const normalizedCategory = commonHint?.category || (allowedCategorySet.has(parsed.category) ? parsed.category : mapClassToCategory(
          tax.className || commonHint?.className,
          tax.order || commonHint?.order,
          isExtinct,
          resolvedKingdom,
          `${query} ${parsed.commonName || ""} ${parsed.diet || ""}`
        ));
        dossier = {
          id: `search_${sciName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
          commonName: commonHint?.strictFocus ? commonHint.common : String(parsed.commonName || commonHint?.common || query),
          scientificName: sciName,
          rank: normalizedRank,
          category: normalizedCategory,
          accentHex: isExtinct ? "#71717A" : resolvedKingdom === "Plantae" ? "#10B981" : "#22C55E",
          iucnCode: isExtinct ? "EX" : parsed.iucnCode || "LC",
          iucnLabel: isExtinct ? parsed.iucnLabel || "Extinct" : parsed.iucnLabel || "Least Concern",
          isExtinct,
          eraOrExtinction: parsed.eraOrExtinction ? String(parsed.eraOrExtinction) : void 0,
          totalSpeciesInTaxon: effectiveTotalSpecies,
          parentSpecies: normalizedRank === "Subspecies" && parsed.parentSpecies?.scientificName ? {
            commonName: String(parsed.parentSpecies.commonName || parsed.parentSpecies.scientificName),
            scientificName: String(parsed.parentSpecies.scientificName)
          } : normalizedRank === "Subspecies" && sciName.split(/\s+/).length >= 3 ? {
            commonName: sciName.split(/\s+/).slice(0, 2).join(" "),
            scientificName: sciName.split(/\s+/).slice(0, 2).join(" ")
          } : void 0,
          taxonomy: {
            kingdom: resolvedKingdom,
            phylum: tax.phylum || (resolvedKingdom === "Plantae" ? "Tracheophyta" : "Chordata"),
            className: tax.className || commonHint?.className || (resolvedKingdom === "Plantae" ? "Magnoliopsida" : "Animalia"),
            order: tax.order || commonHint?.order || "Unknown",
            family: tax.family || commonHint?.family || "Unknown",
            genus: tax.genus || sciName.split(" ")[0] || "Unknown",
            species: tax.species || sciName,
            subspecies: tax.subspecies || void 0,
            recognizedSpeciesCount: effectiveTotalSpecies,
            subspeciesCount: normalizedSubspecies.length || void 0
          },
          habitat: String(parsed.habitat || commonHint?.habitat || "Global ecosystems"),
          distribution: String(parsed.distribution || "Regional wild populations"),
          diet: String(parsed.diet || commonHint?.diet || (resolvedKingdom === "Plantae" ? "Photosynthesis" : "Natural forage / prey")),
          predators: parsed.predators ? String(parsed.predators) : void 0,
          lifespan: String(parsed.lifespan || "Species-dependent"),
          averageSize: parsed.averageSize ? String(parsed.averageSize) : void 0,
          maximumSize: parsed.maximumSize ? String(parsed.maximumSize) : void 0,
          weightKgLb: parsed.weightKgLb ? String(parsed.weightKgLb) : void 0,
          sizeWeight: String(parsed.weightKgLb || parsed.sizeWeight || "Variable"),
          signatureTrait: String(parsed.signatureTrait || "Specialized ecological adaptation"),
          summary: String(parsed.summary || ""),
          evolutionAndOrigins: parsed.evolutionAndOrigins ? String(parsed.evolutionAndOrigins) : void 0,
          anatomyAndMorphology: parsed.anatomyAndMorphology ? String(parsed.anatomyAndMorphology) : void 0,
          sexualDimorphism: parsed.sexualDimorphism ? String(parsed.sexualDimorphism) : void 0,
          subspeciesDifferences: parsed.subspeciesDifferences ? String(parsed.subspeciesDifferences) : void 0,
          behaviorAndSocial: parsed.behaviorAndSocial ? String(parsed.behaviorAndSocial) : void 0,
          communication: parsed.communication ? String(parsed.communication) : void 0,
          reproductionAndLifecycle: parsed.reproductionAndLifecycle ? String(parsed.reproductionAndLifecycle) : void 0,
          threats: parsed.threats ? String(parsed.threats) : void 0,
          conservationThreats: parsed.conservationThreats ? String(parsed.conservationThreats) : void 0,
          disputedClassification: parsed.disputedClassification && String(parsed.disputedClassification).trim().length > 4 ? String(parsed.disputedClassification).trim() : void 0,
          vitalStats: parsed.vitalStats && typeof parsed.vitalStats === "object" ? parsed.vitalStats : void 0,
          adaptations: Array.isArray(parsed.adaptations) ? parsed.adaptations.map(String) : [],
          funFacts: Array.isArray(parsed.funFacts) ? parsed.funFacts.map(String) : [],
          ecologicalRole: String(parsed.ecologicalRole || ""),
          recognizedSpecies: finalRecognizedSpecies,
          subspecies: normalizedSubspecies,
          relatedAnimals: finalRelatedAnimals,
          source: "gbif_ai"
        };
      }
    }
    if (!dossier) {
      gbifFallbackData = await queryGbifAnimals(query, commonHint, earlyKingdom);
      if (!gbifFallbackData.primary && !commonHint && earlyKingdom === "Animalia") {
        const plantGbif = await queryGbifAnimals(query, null, "Plantae");
        if (plantGbif.primary) {
          gbifFallbackData = plantGbif;
        }
      }
      if (gbifFallbackData.primary) {
        const p = gbifFallbackData.primary;
        const pKingdom = String(p.kingdom || earlyKingdom).toLowerCase() === "plantae" ? "Plantae" : "Animalia";
        const sciName = String(p.canonicalName || p.scientificName || commonHint?.scientific || query);
        const gbifRankRaw = (p.rank || "").toUpperCase();
        const normalizedRank = gbifRankRaw === "SUBSPECIES" ? "Subspecies" : gbifRankRaw === "ORDER" ? "Order" : gbifRankRaw === "FAMILY" ? "Family" : gbifRankRaw === "GENUS" ? "Genus" : "Species";
        const rawChildSpecies = gbifFallbackData.childrenSubspecies.filter((c) => c.rank.toUpperCase() === "SPECIES").map((c) => ({
          scientificName: c.scientificName,
          commonName: c.canonicalName,
          genus: c.scientificName.split(/\s+/)[0],
          family: p.family || commonHint?.family,
          region: "Global biodiversity catalogue",
          summary: `Recognized species in GBIF Backbone Taxonomy`,
          iucnStatus: "DD"
        }));
        const fallbackFocus = filterSpeciesByFocus(rawChildSpecies, commonHint);
        const childSubs = gbifFallbackData.childrenSubspecies.filter((c) => c.rank.toUpperCase() !== "SPECIES").map((c) => ({
          scientificName: c.scientificName,
          commonName: c.canonicalName,
          parentSpecies: sciName,
          parentCommonName: commonHint?.common || p.vernacularName || sciName,
          region: "Catalogue subspecies",
          distinction: `Recognized child ${c.rank.toLowerCase()} in GBIF Backbone Taxonomy`,
          iucnStatus: "DD"
        }));
        dossier = {
          id: `gbif_${sciName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
          commonName: commonHint?.common || p.vernacularName || sciName,
          scientificName: sciName,
          rank: normalizedRank,
          parentSpecies: normalizedRank === "Subspecies" && sciName.split(/\s+/).length >= 3 ? {
            commonName: p.species || sciName.split(/\s+/).slice(0, 2).join(" "),
            scientificName: p.species || sciName.split(/\s+/).slice(0, 2).join(" ")
          } : void 0,
          category: commonHint?.category || mapClassToCategory(p.class, p.order, commonHint?.isExtinct, pKingdom, `${query} ${p.vernacularName || ""}`),
          accentHex: pKingdom === "Plantae" ? "#10B981" : "#38BDF8",
          iucnCode: commonHint?.isExtinct ? "EX" : "DD",
          iucnLabel: commonHint?.isExtinct ? "Extinct" : "GBIF Taxonomic Record",
          isExtinct: commonHint?.isExtinct,
          totalSpeciesInTaxon: commonHint?.approxSpeciesCount,
          taxonomy: {
            kingdom: p.kingdom || pKingdom,
            phylum: p.phylum || (pKingdom === "Plantae" ? "Tracheophyta" : "Chordata"),
            className: p.class || commonHint?.className || "Unknown",
            order: p.order || commonHint?.order || "Unknown",
            family: p.family || commonHint?.family || "Unknown",
            genus: p.genus || sciName.split(" ")[0] || "Unknown",
            species: p.species || sciName,
            subspecies: normalizedRank === "Subspecies" ? sciName : void 0
          },
          habitat: commonHint?.habitat || "Verified in Global Biodiversity Information Facility (GBIF) occurrence records",
          distribution: "Global biodiversity catalogued range",
          diet: commonHint?.diet || (pKingdom === "Plantae" ? "Photosynthesis & mineral nutrition" : "See class/family trophic group"),
          lifespan: "Varies by taxon",
          sizeWeight: "Taxon record verified",
          signatureTrait: `Taxonomic classification: ${p.family || p.order || p.class || pKingdom}`,
          summary: `Verified ${pKingdom} taxon record from GBIF (${sciName}, Rank: ${normalizedRank}).`,
          adaptations: [
            `Classified under Phylum ${p.phylum || (pKingdom === "Plantae" ? "Tracheophyta" : "Chordata")}, Class ${p.class || commonHint?.className || pKingdom}, Order ${p.order || commonHint?.order || "Unknown"}`
          ],
          ecologicalRole: `Member of Family ${p.family || commonHint?.family || pKingdom}.`,
          recognizedSpecies: fallbackFocus.matching,
          subspecies: childSubs,
          relatedAnimals: mergeRelatedSuggestions([], commonHint, fallbackFocus.excludedAsRelated),
          source: "gbif"
        };
      }
    }
    if (!dossier) {
      let wikiHit = await queryWikipediaAnimal(commonHint ? commonHint.common : query, earlyKingdom);
      let wikiKingdom = earlyKingdom;
      if (!wikiHit && !commonHint && earlyKingdom === "Animalia") {
        const plantWiki = await queryWikipediaAnimal(query, "Plantae");
        if (plantWiki) {
          wikiHit = plantWiki;
          wikiKingdom = "Plantae";
        }
      }
      if (commonHint) {
        const hintKingdom = commonHint.kingdom || (isPlantHint ? "Plantae" : "Animalia");
        dossier = {
          id: `hint_${commonHint.scientific.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
          commonName: commonHint.common,
          scientificName: commonHint.scientific,
          rank: commonHint.rank || "Species",
          category: commonHint.category,
          accentHex: commonHint.isExtinct ? "#71717A" : "#22C55E",
          iucnCode: commonHint.isExtinct ? "EX" : "LC",
          iucnLabel: commonHint.isExtinct ? "Extinct" : "Verified Taxon Profile",
          isExtinct: commonHint.isExtinct,
          taxonomy: {
            kingdom: hintKingdom,
            phylum: hintKingdom === "Plantae" ? "Tracheophyta" : commonHint.category === "invertebrates" || commonHint.category === "insects" || commonHint.category === "arachnids" ? "Arthropoda / Mollusca" : "Chordata",
            className: commonHint.className,
            order: commonHint.order,
            family: commonHint.family,
            genus: commonHint.scientific.split(" ")[0],
            species: commonHint.scientific
          },
          habitat: commonHint.habitat,
          distribution: "Global / regional native habitats",
          diet: commonHint.diet,
          lifespan: "Taxon-dependent",
          sizeWeight: "Typical adult range",
          signatureTrait: `${commonHint.family} diagnostic anatomy and ecological niche`,
          summary: wikiHit?.extract || `${commonHint.common} (${commonHint.scientific}) belongs to order ${commonHint.order}, family ${commonHint.family}.`,
          adaptations: [`Adapted to ${commonHint.habitat}`, `Trophic role: ${commonHint.diet}`],
          ecologicalRole: `Plays an essential role in ${commonHint.habitat}.`,
          recognizedSpecies: [],
          subspecies: [],
          relatedAnimals: [],
          source: "gbif"
        };
      } else if (wikiHit && !/^(list of|lists of|outline of|index of)/i.test(wikiHit.title)) {
        const sciName = wikiHit.binomial || wikiHit.title;
        const looksBotanical = wikiKingdom === "Plantae" || /\b(plantae|angiosperm|flowering plant|tree|shrub|herb|fruit|berry|drupe|pome|citrus|botanical|cultivar|perennial|succulent)\b/i.test(
          wikiHit.extract
        );
        const resolvedWikiKingdom = looksBotanical ? "Plantae" : "Animalia";
        const inferredCat = mapClassToCategory(
          wikiHit.extract,
          wikiHit.extract,
          false,
          resolvedWikiKingdom,
          `${query} ${wikiHit.title} ${wikiHit.extract}`
        );
        dossier = {
          id: `wiki_${sciName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
          commonName: wikiHit.title,
          scientificName: sciName,
          rank: wikiHit.binomial && wikiHit.binomial.includes(" ") ? "Species" : "Order",
          category: inferredCat,
          accentHex: resolvedWikiKingdom === "Plantae" ? "#10B981" : "#38BDF8",
          iucnCode: "DD",
          iucnLabel: "Natural History Record",
          taxonomy: {
            kingdom: resolvedWikiKingdom,
            phylum: resolvedWikiKingdom === "Plantae" ? "Tracheophyta" : "Chordata",
            className: resolvedWikiKingdom === "Plantae" ? "Magnoliopsida" : "Animalia",
            order: "Verified Taxon",
            family: "Verified Taxon",
            genus: sciName.split(" ")[0] || "Unknown",
            species: sciName
          },
          habitat: "Natural ecosystem",
          distribution: "Wild native distribution",
          diet: resolvedWikiKingdom === "Plantae" ? "Photosynthetic primary producer" : "Species-specific trophic guild",
          lifespan: "Species-dependent",
          sizeWeight: "Variable",
          signatureTrait: wikiHit.title,
          summary: wikiHit.extract,
          adaptations: ["Natural evolutionary adaptations"],
          ecologicalRole: "Integral member of its native ecosystem.",
          recognizedSpecies: [],
          subspecies: [],
          relatedAnimals: [],
          source: "gbif"
        };
      }
    }
    if (!dossier) {
      return sendJson8(res, 404, {
        error: `Could not resolve an animal, fruit, or plant matching "${query}". Try a common name (e.g. "Bat", "Mango", "Apple", "Aloe Vera") or scientific name (e.g. "Panthera uncia", "Mangifera indica").`
      });
    }
    const dossierKingdom = String(dossier?.taxonomy?.kingdom || "").toLowerCase() === "plantae" || dossier?.category === "fruits" || dossier?.category === "plants" ? "Plantae" : "Animalia";
    try {
      const sciCleanForLinks = String(dossier.scientificName || dossier.commonName).trim();
      const mediaSciTarget = commonHint?.photoTaxon || dossier.scientificName;
      const mediaCommonTarget = commonHint?.wikipediaTitle || dossier.commonName;
      const sameMediaTarget = dossierKingdom === earlyKingdom && mediaSciTarget.trim().toLowerCase() === earlySciTarget.trim().toLowerCase() && mediaCommonTarget.trim().toLowerCase() === earlyCommonTarget.trim().toLowerCase();
      const sameGbifTarget = dossierKingdom === earlyKingdom && sciCleanForLinks.toLowerCase() === earlyGbifName.trim().toLowerCase();
      const [media, gbifMatchRes] = await Promise.all([
        (async () => {
          if (sameMediaTarget) {
            const earlyRes = await earlyMediaPromise;
            if (earlyRes) return earlyRes;
          }
          return fetchAccurateTaxonMedia(
            mediaSciTarget,
            mediaCommonTarget,
            dossier.rank,
            true,
            Boolean(dossier.isExtinct),
            dossierKingdom
          );
        })(),
        gbifFallbackData?.primary?.key ? Promise.resolve({ usageKey: gbifFallbackData.primary.key }) : sameGbifTarget ? earlyGbifMatchPromise : fetchJsonWithTimeout(
          `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(sciCleanForLinks)}&kingdom=${dossierKingdom}`,
          1600
        )
      ]);
      dossier.wikipediaUrl = media.wikipediaUrl;
      if (media.imageUrl) {
        dossier.imageUrl = media.imageUrl;
        dossier.imageSource = media.imageSource;
      }
      if (Array.isArray(media.galleryImages) && media.galleryImages.length > 0) {
        dossier.galleryImages = media.galleryImages;
      }
      const rawGbifKey = Number(gbifMatchRes?.usageKey || gbifMatchRes?.key || 0);
      const matchedGbifKey = rawGbifKey > 1 && gbifMatchRes?.matchType !== "NONE" && String(gbifMatchRes?.rank || "").toUpperCase() !== "KINGDOM" ? rawGbifKey : void 0;
      if (matchedGbifKey) {
        dossier.gbifKey = matchedGbifKey;
      }
      const encSci = encodeURIComponent(sciCleanForLinks);
      dossier.citations = [
        {
          name: "IUCN Red List",
          url: `https://www.iucnredlist.org/search?query=${encSci}&searchType=species`,
          note: `Conservation assessment (${dossier.iucnCode})`
        },
        {
          name: "GBIF Backbone Taxonomy",
          url: matchedGbifKey ? `https://www.gbif.org/species/${matchedGbifKey}` : `https://www.gbif.org/species/search?q=${encSci}&kingdom=${dossierKingdom}`,
          note: matchedGbifKey ? `Taxon key #${matchedGbifKey}` : "Global biodiversity record"
        },
        {
          name: "Catalogue of Life",
          url: `https://www.catalogueoflife.org/data/search?q=${encSci}`,
          note: "Accepted nomenclature & hierarchy"
        },
        dossierKingdom === "Plantae" ? {
          name: "Plants of the World Online (Kew POWO)",
          url: `https://powo.science.kew.org/results?q=${encSci}`,
          note: "Royal Botanic Gardens, Kew"
        } : {
          name: "Animal Diversity Web",
          url: `https://animaldiversity.org/site/search?SearchableText=${encSci}`,
          note: "University of Michigan Museum of Zoology"
        },
        {
          name: "Wikipedia Natural History",
          url: dossier.wikipediaUrl,
          note: "Taxon reference article"
        }
      ];
    } catch {
      const encSci = encodeURIComponent(String(dossier.scientificName || dossier.commonName).trim());
      dossier.wikipediaUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
        String(dossier.scientificName || dossier.commonName).replace(/\s+/g, "_")
      )}`;
      dossier.citations = [
        {
          name: "IUCN Red List",
          url: `https://www.iucnredlist.org/search?query=${encSci}&searchType=species`
        },
        {
          name: "GBIF Backbone Taxonomy",
          url: `https://www.gbif.org/species/search?q=${encSci}&kingdom=${dossierKingdom}`
        },
        {
          name: "Catalogue of Life",
          url: `https://www.catalogueoflife.org/data/search?q=${encSci}`
        },
        dossierKingdom === "Plantae" ? {
          name: "Plants of the World Online (Kew POWO)",
          url: `https://powo.science.kew.org/results?q=${encSci}`
        } : {
          name: "Animal Diversity Web",
          url: `https://animaldiversity.org/site/search?SearchableText=${encSci}`
        },
        {
          name: "Wikipedia Natural History",
          url: dossier.wikipediaUrl
        }
      ];
    }
    const assignWikiAndCachedMedia = (item, rank) => {
      const sci = String(item.scientificName || item.commonName || "").trim();
      const cacheHit = getCached(
        MEDIA_CACHE,
        `media_v6|${dossierKingdom.toLowerCase()}|${sci.toLowerCase()}|${rank.toLowerCase()}|lv`
      );
      if (cacheHit) {
        item.wikipediaUrl = cacheHit.wikipediaUrl;
        if (cacheHit.imageUrl) item.imageUrl = cacheHit.imageUrl;
      } else {
        item.wikipediaUrl = item.wikipediaUrl || `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, "_"))}`;
      }
    };
    if (Array.isArray(dossier.recognizedSpecies)) {
      dossier.recognizedSpecies.forEach((sp) => assignWikiAndCachedMedia(sp, "species"));
    }
    if (Array.isArray(dossier.subspecies)) {
      dossier.subspecies.forEach((sub) => assignWikiAndCachedMedia(sub, "subspecies"));
    }
    if (Array.isArray(dossier.relatedAnimals)) {
      dossier.relatedAnimals.forEach((rel) => assignWikiAndCachedMedia(rel, String(rel.rank || "species")));
    }
    const responsePayload = {
      success: true,
      dossier,
      suggestions: gbifFallbackData?.suggestions || []
    };
    const cacheTtlMs = dossier.source === "gbif_ai" ? 30 * 60 * 1e3 : 60 * 1e3;
    setCached(DOSSIER_CACHE, dossierCacheKey, responsePayload, cacheTtlMs, 250);
    if (dossier.scientificName) {
      setCached(
        DOSSIER_CACHE,
        String(dossier.scientificName).trim().toLowerCase(),
        responsePayload,
        cacheTtlMs,
        250
      );
    }
    return sendJson8(res, 200, responsePayload);
  } catch (err) {
    return sendJson8(res, 500, { error: err?.message || "Animal taxonomy search failed." });
  }
}

// server/handlers/auth.ts
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Auth } from "@auth/core";
import Google from "@auth/core/providers/google";
import { decode } from "@auth/core/jwt";
var EPHEMERAL_DEV_SECRET = crypto.createHash("sha256").update(`smartsolve-local-dev-${process.cwd()}`).digest("hex");
function getAuthSecret() {
  const configured = (process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "").trim();
  if (configured) return configured;
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
  if (!isProd) {
    return EPHEMERAL_DEV_SECRET;
  }
  return "";
}
function getGoogleOAuthCredentials() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || process.env.AUTH_GOOGLE_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || process.env.AUTH_GOOGLE_SECRET || "").trim();
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret)
  };
}
function firstHeaderValue(val) {
  if (!val) return "";
  const raw = Array.isArray(val) ? val[0] : val;
  return raw.split(",")[0].trim();
}
function getRequestOriginAndProtocol(req) {
  const host = firstHeaderValue(req?.headers?.["x-forwarded-host"]) || firstHeaderValue(req?.headers?.host) || "localhost:3000";
  const forwardedProto = firstHeaderValue(req?.headers?.["x-forwarded-proto"]);
  const isLocalHost = host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("0.0.0.0");
  let proto = forwardedProto;
  if (!proto) {
    if (req?.protocol === "https" || req?.socket?.encrypted) proto = "https";
    else if (!isLocalHost && process.env.VERCEL) proto = "https";
    else if (!isLocalHost && (process.env.APP_URL || "").startsWith("https://")) proto = "https";
    else proto = "http";
  }
  const isHttps = proto === "https";
  return {
    origin: `${proto}://${host}`,
    host,
    isHttps
  };
}
function parseCookieHeader(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}
var firebaseCertsCache = null;
function getFirebaseProjectId() {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || "").trim();
  if (fromEnv) return fromEnv;
  const candidatePaths = [path.join(process.cwd(), "firebase-applet-config.json")];
  try {
    candidatePaths.push(new URL("../firebase-applet-config.json", import.meta.url).pathname);
  } catch {
  }
  for (const cfgPath of candidatePaths) {
    try {
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
        if (typeof cfg?.projectId === "string" && cfg.projectId.trim()) {
          return cfg.projectId.trim();
        }
      }
    } catch {
    }
  }
  return "";
}
async function fetchGoogleSecureTokenCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && firebaseCertsCache && firebaseCertsCache.expiresAt > now) {
    return firebaseCertsCache.certs;
  }
  try {
    const resp = await fetch(
      "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
    );
    if (!resp.ok) return firebaseCertsCache?.certs || {};
    const certs = await resp.json();
    const cc = resp.headers.get("cache-control") || "";
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1e3 : 3600 * 1e3;
    firebaseCertsCache = { certs, expiresAt: now + ttlMs };
    return certs;
  } catch {
    return firebaseCertsCache?.certs || {};
  }
}
async function verifyFirebaseBearerToken(req) {
  const authHeader = typeof req?.headers?.authorization === "string" ? req.headers.authorization : typeof req?.headers?.get === "function" ? req.headers.get("authorization") || "" : "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (header?.alg !== "RS256" || typeof header?.kid !== "string" || !header.kid) {
      return null;
    }
    let certs = await fetchGoogleSecureTokenCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await fetchGoogleSecureTokenCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) return null;
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const validSig = verifier.verify(certPem, Buffer.from(parts[2], "base64url"));
    if (!validSig) return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const nowSec = Math.floor(Date.now() / 1e3);
    if (payload?.aud !== projectId) return null;
    if (payload?.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (typeof payload?.sub !== "string" || !payload.sub || payload.sub.length > 128) return null;
    if (typeof payload?.exp !== "number" || payload.exp <= nowSec) return null;
    if (typeof payload?.iat !== "number" || payload.iat > nowSec + 300) return null;
    if (payload?.email_verified !== true) return null;
    const uid = payload.sub;
    const name = typeof payload.name === "string" ? payload.name : null;
    const email = typeof payload.email === "string" ? payload.email : null;
    const image = typeof payload.picture === "string" ? payload.picture : null;
    return {
      id: uid,
      uid,
      email,
      name,
      displayName: name,
      image,
      photoURL: image
    };
  } catch {
    return null;
  }
}
async function getSessionUserFromReq(req) {
  const firebaseUser = await verifyFirebaseBearerToken(req);
  if (firebaseUser) return firebaseUser;
  const secret = getAuthSecret();
  if (!secret) return null;
  const cookieHeader = typeof req?.headers?.cookie === "string" ? req.headers.cookie : typeof req?.headers?.get === "function" ? req.headers.get("cookie") || "" : "";
  const cookies = parseCookieHeader(cookieHeader);
  const candidateCookieNames = [
    "__Secure-authjs.session-token",
    "authjs.session-token",
    "__Secure-next-auth.session-token",
    "next-auth.session-token"
  ];
  for (const cookieName of candidateCookieNames) {
    const rawToken = cookies[cookieName];
    if (!rawToken) continue;
    let tokenValue = rawToken;
    try {
      tokenValue = decodeURIComponent(rawToken);
    } catch {
      tokenValue = rawToken;
    }
    try {
      const payload = await decode({
        token: tokenValue,
        secret,
        salt: cookieName
      });
      if (!payload) continue;
      const uid = String(payload.id || payload.sub || payload.email || "").trim();
      if (!uid) continue;
      const name = typeof payload.name === "string" ? payload.name : null;
      const email = typeof payload.email === "string" ? payload.email : null;
      const image = typeof payload.picture === "string" ? payload.picture : null;
      return {
        id: uid,
        uid,
        email,
        name,
        displayName: name,
        image,
        photoURL: image
      };
    } catch {
    }
  }
  return null;
}
function buildAuthConfig(isHttps) {
  const { clientId, clientSecret } = getGoogleOAuthCredentials();
  const secret = getAuthSecret();
  const cookieCommon = {
    httpOnly: true,
    sameSite: isHttps ? "none" : "lax",
    path: "/",
    secure: isHttps
  };
  return {
    basePath: "/api/auth",
    secret,
    trustHost: true,
    useSecureCookies: isHttps,
    session: {
      strategy: "jwt",
      maxAge: 30 * 24 * 60 * 60
      // 30 days
    },
    pages: {
      error: "/api/auth/popup-complete"
    },
    cookies: {
      sessionToken: {
        name: isHttps ? "__Secure-authjs.session-token" : "authjs.session-token",
        options: { ...cookieCommon, maxAge: 30 * 24 * 60 * 60 }
      },
      callbackUrl: {
        name: isHttps ? "__Secure-authjs.callback-url" : "authjs.callback-url",
        options: cookieCommon
      },
      csrfToken: {
        name: isHttps ? "__Secure-authjs.csrf-token" : "authjs.csrf-token",
        options: cookieCommon
      },
      pkceCodeVerifier: {
        name: isHttps ? "__Secure-authjs.pkce.code_verifier" : "authjs.pkce.code_verifier",
        options: { ...cookieCommon, maxAge: 900 }
      },
      state: {
        name: isHttps ? "__Secure-authjs.state" : "authjs.state",
        options: { ...cookieCommon, maxAge: 900 }
      },
      nonce: {
        name: isHttps ? "__Secure-authjs.nonce" : "authjs.nonce",
        options: cookieCommon
      }
    },
    providers: [
      Google({
        clientId: clientId || "unconfigured",
        clientSecret: clientSecret || "unconfigured",
        authorization: {
          params: {
            prompt: "select_account"
          }
        }
      })
    ],
    callbacks: {
      async jwt({ token, user, profile }) {
        if (profile && typeof profile.sub === "string") {
          token.id = profile.sub;
        } else if (user?.id) {
          token.id = user.id;
        }
        return token;
      },
      async session({ session, token }) {
        const uid = String(token.id || token.sub || "");
        const userImage = typeof token.picture === "string" ? token.picture : session.user?.image || null;
        return {
          ...session,
          user: {
            ...session.user,
            id: uid,
            name: token.name ?? session.user?.name ?? null,
            email: token.email ?? session.user?.email ?? null,
            image: userImage
          }
        };
      },
      async redirect({ url, baseUrl }) {
        if (url.startsWith("/")) return `${baseUrl}${url}`;
        try {
          const target = new URL(url);
          if (target.origin === baseUrl) return url;
        } catch {
        }
        return baseUrl;
      }
    }
  };
}
function getSetCookiesFromResponse(response) {
  const hdrs = response.headers;
  if (typeof hdrs.getSetCookie === "function") {
    return hdrs.getSetCookie();
  }
  const single = response.headers.get("set-cookie");
  return single ? [single] : [];
}
function appendSetCookies(res, setCookies) {
  if (!setCookies.length) return;
  const existing = res.getHeader?.("Set-Cookie");
  const prev = Array.isArray(existing) ? existing : existing ? [String(existing)] : [];
  res.setHeader("Set-Cookie", [...prev, ...setCookies]);
}
function mergeCookieStrings(existingCookieHeader, setCookieHeaders) {
  const map = /* @__PURE__ */ new Map();
  if (existingCookieHeader) {
    for (const part of existingCookieHeader.split(";")) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      map.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
    }
  }
  for (const sc of setCookieHeaders) {
    const firstPart = sc.split(";")[0] || "";
    const idx = firstPart.indexOf("=");
    if (idx === -1) continue;
    map.set(firstPart.slice(0, idx).trim(), firstPart.slice(idx + 1).trim());
  }
  return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join("; ");
}
function applyAuthCorsHeaders(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || parsed.protocol === "https:" && (host.endsWith(".vercel.app") || host.endsWith(".run.app"))) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
      }
    } catch {
    }
  }
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req?.method === "OPTIONS") {
    res.statusCode = 200;
    res.end();
    return true;
  }
  return false;
}
function reconstructAuthPathAndUrl(req, origin) {
  const rawUrl = String(req?.originalUrl || req?.url || "/api/auth");
  const fullUrl = new URL(rawUrl, origin);
  const rawAuthPath = req?.query?.__authPath;
  if (rawAuthPath !== void 0) {
    const joined = Array.isArray(rawAuthPath) ? rawAuthPath.join("/") : String(rawAuthPath);
    fullUrl.pathname = joined ? `/api/auth/${joined.replace(/^\/+/, "")}` : "/api/auth";
    fullUrl.searchParams.delete("__authPath");
  }
  const subPath = fullUrl.pathname.replace(/^\/api\/auth\/?/, "");
  return { fullUrl, subPath };
}
function buildWebHeadersFromNodeReq(req, origin) {
  const headers = new Headers();
  const rawHeaders = req?.headers || {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (v === void 0) continue;
    const lower = k.toLowerCase();
    if (lower === "content-length" || lower === "connection" || lower === "transfer-encoding") {
      continue;
    }
    if (Array.isArray(v)) headers.set(k, v.join(", "));
    else headers.set(k, String(v));
  }
  if (!headers.get("origin") && (req?.method === "POST" || req?.method === "PUT")) {
    headers.set("origin", origin);
  }
  return headers;
}
function buildSerializedBody(req, headers) {
  const method = String(req?.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return void 0;
  const body = req?.body;
  if (body === void 0 || body === null) return void 0;
  if (typeof body === "string") return body;
  if (Buffer.isBuffer(body)) return body.toString("utf8");
  const contentType = (headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) {
      if (v !== void 0 && v !== null) params.set(k, String(v));
    }
    return params.toString();
  }
  if (!contentType) {
    headers.set("content-type", "application/json");
  }
  return JSON.stringify(body);
}
function renderPopupCompleteHtml(ok, errorMessage) {
  const payload = JSON.stringify({
    type: "SMARTSOLVE_AUTH_COMPLETE",
    ok,
    error: errorMessage || null
  });
  const safeText = errorMessage ? errorMessage.replace(/[<>&"]/g, "") : "Sign-in complete! Returning to SciVerse...";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SciVerse Google Authentication</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #09090b;
      color: #fafafa;
      font-family: system-ui, -apple-system, sans-serif;
      padding: 24px;
      text-align: center;
    }
    .card {
      max-width: 380px;
      padding: 24px;
      border-radius: 20px;
      border: 1px solid #27272a;
      background: #111115;
    }
    .btn {
      margin-top: 16px;
      display: inline-block;
      padding: 10px 18px;
      border-radius: 12px;
      background: #22c55e;
      color: #fff;
      font-weight: 700;
      font-size: 13px;
      text-decoration: none;
      border: none;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h2 style="margin:0 0 8px;font-size:17px;">${ok ? "Google Sign-In Successful" : "Authentication Notice"}</h2>
    <p style="margin:0;font-size:13px;color:#a1a1aa;line-height:1.5;">${safeText}</p>
    <button class="btn" onclick="window.close(); window.location.replace('/');">Return to SciVerse</button>
  </div>
  <script>
    (function() {
      var payload = ${payload};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, '*');
          setTimeout(function() { window.close(); }, 180);
          return;
        }
      } catch (e) {}
      setTimeout(function() {
        var nextUrl = payload.ok ? '/' : ('/?authError=' + encodeURIComponent(payload.error || 'auth_failed'));
        window.location.replace(nextUrl);
      }, 300);
    })();
  </script>
</body>
</html>`;
}
async function handleAuthRequest(req, res) {
  if (applyAuthCorsHeaders(req, res)) return;
  const rawRouteParam = req?.query?.__authRoute;
  const routeParam = Array.isArray(rawRouteParam) ? rawRouteParam[0] : rawRouteParam;
  const rawUrlPath = String(req?.originalUrl || req?.url || "").split("?")[0];
  if (routeParam === "user-data" || rawUrlPath.startsWith("/api/user-data")) {
    return userDataHandler(req, res);
  }
  if (routeParam === "study-rooms" || rawUrlPath.startsWith("/api/study-rooms")) {
    return studyRoomsHandler(req, res);
  }
  const { origin, host, isHttps } = getRequestOriginAndProtocol(req);
  const { fullUrl, subPath } = reconstructAuthPathAndUrl(req, origin);
  const config = buildAuthConfig(isHttps);
  if (subPath === "config" && String(req?.method || "GET").toUpperCase() === "GET") {
    const creds = getGoogleOAuthCredentials();
    const hasSecret = Boolean(getAuthSecret());
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        configured: creds.configured && hasSecret,
        hasGoogleCredentials: creds.configured,
        hasAuthSecret: hasSecret,
        provider: "google",
        engine: "authjs"
      })
    );
  }
  if (subPath === "popup-complete") {
    const errParam = fullUrl.searchParams.get("error");
    const isOk = !errParam;
    const friendlyError = errParam ? errParam === "AccessDenied" ? "Google sign-in access was denied or cancelled." : errParam === "Configuration" ? "Google OAuth server configuration error. Verify GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AUTH_SECRET, and your Authorized Redirect URI." : `Google authentication failed (${errParam}).` : null;
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.end(renderPopupCompleteHtml(isOk, friendlyError));
  }
  if (subPath === "google-start") {
    const mode = fullUrl.searchParams.get("mode") || "redirect";
    const creds = getGoogleOAuthCredentials();
    const secret = getAuthSecret();
    if (!creds.configured || !secret) {
      const msg = "Google OAuth is not configured on the server yet. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and AUTH_SECRET in your environment variables.";
      if (mode === "popup") {
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(renderPopupCompleteHtml(false, msg));
      }
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: msg }));
    }
    let postLoginCallback = `${origin}/`;
    if (mode === "popup") {
      postLoginCallback = `${origin}/api/auth/popup-complete`;
    } else {
      const reqCb = fullUrl.searchParams.get("callbackUrl");
      if (reqCb && reqCb.startsWith("/")) {
        postLoginCallback = `${origin}${reqCb}`;
      } else if (reqCb) {
        try {
          const parsedCb = new URL(reqCb);
          if (parsedCb.origin === origin) postLoginCallback = parsedCb.toString();
        } catch {
        }
      }
    }
    try {
      const incomingCookie = typeof req?.headers?.cookie === "string" ? req.headers.cookie : "";
      const csrfReq = new Request(`${origin}/api/auth/csrf`, {
        method: "GET",
        headers: {
          host,
          ...incomingCookie ? { cookie: incomingCookie } : {}
        }
      });
      const csrfRes = await Auth(csrfReq, config);
      const csrfCookies = getSetCookiesFromResponse(csrfRes);
      const csrfJson = await csrfRes.json().catch(() => ({}));
      const csrfToken = csrfJson?.csrfToken || "";
      const mergedCookies = mergeCookieStrings(incomingCookie, csrfCookies);
      const formBody = new URLSearchParams({
        csrfToken,
        callbackUrl: postLoginCallback
      }).toString();
      const signInReq = new Request(`${origin}/api/auth/signin/google`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          host,
          origin,
          ...mergedCookies ? { cookie: mergedCookies } : {}
        },
        body: formBody
      });
      const signInRes = await Auth(signInReq, config);
      const signInCookies = getSetCookiesFromResponse(signInRes);
      appendSetCookies(res, [...csrfCookies, ...signInCookies]);
      const location = signInRes.headers.get("location");
      if (location) {
        res.statusCode = signInRes.status >= 300 && signInRes.status < 400 ? signInRes.status : 302;
        res.setHeader("Location", location);
        res.setHeader("Cache-Control", "no-store");
        return res.end();
      }
      const fallbackText = await signInRes.text();
      res.statusCode = signInRes.status || 500;
      res.setHeader("Content-Type", signInRes.headers.get("content-type") || "text/html");
      return res.end(fallbackText);
    } catch (err) {
      const msg = err?.message || "Unable to start Google OAuth flow.";
      if (mode === "popup") {
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(renderPopupCompleteHtml(false, msg));
      }
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: msg }));
    }
  }
  try {
    if (!config.secret) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: "AUTH_SECRET is not configured on the server." }));
    }
    const headers = buildWebHeadersFromNodeReq(req, origin);
    const body = buildSerializedBody(req, headers);
    const webRequest = new Request(fullUrl.toString(), {
      method: String(req?.method || "GET").toUpperCase(),
      headers,
      body
    });
    const authResponse = await Auth(webRequest, config);
    const setCookies = getSetCookiesFromResponse(authResponse);
    appendSetCookies(res, setCookies);
    authResponse.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower === "set-cookie" || lower === "content-length" || lower === "transfer-encoding") {
        return;
      }
      res.setHeader(key, value);
    });
    res.statusCode = authResponse.status;
    const buf = Buffer.from(await authResponse.arrayBuffer());
    return res.end(buf);
  } catch (err) {
    console.error("[Auth.js Handler Error]:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        error: err?.message || "Authentication handler encountered an internal error."
      })
    );
  }
}
var USER_DATA_COOKIE = "smartsolve.user_vault";
function getUserDataAesKey(secret) {
  return crypto.createHash("sha256").update(`smartsolve-user-data:${secret}`).digest();
}
function encryptUserPayload(data, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getUserDataAesKey(secret), iv);
  const json = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}
function decryptUserPayload(token, secret) {
  try {
    const buf = Buffer.from(token, "base64url");
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", getUserDataAesKey(secret), iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
    return JSON.parse(dec);
  } catch {
    return null;
  }
}
function buildUserVaultCookieString(name, value, isHttps, maxAgeSec) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${maxAgeSec}`,
    "HttpOnly",
    `SameSite=${isHttps ? "None" : "Lax"}`
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}
var memoryUserStore = /* @__PURE__ */ new Map();
function getUserStoreFilePath() {
  if (process.env.VERCEL) return path.join("/tmp", "smartsolve-users.json");
  return path.join(process.cwd(), ".data", "smartsolve-users.json");
}
function readUserDiskStore() {
  try {
    const filePath = getUserStoreFilePath();
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
function writeUserDiskStore(store) {
  try {
    const filePath = getUserStoreFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(store), "utf8");
  } catch {
  }
}
async function kvGetJson(key) {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token) return null;
  try {
    const resp = await fetch(`${url.replace(/\/+$/, "")}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data?.result) return null;
    return JSON.parse(data.result);
  } catch {
    return null;
  }
}
async function kvSetJson(key, value) {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token) return;
  try {
    await fetch(`${url.replace(/\/+$/, "")}/set/${encodeURIComponent(key)}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(JSON.stringify(value))
    });
  } catch {
  }
}
function defaultUserRecord(user) {
  return {
    profile: {
      ownerId: user.id,
      fullName: (user.name || "").slice(0, 100),
      studyLevel: "JAMB / WAEC",
      bio: "",
      photoUrl: user.image ? user.image.slice(0, 500) : void 0
    },
    vaultItems: [],
    workspace: null
  };
}
async function loadUserRecord(req, user, secret) {
  const kvKey = `smartsolve:user:${user.id}`;
  const fromKv = await kvGetJson(kvKey);
  if (fromKv && fromKv.profile?.ownerId === user.id) {
    return fromKv;
  }
  const disk = readUserDiskStore();
  if (disk[user.id] && disk[user.id].profile?.ownerId === user.id) {
    memoryUserStore.set(user.id, disk[user.id]);
    return disk[user.id];
  }
  const mem = memoryUserStore.get(user.id);
  if (mem) return mem;
  const cookies = parseCookieHeader(typeof req?.headers?.cookie === "string" ? req.headers.cookie : "");
  const rawCookie = cookies[USER_DATA_COOKIE];
  if (rawCookie) {
    let decodedToken = rawCookie;
    try {
      decodedToken = decodeURIComponent(rawCookie);
    } catch {
      decodedToken = rawCookie;
    }
    const decrypted = decryptUserPayload(decodedToken, secret);
    if (decrypted && decrypted.ownerId === user.id) {
      return {
        profile: decrypted.profile || defaultUserRecord(user).profile,
        vaultItems: Array.isArray(decrypted.vaultItems) ? decrypted.vaultItems : [],
        workspace: null
      };
    }
  }
  return defaultUserRecord(user);
}
async function persistUserRecord(req, res, user, record, secret) {
  memoryUserStore.set(user.id, record);
  const disk = readUserDiskStore();
  disk[user.id] = record;
  writeUserDiskStore(disk);
  await kvSetJson(`smartsolve:user:${user.id}`, record);
  const { isHttps } = getRequestOriginAndProtocol(req);
  const cookiePayload = {
    ownerId: user.id,
    profile: record.profile,
    vaultItems: record.vaultItems.slice(0, 12).map((item) => ({
      ...item,
      content: item.content.slice(0, 180)
    }))
  };
  const sealed = encryptUserPayload(cookiePayload, secret);
  if (sealed.length < 3800) {
    appendSetCookies(res, [buildUserVaultCookieString(USER_DATA_COOKIE, sealed, isHttps, 30 * 24 * 60 * 60)]);
  }
}
async function userDataHandler(req, res) {
  if (applyAuthCorsHeaders(req, res)) return;
  const secret = getAuthSecret();
  const user = await getSessionUserFromReq(req);
  if (!user || !secret) {
    res.statusCode = 401;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({ error: "Authentication required. Please sign in with Google." })
    );
  }
  try {
    const record = await loadUserRecord(req, user, secret);
    const method = String(req?.method || "GET").toUpperCase();
    if (method === "GET") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      return res.end(
        JSON.stringify({
          success: true,
          profile: record.profile,
          vaultItems: record.vaultItems.sort((a, b) => b.createdAtMs - a.createdAtMs),
          workspace: record.workspace
        })
      );
    }
    if (method === "POST") {
      const body = req?.body || {};
      const action = String(body.action || "");
      if (action === "save_profile") {
        const nextProfile = {
          ownerId: user.id,
          fullName: String(body.fullName ?? record.profile.fullName ?? user.name ?? "").trim().slice(0, 100),
          studyLevel: String(body.studyLevel ?? record.profile.studyLevel ?? "JAMB / WAEC").trim().slice(0, 60) || "JAMB / WAEC",
          bio: String(body.bio ?? record.profile.bio ?? "").trim().slice(0, 500),
          photoUrl: (user.image || record.profile.photoUrl || "").slice(0, 500) || void 0
        };
        record.profile = nextProfile;
        await persistUserRecord(req, res, user, record, secret);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, profile: nextProfile }));
      }
      if (action === "create_vault_item") {
        const allowedTypes = /* @__PURE__ */ new Set(["formula", "note", "calculation", "goal"]);
        const itemType = allowedTypes.has(body.itemType) ? body.itemType : "note";
        const title = String(body.title || "").trim().slice(0, 140);
        if (!title) {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Item title is required." }));
        }
        const newItem = {
          id: `vault_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
          ownerId: user.id,
          itemType,
          title,
          content: String(body.content || "").trim().slice(0, 2e3),
          subject: (String(body.subject || "General").trim() || "General").slice(0, 60),
          createdAtMs: Date.now()
        };
        record.vaultItems = [newItem, ...record.vaultItems].slice(0, 100);
        await persistUserRecord(req, res, user, record, secret);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, item: newItem }));
      }
      if (action === "delete_vault_item") {
        const itemId = String(body.itemId || "").trim();
        record.vaultItems = record.vaultItems.filter((item) => item.id !== itemId);
        await persistUserRecord(req, res, user, record, secret);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true }));
      }
      if (action === "save_workspace") {
        const syncedAt = Date.now();
        const workspace = {
          ownerId: user.id,
          displayName: String(body.displayName || user.name || "Student").slice(0, 90),
          pinnedFormulas: Array.isArray(body.pinnedFormulas) ? body.pinnedFormulas.slice(0, 40) : [],
          examGoals: Array.isArray(body.examGoals) ? body.examGoals.slice(0, 10) : [],
          recentHistory: Array.isArray(body.recentHistory) ? body.recentHistory.slice(0, 50) : [],
          tutorStats: {
            topicsCompleted: Number(body.tutorStats?.topicsCompleted) || 0,
            formulasPracticed: Number(body.tutorStats?.formulasPracticed) || 0,
            totalAnswered: Number(body.tutorStats?.totalAnswered) || 0,
            overallAccuracyPct: Number(body.tutorStats?.overallAccuracyPct) || 0,
            streak: Number(body.tutorStats?.streak) || 0
          },
          syncedAt
        };
        record.workspace = workspace;
        await persistUserRecord(req, res, user, record, secret);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, workspace }));
      }
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: "Unknown user data action." }));
    }
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ error: "Method not allowed." }));
  } catch (err) {
    console.error("[user-data API Error]:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ error: err?.message || "Unable to process user data request." }));
  }
}
var memoryRoomsState = null;
var KV_ROOMS_KEY = "smartsolve:study_rooms:v1";
function getRoomsFilePath() {
  if (process.env.VERCEL) return path.join("/tmp", "smartsolve-study-rooms.json");
  return path.join(process.cwd(), ".data", "smartsolve-study-rooms.json");
}
async function loadRoomsState() {
  const fromKv = await kvGetJson(KV_ROOMS_KEY);
  if (fromKv && fromKv.rooms) {
    memoryRoomsState = fromKv;
    return fromKv;
  }
  try {
    const filePath = getRoomsFilePath();
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (parsed && parsed.rooms) {
        memoryRoomsState = parsed;
        return parsed;
      }
    }
  } catch {
  }
  if (!memoryRoomsState) {
    memoryRoomsState = { rooms: {}, invites: {} };
  }
  return memoryRoomsState;
}
async function saveRoomsState(state) {
  memoryRoomsState = state;
  try {
    const filePath = getRoomsFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(state), "utf8");
  } catch {
  }
  await kvSetJson(KV_ROOMS_KEY, state);
}
function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}
function generateRoomId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
}
function isRoomMemberOrOwner(bundle, uid) {
  return bundle.room.ownerId === uid || bundle.members.some((m) => m.uid === uid);
}
function getMemberRole(bundle, uid) {
  if (bundle.room.ownerId === uid) return "owner";
  const mem = bundle.members.find((m) => m.uid === uid);
  return mem ? mem.role : null;
}
async function studyRoomsHandler(req, res) {
  if (applyAuthCorsHeaders(req, res)) return;
  const user = await getSessionUserFromReq(req);
  if (!user) {
    res.statusCode = 401;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({ error: "Authentication required. Please sign in with Google." })
    );
  }
  try {
    const state = await loadRoomsState();
    const method = String(req?.method || "GET").toUpperCase();
    const displayName = (user.name || user.email?.split("@")[0] || "Student").slice(0, 90);
    if (method === "GET") {
      const urlObj = new URL(String(req?.originalUrl || req?.url || "/api/study-rooms"), "http://localhost");
      const roomId = urlObj.searchParams.get("roomId") || (typeof req?.query?.roomId === "string" ? req.query.roomId : "");
      if (roomId) {
        const bundle = state.rooms[roomId];
        if (!bundle) {
          res.statusCode = 404;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Study room no longer exists." }));
        }
        if (bundle.room.visibility === "private" && !isRoomMemberOrOwner(bundle, user.id)) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Private room requires an invite code." }));
        }
        const latestQuiz = bundle.quizzes[0] || null;
        const submissions = latestQuiz ? [...bundle.submissionsByQuiz[latestQuiz.id] || []].sort(
          (a, b) => b.score - a.score || a.timeTakenSec - b.timeTakenSec
        ) : [];
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        return res.end(
          JSON.stringify({
            success: true,
            room: bundle.room,
            members: bundle.members,
            messages: bundle.messages,
            strokes: bundle.strokes,
            quizzes: bundle.quizzes,
            submissions
          })
        );
      }
      const allBundles = Object.values(state.rooms);
      const publicRooms = allBundles.map((b) => b.room).filter((r) => r.visibility === "public" && r.status === "active").sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 20);
      const myRooms = allBundles.map((b) => b.room).filter((r) => r.ownerId === user.id).sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 20);
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      return res.end(JSON.stringify({ success: true, publicRooms, myRooms }));
    }
    if (method === "POST") {
      const body = req?.body || {};
      const action = String(body.action || "");
      if (action === "create_room") {
        const title = String(body.title || "").trim().slice(0, 120);
        if (!title) {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Room title is required." }));
        }
        const roomId2 = generateRoomId("room");
        let code = generateRoomCode();
        while (state.invites[code]) code = generateRoomCode();
        const visibility = body.visibility === "private" ? "private" : "public";
        const room = {
          id: roomId2,
          title,
          subject: String(body.subject || "Mathematics").trim().slice(0, 60),
          description: String(body.description || "").trim().slice(0, 400),
          visibility,
          ownerId: user.id,
          ownerName: displayName,
          roomCode: code,
          whiteboardLocked: false,
          status: "active",
          createdAtMs: Date.now()
        };
        state.rooms[roomId2] = {
          room,
          members: [{ uid: user.id, displayName, role: "owner", muted: false }],
          messages: [],
          strokes: [],
          quizzes: [],
          submissionsByQuiz: {}
        };
        state.invites[code] = roomId2;
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, room }));
      }
      if (action === "join_room") {
        const roomId2 = String(body.roomId || "");
        const bundle2 = state.rooms[roomId2];
        if (!bundle2) {
          res.statusCode = 404;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Study room not found." }));
        }
        if (bundle2.room.visibility === "private" && !isRoomMemberOrOwner(bundle2, user.id)) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Private room requires an invite code." }));
        }
        if (!bundle2.members.some((m) => m.uid === user.id)) {
          bundle2.members.push({
            uid: user.id,
            displayName,
            role: bundle2.room.ownerId === user.id ? "owner" : "member",
            muted: false
          });
          await saveRoomsState(state);
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, room: bundle2.room }));
      }
      if (action === "join_by_code") {
        const code = String(body.code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
        const roomId2 = state.invites[code];
        if (!roomId2 || !state.rooms[roomId2]) {
          res.statusCode = 404;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Invalid or expired room invite code." }));
        }
        const bundle2 = state.rooms[roomId2];
        if (!bundle2.members.some((m) => m.uid === user.id)) {
          bundle2.members.push({
            uid: user.id,
            displayName,
            role: bundle2.room.ownerId === user.id ? "owner" : "member",
            muted: false
          });
          await saveRoomsState(state);
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, roomId: roomId2, room: bundle2.room }));
      }
      const roomId = String(body.roomId || "");
      const bundle = state.rooms[roomId];
      if (!bundle) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ error: "Study room not found." }));
      }
      if (!isRoomMemberOrOwner(bundle, user.id)) {
        res.statusCode = 403;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ error: "You are not a participant in this room." }));
      }
      const role = getMemberRole(bundle, user.id);
      const isOwner = role === "owner";
      const isMod = isOwner || role === "moderator";
      const myMem = bundle.members.find((m) => m.uid === user.id);
      const isMuted = Boolean(myMem?.muted && !isOwner);
      if (action === "post_message") {
        if (bundle.room.status === "closed" || isMuted) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Posting is disabled (room closed or muted)." }));
        }
        const content = String(body.content || "").trim().slice(0, 2e3);
        if (!content) {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Message content is required." }));
        }
        const msg = {
          id: generateRoomId("msg"),
          roomId,
          authorId: user.id,
          authorName: displayName,
          type: ["chat", "question", "solution"].includes(body.type) ? body.type : "question",
          content,
          latex: body.latex ? String(body.latex).trim().slice(0, 1e3) : void 0,
          createdAtMs: Date.now()
        };
        bundle.messages = [...bundle.messages, msg].slice(-80);
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, message: msg }));
      }
      if (action === "delete_message") {
        const msgId = String(body.msgId || "");
        const target = bundle.messages.find((m) => m.id === msgId);
        if (!target || !isMod && target.authorId !== user.id) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Permission denied." }));
        }
        bundle.messages = bundle.messages.filter((m) => m.id !== msgId);
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true }));
      }
      if (action === "add_stroke") {
        if (bundle.room.status === "closed" || isMuted || bundle.room.whiteboardLocked && !isMod) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Whiteboard is locked or you are muted." }));
        }
        const rawPoints = Array.isArray(body.points) ? body.points : [];
        const points = rawPoints.slice(0, 400).map((n) => Number(n)).filter((n) => Number.isFinite(n));
        if (points.length < 2) {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Invalid stroke points." }));
        }
        const stroke = {
          id: generateRoomId("stk"),
          roomId,
          authorId: user.id,
          authorName: displayName,
          tool: body.tool === "eraser" ? "eraser" : "pen",
          color: String(body.color || "#22C55E").slice(0, 20),
          width: body.tool === "eraser" ? 18 : 3,
          points,
          createdAtMs: Date.now()
        };
        bundle.strokes = [...bundle.strokes, stroke].slice(-180);
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, stroke }));
      }
      if (action === "clear_board") {
        if (!isMod) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Only host or moderators can clear the board." }));
        }
        bundle.strokes = [];
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true }));
      }
      if (action === "toggle_lock_board") {
        if (!isMod) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Moderator permission required." }));
        }
        bundle.room.whiteboardLocked = !bundle.room.whiteboardLocked;
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, whiteboardLocked: bundle.room.whiteboardLocked }));
      }
      if (action === "toggle_mute_member") {
        if (!isMod) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Moderator permission required." }));
        }
        const targetUid = String(body.targetUid || "");
        const mem = bundle.members.find((m) => m.uid === targetUid);
        if (!mem || mem.role === "owner") {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Cannot mute host." }));
        }
        mem.muted = !mem.muted;
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true }));
      }
      if (action === "toggle_moderator") {
        if (!isOwner) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Only host can promote moderators." }));
        }
        const targetUid = String(body.targetUid || "");
        const mem = bundle.members.find((m) => m.uid === targetUid);
        if (!mem || mem.role === "owner") {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Invalid member." }));
        }
        mem.role = mem.role === "moderator" ? "member" : "moderator";
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true }));
      }
      if (action === "kick_member") {
        if (!isMod) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Moderator permission required." }));
        }
        const targetUid = String(body.targetUid || "");
        const mem = bundle.members.find((m) => m.uid === targetUid);
        if (!mem || mem.role === "owner") {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Cannot remove host." }));
        }
        bundle.members = bundle.members.filter((m) => m.uid !== targetUid);
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true }));
      }
      if (action === "close_room") {
        if (!isOwner) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Only host can close this room." }));
        }
        bundle.room.status = "closed";
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true }));
      }
      if (action === "launch_quiz") {
        if (!isMod || bundle.room.status === "closed") {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Moderator permission required." }));
        }
        const questions = Array.isArray(body.questions) ? body.questions.slice(0, 10) : [];
        const quiz = {
          id: generateRoomId("quiz"),
          roomId,
          authorId: user.id,
          authorName: displayName,
          subject: String(body.subject || "Mathematics").slice(0, 60),
          topic: String(body.topic || "Study Quiz").slice(0, 120),
          status: "active",
          questions,
          createdAtMs: Date.now()
        };
        bundle.quizzes = [quiz, ...bundle.quizzes].slice(0, 5);
        bundle.submissionsByQuiz[quiz.id] = [];
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, quiz }));
      }
      if (action === "submit_quiz") {
        const quizId = String(body.quizId || "");
        const quiz = bundle.quizzes.find((q) => q.id === quizId);
        if (!quiz || quiz.status !== "active" || isMuted) {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Quiz round is no longer active." }));
        }
        const existingSubs = bundle.submissionsByQuiz[quizId] || [];
        if (existingSubs.some((s) => s.uid === user.id)) {
          res.statusCode = 409;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "You already submitted this round." }));
        }
        const answers = Array.isArray(body.answers) ? body.answers.map((a) => String(a || "-").slice(0, 2)) : [];
        const score = quiz.questions.reduce(
          (acc, q, idx) => acc + (answers[idx] === q.correctAnswer ? 1 : 0),
          0
        );
        const sub = {
          uid: user.id,
          displayName,
          score,
          totalQuestions: quiz.questions.length,
          timeTakenSec: Math.max(1, Number(body.timeTakenSec) || 1),
          answers
        };
        bundle.submissionsByQuiz[quizId] = [...existingSubs, sub];
        await saveRoomsState(state);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true, submission: sub }));
      }
      if (action === "finish_quiz") {
        if (!isMod) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ error: "Moderator permission required." }));
        }
        const quizId = String(body.quizId || "");
        const quiz = bundle.quizzes.find((q) => q.id === quizId);
        if (quiz) {
          quiz.status = "finished";
          await saveRoomsState(state);
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ success: true }));
      }
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ error: "Unknown study room action." }));
    }
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ error: "Method not allowed." }));
  } catch (err) {
    console.error("[study-rooms API Error]:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ error: err?.message || "Study room server error." }));
  }
}
var auth_default = handleAuthRequest;

// server/handlers/push.ts
import crypto2 from "crypto";
import * as webpush from "web-push";
var ROOM_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
var BASE64URL_RE = /^[A-Za-z0-9\-_+=]{8,256}$/;
var ALLOWED_PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
  "push.samsung.com"
];
var subscriptionsByUid = /* @__PURE__ */ new Map();
var dispatchRateByUid = /* @__PURE__ */ new Map();
var MAX_SUBS_PER_USER = 5;
var MAX_ROOMS_PER_SUB = 20;
var RATE_WINDOW_MS = 6e4;
var MAX_DISPATCHES_PER_MIN = 25;
var cachedVapid = null;
function getVapidConfig() {
  if (cachedVapid) return cachedVapid;
  const envPub = (process.env.VAPID_PUBLIC_KEY || "").trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const rawSubject = (process.env.VAPID_SUBJECT || "").trim();
  const subject = rawSubject && (/^mailto:.+@.+\..+/.test(rawSubject) || rawSubject.startsWith("https://")) ? rawSubject : "mailto:admin@sciverse.app";
  if (envPub && envPriv) {
    cachedVapid = {
      publicKey: envPub,
      privateKey: envPriv,
      subject,
      persistentKeysConfigured: true
    };
  } else {
    const generated = webpush.generateVAPIDKeys();
    cachedVapid = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
      persistentKeysConfigured: false
    };
  }
  webpush.setVapidDetails(cachedVapid.subject, cachedVapid.publicKey, cachedVapid.privateKey);
  return cachedVapid;
}
function isAllowedPushEndpoint(raw) {
  if (typeof raw !== "string" || raw.length < 16 || raw.length > 2048) return false;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) {
    return false;
  }
  return ALLOWED_PUSH_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}
function endpointHash(endpoint) {
  return crypto2.createHash("sha256").update(endpoint).digest("hex").slice(0, 24);
}
function checkRateLimit(uid) {
  const now = Date.now();
  const list = (dispatchRateByUid.get(uid) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (list.length >= MAX_DISPATCHES_PER_MIN) {
    dispatchRateByUid.set(uid, list);
    return false;
  }
  list.push(now);
  dispatchRateByUid.set(uid, list);
  return true;
}
function cleanSafePath(raw, fallback) {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().slice(0, 300);
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed;
}
function removeDeadSubscription(uid, endpoint) {
  const existing = subscriptionsByUid.get(uid);
  if (!existing) return;
  const filtered = existing.filter((s) => s.endpoint !== endpoint);
  if (filtered.length === 0) {
    subscriptionsByUid.delete(uid);
  } else {
    subscriptionsByUid.set(uid, filtered);
  }
}
async function sendToSubscription(sub, payloadJson) {
  try {
    getVapidConfig();
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth
        }
      },
      payloadJson,
      { TTL: 3600 }
    );
    return "sent";
  } catch (err) {
    const code = Number(err?.statusCode || 0);
    if (code === 404 || code === 410) {
      removeDeadSubscription(sub.uid, sub.endpoint);
      return "gone";
    }
    return "failed";
  }
}
function getActionFromReq(req) {
  const p = (req.path || "").replace(/^\/+/, "").toLowerCase();
  if (p === "public-key" || p === "api/push/public-key") return "public-key";
  if (p === "subscribe" || p === "api/push/subscribe") return "subscribe";
  if (p === "unsubscribe" || p === "api/push/unsubscribe") return "unsubscribe";
  if (p === "test" || p === "api/push/test") return "test";
  if (p === "notify" || p === "api/push/notify") return "notify";
  if (p === "status" || p === "api/push/status") return "status";
  const qAction = typeof req.query?.action === "string" ? req.query.action.toLowerCase() : "";
  return qAction || p;
}
async function pushHandler(req, res) {
  const action = getActionFromReq(req);
  if (req.method === "GET" && action === "public-key") {
    const cfg = getVapidConfig();
    return res.status(200).json({
      publicKey: cfg.publicKey,
      persistentKeysConfigured: cfg.persistentKeysConfigured
    });
  }
  const user = await getSessionUserFromReq(req);
  if (!user) {
    return res.status(401).json({ error: "Please sign in with Google to use push notifications." });
  }
  if (req.method === "GET" && action === "status") {
    const cfg = getVapidConfig();
    const mine = subscriptionsByUid.get(user.uid) || [];
    return res.status(200).json({
      subscribedDevices: mine.length,
      persistentKeysConfigured: cfg.persistentKeysConfigured
    });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }
  if (action === "subscribe") {
    const sub = req.body?.subscription;
    const roomId = typeof req.body?.roomId === "string" ? req.body.roomId.trim() : "";
    if (!sub || typeof sub !== "object") {
      return res.status(400).json({ error: "Missing push subscription object." });
    }
    if (!isAllowedPushEndpoint(sub.endpoint)) {
      return res.status(400).json({ error: "Unsupported push endpoint." });
    }
    const p256dh = typeof sub.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
    const auth = typeof sub.keys?.auth === "string" ? sub.keys.auth.trim() : "";
    if (!BASE64URL_RE.test(p256dh) || !BASE64URL_RE.test(auth)) {
      return res.status(400).json({ error: "Invalid push encryption keys." });
    }
    const id = endpointHash(sub.endpoint);
    const list = [...subscriptionsByUid.get(user.uid) || []];
    const existingIdx = list.findIndex((item) => item.id === id);
    if (existingIdx >= 0) {
      const target = list[existingIdx];
      target.keys = { p256dh, auth };
      target.updatedAtMs = Date.now();
      if (roomId && ROOM_ID_RE.test(roomId)) {
        if (target.roomIds.size >= MAX_ROOMS_PER_SUB && !target.roomIds.has(roomId)) {
          const oldest = target.roomIds.values().next().value;
          if (oldest) target.roomIds.delete(oldest);
        }
        target.roomIds.add(roomId);
      }
    } else {
      const roomIds = /* @__PURE__ */ new Set();
      if (roomId && ROOM_ID_RE.test(roomId)) roomIds.add(roomId);
      list.unshift({
        id,
        uid: user.uid,
        endpoint: sub.endpoint,
        keys: { p256dh, auth },
        roomIds,
        updatedAtMs: Date.now()
      });
    }
    subscriptionsByUid.set(user.uid, list.slice(0, MAX_SUBS_PER_USER));
    const cfg = getVapidConfig();
    return res.status(200).json({
      ok: true,
      subscribedDevices: Math.min(list.length, MAX_SUBS_PER_USER),
      persistentKeysConfigured: cfg.persistentKeysConfigured
    });
  }
  if (action === "unsubscribe") {
    const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint.trim() : "";
    if (endpoint && isAllowedPushEndpoint(endpoint)) {
      removeDeadSubscription(user.uid, endpoint);
    } else {
      subscriptionsByUid.delete(user.uid);
    }
    return res.status(200).json({ ok: true });
  }
  if (action === "test") {
    if (!checkRateLimit(user.uid)) {
      return res.status(429).json({ error: "Too many test notifications. Please wait a minute." });
    }
    const mine = subscriptionsByUid.get(user.uid) || [];
    if (mine.length === 0) {
      return res.status(404).json({
        error: "No device is subscribed yet. Tap Enable Background Push first."
      });
    }
    const url = cleanSafePath(req.body?.url, "/?tab=study_rooms");
    const payload = JSON.stringify({
      title: "SciVerse Background Push",
      body: "Background alerts are active \u2014 you will get notified even when the app is closed.",
      url,
      tag: "sciverse-push-test"
    });
    const results = await Promise.all(mine.map((sub) => sendToSubscription(sub, payload)));
    const delivered = results.filter((r) => r === "sent").length;
    return res.status(200).json({ ok: delivered > 0, delivered, total: mine.length });
  }
  if (action === "notify") {
    if (!checkRateLimit(user.uid)) {
      return res.status(429).json({ error: "Rate limit reached." });
    }
    const roomId = typeof req.body?.roomId === "string" ? req.body.roomId.trim() : "";
    if (!roomId || !ROOM_ID_RE.test(roomId)) {
      return res.status(400).json({ error: "Valid roomId is required." });
    }
    const title = typeof req.body?.title === "string" && req.body.title.trim() ? req.body.title.trim().slice(0, 80) : "SciVerse Study Room";
    const body = typeof req.body?.body === "string" && req.body.body.trim() ? req.body.body.trim().slice(0, 160) : "You have a new update.";
    const tag = typeof req.body?.tag === "string" && req.body.tag.trim() ? req.body.tag.trim().slice(0, 64) : `sciverse-${roomId}`;
    const url = cleanSafePath(
      req.body?.url,
      `/?tab=study_rooms&roomId=${encodeURIComponent(roomId)}`
    );
    const rawRecipients = Array.isArray(req.body?.recipientUids) ? req.body.recipientUids : null;
    const recipientAllowSet = rawRecipients ? new Set(
      rawRecipients.filter((x) => typeof x === "string" && ROOM_ID_RE.test(x)).slice(0, 25)
    ) : null;
    const targets = [];
    for (const [uid, subs] of subscriptionsByUid.entries()) {
      if (uid === user.uid) continue;
      if (recipientAllowSet) {
        if (!recipientAllowSet.has(uid)) continue;
        subs.forEach((s) => targets.push(s));
      } else {
        subs.filter((s) => s.roomIds.has(roomId)).forEach((s) => targets.push(s));
      }
      if (targets.length >= 40) break;
    }
    if (targets.length === 0) {
      return res.status(200).json({ ok: true, delivered: 0 });
    }
    const payload = JSON.stringify({ title, body, url, tag });
    const results = await Promise.all(targets.map((sub) => sendToSubscription(sub, payload)));
    const delivered = results.filter((r) => r === "sent").length;
    return res.status(200).json({ ok: true, delivered, attempted: targets.length });
  }
  return res.status(404).json({ error: "Unknown push action." });
}

// server/handlers/exam-questions.ts
import { GoogleGenAI as GoogleGenAI12, ThinkingLevel as ThinkingLevel12 } from "@google/genai";

// src/utils/latexSanitizer.ts
function repairCorruptedLatex9(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  s = s.replace(/\u0008(?=[a-zA-Z])/g, "\\b");
  s = s.replace(/\u0008/g, "");
  s = s.replace(/\u000c(?=[a-zA-Z])/g, "\\f");
  s = s.replace(/\u000c/g, "");
  s = s.replace(
    /\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g,
    "\\t"
  );
  s = s.replace(
    /\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g,
    "\\r"
  );
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, "\\n");
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, "$1\\boxed{");
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, "\\text{$1}");
  s = s.replace(/\\(?:tex|te|t)\s*$/i, "").trim();
  return s;
}
function deepRepairLatexInObject9(value) {
  if (typeof value === "string") {
    return repairCorruptedLatex9(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepRepairLatexInObject9(item));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepRepairLatexInObject9(v);
    }
    return out;
  }
  return value;
}
function preEscapeJsonLatex9(rawJson) {
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar, offset, src) => {
    if (nextChar === "\\" || nextChar === '"' || nextChar === "/") {
      return full;
    }
    if (nextChar === "u") {
      const ahead = src.slice(offset + 2, offset + 6);
      if (/^[0-9a-fA-F]{4}$/.test(ahead)) {
        return full;
      }
      return "\\\\u";
    }
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === "b") {
      if (/^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail)) {
        return "\\\\b";
      }
      return full;
    }
    if (nextChar === "f") {
      if (/^(?:rac|orall|lat|rown)\b/.test(tail)) {
        return "\\\\f";
      }
      return full;
    }
    if (nextChar === "t") {
      if (/^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail)) {
        return "\\\\t";
      }
      return full;
    }
    if (nextChar === "r") {
      if (/^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail)) {
        return "\\\\r";
      }
      return full;
    }
    if (nextChar === "n") {
      if (/^(?:eq|abla|u|eg|ot)\b/.test(tail)) {
        return "\\\\n";
      }
      return full;
    }
    return "\\\\" + nextChar;
  });
}
function repairAndParseJson9(rawText) {
  let txt = (rawText || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (match) {
    txt = match[0];
  }
  const preEscaped = preEscapeJsonLatex9(txt).replace(/,\s*([}\]])/g, "$1");
  try {
    return deepRepairLatexInObject9(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject9(JSON.parse(txt));
    } catch {
      const repaired = txt.replace(/,\s*([}\]])/g, "$1").replace(/\\(?!["\\/bfnrtu])/g, "\\\\");
      return deepRepairLatexInObject9(JSON.parse(repaired));
    }
  }
}

// server/handlers/exam-questions.ts
function sendJson9(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}
function validKey(value) {
  const key = typeof value === "string" ? value.trim() : "";
  return key && key !== "MY_GEMINI_API_KEY" && key !== "YOUR_GEMINI_API_KEY" && key.length >= 16 ? key : "";
}
function resolveApiKey10(req, body) {
  const headerKey = req.headers?.["x-gemini-key"] || "";
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.API_KEY
  ];
  return candidates.map(validKey).find(Boolean) || validKey(headerKey) || validKey(body?.apiKey) || "";
}
async function handler12(req, res) {
  if (req.method !== "POST") return sendJson9(res, 405, { error: "Method Not Allowed" });
  const body = typeof req.body === "object" && req.body ? req.body : {};
  const apiKey = resolveApiKey10(req, body);
  if (!apiKey) {
    return sendJson9(res, 503, {
      error: "Server AI configuration missing (GEMINI_API_KEY). Add it to Vercel Environment Variables and redeploy."
    });
  }
  const subject = String(body.subject || "General STEM").trim().slice(0, 120);
  const topic = String(body.topic || "General").trim().slice(0, 180);
  const level = String(body.level || "Secondary").trim().slice(0, 100);
  const difficulty = String(body.difficulty || "Medium").trim();
  const count = Math.max(1, Math.min(20, Number(body.count) || 5));
  const instructions = String(body.instructions || "").trim().slice(0, 2e3);
  const prompt = `Generate ${count} accurate ${difficulty.toLowerCase()} multiple-choice examination questions.
Subject: ${subject}
Topic/chapter: ${topic}
Academic level/class: ${level}
${instructions ? `Additional instructions: ${instructions}` : ""}

Return ONLY valid JSON using this exact shape:
{"questions":[{"prompt":"Question text","options":["A","B","C","D"],"correctIndex":0,"marks":1,"explanation":"Brief explanation"}]}
Rules:
- Exactly 4 distinct options per question.
- correctIndex must be 0, 1, 2, or 3.
- prompts and options must be clear and factually accurate.
- marks must be a positive number.
- Do not include markdown or a code fence.`;
  try {
    const ai = new GoogleGenAI12({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
    const models = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
    let response = null;
    let lastError = null;
    for (const model of models) {
      try {
        const config = { responseMimeType: "application/json" };
        config.thinkingConfig = model === "gemini-4-hydrogen" ? { thinkingLevel: ThinkingLevel12.LOW } : { thinkingLevel: ThinkingLevel12.MINIMAL };
        response = await ai.models.generateContent({ model, contents: [{ text: prompt }], config });
        break;
      } catch (error) {
        lastError = error;
        const code = Number(error?.error?.code);
        if (code && code !== 503 && code !== 429) break;
      }
    }
    if (!response) throw lastError || new Error("AI question generation is temporarily unavailable.");
    const parsed = repairAndParseJson9(response.text);
    const questions = Array.isArray(parsed?.questions) ? parsed.questions : [];
    const normalized = questions.slice(0, count).map((question) => {
      const options = Array.isArray(question?.options) ? question.options.map((option) => String(option).trim()).slice(0, 4) : [];
      const correctIndex = Number(question?.correctIndex);
      return {
        prompt: String(question?.prompt || "").trim().slice(0, 5e3),
        options,
        correctIndex: Number.isInteger(correctIndex) && correctIndex >= 0 && correctIndex <= 3 ? correctIndex : 0,
        marks: Math.max(1, Number(question?.marks) || 1),
        explanation: String(question?.explanation || "").trim().slice(0, 3e3)
      };
    }).filter((question) => question.prompt && question.options.length === 4 && question.options.every(Boolean));
    if (!normalized.length) throw new Error("AI returned no valid questions.");
    return sendJson9(res, 200, { questions: normalized });
  } catch (error) {
    const providerCode = Number(error?.error?.code);
    const statusText = String(error?.status || error?.error?.status || "").toUpperCase();
    if (providerCode === 503 || providerCode === 429 || statusText === "UNAVAILABLE" || statusText === "RESOURCE_EXHAUSTED") {
      return sendJson9(res, 503, {
        error: "The AI model is temporarily busy or unavailable. Please try again shortly.",
        retryable: true
      });
    }
    return sendJson9(res, 502, { error: error?.message || "AI question generation failed." });
  }
}

// server/apiRouter.ts
function getRoutePath(req) {
  const qp = req?.query?.__path;
  if (typeof qp === "string" && qp.trim()) {
    return qp.replace(/^\/+|\/+$/g, "");
  }
  if (Array.isArray(qp) && qp.length > 0) {
    return qp.join("/").replace(/^\/+|\/+$/g, "");
  }
  try {
    const rawUrl = String(req?.url || "/");
    const urlObj = new URL(rawUrl, "http://localhost");
    return urlObj.pathname.replace(/^\/api\/?/, "").replace(/^\/+|\/+$/g, "");
  } catch {
    return "";
  }
}
function setQueryPatch(req, patch) {
  const next = { ...req.query || {} };
  delete next.__path;
  for (const [k, v] of Object.entries(patch)) {
    next[k] = v;
  }
  try {
    req.query = next;
  } catch {
    Object.defineProperty(req, "query", {
      value: next,
      writable: true,
      configurable: true,
      enumerable: true
    });
  }
}
function ensureBodyObject(req) {
  if (!req?.body) return {};
  if (typeof req.body === "string") {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof req.body === "object" ? req.body : {};
}
function sendJson10(res, statusCode, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.end(JSON.stringify(payload));
}
async function handler13(req, res) {
  const origin = typeof req?.headers?.origin === "string" ? req.headers.origin : "";
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization, x-gemini-key"
  );
  if (req.method === "OPTIONS") {
    res.statusCode = 200;
    return res.end();
  }
  const route = getRoutePath(req);
  if (req?.query && "__path" in req.query) {
    setQueryPatch(req, {});
  }
  try {
    switch (route) {
      case "ai/status": {
        const g = globalThis.process?.env || {};
        const hasApiKey = Boolean(
          [
            g.GEMINI_API_KEY,
            g.GOOGLE_GENAI_API_KEY,
            g.GOOGLE_API_KEY,
            g.GEMINI_KEY,
            g.GENAI_API_KEY,
            g.VITE_GEMINI_API_KEY,
            g.VITE_GOOGLE_API_KEY,
            g.API_KEY
          ].map((v) => typeof v === "string" ? v.trim() : "").find(
            (v) => v && v !== "MY_GEMINI_API_KEY" && v !== "YOUR_GEMINI_API_KEY" && v.length >= 16
          )
        );
        return sendJson10(res, 200, {
          ok: true,
          hasApiKey,
          models: ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"]
        });
      }
      case "public-config": {
        const g = globalThis.process?.env || {};
        const googleMapsApiKey = String(
          g.VITE_GOOGLE_MAPS_API_KEY || g.GOOGLE_MAPS_API_KEY || ""
        ).trim();
        res.setHeader("Cache-Control", "no-store");
        return sendJson10(res, 200, { googleMapsApiKey });
      }
      case "solve":
      case "ai/solve":
        return await handler(req, res);
      case "chat":
      case "ai/chat":
        return await handler2(req, res);
      case "exam-questions":
      case "ai/exam-questions":
        return await handler12(req, res);
      case "learn":
      case "ai/learn":
        return await handler3(req, res);
      case "learn/follow-up":
        setQueryPatch(req, { action: "follow_up" });
        req.body = { ...ensureBodyObject(req), action: "follow_up" };
        return await handler3(req, res);
      case "learn/formula-questions":
        setQueryPatch(req, { action: "formula_questions" });
        req.body = { ...ensureBodyObject(req), action: "formula_questions" };
        return await handler3(req, res);
      case "transcribe":
      case "ai/transcribe":
        return await handler4(req, res);
      case "handwriting":
      case "ai/handwriting":
        return await handler5(req, res);
      case "whiteboard":
      case "ai/whiteboard":
        return await handler6(req, res);
      case "socratic":
      case "ai/socratic":
        return await handler7(req, res);
      case "research":
      case "ai/research":
        return await handler8(req, res);
      case "document-tutor":
      case "ai/document-tutor":
        return await handler9(req, res);
      case "voice-math":
      case "ai/voice-math":
        return await handler10(req, res);
      case "animals":
      case "animals/search":
      case "anatomy":
        return await handler11(req, res);
      case "auth":
        return await auth_default(req, res);
      case "user-data":
        setQueryPatch(req, { __authRoute: "user-data" });
        return await auth_default(req, res);
      case "study-rooms":
        setQueryPatch(req, { __authRoute: "study-rooms" });
        return await auth_default(req, res);
      case "push":
        return await pushHandler(req, res);
      default: {
        if (route.startsWith("auth/")) {
          setQueryPatch(req, { __authPath: route.slice("auth/".length) });
          return await auth_default(req, res);
        }
        if (route.startsWith("push/")) {
          setQueryPatch(req, { action: route.slice("push/".length) });
          return await pushHandler(req, res);
        }
        return sendJson10(res, 404, { error: "API endpoint not found." });
      }
    }
  } catch (err) {
    console.error("[SciVerse API Router Error]:", err);
    if (!res.headersSent) {
      return sendJson10(res, 500, {
        error: err?.message || "Unexpected server error. Please try again."
      });
    }
  }
}
export {
  handler13 as default
};
