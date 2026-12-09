const fs = require('fs');
const path = require('path');
const readline = require('readline');
const lib = require('./lib');

const BOTS = [
    ['GPTBot', /GPTBot/i], ['OAI-SearchBot', /OAI-SearchBot/i], ['ChatGPT-User', /ChatGPT-User/i],
    ['PerplexityBot', /PerplexityBot/i], ['Perplexity-User', /Perplexity-User/i],
    ['ClaudeBot', /ClaudeBot/i], ['Claude-SearchBot', /Claude-SearchBot/i], ['Claude-User', /Claude-User/i],
    ['Googlebot', /Googlebot/i], ['Bingbot', /bingbot/i], ['Bytespider', /Bytespider/i], ['Meta-ExternalAgent', /meta-externalagent/i]
];
const AI = new Set(['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Perplexity-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'Bytespider', 'Meta-ExternalAgent']);

function pathOf(line) {
    const m = line.match(/"(?:GET|HEAD)\s+(\/[^\s"?]*)/) || line.match(/"(?:path|url|uri)"\s*:\s*"(?:https?:\/\/[^/"]+)?(\/[^"?]*)/i);
    return m ? m[1] : null;
}

async function run(opts = {}) {
    lib.loadEnv();
    const file = opts.logs || process.env.AEO_LOG_FILE;
    if (!file || !fs.existsSync(file)) {
        return { skipped: true, summary: 'Bots IA: sin fichero de logs (--logs <ruta> o AEO_LOG_FILE)' };
    }
    const bots = {};
    let lines = 0;
    const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
        lines++;
        const hit = BOTS.find(([, re]) => re.test(line));
        if (!hit) continue;
        const b = bots[hit[0]] || (bots[hit[0]] = { hits: 0, ai: AI.has(hit[0]), paths: {} });
        b.hits++;
        const p = pathOf(line);
        if (p) b.paths[p] = (b.paths[p] || 0) + 1;
    }
    Object.values(bots).forEach(b => {
        b.topPaths = Object.entries(b.paths).sort((x, y) => y[1] - x[1]).slice(0, 10).map(([p, n]) => ({ path: p, hits: n }));
        delete b.paths;
    });
    const out = { generated: new Date().toISOString(), source: path.basename(file), lines, bots };
    const dest = path.join(lib.DATA, `${opts.month || lib.yymm()}_bots.json`);
    lib.writeJson(dest, out);
    const aiHits = Object.values(bots).filter(b => b.ai).reduce((a, b) => a + b.hits, 0);
    return { file: dest, summary: `Bots IA: ${aiHits} hits de bots IA en ${lines} líneas` };
}

module.exports = { run };

if (require.main === module) {
    run(lib.parseArgs(process.argv.slice(2)))
        .then(r => console.log(r.summary, r.file ? '→ ' + r.file : ''))
        .catch(e => { console.error('bots:', e.message); process.exit(1); });
}
