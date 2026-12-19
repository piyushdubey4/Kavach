import type { NextFunction, Request, RequestHandler, Response } from 'express';

export interface StructuredLogEntry {
  severity: 'INFO' | 'WARNING' | 'ERROR';
  message: string;
  service: 'kavach';
  event?: string;
  httpRequest?: {
    requestMethod: string;
    requestUrl: string;
    status: number;
    latency: string;
  };
  'logging.googleapis.com/trace'?: string;
}

export function formatCloudTraceHeader(
  traceHeader: string | undefined,
  projectId: string | undefined
): string | undefined {
  if (!traceHeader || !projectId) return undefined;
  const traceId = traceHeader.split('/')[0]?.trim();
  if (!traceId || !/^[a-fA-F0-9]{16,32}$/.test(traceId)) return undefined;
  return `projects/${projectId}/traces/${traceId}`;
}

export function emitStructuredLog(entry: StructuredLogEntry): void {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_TEST_LOGS !== 'true') {
    return;
  }
  const line = JSON.stringify({
    ...entry,
    timestamp: new Date().toISOString(),
  });
  if (entry.severity === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }
}

/**
 * Sets iframe-compatible HTTP security headers (preserves AI Studio iframe embedding
 * and same-origin microphone access for call clip recording while hardening MIME/XSS/HSTS).
 */
export function securityHeadersMiddleware(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), geolocation=(), microphone=(self), payment=(), usb=()'
    );
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

/**
 * Emits zero-PII Google Cloud Logging structured JSON records for `/api/*` requests.
 * Never logs request/response bodies, query values, raw IPs, or secrets.
 */
export function structuredRequestLogger(): RequestHandler {
  const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;

  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      next();
      return;
    }

    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const elapsedSeconds = Number(process.hrtime.bigint() - startNs) / 1e9;
      const status = res.statusCode;
      const severity: StructuredLogEntry['severity'] =
        status >= 500 ? 'ERROR' : status >= 400 ? 'WARNING' : 'INFO';

      const trace = formatCloudTraceHeader(
        req.header('x-cloud-trace-context'),
        projectId
      );

      const entry: StructuredLogEntry = {
        severity,
        service: 'kavach',
        event: 'api_request',
        message: `${req.method} ${req.path} -> ${status} (${(elapsedSeconds * 1000).toFixed(1)}ms)`,
        httpRequest: {
          requestMethod: req.method,
          requestUrl: req.path,
          status,
          latency: `${elapsedSeconds.toFixed(4)}s`,
        },
      };

      if (trace) {
        entry['logging.googleapis.com/trace'] = trace;
      }

      emitStructuredLog(entry);
    });

    next();
  };
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxTrackedClients?: number;
}

interface ClientBucket {
  timestamps: number[];
}

/**
 * In-memory per-IP sliding-window rate limiter protecting Gemini endpoints
 * from bot loops and $5/month budget exhaustion.
 */
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const { windowMs, maxRequests, maxTrackedClients = 5000 } = options;
  const buckets = new Map<string, ClientBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';

    let bucket = buckets.get(clientKey);
    if (!bucket) {
      if (buckets.size >= maxTrackedClients) {
        for (const [key, existing] of buckets) {
          const active = existing.timestamps.filter((t) => t > cutoff);
          if (active.length === 0) {
            buckets.delete(key);
          } else {
            existing.timestamps = active;
          }
        }
        if (buckets.size >= maxTrackedClients) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
      }
      bucket = { timestamps: [] };
      buckets.set(clientKey, bucket);
    }

    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    const remaining = Math.max(0, maxRequests - bucket.timestamps.length);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));

    if (bucket.timestamps.length >= maxRequests) {
      const oldestInWindow = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSec));

      emitStructuredLog({
        severity: 'WARNING',
        service: 'kavach',
        event: 'rate_limit_exceeded',
        message: `Rate limit exceeded on ${req.path}`,
      });

      res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSec} seconds before checking again.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remaining - 1)));
    next();
  };
}
