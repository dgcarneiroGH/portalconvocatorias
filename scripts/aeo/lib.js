const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const DOCS = path.join(ROOT, 'docs');
const DATA = path.join(DOCS, 'data');
const REPORTS = path.join(DOCS, 'reports');
const SITE = 'https://portalconvocatorias.es';

function loadEnv() {
    const p = path.join(ROOT, '.env.aeo');
    if (!fs.existsSync(p)) return;
    fs.readFileSync(p, 'utf8').split(/\r?\n/).forEach(line => {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
        if (!m || line.trim().startsWith('#')) return;
        if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    });
}

function parseArgs(argv) {
    const out = { _: [] };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith('--')) {
            const next = argv[i + 1];
            if (next !== undefined && !next.startsWith('--')) {
                out[a.slice(2)] = next;
                i++;
            } else {
                out[a.slice(2)] = true;
            }
        } else {
            out._.push(a);
        }
    }
    return out;
}

function yymm(d = new Date()) {
    return String(d.getFullYear()).slice(-2) + String(d.getMonth() + 1).padStart(2, '0');
}

function iso(d) {
    return d.toISOString().slice(0, 10);
}

function window28(today = new Date()) {
    const end = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() - 3));
    const start = new Date(end.getTime() - 27 * 86400000);
    const prevEnd = new Date(start.getTime() - 86400000);
    const prevStart = new Date(prevEnd.getTime() - 27 * 86400000);
    return {
        current: { start: iso(start), end: iso(end) },
        previous: { start: iso(prevStart), end: iso(prevEnd) }
    };
}

function ensureDir(d) {
    fs.mkdirSync(d, { recursive: true });
}

function writeJson(file, obj) {
    ensureDir(path.dirname(file));
    fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
}

function readJson(file) {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

function b64url(buf) {
    return Buffer.from(buf).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function oauthToken() {
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'refresh_token',
            client_id: process.env.GOOGLE_OAUTH_CLIENT_ID,
            client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
            refresh_token: process.env.GOOGLE_OAUTH_REFRESH_TOKEN
        })
    });
    const j = await res.json();
    if (!res.ok) throw new Error(`Token OAuth: ${j.error_description || j.error || res.status} (repite npm run aeo:auth)`);
    return j.access_token;
}

async function googleToken(scope, opts = {}) {
    if (opts.preferOauth && process.env.GOOGLE_OAUTH_REFRESH_TOKEN) return oauthToken();
    const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (!keyPath || !fs.existsSync(keyPath)) {
        throw new Error('GOOGLE_APPLICATION_CREDENTIALS no definido o fichero inexistente (.env.aeo)');
    }
    const key = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64url(JSON.stringify({
        iss: key.client_email,
        scope,
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600
    }));
    const sig = crypto.createSign('RSA-SHA256').update(`${header}.${claim}`).sign(key.private_key);
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: `${header}.${claim}.${b64url(sig)}`
        })
    });
    const j = await res.json();
    if (!res.ok) throw new Error(`Token Google: ${j.error_description || j.error || res.status}`);
    return j.access_token;
}

async function postJson(url, token, body) {
    const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const j = await res.json();
    if (!res.ok) throw new Error(`${url.split('?')[0]} → ${j.error?.message || res.status}`);
    return j;
}

function csvEscape(v) {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(header, rows) {
    return [header.join(',')].concat(rows.map(r => header.map(h => csvEscape(r[h])).join(','))).join('\n') + '\n';
}

function parseCsv(text) {
    const rows = [];
    let row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
            if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
        } else if (c === '"') q = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(field); field = '';
            if (row.some(v => v.trim() !== '')) rows.push(row);
            row = [];
        } else field += c;
    }
    row.push(field);
    if (row.some(v => v.trim() !== '')) rows.push(row);
    if (!rows.length) return [];
    const header = rows[0].map(h => h.trim().replace(/^﻿/, ''));
    return rows.slice(1).map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}

function urlPath(u) {
    try { return new URL(u).pathname; } catch (e) { return u; }
}

function readGrants() {
    const dir = path.join(ROOT, 'content', 'grants');
    return fs.readdirSync(dir)
        .filter(f => f.endsWith('.md') && f !== '_index.md')
        .map(f => {
            const txt = fs.readFileSync(path.join(dir, f), 'utf8');
            const fm = (txt.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
            const get = k => ((fm.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1] || '').replace(/^["']|["']$/g, '').trim();
            return {
                slug: get('slug') || f.replace(/\.md$/, ''),
                title: get('title'),
                count: parseInt(get('count'), 10) || 0,
                published: get('publication_date'),
                updated: get('last_update_date'),
                orphan: /^_orphan:\s*true/m.test(fm)
            };
        })
        .filter(g => !g.orphan);
}

module.exports = {
    ROOT, DOCS, DATA, REPORTS, SITE,
    loadEnv, parseArgs, yymm, window28, ensureDir, writeJson, readJson,
    googleToken, postJson, toCsv, parseCsv, urlPath, readGrants
};
