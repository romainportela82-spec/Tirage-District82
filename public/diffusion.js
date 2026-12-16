/* Habillage de diffusion – District 82 (aucun champ de saisie, lecture seule) */
'use strict';
L.setMap(window.MAP82);
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const QS = new URLSearchParams(location.search), ROLE = QS.get('role') === 'preview' ? 'preview' : 'diffusion';
if (ROLE === 'preview') document.body.classList.add('preview');
const stage = $('#stage');
let COMP = null, THEME = null, A = null, prev = null, listToken = 0, timers = { news: 0, sp: 0 }, newsIdx = 0, spIdx = 0;

function fit() { const s = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = 'scale(' + s + ')'; stage.style.left = (innerWidth - 1920 * s) / 2 + 'px'; stage.style.top = (innerHeight - 1080 * s) / 2 + 'px'; }
addEventListener('resize', fit); fit();

/* ---------- Couleurs dérivées (sans color-mix, compatible OBS) ---------- */
const hex = h => { h = String(h || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); const n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a, b, p) => { const x = hex(a), y = hex(b); return 'rgb(' + x.map((v, i) => Math.round(v * p + y[i] * (1 - p))).join(',') + ')'; };
const rgba = (a, o) => 'rgba(' + hex(a).join(',') + ',' + o + ')';
function applyTheme(t) {
  const st = stage.style, c1 = t.c1 || '#0B2E6F', c2 = t.c2 || '#FFD200', c3 = t.c3 || '#FFFFFF';
  const v = { '--c1': c1, '--c2': c2, '--c3': c3, '--deep': mix(c1, '#01050f', .35), '--line': rgba(c1, .1), '--c1l': mix(c1, '#3a5fb0', .7),
    '--g1': mix(c2, '#fff4d6', .5), '--g2': mix(c2, '#5a3300', .7), '--pan': rgba(c3, .96), '--c3a': rgba(c3, .65), '--c2a': rgba(c2, .45), '--c1m': rgba(c1, .6),
    '--ft': '"' + (t.fontTitle || 'Playfair Display') + '"', '--fb': '"' + (t.fontBody || 'Montserrat') + '"', '--k': (t.anim && +t.anim.speed) || 1 };
  for (const k in v) st.setProperty(k, v[k]);
  stage.classList.toggle('noanim', !(t.anim && t.anim.on));
  $('#bg .img').style.backgroundImage = t.bg ? 'url("' + t.bg + '")' : 'none';
  $('#bg .dim').style.opacity = t.bg ? (+t.bgDim || 0) / 100 : 0;
  $('#bg .crest').style.backgroundImage = t.logoDistrict ? 'url("' + t.logoDistrict + '")' : 'none';
  $('#logoD').src = t.logoDistrict || '/logo-district.png';
  $('#logoC').style.display = 'none';
}

/* ---------- Géométrie ---------- */
function geom(comp, theme, scene, hasTabs) {
  const T = hasTabs ? 238 : 190, B = 952, v = theme.video || {};
  const sideCol = scene === 'recap' ? theme.recapMap !== false : scene !== 'announce' && ((v.mode && v.mode !== 'off' && v.pos !== 'custom') || (theme.side && theme.side !== 'none'));
  const g = { T, B, LX: 48, LW: 470, SX: 1452, SW: 420, side: sideCol };
  g.CX = (scene === 'recap') ? 48 : 546;
  g.CW = (sideCol ? 1424 : 1872) - g.CX;
  g.cam = null;
  if (v.mode && v.mode !== 'off' && scene !== 'announce' && scene !== 'recap') {
    if (v.pos === 'custom') g.cam = { x: +v.x || 0, y: +v.y || 0, w: +v.w || 420, h: +v.h || 236 };
    else g.cam = { x: g.SX, y: v.pos === 'right-bottom' ? B - 236 : T + 40, w: 420, h: 236 };
  }
  return g;
}
const box = (el, x, y, w, h) => Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });

/* ---------- Vue active (secteur) ---------- */
function activeView(comp, A) {
  if (comp.format === 'poules' || !comp.opt.bySector || !A.sectors.length) return '';
  const v = comp.live && comp.live.view;
  if (v && v !== 'auto' && A.sectors.some(s => s.name === v)) return v;
  const last = lastCell(comp, A);
  if (last) return comp.rows[last.r].sector || '';
  const s = A.sectors.find(s => !s.done); return (s || A.sectors[0]).name;
}
function lastCell(comp, A) {
  let best = null;
  comp.rows.forEach((r, i) => r.cells.forEach((c, j) => { if (A.st[i][j].s === 'ok' && c.t && (!best || c.t > best.t)) best = { r: i, c: j, t: c.t, club: A.st[i][j].club }; }));
  return best;
}

/* ---------- Rendu des cases ---------- */
const d2 = n => L.pad(n, L.digits(COMP));
function slot(club, side, cls) {
  if (!club) return '<div class="t ' + side + ' e"><b>' + (side === 'h' ? 'Recevant' : side === 'a' ? 'Visiteur' : 'À tirer') + '</b></div>';
  const lv = club.level ? '<i>' + esc(club.level) + '</i>' : '', nm = '<b>' + esc(club.name) + '</b>', no = '<em>' + d2(club.n) + '</em>';
  return '<div class="t ' + side + ' ' + cls(club) + '" style="' + delay(club) + '">' + (side === 'h' ? lv + nm + no : no + nm + lv) + '</div>';
}
let FX = { fresh: new Map(), last: null };
const WAIT = side => '<div class="t ' + side + ' e wait"><b>En attente de l\'adversaire</b></div>';
const delay = c => FX.fresh.has(c.n) ? '--d:' + FX.fresh.get(c.n) + 'ms' : '';
const cls = c => (FX.fresh.has(c.n) ? 'new ' : '') + (FX.last === c.n ? 'last' : '');

function sizeGrid(n, W, H, maxCols, minRH) {
  let best = null;
  for (let cols = 1; cols <= maxCols; cols++) {
    const rows = Math.ceil(n / cols), gap = rows > 9 ? 8 : 12, rh = Math.min(86, Math.floor((H - gap * (rows - 1)) / rows)), cw = (W - 22 * (cols - 1)) / cols;
    const fs = Math.max(14, Math.min(rh * .38, (cw - rh * 1.9) / 2 / 12, 30));
    const score = fs + (rh < minRH ? -50 : 0) - cols * .01;
    if (!best || score > best.score) best = { cols, rh, fs, score };
  }
  return best;
}

/* Réduit la taille d'un nom de club jusqu'à ce qu'il tienne entièrement dans sa case */
function fitNames(root) {
  root.querySelectorAll('.t b').forEach(b => {
    b.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(b).fontSize), n = 0;
    while (n++ < 14 && fs > 11 && (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1)) { fs *= .93; b.style.fontSize = fs + 'px'; }
  });
}
function drawCenter(g, scene, view) {
  const el = $('#center'), body = el.querySelector('.body'), foot = el.querySelector('.foot'), po = COMP.format === 'poules';
  box(el, g.CX, g.T, g.CW, g.B - g.T);
  const W = g.CW - 36, H = g.B - g.T - 58 - 70 - 28, th = THEME;
  $('#tCenter').textContent = scene === 'recap' ? (po ? th.tGroups || 'Poules' : 'Récapitulatif du tirage') : po ? (th.tGroups || 'Poules') : (th.tMatches || 'Rencontres');
  $('#secPill').textContent = view ? 'Secteur ' + view : (COMP.phase || '');
  $('#secPill').style.display = (view || COMP.phase) ? '' : 'none';
  const s = A.stats;
  foot.innerHTML = '<span><b>' + s.drawn + '</b> / ' + s.total + ' clubs tirés</span><span class="sep"></span><span><b>' + s.rest + '</b> restants</span><div class="bar"><i style="width:' + (s.total ? s.drawn / s.total * 100 : 0) + '%"></i></div><span><b>' + s.done + '</b> / ' + s.rows + (po ? ' poules complètes' : ' rencontres') + '</span>';
  if (!COMP.rows.length) { body.style.cssText = ''; body.innerHTML = '<div class="empty-msg">Le tirage va commencer</div>'; return; }
  if (po) {
    const n = COMP.rows.length, cols = n <= 4 ? n : Math.ceil(n / 2), gr = Math.ceil(n / cols), size = COMP.rows[0].cells.length;
    const cardH = (H + 10 - 14 * (gr - 1)) / gr, rh = Math.min(64, Math.floor((cardH - 52) / size)), fs = Math.max(15, Math.min(rh * .46, (W / cols - 110) / 11, 30));
    body.style.cssText = 'grid-template-columns:repeat(' + cols + ',1fr);gap:14px 16px;--rh:' + rh + 'px;--fs:' + fs + 'px';
    const potTag = (j) => COMP.opt.pots && COMP.opt.potSlot ? '<i class="pot">Chap. ' + (j + 1) + '</i>' : '';
    body.innerHTML = COMP.rows.map((r, i) => '<div class="pg"><h4 class="ft">' + esc(r.label) + '<small>' + A.info[i].count + ' / ' + r.cells.length + '</small></h4>' +
      r.cells.map((_, j) => { const c = A.st[i][j].s === 'ok' ? A.st[i][j].club : null; return c ? slot(c, 'p', cls).replace('</div>', potTag(j) + '</div>') : '<div class="t p e"><b>' + (potTag(j) ? 'Chapeau ' + (j + 1) : '—') + '</b></div>'; }).join('') + '</div>').join('');
    return;
  }
  const idx = COMP.rows.map((_, i) => i).filter(i => scene === 'recap' || !view || COMP.rows[i].sector === view);
  const sz = sizeGrid(idx.length, W, H, scene === 'recap' ? 3 : 2, scene === 'recap' ? 50 : 38);
  body.style.cssText = 'grid-template-columns:repeat(' + sz.cols + ',1fr);grid-auto-flow:column;grid-template-rows:repeat(' + Math.ceil(idx.length / sz.cols) + ',' + sz.rh + 'px);--rh:' + sz.rh + 'px;--fs:' + sz.fs + 'px;--no:' + Math.round(sz.rh * .8) + 'px;--vs:' + Math.round(sz.rh * 1.05) + 'px;--gap:' + (Math.ceil(idx.length / sz.cols) > 9 ? 8 : 12) + 'px';
  let k = 0;
  body.innerHTML = idx.map(i => {
    const r = COMP.rows[i], x = A.info[i];
    if (r.exempt) { const c = A.st[i][0].s === 'ok' ? A.st[i][0].club : null; return '<div class="m ex' + (c ? ' full' : '') + '"><span class="no">–</span>' + slot(c, 'h', cls) + '<div class="vs"><span>EXEMPT</span></div><div></div></div>'; }
    k++;
    const justDone = x.complete && (FX.fresh.has(x.home.n) || FX.fresh.has(x.away.n));
    const dd = justDone ? Math.max(FX.fresh.get(x.home.n) || 0, FX.fresh.get(x.away.n) || 0) : 0;
    return '<div class="m' + (x.complete ? ' full' : '') + (justDone ? ' done' : '') + '" data-i="' + i + '" style="--d:' + dd + 'ms"><span class="no">' + (i < 0 ? '' : r.label.replace(/\D+/g, '')) + '</span>' + (x.away && !x.home ? WAIT('h') : slot(x.home, 'h', cls)) + '<div class="vs"><span>VS</span></div>' + (x.home && !x.away ? WAIT('a') : slot(x.away, 'a', cls)) + (x.swapped ? '<span class="inv" title="' + esc(x.note) + '">⇄ inversion</span>' : '') + '</div>';
  }).join('');
  fitNames(body);
}

/* ---------- Liste des clubs restants ---------- */
function drawList(g, view, leaving, entering) {
  const el = $('#list'); box(el, g.LX, g.T, g.LW, g.B - g.T);
  $('#tList').textContent = THEME.tList || 'Clubs à tirer';
  const filt = c => !view || String(c.sector || '').trim() === view;
  let items = A.remaining.filter(filt).map(c => ({ c, k: entering.has(c.n) ? 'enter' : '' }));
  const leave = leaving.filter(filt);
  items = items.concat(leave.map(c => ({ c, k: 'leave' }))).sort((a, b) => a.c.n - b.c.n);
  $('#restPill').textContent = A.remaining.filter(filt).length;
  const winH = g.B - g.T - 72 - 18, n = Math.max(1, items.length);
  let ih = Math.max(40, Math.min(56, Math.floor(winH / n))), scroll = n * 40 > winH;
  if (scroll) ih = 46;
  const fs = Math.max(15, Math.min(21, ih * .42));
  const ul = el.querySelector('ul');
  const dur = Math.max(14, n * 2.2);
  ul.style.cssText = '--ih:' + ih + 'px;--fs:' + fs + 'px;--dur:' + dur + 's;animation-delay:-' + ((Date.now() / 1000) % dur).toFixed(2) + 's';
  el.classList.toggle('scrolling', scroll);
  const li = (x, i) => '<li class="' + x.k + '" style="--i:' + i + '"><em>' + d2(x.c.n) + '</em><span>' + esc(x.c.name) + '</span>' + (x.c.level ? '<i>' + esc(x.c.level) + '</i>' : '') + '</li>';
  const html = items.map(li).join('');
  ul.className = scroll ? 'scroll' : '';
  ul.innerHTML = items.length ? (scroll ? html + html : html) : '<li style="justify-content:center;opacity:.6"><span style="text-align:center">Tous les clubs sont tirés</span></li>';
  if (leave.length) { const tok = ++listToken; setTimeout(() => { if (tok === listToken) drawList(g, view, [], new Set()); }, 1150 * ((+THEME.anim.speed) || 1)); }
}

/* ---------- Carte ---------- */
function mapSVG(view, mode, one) {
  const big = mode === true || mode === 'big', rec = mode === 'recap';
  const M = window.MAP82, po = COMP.format === 'poules', last = lastCell(COMP, A);
  const pins = [], links = [];
  let hi = new Set();
  if (po) {
    COMP.rows.forEach((r, i) => r.cells.forEach((_, j) => { if (A.st[i][j].s === 'ok') pins.push({ c: A.st[i][j].club, tag: r.label.replace('Poule ', '') }); }));
    if (last) COMP.rows[last.r].cells.forEach((_, j) => { if (A.st[last.r][j].s === 'ok') hi.add(A.st[last.r][j].club.n); });
  } else {
    COMP.rows.forEach((r, i) => {
      if (view && r.sector !== view) return;
      r.cells.forEach((_, j) => { if (A.st[i][j].s === 'ok') pins.push({ c: A.st[i][j].club }); });
      const x = A.info[i]; if (x.complete) links.push([x.home, x.away, i]);
    });
    if (last) { const x = A.info[last.r]; [x.home, x.away].forEach(c => c && hi.add(c.n)); }
  }
  if (rec) hi = new Set();
  if (one) hi = new Set(one);
  const P = c => L.coords(c), shown = pins.filter(p => P(p.c) && (big || rec || hi.has(p.c.n)));
  let s = '<svg viewBox="-40 -40 ' + (M.w + 80) + ' ' + (M.h + 80) + '"><defs><linearGradient id="mg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + mix(THEME.c2, '#fff4d6', .45) + '"/><stop offset=".55" stop-color="' + THEME.c2 + '"/><stop offset="1" stop-color="' + mix(THEME.c2, '#5a3300', .7) + '"/></linearGradient></defs>';
  s += '<path class="dep" d="' + M.path + '"/>';
  const meds = [];
  links.forEach(([a, b, i]) => {
    const p = P(a), q = P(b); if (!p || !q) return;
    const on = hi.has(a.n) && hi.has(b.n);
    if (!big && !rec && !on) return; // pendant le tirage : seulement la rencontre en cours
    s += '<line class="lnk' + (on ? ' on' : '') + (rec ? ' rc' : '') + '" x1="' + p[0] + '" y1="' + p[1] + '" x2="' + q[0] + '" y2="' + q[1] + '"/>';
    if (rec) meds.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, COMP.rows[i].label.replace(/\D+/g, '')]);
  });
  shown.forEach(p => { const q = P(p.c), on = hi.has(p.c.n); if (on) s += '<circle class="rp" cx="' + q[0] + '" cy="' + q[1] + '" r="14"/>'; s += '<circle class="pin' + (on ? ' on' : '') + '" cx="' + q[0] + '" cy="' + q[1] + '" r="' + (on ? 15 : 10) * (big ? 1 : rec ? 1.4 : 1.8) + '"/>'; });
  meds.forEach(([x, y, n]) => { s += '<g class="med"><circle cx="' + x + '" cy="' + y + '" r="34"/><text x="' + x + '" y="' + (y + 2) + '" text-anchor="middle" dominant-baseline="middle">' + n + '</text></g>'; });
  if (rec && po) shown.forEach(p => { const q = P(p.c); s += '<text class="lb" x="' + (q[0] + 20) + '" y="' + (q[1] + 14) + '" style="font-size:44px;stroke-width:10px">' + esc(p.tag) + '</text>'; });
  shown.forEach(p => { const q = P(p.c), on = hi.has(p.c.n); if (!rec && (on || (big && shown.length <= 14))) { const rt = q[0] > M.w * .55; s += '<text class="lb' + (on ? ' on' : '') + '" x="' + (rt ? q[0] - 22 : q[0] + 22) + '" y="' + (q[1] + 10) + '"' + (rt ? ' text-anchor="end"' : '') + (big ? '' : ' style="font-size:52px;stroke-width:12px"') + '>' + esc(p.c.name) + (p.tag ? ' (' + esc(p.tag) + ')' : '') + '</text>'; } });
  if (!shown.length) s += '<text class="lb" x="' + M.w / 2 + '" y="' + M.h / 2 + '" text-anchor="middle" style="font-size:30px">' + (pins.length ? 'Communes des clubs non renseignées' : 'Les clubs tirés apparaîtront ici') + '</text>';
  return s + '</svg>';
}

/* ---------- Colonne de droite : vidéo + logo / carte ---------- */
/* Récapitulatif : la carte montre les rencontres une par une, en boucle */
let recapK = -1, recapTimer = 0;
function recapTick(keep) {
  clearTimeout(recapTimer);
  const box = document.querySelector('#side .rmap .map');
  if (!box || !COMP || (COMP.live.scene || 'draw') !== 'recap') return;
  const list = COMP.rows.map((r, i) => i).filter(i => !COMP.rows[i].exempt && A.info[i].complete);
  if (!list.length) { box.innerHTML = mapSVG('', 'recap'); return; }
  if (!keep || recapK < 0 || !list.includes(recapK)) recapK = list[(list.indexOf(recapK) + 1) % list.length];
  const x = A.info[recapK];
  box.innerHTML = '<div class="one">' + mapSVG('', 'live', [x.home.n, x.away.n]) + '</div>';
  document.querySelectorAll('#center .m').forEach(m => m.classList.toggle('cur', +m.dataset.i === recapK));
  recapTimer = setTimeout(() => recapTick(false), 4000 * ((+THEME.anim.speed) || 1));
}
function drawSide(g, scene, view) {
  const el = $('#side'); el.innerHTML = '';
  Object.assign(el.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  const v = THEME.video || {};
  if (g.cam) {
    const f = document.createElement('div'); f.className = 'frame'; box(f, g.cam.x - 3, g.cam.y - 3, g.cam.w + 6, g.cam.h + 6);
    let inner = '';
    if (v.mode === 'media' && v.media) inner = /\.(mp4|webm|mov)$/i.test(v.media) ? '<video src="' + esc(v.media) + '" autoplay muted loop playsinline></video>' : '<img src="' + esc(v.media) + '">';
    else if (ROLE === 'preview') inner = '<div class="ph-cam">Zone caméra OBS</div>';
    f.innerHTML = (v.label ? '<div class="tag">' + esc(v.label) + '</div>' : '') + inner;
    el.appendChild(f);
  }
  if (!g.side || scene === 'map') return;
  if (scene === 'recap') {
    const p = document.createElement('div'); p.className = 'panel rmap'; box(p, g.SX, g.T, g.SW, g.B - g.T);
    const ko = COMP.format !== 'poules';
    p.innerHTML = '<div class="ph"><h3 class="ft">La carte</h3></div><div class="map">' + (ko ? '' : mapSVG('', 'recap')) + '</div>';
    el.appendChild(p);
    if (ko) recapTick(true);
    return;
  }
  let top = g.T, bot = g.B;
  if (g.cam && v.pos !== 'custom') { if (v.pos === 'right-bottom') bot = g.cam.y - 30; else top = g.cam.y + g.cam.h + 24; }
  if (bot - top < 140 || THEME.side === 'none') return;
  const b = document.createElement('div'); b.className = 'box'; box(b, g.SX, top, g.SW, bot - top);
  if (THEME.side === 'map') {
    b.className = 'box map side-map';
    const last = lastCell(COMP, A); let cap = '';
    if (last && COMP.format !== 'poules') {
      const x = A.info[last.r];
      if (x.home && x.away) { const d = L.km(x.home, x.away); cap = '<div class="cap"><b>' + esc(x.home.name) + '</b><span>' + (d != null ? Math.round(d) + ' km' : 'distance inconnue') + '</span><b>' + esc(x.away.name) + '</b></div>'; }
      else cap = '<div class="cap"><b>' + esc(last.club.name) + '</b><i>en attente de son adversaire…</i></div>';
    }
    b.innerHTML = '<div class="mwrap">' + mapSVG(view, 'live') + '</div>';
  }
  else b.innerHTML = '<img class="cl big" src="' + esc(THEME.logoComp || THEME.logoDistrict || '/logo-district.png') + '">';
  el.appendChild(b);
}

/* ---------- Scène carte ---------- */
function drawMapScene(g, view) {
  const l = $('#list'); box(l, g.LX, g.T, g.LW, g.B - g.T);
  $('#tList').textContent = COMP.format === 'poules' ? (THEME.tGroups || 'Poules') : (THEME.tMatches || 'Rencontres');
  $('#restPill').textContent = view ? 'Secteur ' + view : A.stats.done + ' / ' + A.stats.rows;
  const last = lastCell(COMP, A), ul = l.querySelector('ul'); ul.className = ''; ul.style.cssText = '';
  let h = '';
  if (COMP.format === 'poules') COMP.rows.forEach((r, i) => { h += '<div class="' + (last && last.r === i ? 'on' : '') + '"><span>' + esc(r.label) + '</span><em>' + A.info[i].count + ' / ' + r.cells.length + '</em></div>'; });
  else COMP.rows.forEach((r, i) => { if (view && r.sector !== view) return; const x = A.info[i]; if (!x.complete) return; const dk = L.km(x.home, x.away); h += '<div class="' + (last && last.r === i ? 'on' : '') + '"><span>' + esc(x.home.name) + ' – ' + esc(x.away.name) + '</span>' + '' + '</div>'; });
  ul.outerHTML = '<ul class="mlist" style="padding:6px 14px">' + (h || '<div><span>Aucune rencontre complète</span></div>') + '</ul>';
  const c = $('#center'); box(c, g.CX, g.T, g.CW, g.B - g.T);
  $('#tCenter').textContent = 'Carte du Tarn-et-Garonne'; $('#secPill').textContent = view ? 'Secteur ' + view : ''; $('#secPill').style.display = view ? '' : 'none';
  c.querySelector('.body').style.cssText = 'display:block;padding:6px 20px';
  c.querySelector('.body').innerHTML = '<div class="map" style="height:100%">' + mapSVG(view, true) + '</div>';
  c.querySelector('.foot').innerHTML = '<span><b>' + A.stats.done + '</b> rencontre(s) tirée(s)</span><div class="bar"><i style="width:' + (A.stats.rows ? A.stats.done / A.stats.rows * 100 : 0) + '%"></i></div>';
}

/* ---------- En-tête, onglets, pied ---------- */
function drawHeader(prevStats) {
  $('#title').textContent = COMP.name || '';
  const m = [['Tirage', COMP.phase], ['Date', COMP.date], ['Matchs', COMP.matchDates], ['Saison', COMP.edition]].filter(x => x[1]);
  $('#meta').innerHTML = m.map(x => '<span><b>' + x[0] + '</b>' + esc(x[1]) + '</span>').join('');
  const s = A.stats;
  $('#count').innerHTML = '<div><b class="' + (prevStats && prevStats.drawn !== s.drawn ? 'bump' : '') + '">' + s.drawn + '</b><span>Tirés</span></div><div><b class="' + (prevStats && prevStats.rest !== s.rest ? 'bump' : '') + '">' + s.rest + '</b><span>Restants</span></div>';
}
function drawTabs(view, show) {
  const t = $('#tabs');
  if (!show) { t.innerHTML = ''; t.style.display = 'none'; return; }
  t.style.display = 'flex';
  t.innerHTML = A.sectors.map(s => '<span class="' + (s.name === view ? 'on ' : '') + (s.done ? 'ok' : '') + '">' + esc(s.name) + '</span>').join('');
}
function drawFooter() {
  $('#ban').textContent = THEME.banner || '';
  $('#ban').style.display = THEME.banner ? '' : 'none';
  const lines = String(THEME.news || '').split('\n').map(s => s.trim()).filter(Boolean);
  const n = $('#news');
  if (!lines.length) n.innerHTML = '';
  else { newsIdx %= lines.length; if (!n.firstChild || n.firstChild.textContent !== lines[newsIdx]) n.innerHTML = '<div>' + esc(lines[newsIdx]) + '</div>'; }
  drawSponsors(false);
}
function drawSponsors(anim) {
  const sp = (THEME.sponsors || []).filter(x => x.url), el = $('#sps'), per = 5;
  if (!sp.length) { el.innerHTML = ''; return; }
  const pages = Math.ceil(sp.length / per); spIdx %= pages;
  el.className = 'sps' + (anim ? ' in' : '');
  el.innerHTML = '<small class="ft">Partenaires</small>' + sp.slice(spIdx * per, spIdx * per + per).map(s => '<div class="lg"><img src="' + esc(s.url) + '" alt="' + esc(s.name || '') + '"></div>').join('');
}
setInterval(() => {
  if (!THEME) return;
  const lines = String(THEME.news || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (lines.length > 1) { newsIdx = (newsIdx + 1) % lines.length; $('#news').innerHTML = '<div class="in">' + esc(lines[newsIdx]) + '</div>'; }
}, 7000);
setInterval(() => { if (THEME && (THEME.sponsors || []).filter(x => x.url).length > 5) { spIdx++; drawSponsors(true); } }, 9000);
setInterval(() => {
  if (!THEME || !THEME.anim || !THEME.anim.on || !THEME.anim.idle || !COMP || (COMP.live.scene || 'draw') !== 'draw') return;
  const l = $('#list'); if (l.querySelector('ul.scroll')) return;
  l.classList.add('shim'); setTimeout(() => l.classList.remove('shim'), 3500);
}, 10000);

/* ---------- Carte de révélation ---------- */
let revealTimer = 0;
function reveal(g, last) {
  const r = $('#reveal'), c = last.club, row = COMP.rows[last.r];
  const role = COMP.format === 'poules' ? row.label : row.exempt ? 'Exempt' + (row.sector ? ' · ' + row.sector : '') : row.label + ' · ' + (last.c === 0 ? 'Recevant' : 'Visiteur') + (row.sector ? ' · ' + row.sector : '');
  const sub = [c.level, c.commune].filter(Boolean).join(' · ');
  box(r, g.CX, g.T, 1872 - g.CX, g.B - g.T);
  const nfs = Math.round(Math.max(44, Math.min(80, 900 / (c.name.length * .66))));
  r.innerHTML = '<div class="card"><div class="big">' + d2(c.n) + '</div><div class="who"><small>' + esc(role) + '</small><b class="ft" style="font-size:' + nfs + 'px">' + esc(c.name) + '</b><span>' + esc(sub) + '</span></div></div>';
  r.className = 'on'; clearTimeout(revealTimer);
  const ms = (+THEME.anim.overlayMs || 1600) * ((+THEME.anim.speed) || 1);
  revealTimer = setTimeout(() => { r.className = 'on out'; revealTimer = setTimeout(() => { r.className = ''; }, 400 * ((+THEME.anim.speed) || 1)); }, ms);
}

/* ---------- Transition ---------- */
let wiping = false;
function wipe(fn) {
  const w = $('#wipe'), k = (+THEME.anim.speed) || 1;
  [...w.children].forEach((b, i) => b.style.animationDelay = (i * 35 * k) + 'ms');
  w.classList.remove('on'); void w.offsetWidth; w.classList.add('on'); wiping = true;
  setTimeout(fn, 480 * k);
  setTimeout(() => { w.classList.remove('on'); wiping = false; }, (900 + 8 * 35) * k);
}

/* ---------- Rendu principal ---------- */
function render(comp, theme) {
  COMP = comp; THEME = theme; theme.anim = theme.anim || { on: true, speed: 1 };
  applyTheme(theme);
  A = L.analyze(comp);
  const scene = (comp.live && comp.live.scene) || 'draw', view = activeView(comp, A);
  const first = !prev || prev.id !== comp.id;
  const cells = new Map(); let freshCells = [];
  comp.rows.forEach((r, i) => r.cells.forEach((c, j) => { if (A.st[i][j].s === 'ok') { const k = i + '-' + j, n = A.st[i][j].club.n; cells.set(k, n); if (!first && prev.cells.get(k) !== n) freshCells.push({ r: i, c: j, t: c.t || 0, club: A.st[i][j].club }); } }));
  freshCells.sort((a, b) => a.t - b.t);
  const anim = theme.anim.on, remSet = new Set(A.remaining.map(c => c.n));
  const leaving = first || !anim ? [] : comp.clubs.filter(c => prev.rem.has(c.n) && !remSet.has(c.n));
  const entering = new Set(first || !anim ? [] : A.remaining.filter(c => !prev.rem.has(c.n)).map(c => c.n));
  const lc = lastCell(comp, A);
  const overlay = anim && theme.anim.overlay && scene === 'draw' && freshCells.length > 0 && freshCells.length <= 2;
  const base = overlay ? ((+theme.anim.overlayMs || 1600) + 350) * ((+theme.anim.speed) || 1) : 0;
  FX = { fresh: new Map(anim ? freshCells.map((f, i) => [f.club.n, freshCells.length > 2 ? i * 110 : base]) : []), last: lc ? lc.club.n : null };
  const sceneChanged = !first && (prev.scene !== scene || prev.view !== view);
  const prevStats = prev && prev.stats;
  prev = { id: comp.id, cells, rem: remSet, scene, view, stats: A.stats };
  const hasTabs = scene !== 'announce' && scene !== 'recap' && A.sectors.length > 1;
  const g = geom(comp, theme, scene, hasTabs);
  const go = () => {
    // trou transparent pour la caméra OBS
    $('#bg').style.clipPath = g.cam && theme.video.mode === 'obs' ? 'path(evenodd, "M0 0H1920V1080H0Z M' + g.cam.x + ' ' + g.cam.y + 'h' + g.cam.w + 'v' + g.cam.h + 'h-' + g.cam.w + 'Z")' : 'none';
    drawHeader(prevStats); drawTabs(view, hasTabs); drawFooter();
    $('#ann').classList.toggle('hide', scene !== 'announce');
    $('#list').classList.toggle('hide', scene === 'announce' || scene === 'recap');
    $('#center').classList.toggle('hide', scene === 'announce');
    if (!$('#list ul')) $('#list .win').innerHTML = '<ul></ul>';
    if (scene === 'announce') {
      const an = $('#ann');
      an.classList.toggle('poster', !!theme.annImg);
      an.style.backgroundImage = theme.annImg ? 'url("' + theme.annImg + '")' : '';
      if (theme.annImg) an.innerHTML = '';
      else {
        const lg = [theme.logoDistrict, theme.logoComp].filter(Boolean).map(u => '<img src="' + esc(u) + '" style="height:160px">').join('');
        an.innerHTML = '<div style="display:flex;gap:50px">' + lg + '</div><h2 class="ft gold">' + esc(comp.live.annTitle || comp.name) + '</h2>' + (comp.live.annText ? '<p>' + esc(comp.live.annText) + '</p>' : '');
      }
    } else if (scene === 'map') {
      drawMapScene(g, view);
    } else {
      if ($('#list ul.mlist')) $('#list .win').innerHTML = '<ul></ul>';
      if (scene === 'draw') drawList(g, view, leaving, entering);
      drawCenter(g, scene, view);
    }
    drawSide(g, scene, view);
    if (overlay && lc && !sceneChanged) reveal(g, freshCells[freshCells.length - 1]);
  };
  if (sceneChanged && anim) wipe(go); else go();
}

/* ---------- Connexion temps réel ---------- */
function connect() {
  const es = new EventSource('/events?role=' + ROLE);
  es.onmessage = e => { const m = JSON.parse(e.data); if (m.type === 'show' && m.comp && m.theme) { try { render(m.comp, m.theme); } catch (err) { console.error(err); } } };
}
connect();
