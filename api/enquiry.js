import crypto from 'crypto';
import { applyCors } from './_lib/cors.js';
import { schemas, validate } from './_lib/validate.js';

// Admissions enquiry form (replaces the ExtraEdge form-8 widget).
//   GET  /api/enquiry  -> a fresh captcha: { svg, token }
//   POST /api/enquiry  -> validates the enquiry + captcha, then forwards it to a
//                         Google Sheet through a Google Apps Script Web App.
//
// Env:
//   ENQUIRY_LEADS_WEBHOOK_URL  the Apps Script Web App URL (".../exec") — required
//   ENQUIRY_LEADS_SECRET       optional shared secret, checked by the Apps Script
//   CAPTCHA_SECRET             optional; falls back to JWT_SECRET

const CAPTCHA_TTL_MS = 10 * 60 * 1000;
const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I lookalikes
const CAPTCHA_LENGTH = 5;

// Tiny stroke font (10 × 14 grid). Characters are drawn as paths so the answer
// never appears as readable text in the SVG a bot receives.
const GLYPHS = {
    A: [[[0, 14], [5, 0], [10, 14]], [[2, 9], [8, 9]]],
    B: [[[0, 0], [0, 14], [7, 14], [10, 11], [7, 7], [0, 7]], [[0, 0], [7, 0], [9, 2], [9, 5], [7, 7]]],
    C: [[[10, 2], [8, 0], [2, 0], [0, 2], [0, 12], [2, 14], [8, 14], [10, 12]]],
    D: [[[0, 0], [0, 14], [6, 14], [10, 10], [10, 4], [6, 0], [0, 0]]],
    E: [[[10, 0], [0, 0], [0, 14], [10, 14]], [[0, 7], [7, 7]]],
    F: [[[10, 0], [0, 0], [0, 14]], [[0, 7], [7, 7]]],
    G: [[[10, 2], [8, 0], [2, 0], [0, 2], [0, 12], [2, 14], [8, 14], [10, 12], [10, 8], [6, 8]]],
    H: [[[0, 0], [0, 14]], [[10, 0], [10, 14]], [[0, 7], [10, 7]]],
    J: [[[10, 0], [10, 11], [7, 14], [3, 14], [0, 11]]],
    K: [[[0, 0], [0, 14]], [[10, 0], [0, 8]], [[3, 6], [10, 14]]],
    L: [[[0, 0], [0, 14], [10, 14]]],
    M: [[[0, 14], [0, 0], [5, 8], [10, 0], [10, 14]]],
    N: [[[0, 14], [0, 0], [10, 14], [10, 0]]],
    P: [[[0, 14], [0, 0], [8, 0], [10, 2], [10, 5], [8, 7], [0, 7]]],
    Q: [[[2, 0], [8, 0], [10, 2], [10, 12], [8, 14], [2, 14], [0, 12], [0, 2], [2, 0]], [[6, 10], [10, 15]]],
    R: [[[0, 14], [0, 0], [8, 0], [10, 2], [10, 5], [8, 7], [0, 7]], [[4, 7], [10, 14]]],
    S: [[[10, 2], [8, 0], [2, 0], [0, 2], [0, 5], [2, 7], [8, 7], [10, 9], [10, 12], [8, 14], [2, 14], [0, 12]]],
    T: [[[0, 0], [10, 0]], [[5, 0], [5, 14]]],
    U: [[[0, 0], [0, 12], [2, 14], [8, 14], [10, 12], [10, 0]]],
    V: [[[0, 0], [5, 14], [10, 0]]],
    W: [[[0, 0], [2, 14], [5, 6], [8, 14], [10, 0]]],
    X: [[[0, 0], [10, 14]], [[10, 0], [0, 14]]],
    Y: [[[0, 0], [5, 7], [10, 0]], [[5, 7], [5, 14]]],
    Z: [[[0, 0], [10, 0], [0, 14], [10, 14]]],
    2: [[[0, 2], [2, 0], [8, 0], [10, 2], [10, 5], [0, 14], [10, 14]]],
    3: [[[0, 1], [2, 0], [8, 0], [10, 2], [10, 5], [8, 7], [3, 7]], [[8, 7], [10, 9], [10, 12], [8, 14], [2, 14], [0, 13]]],
    4: [[[8, 14], [8, 0], [0, 10], [10, 10]]],
    5: [[[10, 0], [0, 0], [0, 6], [7, 6], [10, 9], [10, 12], [8, 14], [2, 14], [0, 12]]],
    6: [[[9, 1], [7, 0], [3, 0], [0, 3], [0, 12], [2, 14], [8, 14], [10, 12], [10, 9], [8, 7], [0, 7]]],
    7: [[[0, 0], [10, 0], [4, 14]]],
    8: [[[2, 7], [0, 5], [0, 2], [2, 0], [8, 0], [10, 2], [10, 5], [8, 7], [2, 7], [0, 9], [0, 12], [2, 14], [8, 14], [10, 12], [10, 9], [8, 7]]],
    9: [[[10, 7], [2, 7], [0, 5], [0, 2], [2, 0], [8, 0], [10, 2], [10, 11], [7, 14], [2, 14]]],
};

const getSecret = () => process.env.CAPTCHA_SECRET || process.env.JWT_SECRET || '';

const sign = (data) => crypto.createHmac('sha256', getSecret()).update(data).digest('hex');

function makeCaptcha() {
    const answer = Array.from({ length: CAPTCHA_LENGTH }, () => CAPTCHA_CHARS[crypto.randomInt(CAPTCHA_CHARS.length)]).join('');
    const exp = Date.now() + CAPTCHA_TTL_MS;
    const nonce = crypto.randomBytes(8).toString('hex');
    const token = `${exp}.${nonce}.${sign(`${exp}.${nonce}.${answer}`)}`;

    const w = 150, h = 50;
    const rnd = (min, max) => min + crypto.randomInt(Math.max(1, max - min));
    const jit = (amt) => (crypto.randomInt(2001) / 1000 - 1) * amt; // ±amt
    const f = (n) => n.toFixed(1);

    let noise = '';
    for (let i = 0; i < 4; i++) {
        noise += `<path d="M${rnd(0, w)} ${rnd(0, h)} Q${rnd(0, w)} ${rnd(0, h)} ${rnd(0, w)} ${rnd(0, h)}" fill="none" stroke="rgba(255,255,255,0.${rnd(15, 30)})" stroke-width="${rnd(1, 3)}"/>`;
    }
    for (let i = 0; i < 30; i++) {
        noise += `<circle cx="${rnd(0, w)}" cy="${rnd(0, h)}" r="1" fill="rgba(255,255,255,0.3)"/>`;
    }

    const chars = answer.split('').map((c, i) => {
        const s = 1.75 + jit(0.15);
        const ox = 12 + i * 27 + jit(2), oy = 12 + jit(3);
        const rot = jit(12), cx = ox + 5 * s, cy = oy + 7 * s;
        const d = GLYPHS[c].map((stroke) => stroke
            .map(([x, y], k) => `${k ? 'L' : 'M'}${f(ox + (x + jit(0.6)) * s)} ${f(oy + (y + jit(0.6)) * s)}`)
            .join('')).join('');
        const color = i % 2 ? '#ffffff' : '#ff4d4d';
        return `<path d="${d}" transform="rotate(${f(rot)} ${f(cx)} ${f(cy)})" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${noise}${chars}</svg>`;
    return { svg, token };
}

function checkCaptcha(token, input) {
    if (typeof token !== 'string' || typeof input !== 'string') return false;
    const [exp, nonce, mac] = token.split('.');
    if (!exp || !nonce || !mac || Number(exp) < Date.now()) return false;
    const expected = sign(`${exp}.${nonce}.${input.trim().toUpperCase()}`);
    const a = Buffer.from(mac, 'hex'), b = Buffer.from(expected, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function handler(req, res) {
    if (applyCors(req, res, 'GET, POST, OPTIONS')) return res.status(200).end();

    if (!getSecret()) {
        console.error('API /enquiry: CAPTCHA_SECRET or JWT_SECRET must be set');
        return res.status(500).json({ error: 'Form is not configured' });
    }

    if (req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(makeCaptcha());
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const v = validate(schemas.enquiry.create, req.body);
    if (!v.ok) return res.status(400).json({ error: 'Please check the highlighted fields', details: v.errors });

    const { captcha, captchaToken, website, ...lead } = v.data;

    // Honeypot: real users never see or fill the "website" field.
    if (website) return res.status(200).json({ success: true });

    if (!checkCaptcha(captchaToken, captcha)) {
        return res.status(400).json({ error: 'The captcha text did not match. Please try the new one.', details: { captcha: ['Incorrect captcha'] } });
    }

    const webhookUrl = process.env.ENQUIRY_LEADS_WEBHOOK_URL;
    if (!webhookUrl) {
        console.error('API /enquiry: ENQUIRY_LEADS_WEBHOOK_URL is not set');
        return res.status(500).json({ error: 'Form is not configured' });
    }

    try {
        const payload = {
            ...lead,
            secret: process.env.ENQUIRY_LEADS_SECRET || '',
            submittedAt: new Date().toISOString(),
        };

        const upstream = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const text = await upstream.text().catch(() => '');
        let body = {};
        try { body = JSON.parse(text); } catch { /* Apps Script may return HTML on error */ }

        if (!upstream.ok || body.ok === false) {
            console.error('Enquiry webhook error:', upstream.status, text.slice(0, 500));
            return res.status(502).json({ error: 'Could not save your enquiry, please try again' });
        }

        return res.status(200).json({ success: true });
    } catch (err) {
        console.error('API /enquiry error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
}
