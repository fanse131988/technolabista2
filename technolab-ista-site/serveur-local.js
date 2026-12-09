#!/usr/bin/env node
/* ===========================================================================
   SERVEUR LOCAL — TechnoLAB-ISTA
   ---------------------------------------------------------------------------
   Sert exactement les mêmes adresses que Netlify (/api/site-data, photos) :
   ce que vous testez ici se comporte comme la version en ligne.

   Utilisation (aucune installation) :
       node serveur-local.js
   puis ouvrez  http://localhost:8080

   Le contenu publié est rangé dans le fichier  site-data.json  à côté de ce
   script. Pour partager avec un autre appareil du même réseau, ouvrez
   http://<adresse-ip-de-votre-ordinateur>:8080 depuis le téléphone.
   =========================================================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, 'site-data.json');
const PHOTO_DIR = path.join(ROOT, 'photos');
const PORT = process.env.PORT || 8080;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.mp4': 'video/mp4'
};

function readData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { return null; }
}
function writeData(obj) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(obj, null, 2));
  return true;
}
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

function send(res, code, body, type) {
  res.writeHead(code, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}
const sendJson = (res, code, obj) => send(res, code, JSON.stringify(obj));

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const p = decodeURIComponent(url.pathname);

  /* ---------------- API : lecture du contenu ---------------- */
  if (p === '/api/site-data' && req.method === 'GET' && url.searchParams.get('photo')) {
    const key = url.searchParams.get('photo').replace(/[^a-zA-Z0-9_-]/g, '');
    const file = path.join(PHOTO_DIR, key + '.jpg');
    if (!fs.existsSync(file)) return send(res, 404, 'photo absente', 'text/plain');
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000' });
    return fs.createReadStream(file).pipe(res);
  }

  if (p === '/api/health') {
    return sendJson(res, 200, { ok: true, server: 'technolab-ista', version: 1 });
  }

  if (p === '/api/site-data' && req.method === 'GET') {
    const d = readData();
    if (!d || !d.data) return sendJson(res, 200, { ok: true, empty: true });
    return sendJson(res, 200, { ok: true, version: d.version || 1, updatedAt: d.updatedAt || '', data: d.data });
  }

  if (p === '/api/site-data' && req.method === 'POST') {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 8 * 1024 * 1024) { req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      /* ---- envoi d'une photo ---- */
      if (url.searchParams.get('action') === 'photo') {
        const key = (url.searchParams.get('key') || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (!key) return sendJson(res, 400, { ok: false, error: 'clé manquante' });
        const cur = readData() || {};
        if (cur.passwordHash && sha(req.headers['x-site-password'] || '') !== cur.passwordHash) {
          return sendJson(res, 401, { ok: false, error: 'mot de passe refusé' });
        }
        fs.mkdirSync(PHOTO_DIR, { recursive: true });
        fs.writeFileSync(path.join(PHOTO_DIR, key + '.jpg'), raw);
        return sendJson(res, 200, { ok: true, url: '/api/site-data?photo=' + encodeURIComponent(key) });
      }
      /* ---- données JSON ---- */
      let body = {};
      try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch (e) { return sendJson(res, 400, { ok: false, error: 'contenu illisible' }); }
      const cur = readData() || {};
      const given = sha(body.password || '');

      if (body.action === 'check') {
        if (!cur.passwordHash) return sendJson(res, 200, { ok: true, state: 'setup' });
        return sendJson(res, 200, { ok: given === cur.passwordHash, state: 'ready' });
      }
      if (body.action === 'set-password') {
        if (String(body.password || '').length < 4) return sendJson(res, 400, { ok: false, error: 'trop court' });
        if (cur.passwordHash && given !== cur.passwordHash) return sendJson(res, 401, { ok: false, error: 'déjà défini' });
        writeData(Object.assign({}, cur, { passwordHash: given, version: cur.version || 1, updatedAt: new Date().toISOString(), data: cur.data || {} }));
        return sendJson(res, 200, { ok: true });
      }
      if (body.action === 'publish') {
        if (!cur.passwordHash) return sendJson(res, 409, { ok: false, error: 'aucun mot de passe' });
        if (given !== cur.passwordHash) return sendJson(res, 401, { ok: false, error: 'mot de passe incorrect' });
        const next = { passwordHash: cur.passwordHash, version: (cur.version || 0) + 1, updatedAt: new Date().toISOString(), data: body.data || {} };
        writeData(next);
        return sendJson(res, 200, { ok: true, version: next.version, updatedAt: next.updatedAt });
      }
      return sendJson(res, 400, { ok: false, error: 'action inconnue' });
    });
    return;
  }

  /* ---------------- fichiers du site ---------------- */
  let file = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!file.startsWith(ROOT)) return send(res, 403, 'interdit', 'text/plain');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (p === '/admin' || p === '/admin/') file = path.join(ROOT, 'index.html');
    else return send(res, 404, 'page introuvable', 'text/plain');
  }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  TechnoLAB-ISTA — serveur local démarré');
  console.log('  Site      : http://localhost:' + PORT);
  console.log('  Édition   : http://localhost:' + PORT + '/#admin-pro');
  console.log('  Données   : ' + DATA_FILE);
  console.log('  (Ctrl+C pour arrêter)');
  console.log('');
});
