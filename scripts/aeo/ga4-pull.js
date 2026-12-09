const path = require('path');
const lib = require('./lib');

const AI_SOURCES = 'chatgpt|openai|perplexity|claude\\.ai|gemini\\.google|copilot\\.microsoft|you\\.com|phind|kagi|poe\\.com|mistral|huggingface|duckduckgo';

async function report(token, prop, body) {
    const j = await lib.postJson(`https://analyticsdata.googleapis.com/v1beta/properties/${prop}:runReport`, token, body);
    return (j.rows || []).map(r => [
        ...r.dimensionValues.map(d => d.value),
        ...r.metricValues.map(m => Number(m.value))
    ]);
}

async function run(opts = {}) {
    lib.loadEnv();
    const prop = process.env.GA4_PROPERTY_ID;
    if (!prop) throw new Error('GA4_PROPERTY_ID no definido (.env.aeo)');
    const token = await lib.googleToken('https://www.googleapis.com/auth/analytics.readonly', { preferOauth: true });
    const w = lib.window28();
    const dateRanges = [{ startDate: w.current.start, endDate: w.current.end }];
    const evFilter = { filter: { fieldName: 'eventName', stringFilter: { value: 'ai_referral' } } };

    const [events, aiSessions, organic] = await Promise.all([
        report(token, prop, {
            dateRanges, dimensions: [{ name: 'customEvent:source' }, { name: 'customEvent:path' }],
            metrics: [{ name: 'eventCount' }], dimensionFilter: evFilter, limit: 200
        }).catch(e => {
            if (/customEvent|dimension/i.test(e.message)) throw new Error(`${e.message} (¿dimensiones personalizadas con parámetros source/path creadas en GA4?)`);
            throw e;
        }),
        report(token, prop, {
            dateRanges, dimensions: [{ name: 'sessionSource' }, { name: 'landingPage' }],
            metrics: [{ name: 'sessions' }, { name: 'engagedSessions' }],
            dimensionFilter: { filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'PARTIAL_REGEXP', value: AI_SOURCES } } },
            limit: 200
        }),
        report(token, prop, {
            dateRanges, dimensions: [{ name: 'sessionDefaultChannelGroup' }],
            metrics: [{ name: 'sessions' }],
            dimensionFilter: { filter: { fieldName: 'sessionDefaultChannelGroup', stringFilter: { value: 'Organic Search' } } }
        })
    ]);

    const out = {
        generated: new Date().toISOString(),
        window: w.current,
        aiReferralEvents: events.reduce((a, r) => a + r[2], 0),
        aiEventsBySource: events.map(r => ({ source: r[0], path: r[1], events: r[2] })),
        aiSessions: aiSessions.reduce((a, r) => a + r[2], 0),
        aiEngagedSessions: aiSessions.reduce((a, r) => a + r[3], 0),
        aiSessionsBySource: aiSessions.map(r => ({ source: r[0], landing: r[1], sessions: r[2], engaged: r[3] })),
        organicSessions: organic.reduce((a, r) => a + r[1], 0)
    };
    const file = path.join(lib.DATA, `${opts.month || lib.yymm()}_ga4.json`);
    lib.writeJson(file, out);
    return { file, summary: `GA4: ${out.aiReferralEvents} eventos ai_referral, ${out.aiSessions} sesiones desde IA, ${out.organicSessions} orgánicas` };
}

module.exports = { run };

if (require.main === module) {
    run(lib.parseArgs(process.argv.slice(2)))
        .then(r => console.log(r.summary, '→', r.file))
        .catch(e => { console.error('ga4-pull:', e.message); process.exit(1); });
}
