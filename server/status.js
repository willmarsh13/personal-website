/**
 * GET /status: public JSON health report for uptime monitors and curious humans.
 *
 * Only reports what's safe to show anyone: no hostnames, IPs, env values or
 * connection strings. The database ping is cached so this endpoint can't be
 * used to hammer Atlas, and the route is rate limited on top of that.
 *
 * Always answers 200 while the process is up: the site works without the
 * database (only the guestbook needs it), so a down database is "degraded",
 * not "down". Monitors that care can check `checks.database.status`.
 */
const router = require('express').Router();
const {rateLimit} = require('express-rate-limit');
const {getDb} = require('./api/MongoClient');
const {getToggles} = require('./api/toggles');
const {version} = require('./package.json');

const startedAt = new Date();
const commit = (process.env.DD_GIT_COMMIT_SHA || '').slice(0, 7) || null;
const DB_CACHE_MS = 15 * 1000;
const DB_TIMEOUT_MS = 3000;

const limiter = rateLimit({windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false});

let dbCache = null; // {at, result}

function withTimeout(promise, ms) {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
    ]).finally(() => clearTimeout(timer));
}

async function checkDatabase() {
    if (dbCache && Date.now() - dbCache.at < DB_CACHE_MS) return dbCache.result;
    let result;
    if (!process.env.MONGODB_URI) {
        result = {status: 'not_configured'};
    } else {
        const t0 = Date.now();
        try {
            const db = await withTimeout(getDb(), DB_TIMEOUT_MS);
            await withTimeout(db.command({ping: 1}), DB_TIMEOUT_MS);
            result = {status: 'ok', latencyMs: Date.now() - t0};
        } catch (err) {
            // Log the detail server-side; the public response just says it's down.
            console.error('[status] database check failed:', err.message);
            result = {status: 'down'};
        }
    }
    result.checkedAt = new Date().toISOString();
    dbCache = {at: Date.now(), result};
    return result;
}

const mb = (bytes) => Math.round((bytes / 1024 / 1024) * 10) / 10;

router.get('/status', limiter, async (req, res) => {
    const database = await checkDatabase();
    const toggles = database.status === 'ok' ? await getToggles() : null;
    const {rss, heapUsed, heapTotal} = process.memoryUsage();

    res.set('Cache-Control', 'no-store');
    res.json({
        status: database.status === 'down' ? 'degraded' : 'ok',
        timestamp: new Date().toISOString(),
        startedAt: startedAt.toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        version,
        commit,
        environment: process.env.NODE_ENV || 'development',
        checks: {
            server: {status: 'ok'},
            database,
        },
        features: toggles
            ? Object.fromEntries(Object.entries(toggles).map(([k, v]) => [k, v.enabled]))
            : null,
        memoryMB: {rss: mb(rss), heapUsed: mb(heapUsed), heapTotal: mb(heapTotal)},
    });
});

module.exports = router;
