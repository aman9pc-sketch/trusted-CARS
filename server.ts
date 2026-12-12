import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID;
  }
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        return parsed.projectId;
      }
    } catch {
      // Fallback handled below
    }
  }
  return '';
}

const projectId = resolveProjectId();
const adminApp = projectId
  ? (getApps().length ? getApp() : initializeApp({ projectId }))
  : null;

interface AuthedRequest extends Request {
  uid?: string;
  email?: string;
  emailVerified?: boolean;
}

// Lightweight in-memory rate limiter for /api/* routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (existing.count >= 120) {
    res.status(429).json({ error: 'Too many requests. Please wait a minute and retry.' });
    return;
  }
  existing.count += 1;
  next();
}

async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!adminApp) {
    res.status(503).json({ error: 'Firebase project is not configured on the server.' });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    res.status(401).json({ error: 'Invalid Authorization token format.' });
    return;
  }
  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    req.uid = decoded.uid;
    req.email = decoded.email || '';
    req.emailVerified = Boolean(decoded.email_verified);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}

function sanitizeCsvCell(val: unknown): string {
  const raw = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));
  app.use('/api', apiRateLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'autocare-connect',
      firebaseConfigured: Boolean(projectId),
    });
  });

  app.post('/api/auth/verify', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    res.json({
      uid: req.uid,
      email: req.email,
      emailVerified: req.emailVerified,
      isBootstrappedAdmin: Boolean(req.emailVerified && req.email === 'aman9pc@gmail.com'),
    });
  });

  app.post('/api/finance/validate-invoice', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    if (!req.emailVerified) {
      res.status(403).json({ error: 'Verified email required before financial calculations.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const labourCharge = Number(body.labourCharge);
    const partsCost = Number(body.partsCost);
    const additionalCharges = Number(body.additionalCharges ?? 0);
    const taxPercent = Number(body.taxPercent ?? 18);
    const commissionRate = Number(body.commissionRate ?? 10);

    const nums = [labourCharge, partsCost, additionalCharges, taxPercent, commissionRate];
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) {
      res.status(400).json({ error: 'Charges and tax values must be valid non-negative numbers.' });
      return;
    }
    if (taxPercent > 40 || commissionRate > 50) {
      res.status(400).json({ error: 'Tax or commission rate exceeds allowed platform limits.' });
      return;
    }

    const subtotal = Math.round((labourCharge + partsCost + additionalCharges) * 100) / 100;
    const taxAmount = Math.round(subtotal * (taxPercent / 100) * 100) / 100;
    const finalTotal = Math.round((subtotal + taxAmount) * 100) / 100;
    const commissionAmount = Math.round(finalTotal * (commissionRate / 100) * 100) / 100;
    const garagePayable = Math.round((finalTotal - commissionAmount) * 100) / 100;

    res.json({
      validatedByUid: req.uid,
      subtotal,
      taxAmount,
      finalTotal,
      commissionRate,
      commissionAmount,
      garagePayable,
    });
  });

  app.post('/api/reports/financial-csv', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as { rows?: Array<Record<string, unknown>> };
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 1000) : [];
    const headers = [
      'Settlement ID',
      'Booking ID',
      'Garage Name',
      'Gross Amount (INR)',
      'Commission Rate (%)',
      'Platform Commission (INR)',
      'Garage Payable (INR)',
      'Variable Cost Est (INR)',
      'Status',
      'Reference Note',
    ];
    const lines = [
      headers.map(sanitizeCsvCell).join(','),
      ...rows.map((r) =>
        [
          r.settlementId,
          r.bookingId,
          r.garageName,
          r.grossAmount,
          r.commissionRate,
          r.commissionAmount,
          r.garagePayable,
          r.variableCostEstimate,
          r.settlementStatus,
          r.referenceNote,
        ]
          .map(sanitizeCsvCell)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="autocare-financial-ledger.csv"');
    res.send(lines.join('\n'));
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`AutoCare Connect server running on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
