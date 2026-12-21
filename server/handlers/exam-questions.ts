import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { repairAndParseJson } from '../../src/utils/latexSanitizer';

function sendJson(res: any, statusCode: number, payload: any) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function validKey(value: unknown) {
  const key = typeof value === 'string' ? value.trim() : '';
  return key && key !== 'MY_GEMINI_API_KEY' && key !== 'YOUR_GEMINI_API_KEY' && key.length >= 16 ? key : '';
}

function resolveApiKey(req: any, body: any) {
  const headerKey = (req.headers?.['x-gemini-key'] as string) || '';
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.API_KEY,
  ];
  return candidates.map(validKey).find(Boolean) || validKey(headerKey) || validKey(body?.apiKey) || '';
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const apiKey = resolveApiKey(req, body);
  if (!apiKey) {
    return sendJson(res, 503, {
      error: 'Server AI configuration missing (GEMINI_API_KEY). Add it to Vercel Environment Variables and redeploy.',
    });
  }

  const subject = String(body.subject || 'General STEM').trim().slice(0, 120);
  const topic = String(body.topic || 'General').trim().slice(0, 180);
  const level = String(body.level || 'Secondary').trim().slice(0, 100);
  const difficulty = String(body.difficulty || 'Medium').trim();
  const count = Math.max(1, Math.min(20, Number(body.count) || 5));
  const instructions = String(body.instructions || '').trim().slice(0, 2000);
  const prompt = `Generate ${count} accurate ${difficulty.toLowerCase()} multiple-choice examination questions.
Subject: ${subject}
Topic/chapter: ${topic}
Academic level/class: ${level}
${instructions ? `Additional instructions: ${instructions}` : ''}

Return ONLY valid JSON using this exact shape:
{"questions":[{"prompt":"Question text","options":["A","B","C","D"],"correctIndex":0,"marks":1,"explanation":"Brief explanation"}]}
Rules:
- Exactly 4 distinct options per question.
- correctIndex must be 0, 1, 2, or 3.
- prompts and options must be clear and factually accurate.
- marks must be a positive number.
- Do not include markdown or a code fence.`;

  try {
    const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
    const models = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
    let response: any = null;
    let lastError: any = null;
    for (const model of models) {
      try {
        const config: any = { responseMimeType: 'application/json' };
        config.thinkingConfig =
          model === 'gemini-4-hydrogen'
            ? { thinkingLevel: ThinkingLevel.LOW }
            : { thinkingLevel: ThinkingLevel.MINIMAL };
        response = await ai.models.generateContent({ model, contents: [{ text: prompt }], config });
        break;
      } catch (error: any) {
        lastError = error;
        const code = Number(error?.error?.code);
        if (code && code !== 503 && code !== 429) break;
      }
    }
    if (!response) throw lastError || new Error('AI question generation is temporarily unavailable.');
    const parsed = repairAndParseJson(response.text);
    const questions = Array.isArray(parsed?.questions) ? parsed.questions : [];
    const normalized = questions
      .slice(0, count)
      .map((question: any) => {
        const options = Array.isArray(question?.options)
          ? question.options.map((option: unknown) => String(option).trim()).slice(0, 4)
          : [];
        const correctIndex = Number(question?.correctIndex);
        return {
          prompt: String(question?.prompt || '').trim().slice(0, 5000),
          options,
          correctIndex: Number.isInteger(correctIndex) && correctIndex >= 0 && correctIndex <= 3 ? correctIndex : 0,
          marks: Math.max(1, Number(question?.marks) || 1),
          explanation: String(question?.explanation || '').trim().slice(0, 3000),
        };
      })
      .filter((question: any) => question.prompt && question.options.length === 4 && question.options.every(Boolean));
    if (!normalized.length) throw new Error('AI returned no valid questions.');
    return sendJson(res, 200, { questions: normalized });
  } catch (error: any) {
    const providerCode = Number(error?.error?.code);
    const statusText = String(error?.status || error?.error?.status || '').toUpperCase();
    if (providerCode === 503 || providerCode === 429 || statusText === 'UNAVAILABLE' || statusText === 'RESOURCE_EXHAUSTED') {
      return sendJson(res, 503, {
        error: 'The AI model is temporarily busy or unavailable. Please try again shortly.',
        retryable: true,
      });
    }
    return sendJson(res, 502, { error: error?.message || 'AI question generation failed.' });
  }
}
