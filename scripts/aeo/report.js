const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const lib = require('./lib');

const delta = (a, b) => (b === undefined || b === null ? '—' : `${a - b >= 0 ? '+' : ''}${a - b}`);
const pct = (n, t) => (t ? ((n / t) * 100).toFixed(1) + '%' : '—');

function prevMonths(month, n) {
    const out = [];
    let yy = +month.slice(0, 2), mm = +month.slice(2);
    for (let i = 0; i < n; i++) {
        mm--;
        if (mm === 0) { mm = 12; yy--; }
        out.push(String(yy).padStart(2, '0') + String(mm).padStart(2, '0'));
    }
    return out;
}

function serpSummary(month) {
    const file = path.join(lib.DOCS, `${month}_aeo_tracking.csv`);
    if (!fs.existsSync(file)) return null;
    const r = spawnSync(process.execPath, [path.join(lib.ROOT, 'scripts', 'aeo-summary.js'), '--json', '--file', file], { encoding: 'utf8' });
    if (r.status !== 0) return null;
    return JSON.parse(r.stdout);
}

function freshness(grants) {
    const dates = grants.map(g => g.updated).filter(Boolean).sort();
    const last = dates[dates.length - 1];
    const age = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : null;
    return { last, age, pages: grants.length, activeGrants: grants.reduce((a, g) => a + g.count, 0) };
}

function actions(gsc, ga4, grants, sitemapPaths) {
    const list = [];
    const grantPaths = new Map(grants.map(g => [`/${g.slug}/`, g]));
    if (gsc) {
        const pages = gsc.pages.filter(p => grantPaths.has(p.path));
        pages.filter(p => p.impressions >= 20 && p.position > 8 && p.position <= 20)
            .sort((a, b) => b.impressions - a.impressions).slice(0, 3).forEach(p => list.push({
                w: p.impressions,
                t: `Empujar a página 1: ${p.path} (pos ${p.position}, ${p.impressions} imp). Refuerza title/H1 con la query exacta, añade enlaces internos desde su región y sector.`
            }));
        pages.filter(p => p.impressions >= 30 && p.position <= 10 && p.ctr < 0.03)
            .sort((a, b) => b.impressions - a.impressions).slice(0, 2).forEach(p => list.push({
                w: p.impressions,
                t: `CTR bajo: ${p.path} (pos ${p.position}, CTR ${(p.ctr * 100).toFixed(1)}%). Reescribe title y meta description.`
            }));
        const seenPaths = new Set(gsc.pages.map(p => p.path));
        const cutoff = Date.now() - 60 * 86400000;
        const dark = grants.filter(g => g.published && new Date(g.published).getTime() < cutoff && !seenPaths.has(`/${g.slug}/`));
        if (dark.length) list.push({
            w: dark.length,
            t: `${dark.length} fichas con más de 60 días sin ninguna impresión (ej. ${dark.slice(0, 3).map(g => g.slug).join(', ')}). Revisa indexación en GSC e enlazado interno.`
        });
        const byQuery = {};
        gsc.queries.forEach(q => {
            const g = byQuery[q.query] || (byQuery[q.query] = { query: q.query, impressions: 0, paths: [], best: 99 });
            g.impressions += q.impressions;
            g.paths.push(q.path);
            g.best = Math.min(g.best, q.position);
        });
        Object.values(byQuery).filter(g => g.impressions >= 20 && g.best > 20)
            .sort((a, b) => b.impressions - a.impressions).slice(0, 3).forEach(g => list.push({
                w: g.impressions,
                t: g.paths.length > 1
                    ? `Canibalización: "${g.query}" (${g.impressions} imp, mejor pos ${g.best}) reparte ${g.paths.length} páginas (${g.paths.slice(0, 3).join(', ')}). Crea una página/hub propio y enlázalo desde todas.`
                    : `Oportunidad: "${g.query}" (${g.impressions} imp, mejor pos ${g.best}, aterriza en ${g.paths[0]}). Valora ficha propia o refuerzo del contenido.`
            }));
        const generic = Object.values(byQuery).filter(g => g.impressions >= 40 && g.query.split(' ').length <= 3 && g.paths.some(p => p.includes('-espana-')));
        generic.slice(0, 1).forEach(g => list.push({
            w: g.impressions,
            t: `Query genérica "${g.query}" (${g.impressions} imp) aterriza en una ficha sectorial (${g.paths[0]}). Optimiza el hub de beneficiario (/para/...) para esa query.`
        }));
        const under = gsc.pages.filter(p => p.path.includes('_'));
        if (under.length) list.push({
            w: under.reduce((a, p) => a + p.impressions, 0) / 2,
            t: `${under.length} páginas con guion bajo en la URL (${under.reduce((a, p) => a + p.impressions, 0)} imp): corrige el slug en el pipeline (_ → -) y añade 301.`
        });
    }
    if (ga4 && ga4.aiEventsBySource.length) {
        const top = ga4.aiEventsBySource.sort((a, b) => b.events - a.events)[0];
        list.push({ w: top.events, t: `Referral IA desde ${top.source} aterrizando en ${top.path}: protege y mejora esa página (respuesta rápida, FAQ, datos frescos).` });
    }
    return list.sort((a, b) => b.w - a.w).slice(0, 5).map(a => a.t);
}

function run(opts = {}) {
    const month = opts.month || lib.yymm();
    const quarter = !!opts.quarter;
    const gsc = lib.readJson(path.join(lib.DATA, `${month}_gsc.json`));
    const ga4 = lib.readJson(path.join(lib.DATA, `${month}_ga4.json`));
    const bots = lib.readJson(path.join(lib.DATA, `${month}_bots.json`));
    const checks = lib.readJson(path.join(lib.DATA, `${month}_checks.json`));
    const serp = serpSummary(month);
    const grants = lib.readGrants();
    const fresh = freshness(grants);
    const L = [];

    L.push(`# Informe AEO ${month} — generado ${new Date().toISOString().slice(0, 10)}`);
    L.push('');
    const alerts = [];
    if (fresh.age === null || fresh.age > 3) alerts.push(`Pipeline de contenido parado: última actualización ${fresh.last || 'desconocida'} (${fresh.age ?? '?'} días). Relanzarlo antes que cualquier otra mejora.`);
    if (checks) ['check', 'audit-aeo'].forEach(k => { if (checks[k] !== 0) alerts.push(`\`npm run ${k}\` falló (exit ${checks[k]}). Corregir antes de desplegar.`); });
    if (serp) {
        const w = serp.warnings;
        const n = w.ourUrlOutsideSitemap.length + w.selfCompetitor.length + w.badDomainFormat.length + w.appearsWithoutUrl.length;
        if (n) alerts.push(`El CSV SERP tiene ${n} avisos de validación (ver aeo-summary).`);
    }
    if (!gsc) alerts.push('Sin datos de Search Console este mes (revisa credenciales).');
    L.push('## Alertas');
    L.push('');
    L.push(alerts.length ? alerts.map(a => `- ⚠ ${a}`).join('\n') : '- Ninguna.');
    L.push('');

    L.push('## Acciones prioritarias (elige 1-2)');
    L.push('');
    const acts = actions(gsc, ga4, grants);
    L.push(acts.length ? acts.map((a, i) => `${i + 1}. ${a}`).join('\n') : '1. Sin señal accionable en GSC/GA4. Si llevas 2 meses así, dedica el mes a terceras partes (menciones, directorios, prensa local).');
    L.push('');

    L.push('## KPIs');
    L.push('');
    L.push('| Métrica | Ahora | Anterior | Δ |');
    L.push('|---|---|---|---|');
    if (gsc) {
        const c = gsc.totals.current, p = gsc.totals.previous;
        L.push(`| GSC impresiones (28 d) | ${c.impressions} | ${p.impressions} | ${delta(c.impressions, p.impressions)} |`);
        L.push(`| GSC clics (28 d) | ${c.clicks} | ${p.clicks} | ${delta(c.clicks, p.clicks)} |`);
    }
    if (serp) {
        const prev = serp.previous;
        L.push(`| SERP Brave (radar, ${serp.checks} queries) | ${serp.appears} | ${prev ? prev.appears : '—'} | ${delta(serp.appears, prev && prev.appears)} |`);
        L.push(`| SERP long-tail | ${serp.longtail.appears}/${serp.longtail.total} | | |`);
        L.push(`| SERP head | ${serp.head.appears}/${serp.head.total} | | |`);
    }
    if (ga4) {
        L.push(`| GA4 eventos ai_referral | ${ga4.aiReferralEvents} | | (n<10: solo absolutos) |`);
        L.push(`| GA4 sesiones desde IA / engaged | ${ga4.aiSessions} / ${ga4.aiEngagedSessions} | | |`);
        L.push(`| GA4 sesiones orgánicas | ${ga4.organicSessions} | | peso IA ${pct(ga4.aiSessions, ga4.organicSessions)} |`);
    }
    if (bots) {
        const ai = Object.entries(bots.bots).filter(([, b]) => b.ai);
        L.push(`| Hits bots IA (logs Netlify) | ${ai.reduce((a, [, b]) => a + b.hits, 0)} | | ${ai.map(([n, b]) => `${n} ${b.hits}`).join(', ') || 'ninguno'} |`);
    }
    L.push(`| Fichas / ayudas activas | ${fresh.pages} / ${fresh.activeGrants} | | última act. ${fresh.last} |`);
    L.push('');

    if (gsc) {
        L.push('## Search Console — top páginas');
        L.push('');
        L.push('| Página | Impr. | Clics | Pos. |');
        L.push('|---|---|---|---|');
        gsc.pages.sort((a, b) => b.impressions - a.impressions).slice(0, 10)
            .forEach(p => L.push(`| ${p.path} | ${p.impressions} | ${p.clicks} | ${p.position} |`));
        L.push('');
    }
    if (gsc) {
        const lt = new Set(grants.map(g => `/${g.slug}/`));
        const ranked = gsc.pages.filter(p => lt.has(p.path));
        const top10 = ranked.filter(p => p.position <= 10 && p.impressions >= 10).sort((a, b) => b.impressions - a.impressions).slice(0, 5);
        const cand = ranked.filter(p => p.position > 10 && p.impressions >= 40).sort((a, b) => b.impressions - a.impressions).slice(0, 5);
        L.push('## Rotación de long-tail (GSC)');
        L.push('');
        L.push('Consolidadas en top 10 (pasar a mantenimiento): ' + (top10.map(p => `${p.path} (pos ${p.position}, ${p.impressions} imp)`).join(' ; ') || 'ninguna'));
        L.push('');
        L.push('Candidatas a long-tail (más impresiones, aún fuera del top 10): ' + (cand.map(p => `${p.path} (pos ${p.position}, ${p.impressions} imp)`).join(' ; ') || 'ninguna'));
        L.push('');
    }
    if (serp) {
        L.push('## SERP — competidores dominantes');
        L.push('');
        L.push(serp.topDomains.slice(0, 8).map(d => `${d.domain} (${d.mentions})`).join(' · ') || 'Sin datos');
        L.push('');
        const gained = Object.entries(serp.queries).filter(([, q]) => q.appears > 0).map(([q]) => q);
        L.push(`Queries con aparición: ${gained.length ? gained.join(' ; ') : 'ninguna'}`);
        L.push('');
    }

    if (quarter) {
        L.push('## Tendencia trimestral');
        L.push('');
        L.push('| Mes | GSC impr. | GSC clics | SERP apariciones | Eventos ai_referral | Hits bots IA |');
        L.push('|---|---|---|---|---|---|');
        [month, ...prevMonths(month, 2)].reverse().forEach(m => {
            const g = lib.readJson(path.join(lib.DATA, `${m}_gsc.json`));
            const a = lib.readJson(path.join(lib.DATA, `${m}_ga4.json`));
            const b = lib.readJson(path.join(lib.DATA, `${m}_bots.json`));
            const s = serpSummary(m);
            const bh = b ? Object.values(b.bots).filter(x => x.ai).reduce((acc, x) => acc + x.hits, 0) : '—';
            L.push(`| ${m} | ${g ? g.totals.current.impressions : '—'} | ${g ? g.totals.current.clicks : '—'} | ${s ? s.appears : '—'} | ${a ? a.aiReferralEvents : '—'} | ${bh} |`);
        });
        L.push('');
        L.push('Regla de decisión: si GSC y long-tail no suben tras 2 meses de mejoras, el cuello de botella es autoridad → dedica este trimestre a terceras partes.');
        L.push('');
        L.push('## Checklist manual trimestral (≈20 min)');
        L.push('');
        L.push('- [ ] Search Console → Indexación: ¿errores nuevos o páginas excluidas?');
        L.push('- [ ] Bing Webmaster → cobertura y sitemap');
        L.push('- [ ] Revisar `/metodologia/` y `/preguntas-frecuentes/` si cambió el pipeline');
        L.push('- [ ] Terceras partes: 1 acción concreta (directorio, mención en prensa local, enlace de organismo/asociación) y anotar cuál');
        L.push('- [ ] Elegir 1-2 mejoras técnicas AEO para el trimestre');
        L.push('');
    }

    L.push('## Cierre');
    L.push('');
    L.push(`- Queries SERP: ${serp ? `${serp.appears}/${serp.checks} aparecen (${pct(serp.appears, serp.checks)})` : 'sin datos'} | long-tail ${serp ? `${serp.longtail.appears}/${serp.longtail.total}` : '—'}`);
    L.push(`- GSC: ${gsc ? `${gsc.totals.current.impressions} impresiones, ${gsc.totals.current.clicks} clics` : 'sin datos'}`);
    L.push(`- GA4: ${ga4 ? `${ga4.aiReferralEvents} eventos ai_referral` : 'sin datos'}`);
    L.push(`- Pipeline: última actualización ${fresh.last} (${fresh.age} días)`);
    L.push('- Acción del mes: _(anota aquí qué hiciste)_');
    L.push('');

    const out = path.join(lib.REPORTS, `${month}.md`);
    lib.ensureDir(lib.REPORTS);
    fs.writeFileSync(out, L.join('\n'));
    return { file: out, summary: `Informe → ${out}`, alerts: alerts.length, actions: acts.length };
}

module.exports = { run };

if (require.main === module) {
    const r = run(lib.parseArgs(process.argv.slice(2)));
    console.log(r.summary);
}
