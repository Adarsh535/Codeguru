/**
 * CODEGURU REST API BACKEND SERVER (server.js)
 * Hardened Express REST API Server
 */

import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Intelligent Environment Configuration:
// Prioritize .env.production when NODE_ENV is production, otherwise fallback gracefully
const prodEnvPath = path.join(__dirname, '.env.production');
const devEnvPath = path.join(__dirname, '.env');

if (process.env.NODE_ENV === 'production' && fs.existsSync(prodEnvPath)) {
  dotenv.config({ path: prodEnvPath });
} else if (fs.existsSync(devEnvPath)) {
  dotenv.config({ path: devEnvPath });
} else if (fs.existsSync(prodEnvPath)) {
  dotenv.config({ path: prodEnvPath });
} else {
  dotenv.config();
}

import { validateEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import { startAutoFeeReminders } from './api/controllers/messagingController.js';
import { startTelegramPolling } from './services/telegramService.js';
import { requireAdmin } from './middleware/authMiddleware.js';
import { globalApiLimiter } from './middleware/rateLimiter.js';
import adminRoutes from './api/routes/adminRoutes.js';
import apiRouter from './api/index.js';

// Validate required environment variables at startup
validateEnv();

const app = express();
const PORT = process.env.PORT || 5000;

// Connect to MongoDB Cloud Atlas
connectDB();
// Opt-in daily WhatsApp fee reminders (does nothing unless WA_AUTO_FEE_REMINDERS=true + template + production)
startAutoFeeReminders();
// Telegram "Follow karunga" button listener (no-op unless TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID are set)
startTelegramPolling();

// 1. Trust proxy for rate-limiters and secure cookies behind Render / reverse proxies
app.set('trust proxy', 1);

// 2. Browser Security Headers (Helmet)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'", "http:", "https:", "data:", "blob:", "'unsafe-inline'"],
      frameAncestors: ["'none'"]
    }
  },
  crossOriginEmbedderPolicy: false,
  xContentTypeOptions: true,
  xFrameOptions: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

// 3. Cookie Parser for HttpOnly Session & JWT token handling
app.use(cookieParser());

// 4. Production-Ready CORS with Dynamic Allowlist & Subdomain Support
const isProd = process.env.NODE_ENV === 'production';
const getCORSOrigins = () => {
  const origins = [
    ...(process.env.CORS_ORIGINS || '').split(','),
    process.env.FRONTEND_URL,
    process.env.ADMIN_URL,
    'https://codegurru.in',
    'https://www.codegurru.in',
    'https://369.codegurru.in'
  ];
  if (!isProd) {
    origins.push(
      'http://localhost:3000',
      'http://localhost:5173',
      'http://localhost:5174',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5174'
    );
  }
  return [...new Set(origins.map(o => (o || '').trim().replace(/\/+$/, '')).filter(Boolean))];
};

const allowedOrigins = getCORSOrigins();

// Credentials are sent cross-site (SameSite=None cookies), so only exact, trusted origins may pass.
// Production: the list above + https://*.codegurru.in. Never any *.vercel.app site (anyone can host one).
const isOriginAllowed = (origin) => {
  if (!origin) return true; // Non-browser requests (server-to-server, curl) carry no Origin
  if (allowedOrigins.includes(origin)) return true;
  let url;
  try { url = new URL(origin); } catch { return false; }
  const host = url.hostname.toLowerCase();
  if (url.protocol === 'https:' && (host === 'codegurru.in' || host.endsWith('.codegurru.in'))) return true;
  if (!isProd && (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app'))) return true;
  return false;
};

app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'x-api-key',
    'x-secret-key',
    'x-admin-token',
    'x-admin-email',
    'x-csrf-token',
    'x-requested-with',
    'Accept'
  ]
}));

// 5. Strict Body Size Limits
// Chat messages may carry one shrunk photo (300 KB max, checked in chatPhotoService)
app.use(['/api/chat/me', '/api/chat/threads'], express.json({ limit: '450kb' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// 6. Hardened Static File Serving
app.use('/uploads', (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  next();
}, express.static(path.join(__dirname, 'uploads')));

/**
 * @api GET /api/health
 * @desc Minimal health check without any credential or server topology leakage
 */
app.get('/api/health', (req, res) => {
  const isConnected = mongoose.connection.readyState === 1;
  res.status(isConnected ? 200 : 503).json({
    status: isConnected ? 'ok' : 'degraded',
    db: isConnected ? 'up' : 'down',
    uptime: Math.floor(process.uptime())
  });
});

// Friendly root page so opening http://localhost:5000 in a browser is not a bare "Cannot GET /"
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Code Guru API chal rahi hai',
    api: '/api',
    health: '/api/health'
  });
});

// 7. NoSQL Injection key sanitization (Section 2.5)
const sanitizeObject = (obj) => {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete obj[key];
    } else if (typeof obj[key] === 'object') {
      sanitizeObject(obj[key]);
    }
  }
};

app.use((req, res, next) => {
  if (req.body) sanitizeObject(req.body);
  if (req.params) sanitizeObject(req.params);
  if (req.query) sanitizeObject(req.query);
  next();
});

// 8. Global flood guard (production only; tighter login / OTP / enquiry-form limits live in middleware/rateLimiter.js)
app.use('/api', globalApiLimiter);

// 9. Unified API Router Mount
app.use('/api', apiRouter);

// 10. Direct Admin Mount (ensures /admin/* is strictly guarded by requireAdmin)
app.use('/admin', requireAdmin, adminRoutes);

// 11. Centralized Error Handling Middleware (Zero stack trace or internal path leakage)
app.use((err, req, res, next) => {
  console.error('[Application Error]:', err.message);

  // Handle Payload Too Large (e.g., 10MB payload)
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({
      success: false,
      message: 'Payload too large: Request body exceeds maximum allowed limit (100kb)'
    });
  }

  // Handle Malformed JSON Syntax
  if (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON format in request body'
    });
  }

  // Handle Mongoose CastError (e.g. invalid ObjectId format)
  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: `Invalid format for resource parameter: ${err.path || 'id'}`
    });
  }

  // Handle Mongoose / Joi ValidationError
  if (err.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: 'Validation error: Input data does not satisfy required constraints'
    });
  }

  // Clean error response: NEVER expose err.stack or internal file paths
  const statusCode = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
  const safeMessage = statusCode < 500 ? err.message : 'Something went wrong';

  return res.status(statusCode).json({
    success: false,
    message: safeMessage
  });
});

app.listen(PORT, () => {
  const line = '════════════════════════════════════════════════════════════';
  console.log(`\n${line}`);
  console.log(`  ✅  Code Guru API chal rahi hai`);
  console.log(`  🌐  http://localhost:${PORT}/api`);
  console.log(`  ❤️   Health check : http://localhost:${PORT}/api/health`);
  console.log(`  ⚙️   Environment  : ${process.env.NODE_ENV || 'development'}`);
  console.log(`${line}\n`);
});

export default app;
