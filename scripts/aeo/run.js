const path = require('path');
const { spawnSync } = require('child_process');
const lib = require('./lib');

const args = lib.parseArgs(process.argv.slice(2));
const month = args.month || lib.yymm();
const quarter = !!args.quarter || [3, 6, 9, 12].includes(new Date().getMonth() + 1);

async function step(name, fn) {
    process.stdout.write(`• ${name}… `);
    try {
        const r = await fn();
        console.log(r.summary);
        return { ok: !r.skipped };
    } catch (e) {
        console.log(`OMITIDO (${e.message})`);
        return { ok: false, error: e.message };
    }
}

function npm(script) {
    const r = spawnSync('npm', ['run', script], { cwd: lib.ROOT, shell: true, encoding: 'utf8' });
    return r.status;
}

(async () => {
    lib.loadEnv();
    console.log(`AEO ${month}${quarter ? ' (trimestral)' : ''}\n`);
    const o = { month, force: args.force, logs: args.logs };
    await step('SERP Brave', () => require('./serp-check').run(o));
    await step('Search Console', () => require('./gsc-pull').run(o));
    await step('GA4', () => require('./ga4-pull').run(o));
    await step('Bots IA (logs Netlify)', () => require('./bots').run(o));
    if (!args['skip-check']) {
        const checks = {};
        process.stdout.write('• Build + verificaciones (npm run check, audit-aeo)… ');
        checks.check = npm('check');
        checks['audit-aeo'] = npm('audit-aeo');
        lib.writeJson(path.join(lib.DATA, `${month}_checks.json`), checks);
        console.log(`check=${checks.check} audit-aeo=${checks['audit-aeo']}`);
    }
    const rep = require('./report').run({ month, quarter });
    console.log(`\n${rep.summary}\n${rep.alerts} alertas · ${rep.actions} acciones propuestas`);
})();
