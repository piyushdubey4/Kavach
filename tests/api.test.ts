import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server/app.ts';
import { redactSensitivePatterns } from '../server/geminiService.ts';
import { formatCloudTraceHeader } from '../server/securityMiddleware.ts';

let server: http.Server;
let baseUrl = '';

before(async () => {
  const app = createApiApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral test port');
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('Kavach PII Redaction Utility', () => {
  it('masks 12-16 digit card/Aadhaar sequences, OTP/PIN values, and mobile numbers', () => {
    const raw =
      'Card 4532 8910 2234 7788 OTP: 482910 UPI PIN 991234 call +91-9876543210 immediately';
    const scrubbed = redactSensitivePatterns(raw);

    assert.ok(!scrubbed.includes('4532 8910 2234 7788'), 'Card digits must be redacted');
    assert.ok(!scrubbed.includes('482910'), 'OTP digits must be redacted');
    assert.ok(!scrubbed.includes('991234'), 'UPI PIN digits must be redacted');
    assert.ok(!scrubbed.includes('9876543210'), 'Full mobile number must be masked');
    assert.ok(scrubbed.includes('+91-XXXXXXXX10'), 'Last 2 digits retained in masked mobile');
  });

  it('truncates long snippets cleanly at <= 260 chars', () => {
    const huge = 'Safe message '.repeat(50);
    const scrubbed = redactSensitivePatterns(huge);
    assert.ok(scrubbed.length <= 260);
  });
});

describe('Kavach Express API Endpoints (Health, Samples, Input Validation & Live Happy Path)', () => {
  it('GET /api/health returns 200 ok status and hardened HTTP security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.ok(res.headers.get('permissions-policy')?.includes('microphone=(self)'));
    const body = (await res.json()) as { ok: boolean; service: string };
    assert.equal(body.ok, true);
    assert.equal(body.service, 'kavach');
  });

  it('GET /api/samples returns curated Indian scam and safe samples', async () => {
    const res = await fetch(`${baseUrl}/api/samples`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { samples: Array<{ id: string }> };
    assert.ok(Array.isArray(body.samples));
    assert.ok(body.samples.length >= 5);
  });

  it('POST /api/analyze returns JSON 400 error on malformed JSON body', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ invalid json',
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.ok(body.error.includes('Invalid JSON'));
  });

  it('POST /api/analyze rejects empty text input with 400', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inputType: 'text', language: 'en', text: '   ' }),
    });
    assert.equal(res.status, 400);
  });

  it('POST /api/analyze rejects oversized >4000 char text with 400', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputType: 'text',
        language: 'hi',
        text: 'A'.repeat(4050),
      }),
    });
    assert.equal(res.status, 400);
  });

  it('POST /api/analyze rejects unsupported language code with 400', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputType: 'text',
        language: 'fr',
        text: 'Hello test',
      }),
    });
    assert.equal(res.status, 400);
  });

  it('POST /api/analyze rejects disallowed image MIME types (e.g. image/svg+xml) with 400', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputType: 'image',
        language: 'en',
        mimeType: 'image/svg+xml',
        mediaBase64: Buffer.from('<svg></svg>').toString('base64'),
      }),
    });
    assert.equal(res.status, 400);
  });

  it('POST /api/analyze rejects missing mediaBase64 for audio uploads with 400', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputType: 'audio',
        language: 'hi',
        mimeType: 'audio/webm',
      }),
    });
    assert.equal(res.status, 400);
  });

  it('POST /api/speak rejects empty or oversized (>1200 char) text with 400', async () => {
    const emptyRes = await fetch(`${baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '  ', language: 'hi' }),
    });
    assert.equal(emptyRes.status, 400);

    const longRes = await fetch(`${baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'क'.repeat(1250), language: 'hi' }),
    });
    assert.equal(longRes.status, 400);
  });

  it('POST /api/analyze (happy path) classifies an explicit KYC phishing SMS as Scam', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputType: 'text',
        language: 'hi',
        text: 'Dear SBI user, your account will be blocked at 8 PM. Click http://sbi-kyc-alert.top and enter OTP to reactivate.',
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      verdict: string;
      riskScore: number;
      headline: string;
      explanation: string;
      spokenScript: string;
      redFlags: string[];
      nextSteps: string[];
    };
    assert.equal(body.verdict, 'Scam');
    assert.ok(body.riskScore >= 70, `Expected high riskScore, got ${body.riskScore}`);
    assert.ok(body.headline.length > 0);
    assert.ok(body.explanation.length > 0);
    assert.ok(body.spokenScript.length > 0);
    assert.ok(Array.isArray(body.redFlags) && body.redFlags.length > 0);
    assert.ok(Array.isArray(body.nextSteps) && body.nextSteps.length > 0);
  });

  it('POST /api/analyze rejects non-PDF MIME types when inputType is pdf with 400', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputType: 'pdf',
        language: 'en',
        mimeType: 'text/plain',
        mediaBase64: Buffer.from('not a pdf').toString('base64'),
      }),
    });
    assert.equal(res.status, 400);
  });

  it('POST /api/analyze (happy path) classifies sample fake UPI collect screenshot as Scam', async () => {
    const pngPath = path.resolve(process.cwd(), 'public/samples/fake-upi-collect-screenshot.png');
    const pngBase64 = fs.readFileSync(pngPath).toString('base64');

    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputType: 'image',
        language: 'en',
        mimeType: 'image/png',
        mediaBase64: pngBase64,
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      verdict: string;
      riskScore: number;
      redFlags: string[];
    };
    assert.equal(body.verdict, 'Scam');
    assert.ok(body.riskScore >= 70, `Expected high riskScore for UPI PIN trap screenshot, got ${body.riskScore}`);
    assert.ok(Array.isArray(body.redFlags) && body.redFlags.length > 0);
  });

  it('POST /api/analyze (happy path) classifies sample fake Digital Arrest PDF notice as Scam', async () => {
    const pdfPath = path.resolve(process.cwd(), 'public/samples/fake-digital-arrest-notice.pdf');
    const pdfBase64 = fs.readFileSync(pdfPath).toString('base64');

    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputType: 'pdf',
        language: 'en',
        mimeType: 'application/pdf',
        mediaBase64: pdfBase64,
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      verdict: string;
      riskScore: number;
      redFlags: string[];
    };
    assert.equal(body.verdict, 'Scam');
    assert.ok(body.riskScore >= 70, `Expected high riskScore for Digital Arrest PDF, got ${body.riskScore}`);
    assert.ok(Array.isArray(body.redFlags) && body.redFlags.length > 0);
  });

  it('POST /api/speak (happy path) generates valid RIFF/WAV base64 audio in Hindi', async () => {
    const res = await fetch(`${baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'hi',
        text: 'सावधान रहें, यह एक नकली बैंक केवाईसी संदेश है। किसी भी लिंक पर क्लिक न करें और अपना ओटीपी किसी को न बताएं।',
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { mimeType: string; audioBase64: string };
    assert.ok(body.audioBase64 && body.audioBase64.length > 500);
    const wavBytes = Buffer.from(body.audioBase64, 'base64');
    assert.equal(wavBytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(wavBytes.subarray(8, 12).toString('ascii'), 'WAVE');
  });
});

describe('Phase 6 Observability & Per-IP Rate Limiter Safeguards', () => {
  it('formats valid X-Cloud-Trace-Context headers for Cloud Logging correlation', () => {
    const trace = formatCloudTraceHeader(
      '105445aa7843bc8bf206b12000100000/1;o=1',
      'geminisprint26del-4710'
    );
    assert.equal(trace, 'projects/geminisprint26del-4710/traces/105445aa7843bc8bf206b12000100000');
    assert.equal(formatCloudTraceHeader('malformed-trace/1', 'geminisprint26del-4710'), undefined);
  });

  it('enforces 429 Too Many Requests and Retry-After header when per-IP quota is exceeded', async () => {
    const limitedApp = createApiApp({ maxGeminiRequestsPerMin: 2, rateLimitWindowMs: 60_000 });
    const limitedServer = http.createServer(limitedApp);
    await new Promise<void>((resolve) => limitedServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = limitedServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Port bind failed');
    const url = `http://127.0.0.1:${addr.port}/api/analyze`;

    try {
      // First 2 requests pass the rate limiter (and return 400 on empty text without burning Gemini quota)
      const r1 = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputType: 'text', language: 'en', text: '' }),
      });
      assert.equal(r1.status, 400);

      const r2 = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputType: 'text', language: 'en', text: '' }),
      });
      assert.equal(r2.status, 400);

      // 3rd request within the 60s window is blocked with HTTP 429
      const r3 = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputType: 'text', language: 'en', text: '' }),
      });
      assert.equal(r3.status, 429);
      assert.equal(r3.headers.get('x-ratelimit-remaining'), '0');
      assert.ok(Number(r3.headers.get('retry-after') || '0') >= 1);
    } finally {
      await new Promise<void>((resolve, reject) =>
        limitedServer.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });
});
