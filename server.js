/* Serveur local du tirage : sert les pages, conserve les données, synchronise en temps réel (SSE). */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };

function defaultTheme() {
  return { id: 'default', name: 'District 82 – Tirage des coupes', c1: '#0E1C44', c2: '#E6A53A', c3: '#F7F0E1', bg: '/fond-tirage.jpg', bgDim: 0,
    fontTitle: 'Playfair Display', fontBody: 'Montserrat', logoDistrict: '/logo-district.png', logoComp: '', annImg: '/affiche-accueil.jpg',
    tagline: 'Une Passion, une Histoire, un Territoire',
    tList: 'Clubs à tirer', tMatches: 'Rencontres', tGroups: 'Poules', banner: 'District de Football de Tarn-et-Garonne',
    news: 'Suivez le tirage en direct sur Facebook\nRetrouvez le détail des matchs sur notre site foot82.fff.fr', sponsors: [],
    video: { mode: 'obs', pos: 'right-top', x: 1460, y: 250, w: 420, h: 236, media: '', label: 'En direct' },
    side: 'logo', recapMap: true, anim: { on: true, speed: 1, overlay: true, overlayMs: 1800, idle: true } };
}

function demoComp(L) {
  const c = L.defComp();
  Object.assign(c, { name: 'Coupe de Tarn-et-Garonne', edition: '2026-2027', phase: '1er tour', date: '', matchDates: '' });
  c.clubs = L.parseCSV('Numéro;Club;Niveau\n01;FC Montauban;D1\n02;JEM;D2\n03;FC Lomagne 82;D1\n04;FC 2 Rives 82;D2\n05;AS Bressols;D3\n06;US Castelginest;D3\n07;FC Garonne Gascogne;D1\n08;Étoile Sportive;D2');
  return c;
}

function start(dataDir, port = 8082, host = '127.0.0.1') {
  const pub = path.join(__dirname, 'public'), assets = path.join(dataDir, 'assets'), backups = path.join(dataDir, 'sauvegardes');
  [dataDir, assets, backups].forEach(d => fs.mkdirSync(d, { recursive: true }));
  const dbFile = path.join(dataDir, 'tirages.json');
  global.window = global.window || globalThis;
  const L = require('./public/logic.js'); L.setMap(require('./public/vendor/map82.js'));

  let db = null, rev = 0, lastBackup = 0;
  try { db = JSON.parse(fs.readFileSync(dbFile, 'utf8')); } catch (e) {
    try { db = JSON.parse(fs.readFileSync(dbFile + '.bak', 'utf8')); } catch (e2) { db = null; }
  }
  if (!db || !db.comps) {
    const c = demoComp(L); db = { current: c.id, comps: { [c.id]: c }, themes: { default: defaultTheme() } };
  }
  if (!db.themes || !Object.keys(db.themes).length) db.themes = { default: defaultTheme() };

  function persist() {
    const s = JSON.stringify(db);
    try { if (fs.existsSync(dbFile)) fs.copyFileSync(dbFile, dbFile + '.bak'); } catch (e) {}
    fs.writeFileSync(dbFile + '.tmp', s); fs.renameSync(dbFile + '.tmp', dbFile);
    const now = Date.now();
    if (now - lastBackup > 5 * 60 * 1000) {
      lastBackup = now;
      const d = new Date(now), p = n => String(n).padStart(2, '0');
      fs.writeFileSync(path.join(backups, `tirages-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`), s);
      const old = fs.readdirSync(backups).filter(f => f.endsWith('.json')).sort();
      old.slice(0, Math.max(0, old.length - 40)).forEach(f => { try { fs.unlinkSync(path.join(backups, f)); } catch (e) {} });
    }
  }
  persist();

  const clients = new Set();
  const showPayload = () => {
    const c = db.comps[db.current] || null, comp = c && Object.assign({}, c, { hist: undefined, fut: undefined });
    return { type: 'show', comp, theme: c && (db.themes[c.themeId] || db.themes.default || Object.values(db.themes)[0]) };
  };
  const send = (res, obj) => res.write('data: ' + JSON.stringify(obj) + '\n\n');
  const countDiff = () => [...clients].filter(c => c.role === 'diffusion').length;
  function broadcast(from) {
    const show = showPayload();
    for (const c of clients) {
      if (c.role === 'commande') send(c.res, { type: 'db', rev, from, db });
      else send(c.res, show);
    }
  }
  const announceClients = () => { const n = countDiff(); for (const c of clients) if (c.role === 'commande') send(c.res, { type: 'clients', diffusion: n }); };

  function readBody(req, max, cb) {
    const chunks = []; let size = 0;
    req.on('data', d => { size += d.length; if (size > max) { req.destroy(); } else chunks.push(d); });
    req.on('end', () => cb(Buffer.concat(chunks)));
  }
  function serveFile(res, file, root) {
    const f = path.normalize(file);
    if (!f.startsWith(root + path.sep)) { res.statusCode = 403; return res.end(); }
    fs.stat(f, (e, st) => {
      if (e || !st.isFile()) { res.statusCode = 404; return res.end('Introuvable'); }
      res.setHeader('Content-Type', MIME[path.extname(f).toLowerCase()] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-cache');
      fs.createReadStream(f).pipe(res);
    });
  }

  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (p === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      const c = { res, role: u.searchParams.get('role') || 'diffusion' };
      clients.add(c);
      if (c.role === 'commande') { send(res, { type: 'db', rev, from: null, db }); send(res, { type: 'clients', diffusion: countDiff() }); }
      else send(res, showPayload());
      const ka = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => { clearInterval(ka); clients.delete(c); if (c.role === 'diffusion') announceClients(); });
      if (c.role === 'diffusion') announceClients();
      return;
    }
    if (p === '/api/db' && req.method === 'GET') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ rev, db })); }
    if (p === '/api/db' && req.method === 'POST') {
      return readBody(req, 50e6, b => {
        try {
          const m = JSON.parse(b.toString('utf8'));
          if (!m.db || !m.db.comps || !m.db.themes) throw new Error('format');
          db = m.db; rev++; persist(); broadcast(m.from || null);
          res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ rev }));
        } catch (e) { res.statusCode = 400; res.end('Données invalides'); }
      });
    }
    if (p === '/api/upload' && req.method === 'POST') {
      return readBody(req, 300e6, b => {
        const orig = String(req.headers['x-filename'] || 'fichier').replace(/[^\w.\-]+/g, '_').slice(-60);
        const ext = (path.extname(orig) || '.bin').toLowerCase();
        if (!MIME[ext]) { res.statusCode = 415; return res.end('Type de fichier non pris en charge'); }
        const name = Date.now().toString(36) + '-' + path.basename(orig, ext) + ext;
        fs.writeFile(path.join(assets, name), b, e => {
          if (e) { res.statusCode = 500; return res.end('Erreur'); }
          res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ url: '/assets/' + name }));
        });
      });
    }
    if (p === '/api/info') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ dataDir, port, diffusion: countDiff() })); }
    if (p.startsWith('/assets/')) return serveFile(res, path.join(assets, p.slice(8)), assets);
    const pages = { '/': 'commande.html', '/commande': 'commande.html', '/diffusion': 'diffusion.html' };
    serveFile(res, path.join(pub, pages[p] || p.slice(1)), pub);
  });
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, host, () => resolve({ server: srv, dataDir, port }));
  });
}

module.exports = { start, defaultTheme };
if (require.main === module) {
  start(process.env.DATA_DIR || path.join(__dirname, 'donnees'), +process.env.PORT || 8082)
    .then(s => console.log('Tirage District 82 : http://127.0.0.1:' + s.port + '/commande  |  données : ' + s.dataDir))
    .catch(e => { console.error(e.message); process.exit(1); });
}
