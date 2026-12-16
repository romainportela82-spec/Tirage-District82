/* Interface de commande – District 82 */
'use strict';
L.setMap(window.MAP82);
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CID = Math.random().toString(36).slice(2);
let DB = null, TAB = 'tirage', WARN = [], FEAS = null, saving = Promise.resolve();
try { TAB = localStorage.getItem('d82tab') || 'tirage'; } catch (e) {}
const cur = () => DB.comps[DB.current];
const theme = () => DB.themes[cur().themeId] || DB.themes.default || Object.values(DB.themes)[0];

/* ---------- Dialogues (compatibles OBS « Interagir ») ---------- */
function dialog(text, buttons) {
  return new Promise(res => {
    $('#mText').textContent = text;
    $('#mBtns').innerHTML = '';
    buttons.forEach(([label, val, cls]) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.onclick = () => { $('#modal').classList.remove('on'); res(val); }; $('#mBtns').appendChild(b); });
    $('#modal').classList.add('on'); setTimeout(() => $('#mBtns button:last-child').focus(), 30);
  });
}
const confirmBox = (t, ok = 'Confirmer', cls = 'p') => dialog(t, [['Annuler', false], [ok, true, cls]]);
const info = t => dialog(t, [['OK', true, 'b']]);
let toastT = 0;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2200); }

/* ---------- Sauvegarde et synchronisation ---------- */
function save() {
  const body = JSON.stringify({ from: CID, db: DB });
  saving = saving.then(() => fetch('/api/db', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }))
    .then(r => { if (!r.ok) toast('Erreur de sauvegarde'); }).catch(() => toast('Serveur injoignable : l\'application est-elle ouverte ?'));
  return saving;
}
function connect() {
  const es = new EventSource('/events?role=commande');
  es.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'clients') { $('#live').classList.toggle('on', m.diffusion > 0); $('#live span').textContent = m.diffusion > 0 ? 'Diffusion connectée (' + m.diffusion + ')' : 'Diffusion non connectée'; }
    if (m.type === 'db') {
      if (m.from === CID && DB) return;
      const first = !DB; DB = m.db; fixDB();
      if (first) { renderAll(); return; }
      const a = document.activeElement, typing = a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && TAB !== 'tirage';
      if (!typing) renderAll(true);
    }
  };
  es.onerror = () => { $('#live').classList.remove('on'); $('#live span').textContent = 'Connexion au serveur perdue…'; };
}
function fixDB() {
  for (const id in DB.comps) {
    const c = DB.comps[id], d = L.defComp();
    c.opt = Object.assign(d.opt, c.opt || {}); c.opt.poules = Object.assign({ count: 4, size: 4, names: '' }, c.opt.poules || {});
    c.rules = Object.assign(d.rules, c.rules || {}); c.live = Object.assign(d.live, c.live || {});
    c.hist = c.hist || []; c.fut = c.fut || []; c.rows = c.rows || []; c.clubs = c.clubs || [];
  }
  if (!DB.comps[DB.current]) DB.current = Object.keys(DB.comps)[0];
  for (const id in DB.themes) {
    const t = DB.themes[id];
    t.video = Object.assign({ mode: 'off', pos: 'right-top', x: 1460, y: 250, w: 420, h: 236, media: '', label: 'En direct du tirage' }, t.video || {});
    t.anim = Object.assign({ on: true, speed: 1, overlay: true, overlayMs: 1600, idle: true }, t.anim || {});
    t.sponsors = t.sponsors || [];
    ['tList', 'tMatches', 'tGroups', 'banner', 'news', 'logoComp', 'bg', 'annImg', 'tagline'].forEach(k => { if (t[k] == null) t[k] = ''; });
    if (t.recapMap == null) t.recapMap = true;
    if (t.bgDim == null) t.bgDim = 55; if (!t.side) t.side = 'logo';
  }
}

/* ---------- Historique (annuler / rétablir) ---------- */
function snap() { const c = cur(); c.hist.push(JSON.stringify({ rows: c.rows, last: c.live.last })); if (c.hist.length > 80) c.hist.shift(); c.fut = []; }
function undo() { const c = cur(), h = c.hist.pop(); if (!h) return toast('Rien à annuler'); c.fut.push(JSON.stringify({ rows: c.rows, last: c.live.last })); const o = JSON.parse(h); c.rows = o.rows; c.live.last = o.last; save(); renderAll(); toast('Saisie annulée'); }
function redo() { const c = cur(), h = c.fut.pop(); if (!h) return toast('Rien à rétablir'); c.hist.push(JSON.stringify({ rows: c.rows, last: c.live.last })); const o = JSON.parse(h); c.rows = o.rows; c.live.last = o.last; save(); renderAll(); }
window.D82 = { undo, redo };
document.addEventListener('keydown', e => {
  if ($('#modal').classList.contains('on')) { if (e.key === 'Escape') $('#mBtns button').click(); return; }
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z' && TAB === 'tirage') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
});

/* ---------- Rendu général ---------- */
function renderAll(keepFocus) {
  const f = document.activeElement, fk = f && f.dataset && f.dataset.k, fv = f && f.value, fs = f && f.selectionStart;
  renderTop();
  $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.t === TAB));
  $$('.tab').forEach(t => t.style.display = t.dataset.tab === TAB ? '' : 'none');
  ({ tirage: renderTirage, clubs: renderClubs, regles: renderRegles, habillage: renderHab, comps: renderComps, obs: renderObs })[TAB]();
  if (keepFocus && fk != null) { const n = document.querySelector('[data-k="' + fk + '"]'); if (n) { n.focus(); if (fv != null && n.value !== fv && TAB === 'tirage') n.value = fv; try { n.setSelectionRange(fs, fs); } catch (e) {} } }
}
function renderTop() {
  const c = cur(), A = L.analyze(c);
  $('#compSel').innerHTML = Object.values(DB.comps).map(x => '<option value="' + x.id + '"' + (x.id === c.id ? ' selected' : '') + '>' + esc(x.name) + (x.edition ? ' – ' + esc(x.edition) : '') + '</option>').join('');
  $('#kpi').innerHTML = '<div><b>' + A.stats.drawn + '</b><span>Tirés</span></div><div><b>' + A.stats.rest + '</b><span>Restants</span></div><div><b>' + A.stats.done + '/' + A.stats.rows + '</b><span>' + (c.format === 'poules' ? 'Poules' : 'Rencontres') + '</span></div>';
}
$('#compSel').onchange = e => { DB.current = e.target.value; WARN = []; FEAS = null; save(); renderAll(); };
$$('nav button').forEach(b => b.onclick = () => { TAB = b.dataset.t; try { localStorage.setItem('d82tab', TAB); } catch (e) {} renderAll(); });

/* ================= ONGLET TIRAGE ================= */
const D = () => L.digits(cur());
function renderTirage() {
  const c = cur(), A = L.analyze(c), po = c.format === 'poules', live = c.live;
  const pf = $('#prevFrame'); if (!pf.src) pf.src = '/diffusion?role=preview';
  const pb = $('#prevBox'); pf.style.transform = 'scale(' + (pb.clientWidth / 1920 || .19) + ')';
  let h = '<div class="card"><div class="tools">' +
    '<button class="p big" onclick="prep()">Préparer le tirage</button>' +
    '<button class="big" onclick="undo()" title="Cmd+Z">↩ Annuler</button><button class="big" onclick="redo()" title="Maj+Cmd+Z">↪ Rétablir</button>' +
    '<button onclick="check()">Vérifier les contraintes</button>' +
    '<button onclick="auto()">' + (po ? 'Répartition automatique' : 'Tirage automatique') + '</button>' +
    '<button onclick="exportRes(\'xlsx\')">Exporter Excel</button><button onclick="exportRes(\'csv\')">CSV</button>' +
    '<button class="d" onclick="resetDraw()">Réinitialiser</button></div>' +
    '<div class="scenes"><b style="margin-right:6px">Écran public :</b>' +
    [['draw', 'Tirage'], ['map', 'Carte'], ['recap', 'Récapitulatif'], ['announce', 'Annonce']].map(([k, l]) => '<button class="' + (live.scene === k ? 'on' : '') + '" onclick="scene(\'' + k + '\')">' + l + '</button>').join('');
  if (!po && c.opt.bySector && A.sectors.length) h += '<span style="margin-left:12px">Secteur affiché :</span><select style="width:auto" onchange="cur().live.view=this.value;save();renderTop()"><option value="auto">Automatique (dernier saisi)</option>' + A.sectors.map(s => '<option' + (live.view === s.name ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') + '</select>';
  h += '</div></div>';
  WARN.forEach(w => h += '<div class="ban wa">' + esc(w) + '</div>');
  if (FEAS) h += FEAS.ok === true ? '<div class="ban ok">✓ Le tirage peut être mené à son terme avec les contraintes actives.</div>' : FEAS.msgs.map(m => '<div class="ban ' + (FEAS.ok === false ? 'er' : 'wa') + '">' + (FEAS.ok === false ? '⚠ Tirage impossible : ' : '') + esc(m) + '</div>').join('');
  if (!c.clubs.length) h += '<div class="card empty">Aucun club. Ouvrez l\'onglet <b>Clubs</b> pour importer votre liste (Excel ou CSV).</div>';
  else if (!c.rows.length) h += '<div class="card empty">' + c.clubs.length + ' clubs prêts. Vérifiez le format dans <b>Format et règles</b>, puis cliquez sur <b>Préparer le tirage</b>.</div>';
  let k = 0;
  const inp = (i, j, ph) => {
    const s = A.st[i][j], v = c.rows[i].cells[j].v;
    const cl = s.s === 'ok' ? 'ok' : s.s === 'err' ? 'er' : '';
    const nm = s.club ? '<div class="nm">' + esc(s.club.name) + '<small>' + [s.club.level, s.club.sector, s.club.commune].filter(Boolean).map(esc).join(' · ') + '</small></div>' : '<div class="nm ph">' + ph + '</div>';
    return '<div class="cb"><input class="num ' + cl + '" inputmode="numeric" autocomplete="off" data-r="' + i + '" data-c="' + j + '" data-k="' + (k++) + '" value="' + esc(/^\d+$/.test(String(v)) ? L.pad(v, D()) : v) + '" placeholder="N°">' + nm + '</div>';
  };
  const msgs = (i) => {
    let m = '';
    c.rows[i].cells.forEach((_, j) => { const s = A.st[i][j]; if (s.s === 'err') m += '<div class="msg er">⚠ ' + esc(s.m) + (s.club ? ' <button class="sm" onclick="force(' + i + ',' + j + ')">Autoriser cette exception</button>' : '') + '</div>'; else if (s.force) m += '<div class="msg wa">' + esc(s.m) + ' <button class="sm" onclick="unforce(' + i + ',' + j + ')">Retirer l\'exception</button></div>'; });
    const x = A.info[i];
    if (x.note) m += '<div class="msg in">⇄ ' + esc(x.note) + '</div>';
    if (!po && !c.rows[i].exempt && x.home && !x.away) { const p = L.partners(c, A, i); if (p) m += '<div class="msg in">Adversaires compatibles : ' + (p.length ? p.map(z => L.pad(z.n, D())).join(' · ') : '<b>aucun</b>') + '</div>'; }
    return m ? '<div class="msgs">' + m + '</div>' : '';
  };
  let lastSec = null;
  c.rows.forEach((r, i) => {
    if (!po && c.opt.bySector && r.sector !== lastSec) {
      lastSec = r.sector; const S = A.sectors.find(s => s.name === r.sector);
      h += '<div class="sec"><h3 class="ft">Secteur ' + esc(r.sector) + '</h3>' + (S ? '<span class="tag ' + (S.done ? 'done' : '') + '">' + S.drawn + ' / ' + S.total + ' clubs</span>' : '') + '<button class="sm" onclick="cur().live.view=\'' + esc(r.sector).replace(/'/g, "\\'") + '\';save();renderAll()">Afficher ce secteur</button></div>';
    }
    const x = A.info[i], bad = A.st[i].some(s => s.s === 'err');
    if (po) {
      h += '<div class="prow ' + (x.complete ? 'full' : '') + '"><h4><span class="ft">' + esc(r.label) + '</span><span>' + x.count + ' / ' + r.cells.length + ' <button class="sm" onclick="clearRow(' + i + ')">Vider</button></span></h4><div class="pcells">' +
        r.cells.map((_, j) => inp(i, j, c.opt.pots && c.opt.potSlot ? 'Chapeau ' + (j + 1) : 'Club ' + (j + 1))).join('') + '</div>' + msgs(i) + '</div>';
    } else if (r.exempt) {
      h += '<div class="mrow ex ' + (x.complete ? 'full' : '') + (bad ? ' bad' : '') + '"><div class="lab">Exempt<small>' + esc(r.sector || '') + '</small></div>' + inp(i, 0, 'Club exempté') + '<button class="sm" onclick="clearRow(' + i + ')">Vider</button>' + msgs(i) + '</div>';
    } else {
      h += '<div class="mrow ' + (x.complete ? 'full' : '') + (bad ? ' bad' : '') + '"><div class="lab">' + esc(r.label) + '<small>' + (r.sector ? esc(r.sector) : '') + '</small></div>' + inp(i, 0, 'Recevant') + '<div class="vs">contre</div>' + inp(i, 1, 'Visiteur') + '<button class="sm" onclick="clearRow(' + i + ')">Vider</button>' + msgs(i) + '</div>';
    }
  });
  $('#tirMain').innerHTML = h;
  // aside
  const lc = (() => { let b = null; c.rows.forEach((r, i) => r.cells.forEach((cl, j) => { if (A.st[i][j].s === 'ok' && cl.t && (!b || cl.t > b.t)) b = { t: cl.t, club: A.st[i][j].club, r: i }; })); return b; })();
  let a = '<div class="card"><h3>Dernier club tiré</h3>' + (lc ? '<div class="lastc"><b class="n">' + L.pad(lc.club.n, D()) + '</b><div><b style="font-size:20px">' + esc(lc.club.name) + '</b><br><small>' + esc(c.rows[lc.r].label) + (lc.club.level ? ' · ' + esc(lc.club.level) : '') + '</small></div></div>' : '<small class="h">Aucun pour l\'instant</small>') + '</div>';
  a += '<div class="card"><h3>Clubs restants (' + A.remaining.length + ')</h3><small class="h" style="margin-bottom:8px">Cliquez sur un club pour le placer dans la prochaine case vide.</small><div class="chips">' +
    A.remaining.map(z => '<span class="chip" onclick="placeNext(' + z.n + ')" title="' + esc([z.level, z.sector, z.commune].filter(Boolean).join(' · ')) + '"><b>' + L.pad(z.n, D()) + '</b>' + esc(z.name) + '</span>').join('') + '</div></div>';
  if (live.scene === 'announce' || true) a += '<div class="card"><h3>Écran d\'annonce</h3><label class="f">Titre</label><input id="annT" value="' + esc(live.annTitle) + '"><label class="f">Texte</label><input id="annX" value="' + esc(live.annText) + '"><small class="h">Visible quand l\'écran public est sur « Annonce ».</small></div>';
  $('#tirAside').innerHTML = a;
  $('#annT').onchange = e => { c.live.annTitle = e.target.value; save(); };
  $('#annX').onchange = e => { c.live.annText = e.target.value; save(); };
  bindNums();
}
function bindNums() {
  const d = D();
  $$('#tirMain input.num').forEach(n => {
    const i = +n.dataset.r, j = +n.dataset.c, k = +n.dataset.k;
    n.addEventListener('input', () => {
      const clean = n.value.replace(/\D/g, ''); if (clean !== n.value) n.value = clean;
      if (clean === '' && cur().rows[i].cells[j].v !== '') commit(i, j, '', k);
      else if (clean.length >= d && /[1-9]/.test(clean)) commit(i, j, clean, k + 1);
    });
    n.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); commit(i, j, n.value.replace(/\D/g, ''), k + 1); }
      if (e.key === 'Escape') { n.value = ''; commit(i, j, '', k); }
    });
    n.addEventListener('change', () => commit(i, j, n.value.replace(/\D/g, ''), null));
    n.addEventListener('focus', () => n.select());
  });
}
function focusK(k) { if (k == null) return; const n = document.querySelector('#tirMain [data-k="' + k + '"]'); if (n) { n.focus(); n.select(); } }
function commit(i, j, v, nextK) {
  const c = cur(), cl = c.rows[i] && c.rows[i].cells[j]; if (!cl) return;
  v = String(v || '').trim().replace(/^0+(?=\d)/, '');
  if (String(cl.v).replace(/^0+(?=\d)/, '') === v) { focusK(nextK); return; }
  snap(); cl.v = v; cl.t = v ? Date.now() : 0; cl.force = false;
  c.live.last = v ? { r: i, c: j } : c.live.last;
  FEAS = null; save(); autoRecap();
  renderTop(); renderTirage();
  const A = L.analyze(c);
  if (v && A.st[i][j].s === 'ok' && c.opt && (c.rules.sameLevel || c.rules.sameTag || c.rules.avoidPairs || +c.rules.maxKm || c.opt.pots || c.rules.forceHome || c.rules.forceAway)) {
    const f = L.feasibility(c, A); if (f.ok === false) { FEAS = f; renderTirage(); }
  }
  focusK(A.st[i][j].s === 'err' ? (document.querySelector('#tirMain [data-r="' + i + '"][data-c="' + j + '"]') || {}).dataset?.k : nextK);
}
function placeNext(n) {
  const c = cur(), A = L.analyze(c);
  const f = document.activeElement;
  if (f && f.matches && f.matches('#tirMain input.num') && !f.value) return commit(+f.dataset.r, +f.dataset.c, String(n), +f.dataset.k + 1);
  for (let i = 0; i < c.rows.length; i++) for (let j = 0; j < c.rows[i].cells.length; j++) if (!String(c.rows[i].cells[j].v).trim()) { const k = $('#tirMain [data-r="' + i + '"][data-c="' + j + '"]').dataset.k; return commit(i, j, String(n), +k + 1); }
  toast('Aucune case vide');
}
async function prep() {
  const c = cur();
  if (!c.clubs.length) return info('Importez d\'abord des clubs dans l\'onglet « Clubs ».');
  if (c.rows.some(r => r.cells.some(x => String(x.v).trim())) && !await confirmBox('Préparer à nouveau efface toutes les saisies du tirage en cours. Continuer ?', 'Effacer et préparer', 'd')) return;
  snap();
  const r = L.prepare(c); c.rows = r.rows; c.live.last = null; WARN = r.warnings; FEAS = L.feasibility(c);
  if (FEAS.ok === true && !WARN.length) FEAS = null;
  save(); renderAll();
  toast(c.format === 'poules' ? c.rows.length + ' poules préparées' : c.rows.filter(x => !x.exempt).length + ' rencontres préparées');
  focusK(0);
}
function clearRow(i) { const c = cur(); snap(); c.rows[i].cells.forEach(x => { x.v = ''; x.t = 0; x.force = false; }); FEAS = null; save(); renderAll(); }
function force(i, j) { const c = cur(); snap(); c.rows[i].cells[j].force = true; save(); renderAll(); }
function unforce(i, j) { const c = cur(); snap(); c.rows[i].cells[j].force = false; save(); renderAll(); }
async function resetDraw() {
  const c = cur(); if (!c.rows.length) return;
  if (!await confirmBox('Réinitialiser le tirage ?\nToutes les saisies seront effacées (annulable avec « Annuler »).', 'Réinitialiser', 'd')) return;
  snap(); c.rows.forEach(r => r.cells.forEach(x => { x.v = ''; x.t = 0; x.force = false; })); c.live.last = null; FEAS = null; save(); renderAll();
}
function check() { const c = cur(); FEAS = c.rows.length ? L.feasibility(c) : { ok: null, msgs: ['Préparez d\'abord le tirage.'] }; renderTirage(); }
async function auto() {
  const c = cur(); if (!c.rows.length) return info('Préparez d\'abord le tirage.');
  const po = c.format === 'poules', geo = po && c.opt.autoMode === 'geo';
  if (!await confirmBox((po ? 'Répartir automatiquement' : 'Tirer automatiquement') + ' tous les clubs restants dans les cases vides' + (geo ? ' (répartition géographique)' : ' (au hasard, en respectant les contraintes)') + ' ?')) return;
  const r = L.autoFill(c, geo);
  if (!r.ok) { FEAS = { ok: false, msgs: [r.msg] }; return renderTirage(); }
  snap(); let t = Date.now(); r.fills.forEach(f => { const x = c.rows[f.r].cells[f.c]; x.v = String(f.n); x.t = t++; x.force = false; });
  FEAS = null; save(); renderAll(); autoRecap(); toast(r.fills.length + ' clubs placés');
}
/* Fin du tirage : bascule automatique sur le récapitulatif */
let recapT = 0;
function drawDone(c) { const A = L.analyze(c); return c.rows.length && A.stats.rest === 0 && !A.errors.length && A.info.every(x => x.complete); }
function autoRecap() {
  clearTimeout(recapT); const c = cur();
  if (c.live.scene !== 'draw' || !drawDone(c)) return;
  recapT = setTimeout(() => { const c2 = cur(); if (c2.id === c.id && c2.live.scene === 'draw' && drawDone(c2)) { c2.live.scene = 'recap'; save(); renderAll(); toast('Tirage terminé : récapitulatif à l\'écran'); } }, 4500);
}
function scene(s) { cur().live.scene = s; save(); renderTirage(); }

/* ---------- Export ---------- */
function download(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
const fname = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, ' ') || 'tirage';
function exportRes(fmt) {
  const c = cur(), t = L.resultsTable(c), n = fname('Tirage ' + c.name + ' ' + (c.edition || ''));
  if (fmt === 'csv') return download(n + '.csv', L.toCSV(t), 'text/csv');
  const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet([[c.name + (c.edition ? ' – ' + c.edition : '')], [c.phase || ''], []].concat(t));
  ws['!cols'] = t[0].map((_, i) => ({ wch: i === 3 || i === 6 ? 30 : 12 }));
  XLSX.utils.book_append_sheet(wb, ws, 'Tirage'); XLSX.writeFile(wb, n + '.xlsx');
}

/* ================= ONGLET CLUBS ================= */
let IMPORT = null;
function renderClubs() {
  const c = cur(), started = c.rows.some(r => r.cells.some(x => String(x.v).trim()));
  if (!$('#communes').children.length) $('#communes').innerHTML = L.communes().sort().map(x => '<option value="' + esc(x) + '">').join('');
  let h = '<div class="card"><h2>Importer la liste des clubs</h2><small class="h">Fichier Excel (.xlsx, .xls) ou CSV. Colonnes reconnues : Numéro, Club, Niveau, Secteur, Poule d\'origine, Chapeau, Commune. Seule la colonne Club est obligatoire ; « Montbeton/Lacourt (D3) » donne automatiquement le niveau D3. Depuis Numbers : Fichier › Exporter vers › Excel.</small>' +
    '<div class="row-f" style="margin-top:10px"><input type="file" id="impFile" accept=".xlsx,.xls,.csv,.txt,.numbers" style="width:auto"></div>' +
    '<label class="f">… ou collez la liste (une ligne par club)</label><textarea id="impTxt" rows="4" placeholder="01;FC Montauban;D1&#10;02;JEM;D2"></textarea>' +
    '<div class="row-f" style="margin-top:10px"><button onclick="readImport()">Analyser</button><span id="impInfo" style="font-weight:600"></span></div>' +
    (IMPORT ? '<div class="row-f" style="margin-top:10px"><button class="p" onclick="applyImport(false)">Remplacer la liste (' + IMPORT.length + ' clubs)</button><button onclick="applyImport(true)">Ajouter à la liste</button><button onclick="IMPORT=null;renderClubs()">Abandonner</button></div>' : '') + '</div>';
  if (started) h += '<div class="ban wa">Le tirage est en cours : modifier les numéros changera les clubs affichés dans les rencontres déjà saisies.</div>';
  h += '<div class="card"><div class="row-f" style="justify-content:space-between"><h2>' + c.clubs.length + ' clubs</h2><div class="row-f"><button onclick="addClub()">+ Ajouter un club</button><button onclick="renum(false)">Renuméroter 1…N</button><button onclick="renum(true)">Renuméroter par ordre alphabétique</button><button onclick="guessAll()">Trouver les communes</button><button onclick="exportClubs()">Exporter la liste (Excel)</button><button class="d" onclick="clearClubs()">Vider</button></div></div>' +
    '<table class="cl"><thead><tr><th>N°</th><th>Club</th><th>Niveau</th><th>Secteur</th><th>Poule d\'origine</th><th>Chapeau</th><th>Commune (carte)</th><th></th><th></th></tr></thead><tbody>' +
    c.clubs.map((z, i) => '<tr><td><input class="n" value="' + z.n + '" data-i="' + i + '" data-f="n"></td><td><input value="' + esc(z.name) + '" data-i="' + i + '" data-f="name"></td><td><input style="width:80px" value="' + esc(z.level || '') + '" data-i="' + i + '" data-f="level"></td><td><input style="width:120px" value="' + esc(z.sector || '') + '" data-i="' + i + '" data-f="sector"></td><td><input style="width:110px" value="' + esc(z.tag || '') + '" data-i="' + i + '" data-f="tag"></td><td><input style="width:70px" value="' + esc(z.pot || '') + '" data-i="' + i + '" data-f="pot"></td><td><input list="communes" value="' + esc(z.commune || '') + '" data-i="' + i + '" data-f="commune"></td><td class="geo" title="' + (L.coords(z) ? 'Commune localisée sur la carte' : 'Commune inconnue : le club n\'apparaîtra pas sur la carte') + '">' + (L.coords(z) ? '📍' : (z.commune ? '⚠️' : '')) + '</td><td><button class="sm d" onclick="delClub(' + i + ')">✕</button></td></tr>').join('') + '</tbody></table></div>';
  $('#tabClubs').innerHTML = h;
  $('#impFile').onchange = e => readImport(e.target.files[0]);
  $$('#tabClubs table input').forEach(n => n.onchange = () => {
    const z = c.clubs[+n.dataset.i], f = n.dataset.f;
    if (f === 'n') { const v = parseInt(n.value, 10); if (!(v > 0) || c.clubs.some((o, k) => k !== +n.dataset.i && o.n === v)) { n.value = z.n; return info('Numéro invalide ou déjà attribué.'); } z.n = v; }
    else if (f === 'commune') { z.commune = L.findCommune(n.value) || n.value.trim(); n.value = z.commune; const td = n.parentNode.nextSibling; td.textContent = L.coords(z) ? '📍' : (z.commune ? '⚠️' : ''); }
    else z[f] = n.value.trim();
    save(); renderTop();
  });
}
async function readImport(file) {
  let rows = [];
  try {
    if (file) {
      if (/\.numbers$/i.test(file.name)) return info('Les fichiers Numbers ne peuvent pas être lus directement.\nDans Numbers : Fichier › Exporter vers › Excel, puis importez le fichier .xlsx.');
      if (/\.xlsx?$/i.test(file.name)) {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        for (const n of wb.SheetNames) { rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' }); if (rows.filter(r => r.some(Boolean)).length > 1) break; }
      } else {
        const buf = await file.arrayBuffer(); let t = new TextDecoder('utf-8').decode(buf);
        if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf);
        rows = L.splitCSV(t);
      }
    } else rows = L.splitCSV($('#impTxt').value);
  } catch (e) { return info('Lecture impossible : ' + e.message); }
  IMPORT = L.rowsToClubs(rows);
  renderClubs();
  $('#impInfo').textContent = IMPORT.length ? IMPORT.length + ' clubs reconnus, dont ' + IMPORT.filter(L.coords).length + ' localisés sur la carte. Premier : ' + L.pad(IMPORT[0].n, 2) + ' ' + IMPORT[0].name + (IMPORT[0].level ? ' (' + IMPORT[0].level + ')' : '') : 'Aucun club reconnu.';
  if (!IMPORT.length) IMPORT = null;
}
async function applyImport(add) {
  const c = cur();
  if (c.rows.some(r => r.cells.some(x => String(x.v).trim())) && !await confirmBox('Un tirage est en cours. Modifier la liste des clubs peut le rendre incohérent ; pensez à « Préparer le tirage » ensuite. Continuer ?')) return;
  if (add) { let m = Math.max(0, ...c.clubs.map(z => z.n)); IMPORT.forEach(z => { if (c.clubs.some(o => o.n === z.n)) z.n = ++m; else m = Math.max(m, z.n); }); c.clubs = c.clubs.concat(IMPORT).sort((a, b) => a.n - b.n); }
  else c.clubs = IMPORT;
  IMPORT = null; c.rows = []; c.hist = []; c.fut = []; c.live.last = null; WARN = []; FEAS = null;
  save(); renderAll(); toast(c.clubs.length + ' clubs enregistrés – pensez à « Préparer le tirage »');
}
function addClub() { const c = cur(); c.clubs.push({ n: Math.max(0, ...c.clubs.map(z => z.n)) + 1, name: 'Nouveau club', level: '', sector: '', tag: '', pot: '', commune: '' }); save(); renderAll(); }
async function delClub(i) { const c = cur(); if (!await confirmBox('Supprimer « ' + c.clubs[i].name + ' » ?', 'Supprimer', 'd')) return; c.clubs.splice(i, 1); save(); renderAll(); }
async function renum(alpha) {
  const c = cur(); if (!await confirmBox('Renuméroter tous les clubs de 1 à ' + c.clubs.length + (alpha ? ' par ordre alphabétique' : ' dans l\'ordre actuel') + ' ?')) return;
  if (alpha) c.clubs.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  c.clubs.forEach((z, i) => z.n = i + 1); save(); renderAll();
}
function guessAll() { const c = cur(); let k = 0; c.clubs.forEach(z => { if (!L.coords(z)) { const g = L.guessCommune(z.name); if (g) { z.commune = g; k++; } } }); save(); renderAll(); toast(k + ' commune(s) trouvée(s)'); }
async function clearClubs() { const c = cur(); if (!await confirmBox('Supprimer tous les clubs et le tirage de cette compétition ?', 'Tout supprimer', 'd')) return; c.clubs = []; c.rows = []; save(); renderAll(); }
function exportClubs() {
  const c = cur(), t = [['Numéro', 'Club', 'Niveau', 'Secteur', 'Poule d\'origine', 'Chapeau', 'Commune']].concat(c.clubs.map(z => [z.n, z.name, z.level || '', z.sector || '', z.tag || '', z.pot || '', z.commune || '']));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(t), 'Clubs'); XLSX.writeFile(wb, fname('Clubs ' + c.name) + '.xlsx');
}

/* ================= ONGLET FORMAT ET RÈGLES ================= */
function bindModel(root, obj, after) {
  $$(root + ' [data-m]').forEach(n => {
    const path = n.dataset.m.split('.'), get = () => path.reduce((o, k) => o[k], obj()), set = v => { const o = path.slice(0, -1).reduce((o, k) => o[k], obj()); o[path[path.length - 1]] = v; };
    const v = get();
    if (n.type === 'checkbox') n.checked = !!v; else if (n.type === 'radio') n.checked = n.value === String(v); else n.value = v == null ? '' : v;
    n.addEventListener('change', () => { set(n.type === 'checkbox' ? n.checked : n.type === 'number' || n.type === 'range' ? +n.value : n.value); save(); if (after) after(n); });
  });
}
function renderRegles() {
  const c = cur(), secs = L.sectorsOf(c), po = c.format === 'poules';
  const lv = [...new Set(c.clubs.map(z => z.level).filter(Boolean))];
  let h = '<div class="grid2"><div>' +
    '<div class="card"><h2>Format du tirage</h2>' +
    '<label class="c"><input type="radio" name="fmt" value="ko" data-m="format"> Élimination directe (rencontres recevant / visiteur)</label>' +
    '<label class="c"><input type="radio" name="fmt" value="poules" data-m="format"> Groupes / poules</label>' +
    '<small class="h">Pour un tirage par chapeaux, activez « Chapeaux » ci-dessous et renseignez la colonne Chapeau des clubs.</small></div>';
  if (!po) h += '<div class="card"><h2>Élimination directe</h2>' +
    '<label class="c"><input type="checkbox" data-m="opt.bySector"> Tirage séparé par secteur / groupe</label><small class="h">' + (secs.length ? 'Secteurs trouvés : ' + secs.map(esc).join(', ') : 'Aucun secteur : renseignez la colonne Secteur des clubs.') + ' Les clubs d\'un secteur ne peuvent rencontrer que des clubs du même secteur. Les secteurs apparaissent en onglets à l\'écran.</small>' +
    '<label class="f">Clubs exemptés d\'office (hors tirage)</label><input data-m="opt.exemptClubs" placeholder="ex. 4, 12"><small class="h">Numéros séparés par des virgules. Si le nombre de clubs est impair, une case « Exempt » est créée automatiquement et se tire comme une rencontre.</small></div>';
  else h += '<div class="card"><h2>Groupes / poules</h2><div class="grid3"><div><label class="f">Nombre de poules</label><input type="number" min="1" max="26" data-m="opt.poules.count"></div><div><label class="f">Clubs par poule</label><input type="number" min="2" max="20" data-m="opt.poules.size"></div><div><label class="f">Noms (facultatif)</label><input data-m="opt.poules.names" placeholder="A, B, C, D"></div></div>' +
    '<small class="h">' + c.clubs.length + ' clubs · ' + c.opt.poules.count * c.opt.poules.size + ' places.</small>' +
    '<label class="f">Répartition automatique</label><select data-m="opt.autoMode"><option value="aleatoire">Au hasard (en respectant les contraintes)</option><option value="geo">Géographique (clubs proches ensemble)</option></select></div>';
  h += '<div class="card"><h2>Chapeaux</h2><label class="c"><input type="checkbox" data-m="opt.pots"> Utiliser les chapeaux (colonne « Chapeau » des clubs)</label>' +
    (!po ? '<div class="grid2"><div><label class="f">Chapeau des recevants</label><input data-m="opt.potHome"></div><div><label class="f">Chapeau des visiteurs</label><input data-m="opt.potAway"></div></div>'
      : '<div class="grid2"><div><label class="f">Maximum de clubs d\'un même chapeau par poule</label><input type="number" min="1" data-m="opt.potMax"></div><div><label class="c" style="margin-top:34px"><input type="checkbox" data-m="opt.potSlot"> La ligne 1 de chaque poule reçoit le chapeau 1, la ligne 2 le chapeau 2…</label></div></div>') +
    '<small class="h">Chapeaux renseignés : ' + ([...new Set(c.clubs.map(z => z.pot).filter(Boolean))].map(p => p + ' (' + c.clubs.filter(z => z.pot === p).length + ')').join(', ') || 'aucun') + '</small></div>';
  h += '</div><div><div class="card"><h2>Contraintes</h2><small class="h">Chaque contrainte peut être activée ou non selon la compétition. Une saisie qui ne la respecte pas est signalée et n\'apparaît pas à l\'écran public, sauf exception autorisée.</small>' +
    '<label class="c"><input type="checkbox" data-m="rules.sameLevel"> Éviter deux clubs du même niveau ' + (po ? 'dans une poule' : 'l\'un contre l\'autre') + '</label><small class="h">Niveaux présents : ' + (lv.map(esc).join(', ') || 'aucun') + '</small>' +
    '<label class="c"><input type="checkbox" data-m="rules.sameTag"> Éviter deux clubs d\'une même poule d\'origine (colonne « Poule d\'origine »)</label>' +
    '<label class="f">Confrontations interdites</label><input data-m="rules.avoidPairs" placeholder="ex. 3-7, 5-12"><small class="h">Paires de numéros (clubs d\'une même entente, équipes 1 et 2 d\'un même club…).</small>' +
    '<label class="f">Distance maximale entre deux clubs (km, 0 = aucune)</label><input type="number" min="0" data-m="rules.maxKm"><small class="h">Répartition géographique : nécessite la commune des clubs (onglet Clubs).</small>';
  if (!po) h += '<label class="f">Clubs imposés recevants</label><input data-m="rules.forceHome" placeholder="ex. 2, 9"><label class="f">Clubs imposés visiteurs</label><input data-m="rules.forceAway" placeholder="ex. 1"><small class="h">Si un club imposé recevant est tiré en visiteur, la rencontre est inversée automatiquement à l\'écran.</small>' +
    '<label class="f">Le club de niveau inférieur reçoit</label><select data-m="rules.lowerHosts"><option value="0">Non</option><option value="1">À partir d\'un niveau d\'écart</option><option value="2">À partir de deux niveaux d\'écart</option><option value="3">À partir de trois niveaux d\'écart</option></select>' +
    '<label class="f">Ordre des niveaux (du plus haut au plus bas)</label><input data-m="rules.levels">';
  h += '<div class="row-f" style="margin-top:14px"><button class="p" onclick="checkRules()">Vérifier la faisabilité</button><span id="feasOut" style="font-weight:600"></span></div></div></div></div>';
  $('#tabRegles').innerHTML = h;
  bindModel('#tabRegles', cur, n => { FEAS = null; if (/format|bySector|opt\.pots/.test(n.dataset.m)) { WARN = []; renderRegles(); } renderTop(); });
}
function checkRules() {
  const c = cur(), o = $('#feasOut');
  const tmp = JSON.parse(JSON.stringify(c)); if (!tmp.rows.length || (tmp.format === 'poules') !== !!tmp.rows[0].label.startsWith('Poule')) tmp.rows = L.prepare(tmp).rows;
  const f = L.feasibility(tmp);
  o.style.color = f.ok === true ? 'var(--ok)' : f.ok === false ? 'var(--er)' : 'var(--wa)';
  o.textContent = f.ok === true ? '✓ Tirage réalisable avec ces contraintes.' : (f.ok === false ? 'Tirage impossible : ' : '') + f.msgs.join(' · ');
}

/* ================= ONGLET HABILLAGE ================= */
async function upload(file) {
  const r = await fetch('/api/upload', { method: 'POST', headers: { 'x-filename': encodeURIComponent(file.name).replace(/%/g, '_') }, body: file });
  if (!r.ok) throw new Error(await r.text()); return (await r.json()).url;
}
const FONTS = ['Playfair Display', 'Montserrat', 'Barlow Condensed', 'Barlow', 'Oswald', 'Avenir Next', 'Helvetica Neue'];
function renderHab() {
  const c = cur(), t = theme();
  const img = (k, lbl) => '<label class="f">' + lbl + '</label><div class="row-f">' + (t[k] ? '<img class="thumb" src="' + esc(t[k]) + '">' : '<small class="h">Aucun</small>') + '<input type="file" accept="image/*" data-up="' + k + '" style="width:auto">' + (t[k] ? '<button class="sm" onclick="theme()[\'' + k + '\']=\'\';save();renderHab()">Retirer</button>' : '') + '</div>';
  let h = '<div class="card"><div class="row-f"><h2 style="margin:0">Habillage</h2><select id="thSel" style="width:auto">' + Object.values(DB.themes).map(x => '<option value="' + x.id + '"' + (x.id === t.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select>' +
    '<button onclick="dupTheme()">Dupliquer</button>' + (Object.keys(DB.themes).length > 1 ? '<button class="d" onclick="delTheme()">Supprimer</button>' : '') + '<small class="h">Chaque compétition utilise un habillage. Modifier un habillage s\'applique à toutes les compétitions qui l\'utilisent.</small></div>' +
    '<label class="f">Nom de l\'habillage</label><input data-m="name" style="max-width:420px"></div>';
  h += '<div class="grid2"><div>' +
    '<div class="card"><h3>Couleurs et polices</h3><div class="row-f"><div><label class="f">Bleu nuit</label><input type="color" data-m="c1"></div><div><label class="f">Or</label><input type="color" data-m="c2"></div><div><label class="f">Crème (panneaux, titres)</label><input type="color" data-m="c3"></div><button style="margin-top:28px" onclick="Object.assign(theme(),{c1:\'#0E1C44\',c2:\'#E6A53A\',c3:\'#F7F0E1\'});save();renderHab()">Couleurs d\'origine</button></div>' +
    '<div class="grid2"><div><label class="f">Police des titres</label><select data-m="fontTitle">' + FONTS.map(f => '<option>' + f + '</option>').join('') + '</select></div><div><label class="f">Police des textes</label><select data-m="fontBody">' + FONTS.map(f => '<option>' + f + '</option>').join('') + '</select></div></div></div>' +
    '<div class="card"><h3>Logos et fond</h3>' + img('logoDistrict', 'Logo du District') + img('logoComp', 'Logo de la compétition') + img('bg', 'Image de fond (1920 × 1080)') + img('annImg', 'Affiche de l\'écran d\'accueil (affichée sur « Annonce »)') +
    '<label class="f">Assombrissement de l\'image de fond : <span id="dimV">' + t.bgDim + '</span> %</label><input type="range" min="0" max="95" data-m="bgDim" oninput="$(\'#dimV\').textContent=this.value"></div>' +
    '<div class="card"><h3>Titres et bandeau</h3><div class="grid3"><div><label class="f">Titre de la liste</label><input data-m="tList"></div><div><label class="f">Titre des rencontres</label><input data-m="tMatches"></div><div><label class="f">Titre des poules</label><input data-m="tGroups"></div></div>' +
    '<label class="f">Accroche (sous le logo, écriture manuscrite)</label><input data-m="tagline"><label class="f">Bandeau (en bas à gauche)</label><input data-m="banner"><label class="f">Annonces défilantes (une par ligne)</label><textarea rows="3" data-m="news"></textarea></div>' +
    '</div><div>' +
    '<div class="card"><h3>Partenaires</h3><div class="spons">' + (t.sponsors || []).map((s, i) => '<div><img src="' + esc(s.url) + '"><input value="' + esc(s.name || '') + '" placeholder="Nom" onchange="theme().sponsors[' + i + '].name=this.value;save()"><div class="row-f"><button class="sm" onclick="moveSp(' + i + ',-1)">◀</button><button class="sm" onclick="moveSp(' + i + ',1)">▶</button><button class="sm d" onclick="theme().sponsors.splice(' + i + ',1);save();renderHab()">✕</button></div></div>').join('') + '</div>' +
    '<label class="f">Ajouter des logos</label><input type="file" accept="image/*" multiple id="spUp"><small class="h">Au-delà de 5 logos, ils défilent par groupes.</small></div>' +
    '<div class="card"><h3>Fenêtre vidéo</h3><div class="grid2"><div><label class="f">Contenu</label><select data-m="video.mode"><option value="off">Désactivée</option><option value="obs">Caméra OBS (zone transparente)</option><option value="media">Vidéo ou image</option></select></div>' +
    '<div><label class="f">Position</label><select data-m="video.pos"><option value="right-top">À droite, en haut</option><option value="right-bottom">À droite, en bas</option><option value="custom">Personnalisée</option></select></div></div>' +
    '<label class="f">Étiquette</label><input data-m="video.label">' +
    '<div class="grid3" style="grid-template-columns:repeat(4,1fr)"><div><label class="f">X</label><input type="number" data-m="video.x"></div><div><label class="f">Y</label><input type="number" data-m="video.y"></div><div><label class="f">Largeur</label><input type="number" data-m="video.w"></div><div><label class="f">Hauteur</label><input type="number" data-m="video.h"></div></div><small class="h">X, Y, largeur et hauteur servent pour la position personnalisée (en pixels sur 1920 × 1080).</small>' +
    (t.video.mode === 'media' ? '<label class="f">Fichier vidéo (mp4) ou image</label><div class="row-f">' + (t.video.media ? '<small>' + esc(t.video.media.split('/').pop()) + '</small>' : '') + '<input type="file" accept="video/mp4,video/webm,image/*" id="vidUp" style="width:auto"></div>' : '') +
    '<div class="ban in" style="margin-top:12px;background:#e8eefb;color:var(--b)" id="camInfo"></div>' +
    '<label class="f">Sous la vidéo (colonne de droite)</label><select data-m="side"><option value="logo">Logo de la compétition</option><option value="map">Carte progressive (distance entre les clubs tirés)</option><option value="none">Rien (colonne masquée)</option></select><label class="c"><input type="checkbox" data-m="recapMap"> Carte des rencontres à droite du récapitulatif</label></div>' +
    '<div class="card"><h3>Animations</h3><label class="c"><input type="checkbox" data-m="anim.on"> Animations activées</label>' +
    '<label class="f">Durée des animations : <span id="spdV">×' + t.anim.speed + '</span></label><input type="range" min="0.4" max="2" step="0.1" data-m="anim.speed" oninput="$(\'#spdV\').textContent=\'×\'+this.value"><small class="h">Plus petit = plus rapide.</small>' +
    '<label class="c"><input type="checkbox" data-m="anim.overlay"> Carte de révélation en grand pour chaque club tiré</label>' +
    '<label class="f">Durée d\'affichage de la carte (ms)</label><input type="number" min="500" max="6000" step="100" data-m="anim.overlayMs">' +
    '<label class="c"><input type="checkbox" data-m="anim.idle"> Reflet périodique sur les clubs restant à tirer</label></div>' +
    '</div></div>';
  $('#tabHab').innerHTML = h;
  bindModel('#tabHab', theme, n => { if (/video|side/.test(n.dataset.m)) renderHab(); });
  $('#thSel').onchange = e => { cur().themeId = e.target.value; save(); renderHab(); };
  $$('#tabHab [data-up]').forEach(n => n.onchange = async () => { try { theme()[n.dataset.up] = await upload(n.files[0]); save(); renderHab(); } catch (e) { info('Envoi impossible : ' + e.message); } });
  $('#spUp').onchange = async e => { try { for (const f of e.target.files) theme().sponsors.push({ url: await upload(f), name: f.name.replace(/\.\w+$/, '') }); save(); renderHab(); } catch (er) { info('Envoi impossible : ' + er.message); } };
  if ($('#vidUp')) $('#vidUp').onchange = async e => { try { theme().video.media = await upload(e.target.files[0]); save(); renderHab(); } catch (er) { info('Envoi impossible : ' + er.message); } };
  const v = t.video, T = 190 + (c.opt.bySector && L.sectorsOf(c).length > 1 ? 48 : 0);
  const r = v.pos === 'custom' ? [v.x, v.y, v.w, v.h] : [1452, v.pos === 'right-bottom' ? 952 - 236 : T + 40, 420, 236];
  $('#camInfo').innerHTML = v.mode === 'obs' ? 'Dans OBS, placez la source caméra <b>sous</b> la source Diffusion, à X = ' + r[0] + ', Y = ' + r[1] + ', taille ' + r[2] + ' × ' + r[3] + ' (clic droit › Transformer › Éditer la transformation).' : v.mode === 'media' ? 'La vidéo est lue en boucle, sans le son, dans la fenêtre.' : 'Fenêtre vidéo désactivée.';
}
function moveSp(i, d) { const s = theme().sponsors, j = i + d; if (j < 0 || j >= s.length) return; [s[i], s[j]] = [s[j], s[i]]; save(); renderHab(); }
function dupTheme() { const t = JSON.parse(JSON.stringify(theme())); t.id = L.uid(); t.name = t.name + ' (copie)'; DB.themes[t.id] = t; cur().themeId = t.id; save(); renderHab(); toast('Habillage dupliqué'); }
async function delTheme() {
  const t = theme(); if (!await confirmBox('Supprimer l\'habillage « ' + t.name + ' » ?', 'Supprimer', 'd')) return;
  delete DB.themes[t.id]; const other = Object.keys(DB.themes)[0]; Object.values(DB.comps).forEach(c => { if (c.themeId === t.id) c.themeId = other; }); save(); renderHab();
}

/* ================= ONGLET COMPÉTITIONS ================= */
function renderComps() {
  const c = cur();
  let h = '<div class="card"><h2>Compétition en cours</h2><div class="grid3"><div><label class="f">Nom de la compétition</label><input data-m="name"></div><div><label class="f">Édition / saison</label><input data-m="edition"></div><div><label class="f">Tour / phase</label><input data-m="phase" placeholder="ex. 32es de finale"></div><div><label class="f">Date du tirage</label><input data-m="date" placeholder="ex. 15 décembre 2026"></div><div><label class="f">Date des matchs</label><input data-m="matchDates" placeholder="ex. 16 & 17 janvier"></div></div><small class="h">Ces informations apparaissent dans l\'en-tête de la diffusion.</small></div>';
  h += '<div class="card comps"><div class="row-f" style="justify-content:space-between"><h2>Toutes les compétitions</h2><div class="row-f"><button class="p" onclick="newComp(false)">+ Nouvelle compétition</button><button onclick="newComp(true)">Nouvelle avec les règles et l\'habillage actuels</button><label class="row-f" style="gap:6px"><button onclick="$(\'#impJson\').click()">Importer (.json)</button><input type="file" id="impJson" accept=".json" style="display:none"></label></div></div>' +
    Object.values(DB.comps).map(x => { const A = L.analyze(x); return '<div class="it ' + (x.id === c.id ? 'cur' : '') + '"><div><b style="font-size:18px">' + esc(x.name) + '</b> ' + esc(x.edition || '') + (x.phase ? ' · ' + esc(x.phase) : '') + '<br><small class="h">' + x.clubs.length + ' clubs · ' + (x.format === 'poules' ? 'Poules' : 'Élimination directe') + ' · ' + A.stats.drawn + ' / ' + A.stats.total + ' tirés · habillage « ' + esc((DB.themes[x.themeId] || {}).name || '') + ' »</small></div><div class="row-f">' +
      (x.id === c.id ? '<b style="color:var(--wa)">Affichée</b>' : '<button class="b" onclick="openComp(\'' + x.id + '\')">Ouvrir</button>') +
      '<button onclick="dupComp(\'' + x.id + '\',false)">Dupliquer</button><button onclick="dupComp(\'' + x.id + '\',true)">Dupliquer avec le tirage</button><button onclick="exportComp(\'' + x.id + '\')">Exporter</button>' + (Object.keys(DB.comps).length > 1 ? '<button class="d" onclick="delComp(\'' + x.id + '\')">Supprimer</button>' : '') + '</div></div>'; }).join('') + '</div>';
  $('#tabComps').innerHTML = h;
  bindModel('#tabComps', cur, () => renderTop());
  $('#impJson').onchange = async e => {
    try { const o = JSON.parse(await e.target.files[0].text()); const comp = o.comp || o; if (!comp.clubs) throw new Error('fichier non reconnu'); comp.id = L.uid(); if (o.theme) { o.theme.id = L.uid(); DB.themes[o.theme.id] = o.theme; comp.themeId = o.theme.id; } else if (!DB.themes[comp.themeId]) comp.themeId = Object.keys(DB.themes)[0]; DB.comps[comp.id] = comp; fixDB(); save(); renderComps(); toast('Compétition importée'); }
    catch (er) { info('Import impossible : ' + er.message); }
  };
}
function openComp(id) { DB.current = id; WARN = []; FEAS = null; save(); renderAll(); toast('La diffusion affiche maintenant cette compétition'); }
function newComp(keep) {
  const n = L.defComp(), c = cur();
  if (keep) { n.opt = JSON.parse(JSON.stringify(c.opt)); n.rules = JSON.parse(JSON.stringify(c.rules)); n.format = c.format; n.themeId = c.themeId; }
  else n.themeId = c.themeId;
  DB.comps[n.id] = n; DB.current = n.id; WARN = []; FEAS = null; save(); TAB = 'comps'; renderAll(); toast('Compétition créée – importez les clubs dans l\'onglet Clubs');
}
function dupComp(id, withDraw) {
  const n = JSON.parse(JSON.stringify(DB.comps[id])); n.id = L.uid(); n.name += ' (copie)'; n.hist = []; n.fut = [];
  if (!withDraw) { n.rows = []; n.live.last = null; }
  DB.comps[n.id] = n; save(); renderComps(); toast('Compétition dupliquée');
}
async function delComp(id) { if (!await confirmBox('Supprimer définitivement « ' + DB.comps[id].name + ' » et son tirage ?', 'Supprimer', 'd')) return; delete DB.comps[id]; if (DB.current === id) DB.current = Object.keys(DB.comps)[0]; save(); renderAll(); }
function exportComp(id) { const c = DB.comps[id]; download(fname(c.name + ' ' + (c.edition || '')) + '.json', JSON.stringify({ comp: c, theme: DB.themes[c.themeId] }, null, 1), 'application/json'); }

/* ================= ONGLET OBS ================= */
async function renderObs() {
  const base = location.origin;
  let h = '<div class="grid2"><div class="card"><h2>Brancher OBS Studio</h2><ol>' +
    '<li>Dans la scène de diffusion, ajoutez une source <b>Navigateur</b> nommée « Tirage – Diffusion » :<br><code>' + base + '/diffusion</code> <button class="sm" onclick="cp(\'' + base + '/diffusion\')">Copier</button><br>Largeur <b>1920</b>, hauteur <b>1080</b>. Décochez « Arrêter la source lorsqu\'elle n\'est pas visible ».</li>' +
    '<li>Ajoutez une deuxième source <b>Navigateur</b> nommée « Tirage – Commande » :<br><code>' + base + '/commande</code> <button class="sm" onclick="cp(\'' + base + '/commande\')">Copier</button><br>Placez-la dans une <b>scène à part</b> qui n\'est jamais diffusée (par exemple « Régie »), ou masquez-la avec l\'œil.</li>' +
    '<li>Pour saisir depuis OBS : clic droit sur la source Commande › <b>Interagir</b>. Une fenêtre s\'ouvre : tapez les numéros, Entrée pour valider.</li>' +
    '<li>Caméra : si la fenêtre vidéo est en mode « Caméra OBS », placez votre source caméra <b>sous</b> la source Diffusion, à l\'emplacement indiqué dans l\'onglet Habillage.</li>' +
    '<li>Le voyant en haut à droite devient vert quand OBS affiche la diffusion.</li></ol>' +
    '<small class="h">Les exports (Excel, CSV, JSON) et l\'envoi de logos se font depuis la fenêtre de l\'application, pas depuis OBS.</small></div>' +
    '<div class="card"><h2>Pendant le direct</h2><ul><li><b>Tapez le numéro</b> : il est validé tout seul dès que tous les chiffres sont saisis (ou avec Entrée), puis le curseur passe à la case suivante.</li><li><b>Échap</b> efface la case. <b>Cmd+Z</b> annule la dernière saisie, <b>Maj+Cmd+Z</b> la rétablit.</li><li>Une case en rouge n\'apparaît pas à l\'écran public. Le bouton « Autoriser cette exception » la valide quand même.</li><li>« Écran public » change ce que voient les spectateurs : tirage, carte, récapitulatif ou annonce.</li><li>Tout est enregistré automatiquement. Une copie de sauvegarde est créée toutes les 5 minutes.</li></ul>' +
    '<h3 style="margin-top:16px">Données</h3><div id="dataInfo"><small class="h">…</small></div></div></div>';
  $('#tabObs').innerHTML = h;
  try { const i = await (await fetch('/api/info')).json(); $('#dataInfo').innerHTML = '<small class="h">Dossier des données : <code>' + esc(i.dataDir) + '</code><br>Fichier : tirages.json — sauvegardes dans le sous-dossier « sauvegardes ». Menu Aide › Ouvrir le dossier des données.</small>'; } catch (e) {}
}
function cp(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Adresse copiée'), () => { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); toast('Adresse copiée'); }); }

addEventListener('resize', () => { const pb = $('#prevBox'), pf = $('#prevFrame'); if (pb && pf) pf.style.transform = 'scale(' + (pb.clientWidth / 1920) + ')'; });
connect();
