import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { NextFunction, Request, Response } from 'express';
import { FAQ_ITEMS, FaqItem, GameCategory, YONO_GAMES, YonoGame } from './src/data/yonoGames.ts';
import { DEFAULT_THEME_ID, normalizeThemeId, ThemeId } from './src/data/themes.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = Boolean(process.env.VERCEL);
const DATA_DIR = IS_VERCEL
  ? path.join('/tmp', 'yono-directory-data')
  : path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const LOGO_UPLOADS_DIR = path.join(UPLOADS_DIR, 'logos');
const APK_UPLOADS_DIR = path.join(UPLOADS_DIR, 'apks');
const HERO_UPLOADS_DIR = path.join(UPLOADS_DIR, 'hero');
const SCREENSHOT_UPLOADS_DIR = path.join(UPLOADS_DIR, 'screenshots');
const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const DIRECTORY_FILE = path.join(DATA_DIR, 'directory-store.json');
const METRICS_FILE = path.join(DATA_DIR, 'metrics-store.json');
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() ||
  (process.env.ADMIN_PASSCODE?.trim()
    ? crypto
        .createHmac('sha256', 'apna-diwa-session-key')
        .update(`${process.env.ADMIN_USERNAME?.trim() || 'admin'}:${process.env.ADMIN_PASSCODE.trim()}`)
        .digest('hex')
    : crypto.randomBytes(32).toString('hex'));
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

interface ClaimedAdminRecord {
  username: string;
  salt: string;
  passwordHash: string;
  claimedAt: string;
}

interface DirectoryStore {
  customized: boolean;
  heroImageUrl?: string;
  heroImageUrls?: string[];
  siteLogoUrl?: string;
  telegramUrl?: string;
  themeId?: ThemeId;
  games: YonoGame[];
  faqs: FaqItem[];
}

interface SessionPayload {
  sub: string;
  jti: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  adminUser?: string;
  tokenJti?: string;
  tokenExp?: number;
}

const revokedTokens = new Map<string, number>();
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

const VALID_CATEGORIES = new Set<GameCategory>([
  'Yono Rummy',
  'Yono Slots',
  'Teen Patti',
  'New Launches',
]);

const VALID_EMBLEMS = new Set<YonoGame['emblemVariant']>([
  'rummy',
  'slots',
  'vip',
  'geometric-emerald',
  'geometric-gold',
  'geometric-slate',
]);

function getFirebaseConfig(): { projectId: string; databaseId: string } {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      return {
        projectId: cfg.projectId || '',
        databaseId: cfg.firestoreDatabaseId || '(default)',
      };
    }
  } catch {
    // Ignore missing config
  }
  return { projectId: '', databaseId: '(default)' };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(LOGO_UPLOADS_DIR)) fs.mkdirSync(LOGO_UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(APK_UPLOADS_DIR)) fs.mkdirSync(APK_UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(HERO_UPLOADS_DIR)) fs.mkdirSync(HERO_UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(SCREENSHOT_UPLOADS_DIR)) fs.mkdirSync(SCREENSHOT_UPLOADS_DIR, { recursive: true });
}

function getEnvCredentials(): { username: string; passcode: string } | null {
  const passcode = process.env.ADMIN_PASSCODE?.trim() || '';
  if (!passcode) return null;
  const username = process.env.ADMIN_USERNAME?.trim() || 'admin';
  return { username, passcode };
}

function readClaimedAdmin(): ClaimedAdminRecord | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ClaimedAdminRecord>;
    if (
      typeof parsed.username === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.passwordHash === 'string'
    ) {
      return {
        username: parsed.username,
        salt: parsed.salt,
        passwordHash: parsed.passwordHash,
        claimedAt: String(parsed.claimedAt || ''),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function readDirectoryStore(): DirectoryStore {
  try {
    if (fs.existsSync(DIRECTORY_FILE)) {
      const raw = fs.readFileSync(DIRECTORY_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DirectoryStore>;
      if (Array.isArray(parsed.games) && Array.isArray(parsed.faqs)) {
        const heroImageUrl = sanitizeAssetUrl(parsed.heroImageUrl);
        const heroImageUrls = normalizeHeroImageUrls(parsed.heroImageUrls, heroImageUrl);
        return {
          customized: Boolean(parsed.customized),
          heroImageUrl: heroImageUrls.find(Boolean) || heroImageUrl,
          heroImageUrls,
          siteLogoUrl: sanitizeAssetUrl(parsed.siteLogoUrl),
          telegramUrl: sanitizeExternalUrl(parsed.telegramUrl) || 'https://t.me/apandiwayono',
          themeId: normalizeThemeId(parsed.themeId),
          games: parsed.games.map((g) => ({
            ...g,
            logoUrl: typeof g.logoUrl === 'string' ? g.logoUrl : '',
            screenshots: Array.isArray(g.screenshots)
              ? g.screenshots.map(sanitizeAssetUrl).filter(Boolean).slice(0, 4)
              : [],
          })),
          faqs: parsed.faqs,
        };
      }
    }
  } catch {
    // Fallback to initial seed data
  }
  return {
    customized: false,
    heroImageUrl: '',
    heroImageUrls: ['', '', '', '', ''],
    siteLogoUrl: '',
    telegramUrl: 'https://t.me/apandiwayono',
    themeId: DEFAULT_THEME_ID,
    games: YONO_GAMES.map((g) => ({ ...g })),
    faqs: FAQ_ITEMS.map((f) => ({ ...f })),
  };
}

function writeDirectoryStore(store: DirectoryStore): void {
  ensureDataDir();
  const tmpFile = `${DIRECTORY_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, DIRECTORY_FILE);
}

interface GameMetricsEntry {
  views: number;
  downloads: number;
  lastActivityAt?: string;
}

interface MetricsStore {
  totalViews: number;
  totalDownloads: number;
  byGame: Record<string, GameMetricsEntry>;
}

function readMetricsStore(): MetricsStore {
  try {
    if (fs.existsSync(METRICS_FILE)) {
      const raw = fs.readFileSync(METRICS_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<MetricsStore>;
      const byGame: Record<string, GameMetricsEntry> = {};
      if (parsed.byGame && typeof parsed.byGame === 'object') {
        for (const [k, v] of Object.entries(parsed.byGame)) {
          if (/^[a-zA-Z0-9_-]{2,80}$/.test(k) && v && typeof v === 'object') {
            byGame[k] = {
              views: Math.max(0, Number(v.views) || 0),
              downloads: Math.max(0, Number(v.downloads) || 0),
              lastActivityAt: typeof v.lastActivityAt === 'string' ? v.lastActivityAt : undefined,
            };
          }
        }
      }
      return {
        totalViews: Math.max(0, Number(parsed.totalViews) || 0),
        totalDownloads: Math.max(0, Number(parsed.totalDownloads) || 0),
        byGame,
      };
    }
  } catch {
    // Fallback to empty metrics store
  }
  return { totalViews: 0, totalDownloads: 0, byGame: {} };
}

function writeMetricsStore(store: MetricsStore): void {
  ensureDataDir();
  const tmpFile = `${METRICS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, METRICS_FILE);
}

function safeEqualText(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function verifyClaimedPassword(password: string, record: ClaimedAdminRecord): boolean {
  const computed = crypto.scryptSync(password, Buffer.from(record.salt, 'hex'), 64);
  const stored = Buffer.from(record.passwordHash, 'hex');
  if (computed.length !== stored.length) return false;
  return crypto.timingSafeEqual(computed, stored);
}

function signSessionToken(username: string): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload: SessionPayload = {
    sub: username,
    jti: crypto.randomUUID(),
    exp: expiresAt,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return { token: `${encodedPayload}.${sig}`, expiresAt };
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const bufProvided = Buffer.from(providedSig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (bufProvided.length !== bufExpected.length) return null;
  if (!crypto.timingSafeEqual(bufProvided, bufExpected)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    if (revokedTokens.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function getGoogleCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && Date.now() < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) throw new Error('Unable to fetch Google public certificates.');
  const certs = (await resp.json()) as Record<string, string>;
  cachedGoogleCerts = { certs, expiresAt: Date.now() + 60 * 60 * 1000 };
  return certs;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'ssmobile89898@gmail.com';

async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email: string } | null> {
  const { projectId, databaseId } = getFirebaseConfig();
  if (!projectId) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!payload.sub || typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) {
      return null;
    }
    if (!payload.email_verified || !payload.email) return null;

    const certs = await getGoogleCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const ok = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
    if (!ok) return null;

    // Strictly allow only ssmobile89898@gmail.com for Google Sign-In tokens
    if (payload.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL) {
      return null;
    }

    return { uid: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

function pruneMaps(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp < now) revokedTokens.delete(jti);
  }
  for (const [ip, entry] of loginAttempts.entries()) {
    if (entry.resetAt < now) loginAttempts.delete(ip);
  }
}

function checkRateLimit(ip: string): boolean {
  pruneMaps();
  const entry = loginAttempts.get(ip);
  if (!entry) return true;
  if (Date.now() > entry.resetAt) {
    loginAttempts.delete(ip);
    return true;
  }
  return entry.count < 15;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const existing = loginAttempts.get(ip);
  if (!existing || now > existing.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
  } else {
    existing.count += 1;
  }
}

function requireAdminToken(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
    return;
  }
  req.adminUser = payload.sub;
  req.tokenJti = payload.jti;
  req.tokenExp = payload.exp;
  next();
}

async function requireUploadAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const sessionPayload = verifySessionToken(token);
  if (sessionPayload) {
    req.adminUser = sessionPayload.sub;
    next();
    return;
  }
  const firebaseUser = await verifyFirebaseIdToken(token);
  if (firebaseUser) {
    req.adminUser = firebaseUser.email;
    next();
    return;
  }
  res.status(401).json({ error: 'Invalid or expired admin credentials.' });
}

function sanitizeExternalUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return '';
  if (trimmed.startsWith('@')) {
    trimmed = `https://t.me/${trimmed.slice(1)}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeAssetUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return '';
  if (/^\/uploads\/(logos|apks|hero|screenshots)\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function normalizeHeroImageUrls(rawUrls: unknown, fallbackSingle?: unknown): string[] {
  const slots = ['', '', '', '', ''];
  if (Array.isArray(rawUrls)) {
    for (let i = 0; i < 5; i++) {
      slots[i] = sanitizeAssetUrl(rawUrls[i]);
    }
    return slots;
  }
  const single = sanitizeAssetUrl(fallbackSingle);
  if (single) slots[0] = single;
  return slots;
}

function validateAndSanitizeGame(body: unknown, forcedId?: string): YonoGame | null {
  if (!body || typeof body !== 'object') return null;
  const input = body as Record<string, unknown>;

  const rawId = forcedId ?? (typeof input.id === 'string' ? input.id : '');
  const id = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
  const category = input.category as GameCategory;
  if (!id || id.length < 2 || !name || name.length < 2 || !VALID_CATEGORIES.has(category)) {
    return null;
  }

  const version = typeof input.version === 'string' ? input.version.trim().slice(0, 32) : 'v1.0.0';
  const sizeMb = Number(input.sizeMb);
  const welcomeBonus = Number(input.welcomeBonus);
  const minWithdrawal = Number(input.minWithdrawal);
  const rating = Number(input.rating);

  if (
    !Number.isFinite(sizeMb) ||
    sizeMb <= 0 ||
    sizeMb > 2000 ||
    !Number.isFinite(welcomeBonus) ||
    welcomeBonus < 0 ||
    welcomeBonus > 100000 ||
    !Number.isFinite(minWithdrawal) ||
    minWithdrawal < 0 ||
    minWithdrawal > 100000 ||
    !Number.isFinite(rating) ||
    rating < 0 ||
    rating > 5
  ) {
    return null;
  }

  const emblemVariant = VALID_EMBLEMS.has(input.emblemVariant as YonoGame['emblemVariant'])
    ? (input.emblemVariant as YonoGame['emblemVariant'])
    : 'geometric-emerald';

  const payoutMethods = Array.isArray(input.payoutMethods)
    ? input.payoutMethods
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 30))
        .slice(0, 5)
    : ['UPI'];

  const supportedGames = Array.isArray(input.supportedGames)
    ? input.supportedGames
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 40))
        .slice(0, 12)
    : ['Rummy'];

  return {
    id,
    name,
    category,
    isNewLaunch: Boolean(input.isNewLaunch),
    isPublished: input.isPublished !== false,
    version: version || 'v1.0.0',
    sizeMb,
    welcomeBonus,
    bonusText:
      typeof input.bonusText === 'string' && input.bonusText.trim().length >= 2
        ? input.bonusText.trim().slice(0, 100)
        : `Up to ₹${welcomeBonus} Bonus`,
    minWithdrawal,
    rating,
    downloadsLabel:
      typeof input.downloadsLabel === 'string' && input.downloadsLabel.trim().length >= 2
        ? input.downloadsLabel.trim().slice(0, 40)
        : '100K+ Installs',
    releaseDate:
      typeof input.releaseDate === 'string' && input.releaseDate.trim().length >= 4
        ? input.releaseDate.trim().slice(0, 20)
        : new Date().toISOString().slice(0, 10),
    payoutSpeed:
      typeof input.payoutSpeed === 'string' && input.payoutSpeed.trim().length >= 2
        ? input.payoutSpeed.trim().slice(0, 60)
        : '5–15 mins via UPI',
    payoutMethods: payoutMethods.length > 0 ? payoutMethods : ['UPI'],
    supportedGames: supportedGames.length > 0 ? supportedGames : ['Rummy'],
    sha256:
      typeof input.sha256 === 'string' && input.sha256.trim().length >= 16
        ? input.sha256.trim().slice(0, 128)
        : crypto.randomBytes(32).toString('hex'),
    packageName:
      typeof input.packageName === 'string' && input.packageName.trim().length >= 3
        ? input.packageName.trim().slice(0, 120)
        : `com.yono.${id.replace(/-/g, '')}`,
    apkUrl: sanitizeAssetUrl(input.apkUrl),
    logoUrl: sanitizeAssetUrl(input.logoUrl),
    screenshots: Array.isArray(input.screenshots)
      ? input.screenshots.map(sanitizeAssetUrl).filter(Boolean).slice(0, 4)
      : [],
    emblemVariant,
    accentCode:
      typeof input.accentCode === 'string' && input.accentCode.trim().length >= 1
        ? input.accentCode.trim().slice(0, 6).toUpperCase()
        : name.slice(0, 2).toUpperCase(),
    securityNote:
      typeof input.securityNote === 'string' && input.securityNote.trim().length >= 4
        ? input.securityNote.trim().slice(0, 400)
        : 'Verified official APK package.',
    bonusGuide:
      typeof input.bonusGuide === 'string' && input.bonusGuide.trim().length >= 4
        ? input.bonusGuide.trim().slice(0, 400)
        : 'Bind mobile number via OTP after install to claim welcome bonus.',
  };
}

function validateAndSanitizeFaq(body: unknown, forcedId?: string): FaqItem | null {
  if (!body || typeof body !== 'object') return null;
  const input = body as Record<string, unknown>;
  const rawId = forcedId ?? (typeof input.id === 'string' ? input.id : '');
  const id = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  const question = typeof input.question === 'string' ? input.question.trim().slice(0, 240) : '';
  const answer = typeof input.answer === 'string' ? input.answer.trim().slice(0, 1200) : '';
  const order = Number(input.order ?? 1);

  if (!id || id.length < 2 || question.length < 4 || answer.length < 4 || !Number.isFinite(order)) {
    return null;
  }

  return {
    id,
    question,
    answer,
    order: Math.max(0, Math.min(1000, Math.round(order))),
    isPublished: input.isPublished !== false,
  };
}

function detectImageExtension(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function isZipOrApkBuffer(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  // Serve uploaded logos and APKs safely
  ensureDataDir();
  app.use(
    '/uploads/logos',
    express.static(LOGO_UPLOADS_DIR, {
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );
  app.use(
    '/uploads/hero',
    express.static(HERO_UPLOADS_DIR, {
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );
  app.use(
    '/uploads/screenshots',
    express.static(SCREENSHOT_UPLOADS_DIR, {
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );
  app.use(
    '/uploads/apks',
    express.static(APK_UPLOADS_DIR, {
      fallthrough: false,
      setHeaders: (res, filePath) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
      },
    })
  );

  // Binary upload routes (registered before express.json)
  app.post(
    '/api/admin/upload/hero',
    requireUploadAuth,
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'],
      limit: '5mb',
    }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Banner image file is empty.' });
        return;
      }
      const ext = detectImageExtension(req.body);
      if (!ext) {
        res.status(400).json({ error: 'Banner must be a valid PNG, JPG, or WebP image.' });
        return;
      }
      ensureDataDir();
      const fileName = `hero-${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(HERO_UPLOADS_DIR, fileName);
      if (!targetPath.startsWith(HERO_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(targetPath, req.body);
      res.status(201).json({ url: `/uploads/hero/${fileName}` });
    }
  );

  app.post(
    '/api/admin/upload/screenshot',
    requireUploadAuth,
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'],
      limit: '5mb',
    }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Screenshot file is empty.' });
        return;
      }
      const ext = detectImageExtension(req.body);
      if (!ext) {
        res.status(400).json({ error: 'Screenshot must be a valid PNG, JPG, or WebP image.' });
        return;
      }
      ensureDataDir();
      const fileName = `screen-${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(SCREENSHOT_UPLOADS_DIR, fileName);
      if (!targetPath.startsWith(SCREENSHOT_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(targetPath, req.body);
      res.status(201).json({ url: `/uploads/screenshots/${fileName}` });
    }
  );

  app.post(
    '/api/admin/upload/logo',
    requireUploadAuth,
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'],
      limit: '2mb',
    }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Logo image file is empty.' });
        return;
      }
      const ext = detectImageExtension(req.body);
      if (!ext) {
        res.status(400).json({ error: 'Logo must be a valid PNG, JPG, or WebP image.' });
        return;
      }
      ensureDataDir();
      const fileName = `logo-${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(LOGO_UPLOADS_DIR, fileName);
      if (!targetPath.startsWith(LOGO_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(targetPath, req.body);
      res.status(201).json({ url: `/uploads/logos/${fileName}` });
    }
  );

  app.post(
    '/api/admin/upload/apk',
    requireUploadAuth,
    express.raw({
      type: [
        'application/vnd.android.package-archive',
        'application/octet-stream',
        'application/zip',
      ],
      limit: '150mb',
    }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'APK file is empty.' });
        return;
      }
      if (!isZipOrApkBuffer(req.body)) {
        res.status(400).json({ error: 'Invalid .apk package file.' });
        return;
      }
      ensureDataDir();
      const rawNameHeader = String(req.headers['x-filename'] || 'yono-app.apk');
      const baseSlug = path
        .basename(rawNameHeader, path.extname(rawNameHeader))
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 48) || 'yono-app';

      const fileName = `${baseSlug}-${crypto.randomUUID().slice(0, 8)}.apk`;
      const targetPath = path.resolve(APK_UPLOADS_DIR, fileName);
      if (!targetPath.startsWith(APK_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(targetPath, req.body);
      const sizeMb = Math.max(0.1, Number((req.body.length / (1024 * 1024)).toFixed(1)));
      const sha256 = crypto.createHash('sha256').update(req.body).digest('hex');

      res.status(201).json({
        url: `/uploads/apks/${fileName}`,
        sizeMb,
        sha256,
        fileName,
      });
    }
  );

  app.use(express.json({ limit: '256kb' }));

  // Public auth configuration status
  app.get('/api/admin/auth/status', (_req, res) => {
    const envCreds = getEnvCredentials();
    if (envCreds) {
      res.json({
        configured: true,
        mode: 'env',
        usernameHint: envCreds.username,
        isVercel: IS_VERCEL,
      });
      return;
    }
    const claimed = readClaimedAdmin();
    if (claimed) {
      res.json({
        configured: true,
        mode: 'claimed',
        usernameHint: claimed.username,
        isVercel: IS_VERCEL,
      });
      return;
    }
    res.json({ configured: false, mode: 'unclaimed', isVercel: IS_VERCEL });
  });

  // One-time first-run admin credential claim
  app.post('/api/admin/auth/claim', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
      return;
    }

    if (getEnvCredentials() || readClaimedAdmin()) {
      res.status(409).json({ error: 'Admin credentials are already configured.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (username.length < 2 || username.length > 64) {
      res.status(400).json({ error: 'Username must be between 2 and 64 characters.' });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      return;
    }

    ensureDataDir();
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    const record: ClaimedAdminRecord = {
      username,
      salt,
      passwordHash,
      claimedAt: new Date().toISOString(),
    };

    try {
      fs.writeFileSync(AUTH_FILE, JSON.stringify(record, null, 2), {
        encoding: 'utf8',
        flag: 'wx',
      });
    } catch {
      res.status(409).json({ error: 'Admin credentials have already been claimed.' });
      return;
    }

    const session = signSessionToken(username);
    res.status(201).json({
      token: session.token,
      username,
      expiresAt: session.expiresAt,
    });
  });

  // Username + Password login
  app.post('/api/admin/auth/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many failed attempts. Please try again later.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const envCreds = getEnvCredentials();
    if (envCreds) {
      const validUser = safeEqualText(username, envCreds.username);
      const validPass = safeEqualText(password, envCreds.passcode);
      if (!validUser || !validPass) {
        recordFailedAttempt(ip);
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      const session = signSessionToken(envCreds.username);
      res.json({ token: session.token, username: envCreds.username, expiresAt: session.expiresAt });
      return;
    }

    const claimed = readClaimedAdmin();
    if (!claimed) {
      res.status(400).json({ error: 'Admin password has not been claimed yet.' });
      return;
    }

    const validUser = safeEqualText(username, claimed.username);
    const validPass = verifyClaimedPassword(password, claimed);
    if (!validUser || !validPass) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const session = signSessionToken(claimed.username);
    res.json({ token: session.token, username: claimed.username, expiresAt: session.expiresAt });
  });

  app.get('/api/admin/auth/verify', requireAdminToken, (req: AuthenticatedRequest, res) => {
    res.json({ authenticated: true, username: req.adminUser });
  });

  app.post('/api/admin/auth/logout', requireAdminToken, (req: AuthenticatedRequest, res) => {
    if (req.tokenJti && req.tokenExp) {
      revokedTokens.set(req.tokenJti, req.tokenExp);
    }
    res.json({ ok: true });
  });

  // Public published directory endpoint
  app.get('/api/directory', (_req, res) => {
    const store = readDirectoryStore();
    const heroImageUrls = normalizeHeroImageUrls(store.heroImageUrls, store.heroImageUrl);
    res.json({
      customized: store.customized,
      heroImageUrl: heroImageUrls.find(Boolean) || '',
      heroImageUrls,
      siteLogoUrl: sanitizeAssetUrl(store.siteLogoUrl),
      telegramUrl: store.telegramUrl || '',
      themeId: normalizeThemeId(store.themeId),
      games: store.games.filter((g) => g.isPublished),
      faqs: store.faqs.filter((f) => f.isPublished).sort((a, b) => a.order - b.order),
    });
  });

  // Public view/download click tracking endpoint
  app.post('/api/metrics/track', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const rawId = typeof body?.gameId === 'string' ? body.gameId.trim() : '';
    const event = body?.event;
    if (!/^[a-zA-Z0-9_-]{2,80}$/.test(rawId) || (event !== 'view' && event !== 'download')) {
      res.status(400).json({ error: 'Invalid metrics tracking payload.' });
      return;
    }

    const store = readMetricsStore();
    const current = store.byGame[rawId] ?? { views: 0, downloads: 0 };
    if (event === 'view') {
      current.views += 1;
      store.totalViews += 1;
    } else {
      current.downloads += 1;
      store.totalDownloads += 1;
    }
    current.lastActivityAt = new Date().toISOString();
    store.byGame[rawId] = current;
    writeMetricsStore(store);
    res.json({ ok: true });
  });

  // Protected Admin metrics endpoint (supports both Passcode Bearer and Firebase Google ID token)
  app.get('/api/admin/metrics', requireUploadAuth, (_req, res) => {
    const store = readMetricsStore();
    res.json(store);
  });

  // Protected Admin Directory CRUD routes
  app.get('/api/admin/directory', requireAdminToken, (_req, res) => {
    const store = readDirectoryStore();
    const heroImageUrls = normalizeHeroImageUrls(store.heroImageUrls, store.heroImageUrl);
    res.json({
      heroImageUrl: heroImageUrls.find(Boolean) || '',
      heroImageUrls,
      siteLogoUrl: sanitizeAssetUrl(store.siteLogoUrl),
      telegramUrl: store.telegramUrl || '',
      themeId: normalizeThemeId(store.themeId),
      games: store.games,
      faqs: [...store.faqs].sort((a, b) => a.order - b.order),
    });
  });

  app.put('/api/admin/settings', requireAdminToken, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const store = readDirectoryStore();
    const currentSlots = normalizeHeroImageUrls(store.heroImageUrls, store.heroImageUrl);
    const heroImageUrls =
      body?.heroImageUrls !== undefined
        ? normalizeHeroImageUrls(body.heroImageUrls)
        : body?.heroImageUrl !== undefined
          ? normalizeHeroImageUrls(undefined, body.heroImageUrl)
          : currentSlots;
    const heroImageUrl = heroImageUrls.find(Boolean) || '';
    const siteLogoUrl =
      body?.siteLogoUrl !== undefined
        ? sanitizeAssetUrl(body.siteLogoUrl)
        : sanitizeAssetUrl(store.siteLogoUrl);
    const telegramUrl =
      body?.telegramUrl !== undefined
        ? sanitizeExternalUrl(body.telegramUrl)
        : store.telegramUrl || '';
    const themeId =
      body?.themeId !== undefined
        ? normalizeThemeId(body.themeId)
        : normalizeThemeId(store.themeId);
    store.heroImageUrls = heroImageUrls;
    store.heroImageUrl = heroImageUrl;
    store.siteLogoUrl = siteLogoUrl;
    store.telegramUrl = telegramUrl;
    store.themeId = themeId;
    store.customized = true;
    writeDirectoryStore(store);
    res.json({ heroImageUrl, heroImageUrls, siteLogoUrl, telegramUrl, themeId });
  });

  app.post('/api/admin/games', requireAdminToken, (req, res) => {
    const sanitized = validateAndSanitizeGame(req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid Yono game payload.' });
      return;
    }
    const store = readDirectoryStore();
    if (store.games.some((g) => g.id === sanitized.id)) {
      res.status(409).json({ error: `A game with ID "${sanitized.id}" already exists.` });
      return;
    }
    store.games.unshift(sanitized);
    store.customized = true;
    writeDirectoryStore(store);
    res.status(201).json({ game: sanitized });
  });

  app.put('/api/admin/games/:id', requireAdminToken, (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const sanitized = validateAndSanitizeGame(req.body, targetId);
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid Yono game payload.' });
      return;
    }
    const store = readDirectoryStore();
    const index = store.games.findIndex((g) => g.id === targetId);
    if (index === -1) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    store.games[index] = sanitized;
    store.customized = true;
    writeDirectoryStore(store);
    res.json({ game: sanitized });
  });

  app.patch('/api/admin/games/:id/publish', requireAdminToken, (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const body = req.body as Record<string, unknown>;
    if (typeof body?.isPublished !== 'boolean') {
      res.status(400).json({ error: 'isPublished boolean is required.' });
      return;
    }
    const store = readDirectoryStore();
    const index = store.games.findIndex((g) => g.id === targetId);
    if (index === -1) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    store.games[index] = { ...store.games[index], isPublished: body.isPublished };
    store.customized = true;
    writeDirectoryStore(store);
    res.json({ game: store.games[index] });
  });

  app.delete('/api/admin/games/:id', requireAdminToken, (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const store = readDirectoryStore();
    const nextGames = store.games.filter((g) => g.id !== targetId);
    if (nextGames.length === store.games.length) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    store.games = nextGames;
    store.customized = true;
    writeDirectoryStore(store);
    res.json({ ok: true });
  });

  app.post('/api/admin/faqs', requireAdminToken, (req, res) => {
    const sanitized = validateAndSanitizeFaq(req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid FAQ payload.' });
      return;
    }
    const store = readDirectoryStore();
    if (store.faqs.some((f) => f.id === sanitized.id)) {
      res.status(409).json({ error: `FAQ ID "${sanitized.id}" already exists.` });
      return;
    }
    store.faqs.push(sanitized);
    store.customized = true;
    writeDirectoryStore(store);
    res.status(201).json({ faq: sanitized });
  });

  app.put('/api/admin/faqs/:id', requireAdminToken, (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const sanitized = validateAndSanitizeFaq(req.body, targetId);
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid FAQ payload.' });
      return;
    }
    const store = readDirectoryStore();
    const index = store.faqs.findIndex((f) => f.id === targetId);
    if (index === -1) {
      res.status(404).json({ error: 'FAQ not found.' });
      return;
    }
    store.faqs[index] = sanitized;
    store.customized = true;
    writeDirectoryStore(store);
    res.json({ faq: sanitized });
  });

  app.delete('/api/admin/faqs/:id', requireAdminToken, (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const store = readDirectoryStore();
    const nextFaqs = store.faqs.filter((f) => f.id !== targetId);
    if (nextFaqs.length === store.faqs.length) {
      res.status(404).json({ error: 'FAQ not found.' });
      return;
    }
    store.faqs = nextFaqs;
    store.customized = true;
    writeDirectoryStore(store);
    res.json({ ok: true });
  });

  return app;
}

async function startServer(): Promise<void> {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

const isDirectExecution =
  !IS_VERCEL &&
  typeof process.argv[1] === 'string' &&
  path.basename(process.argv[1]).startsWith('server.');

if (isDirectExecution) {
  void startServer();
}
