const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const PORTAL = 'portalconvocatorias.es';
const HEADER = ['query', 'priority', 'type', 'date_checked', 'appears', 'is_cited', 'position', 'competitors_cited', 'our_url', 'notes'];

const host = u => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return null; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function brave(q, key) {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=10&country=es&search_lang=es`;
    for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(url, { headers: { 'X-Subscription-Token': key, Accept: 'application/json' } });
        if (res.status === 429) { await sleep(2500); continue; }
        if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
        return res.json();
    }
    throw new Error('Brave: límite de tasa');
}

function extract(row, json) {
    const results = (json.web?.results || []).slice(0, 10);
    const urls = results.map(r => r.url).filter(Boolean);
    const seen = [...new Set(urls.map(host).filter(Boolean))];
    const idx = urls.findIndex(u => host(u) === PORTAL);
    const ok = urls.length >= 3;
    const others = seen.filter(d => d !== PORTAL);
    let notes;
    if (!ok) notes = 'Búsqueda fallida o sin resultados suficientes';
    else if (idx >= 0) notes = `Título: ${results[idx].title}`;
    else notes = `Dominan: ${others.slice(0, 3).join(', ')}`;
    return {
        query: row.query, priority: row.priority, type: row.type,
        appears: idx >= 0 ? 'si' : 'no',
        is_cited: 'no',
        position: idx >= 0 ? `${idx + 1}ª` : 'no',
        competitors_cited: ok ? others.slice(0, 10).join('; ') || 'Ninguno' : 'Ninguno',
        our_url: idx >= 0 ? urls[idx] : 'no',
        notes
    };
}

async function run(opts = {}) {
    lib.loadEnv();
    const key = process.env.BRAVE_API_KEY;
    if (!key) throw new Error('BRAVE_API_KEY no definido (.env.aeo)');
    const month = opts.month || lib.yymm();
    const out = path.join(lib.DOCS, `${month}_aeo_tracking.csv`);
    if (fs.existsSync(out) && !opts.force) {
        return { file: out, summary: `SERP: ${path.basename(out)} ya existe (usa --force para rehacerlo)`, skipped: true };
    }
    const queries = lib.parseCsv(fs.readFileSync(path.join(lib.DOCS, 'aeo_tracking_template.csv'), 'utf8'));
    const d = new Date();
    const date = [d.getDate(), d.getMonth() + 1].map(n => String(n).padStart(2, '0')).join('/') + '/' + String(d.getFullYear()).slice(-2);
    const rows = [];
    for (const q of queries) {
        let r;
        try {
            r = extract(q, await brave(q.query, key));
        } catch (e) {
            r = { query: q.query, priority: q.priority, type: q.type, appears: 'no', is_cited: 'no', position: 'no', competitors_cited: 'Ninguno', our_url: 'no', notes: `Búsqueda fallida: ${e.message}` };
        }
        rows.push(Object.assign(r, { date_checked: date }));
        await sleep(1100);
    }
    fs.writeFileSync(out, lib.toCsv(HEADER, rows));
    const hits = rows.filter(r => r.appears === 'si').length;
    const failed = rows.filter(r => r.notes.startsWith('Búsqueda fallida')).length;
    return { file: out, summary: `SERP: ${rows.length} queries, ${hits} apariciones${failed ? `, ${failed} fallidas` : ''}` };
}

module.exports = { run };

if (require.main === module) {
    run(lib.parseArgs(process.argv.slice(2)))
        .then(r => console.log(r.summary, '→', r.file))
        .catch(e => { console.error('serp-check:', e.message); process.exit(1); });
}
