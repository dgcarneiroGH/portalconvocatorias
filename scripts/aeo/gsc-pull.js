const path = require('path');
const lib = require('./lib');

async function query(token, site, range, dimensions) {
    const url = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
    const j = await lib.postJson(url, token, {
        startDate: range.start, endDate: range.end, dimensions, rowLimit: 5000, dataState: 'final'
    });
    return j.rows || [];
}

function sum(rows) {
    const imp = rows.reduce((a, r) => a + r.impressions, 0);
    const clk = rows.reduce((a, r) => a + r.clicks, 0);
    return { impressions: imp, clicks: clk };
}

async function run(opts = {}) {
    lib.loadEnv();
    const site = process.env.GSC_SITE;
    if (!site) throw new Error('GSC_SITE no definido (.env.aeo), p. ej. sc-domain:portalconvocatorias.es');
    const token = await lib.googleToken('https://www.googleapis.com/auth/webmasters.readonly', { preferOauth: true });
    const w = lib.window28();
    const [pagesCur, pagesPrev, queriesCur] = await Promise.all([
        query(token, site, w.current, ['page']),
        query(token, site, w.previous, ['page']),
        query(token, site, w.current, ['query', 'page'])
    ]);
    const pages = r => r.map(x => ({
        path: lib.urlPath(x.keys[0]), impressions: x.impressions, clicks: x.clicks,
        ctr: x.ctr, position: +x.position.toFixed(1)
    }));
    const out = {
        generated: new Date().toISOString(),
        window: w,
        totals: { current: sum(pagesCur), previous: sum(pagesPrev) },
        pages: pages(pagesCur),
        pagesPrevious: pages(pagesPrev),
        queries: queriesCur.map(x => ({
            query: x.keys[0], path: lib.urlPath(x.keys[1]), impressions: x.impressions,
            clicks: x.clicks, position: +x.position.toFixed(1)
        }))
    };
    const file = path.join(lib.DATA, `${opts.month || lib.yymm()}_gsc.json`);
    lib.writeJson(file, out);
    return { file, summary: `GSC: ${out.totals.current.impressions} impresiones, ${out.totals.current.clicks} clics, ${out.pages.length} páginas` };
}

module.exports = { run };

if (require.main === module) {
    run(lib.parseArgs(process.argv.slice(2)))
        .then(r => console.log(r.summary, '→', r.file))
        .catch(e => { console.error('gsc-pull:', e.message); process.exit(1); });
}
