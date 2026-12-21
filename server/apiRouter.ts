import solveHandler from './handlers/solve';
import chatHandler from './handlers/chat';
import learnHandler from './handlers/learn';
import transcribeHandler from './handlers/transcribe';
import handwritingHandler from './handlers/handwriting';
import whiteboardHandler from './handlers/whiteboard';
import socraticHandler from './handlers/socratic';
import researchHandler from './handlers/research';
import documentTutorHandler from './handlers/document-tutor';
import voiceMathHandler from './handlers/voice-math';
import animalsHandler from './handlers/animals';
import authHandler from './handlers/auth';
import pushHandler from './handlers/push';
import examQuestionsHandler from './handlers/exam-questions';

function getRoutePath(req: any): string {
  const qp = req?.query?.__path;
  if (typeof qp === 'string' && qp.trim()) {
    return qp.replace(/^\/+|\/+$/g, '');
  }
  if (Array.isArray(qp) && qp.length > 0) {
    return qp.join('/').replace(/^\/+|\/+$/g, '');
  }
  try {
    const rawUrl = String(req?.url || '/');
    const urlObj = new URL(rawUrl, 'http://localhost');
    return urlObj.pathname.replace(/^\/api\/?/, '').replace(/^\/+|\/+$/g, '');
  } catch {
    return '';
  }
}

function setQueryPatch(req: any, patch: Record<string, string>) {
  const next = { ...(req.query || {}) };
  delete next.__path;
  for (const [k, v] of Object.entries(patch)) {
    next[k] = v;
  }
  try {
    req.query = next;
  } catch {
    Object.defineProperty(req, 'query', {
      value: next,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  }
}

function ensureBodyObject(req: any): Record<string, any> {
  if (!req?.body) return {};
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof req.body === 'object' ? req.body : {};
}

function sendJson(res: any, statusCode: number, payload: unknown) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(payload));
}

export default async function handler(req: any, res: any) {
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin : '';
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-gemini-key'
  );

  if (req.method === 'OPTIONS') {
    res.statusCode = 200;
    return res.end();
  }

  const route = getRoutePath(req);
  if (req?.query && '__path' in req.query) {
    setQueryPatch(req, {});
  }

  try {
    switch (route) {
      case 'ai/status': {
        const g = (globalThis as any).process?.env || {};
        const hasApiKey = Boolean(
          [
            g.GEMINI_API_KEY,
            g.GOOGLE_GENAI_API_KEY,
            g.GOOGLE_API_KEY,
            g.GEMINI_KEY,
            g.GENAI_API_KEY,
            g.VITE_GEMINI_API_KEY,
            g.VITE_GOOGLE_API_KEY,
            g.API_KEY,
          ]
            .map((v: any) => (typeof v === 'string' ? v.trim() : ''))
            .find(
              (v: string) =>
                v && v !== 'MY_GEMINI_API_KEY' && v !== 'YOUR_GEMINI_API_KEY' && v.length >= 16
            )
        );
        return sendJson(res, 200, {
          ok: true,
          hasApiKey,
          models: ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'],
        });
      }

      case 'public-config': {
        const g = (globalThis as any).process?.env || {};
        const googleMapsApiKey = String(
          g.VITE_GOOGLE_MAPS_API_KEY || g.GOOGLE_MAPS_API_KEY || ''
        ).trim();
        res.setHeader('Cache-Control', 'no-store');
        return sendJson(res, 200, { googleMapsApiKey });
      }

      case 'solve':
      case 'ai/solve':
        return await solveHandler(req, res);

      case 'chat':
      case 'ai/chat':
        return await chatHandler(req, res);

      case 'exam-questions':
      case 'ai/exam-questions':
        return await examQuestionsHandler(req, res);

      case 'learn':
      case 'ai/learn':
        return await learnHandler(req, res);

      case 'learn/follow-up':
        setQueryPatch(req, { action: 'follow_up' });
        req.body = { ...ensureBodyObject(req), action: 'follow_up' };
        return await learnHandler(req, res);

      case 'learn/formula-questions':
        setQueryPatch(req, { action: 'formula_questions' });
        req.body = { ...ensureBodyObject(req), action: 'formula_questions' };
        return await learnHandler(req, res);

      case 'transcribe':
      case 'ai/transcribe':
        return await transcribeHandler(req, res);

      case 'handwriting':
      case 'ai/handwriting':
        return await handwritingHandler(req, res);

      case 'whiteboard':
      case 'ai/whiteboard':
        return await whiteboardHandler(req, res);

      case 'socratic':
      case 'ai/socratic':
        return await socraticHandler(req, res);

      case 'research':
      case 'ai/research':
        return await researchHandler(req, res);

      case 'document-tutor':
      case 'ai/document-tutor':
        return await documentTutorHandler(req, res);

      case 'voice-math':
      case 'ai/voice-math':
        return await voiceMathHandler(req, res);

      case 'animals':
      case 'animals/search':
      case 'anatomy':
        return await animalsHandler(req, res);

      case 'auth':
        return await authHandler(req, res);

      case 'user-data':
        setQueryPatch(req, { __authRoute: 'user-data' });
        return await authHandler(req, res);

      case 'study-rooms':
        setQueryPatch(req, { __authRoute: 'study-rooms' });
        return await authHandler(req, res);

      case 'push':
        return await pushHandler(req, res);

      default: {
        if (route.startsWith('auth/')) {
          setQueryPatch(req, { __authPath: route.slice('auth/'.length) });
          return await authHandler(req, res);
        }
        if (route.startsWith('push/')) {
          setQueryPatch(req, { action: route.slice('push/'.length) });
          return await pushHandler(req, res);
        }
        return sendJson(res, 404, { error: 'API endpoint not found.' });
      }
    }
  } catch (err: any) {
    console.error('[SciVerse API Router Error]:', err);
    if (!res.headersSent) {
      return sendJson(res, 500, {
        error: err?.message || 'Unexpected server error. Please try again.',
      });
    }
  }
}
