const fs = require('fs');
const http = require('http');
const path = require('path');
const { exec } = require('child_process');
const lib = require('./lib');

const PORT = 53682;
const REDIRECT = `http://127.0.0.1:${PORT}`;
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly';

function saveToken(token) {
    const p = path.join(lib.ROOT, '.env.aeo');
    let txt = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
    txt = txt.split(/\r?\n/).filter(l => !l.startsWith('GOOGLE_OAUTH_REFRESH_TOKEN=')).join('\n').replace(/\n*$/, '\n');
    fs.writeFileSync(p, `${txt}GOOGLE_OAUTH_REFRESH_TOKEN=${token}\n`);
}

lib.loadEnv();
const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
if (!id || !secret) {
    console.error('Faltan GOOGLE_OAUTH_CLIENT_ID y GOOGLE_OAUTH_CLIENT_SECRET en .env.aeo');
    process.exit(1);
}

const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: id, redirect_uri: REDIRECT, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent'
});

const server = http.createServer(async (req, res) => {
    const code = new URL(req.url, REDIRECT).searchParams.get('code');
    if (!code) { res.end('Sin código. Cierra y repite.'); return; }
    try {
        const r = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: REDIRECT, grant_type: 'authorization_code' })
        });
        const j = await r.json();
        if (!j.refresh_token) throw new Error(j.error_description || 'Google no devolvió refresh_token');
        saveToken(j.refresh_token);
        res.end('Listo. Puedes cerrar esta pestaña y volver a la terminal.');
        console.log('Refresh token guardado en .env.aeo. Prueba: npm run aeo:gsc');
    } catch (e) {
        res.end('Error: ' + e.message);
        console.error('auth:', e.message);
    }
    server.close();
});

server.listen(PORT, '127.0.0.1', () => {
    console.log('Abre esta URL, elige tu cuenta (propietaria de Search Console) y acepta:\n\n' + url + '\n');
    exec(process.platform === 'win32' ? `start "" "${url}"` : `xdg-open "${url}"`);
});
