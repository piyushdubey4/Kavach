import express, { type Express } from 'express';
import {
  analyzeScamInput,
  GeminiServiceError,
  synthesizeVerdictSpeech,
} from './geminiService.ts';
import {
  createRateLimiter,
  securityHeadersMiddleware,
  structuredRequestLogger,
} from './securityMiddleware.ts';
import { SCAM_SAMPLES } from '../src/shared/samples.ts';
import type { AnalyzeRequestPayload, SpeakRequestPayload } from '../src/shared/types.ts';

export interface ApiAppOptions {
  maxGeminiRequestsPerMin?: number;
  rateLimitWindowMs?: number;
}

export function createApiApp(options?: ApiAppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(securityHeadersMiddleware());
  app.use(structuredRequestLogger());
  app.use(express.json({ limit: '12mb' }));

  const maxPerMin =
    options?.maxGeminiRequestsPerMin ??
    Math.max(5, Number(process.env.RATE_LIMIT_PER_MIN || 30));
  const geminiRateLimiter = createRateLimiter({
    windowMs: options?.rateLimitWindowMs ?? 60_000,
    maxRequests: maxPerMin,
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'kavach',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/samples', (_req, res) => {
    res.json({ samples: SCAM_SAMPLES });
  });

  app.post('/api/analyze', geminiRateLimiter, async (req, res) => {
    try {
      const payload = req.body as AnalyzeRequestPayload;
      const result = await analyzeScamInput(payload);
      res.json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unexpected server error';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/speak', geminiRateLimiter, async (req, res) => {
    try {
      const body = req.body as SpeakRequestPayload;
      const speech = await synthesizeVerdictSpeech(body?.text, body?.language);
      res.json(speech);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'Failed to generate audio';
      res.status(500).json({ error: message });
    }
  });

  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({ error: 'Uploaded file is too large (maximum 8 MB).' });
        return;
      }
      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      res.status(err?.status || 500).json({ error: err?.message || 'Unexpected server error.' });
    }
  );

  return app;
}
