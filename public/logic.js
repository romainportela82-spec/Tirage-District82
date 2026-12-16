/* Moteur de tirage – District 82. Partagé entre commande, diffusion et tests. */
(function (root) {
  'use strict';
  let MAP = root.MAP82 || null, cIdx = null;
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/[^a-z0-9]+/g, ' ').trim();
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const nums = s => String(s || '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const pairs = s => String(s || '').split(/[,;\n]+/).map(p => nums(p)).filter(p => p.length === 2);
  const pad = (n, d) => String(n).padStart(d || 2, '0');
  const cell = () => ({ v: '', force: false, t: 0 });

  /* ---------- Communes / carte ---------- */
  function setMap(m) { MAP = m; cIdx = null; }
  function communeIndex() {
    if (!cIdx && MAP) { cIdx = new Map(); for (const k in MAP.communes) cIdx.set(norm(k), k); }
    return cIdx;
  }
  function findCommune(s) { const i = communeIndex(); return i && s ? i.get(norm(s)) || null : null; }
  function guessCommune(name) {
    const i = communeIndex(); if (!i) return null;
    const n = ' ' + norm(name) + ' '; let best = null;
    for (const [k, v] of i) if (k.length >= 4 && n.includes(' ' + k + ' ') && (!best || k.length > best[0].length)) best = [k, v];
    return best ? best[1] : null;
  }
  function coords(club) { const c = club && findCommune(club.commune); return c ? MAP.communes[c] : null; }
  function km(a, b) {
    const p = coords(a), q = coords(b); if (!p || !q) return null;
    return Math.hypot(p[0] - q[0], p[1] - q[1]) / MAP.proj[3] * 111.32;
  }

  /* ---------- Modèle ---------- */
  function defComp() {
    return {
      id: uid(), name: 'Nouvelle compétition', edition: '2026-2027', phase: '', date: '', matchDates: '', themeId: 'default',
      format: 'ko', clubs: [],
      opt: { bySector: false, exemptClubs: '', poules: { count: 4, size: 4, names: '' }, pots: false, potHome: '1', potAway: '2', potMax: 1, potSlot: false, autoMode: 'aleatoire' },
      rules: { sameLevel: false, sameTag: false, avoidPairs: '', maxKm: 0, forceHome: '', forceAway: '', lowerHosts: 0, levels: 'N1,N2,N3,R1,R2,R3,D1,D2,D3,D4,D5' },
      rows: [], live: { scene: 'draw', view: 'auto', last: null, annTitle: 'Le tirage va commencer', annText: '' }, hist: [], fut: []
    };
  }
  function sectorsOf(comp) {
    const s = []; comp.clubs.forEach(c => { const v = String(c.sector || '').trim(); if (v && !s.includes(v)) s.push(v); }); return s;
  }
  function drawable(comp) { const ex = new Set(nums(comp.opt.exemptClubs)); return comp.clubs.filter(c => !ex.has(c.n)); }
  function pouleNames(comp) {
    const given = String(comp.opt.poules.names || '').split(',').map(s => s.trim()).filter(Boolean);
    return Array.from({ length: comp.opt.poules.count }, (_, i) => given[i] || String.fromCharCode(65 + i));
  }
  function digits(comp) { return Math.max(2, String(Math.max(1, ...comp.clubs.map(c => c.n))).length); }
  function levelRank(comp, lvl) {
    if (!lvl) return null;
    const list = String(comp.rules.levels || '').split(',').map(s => norm(s));
    const i = list.indexOf(norm(lvl)); if (i >= 0) return i;
    const d = String(lvl).match(/\d+/); return d ? 100 + +d[0] : null;
  }

  /* Prépare les lignes (rencontres ou poules). Renvoie {rows, warnings} */
  function prepare(comp) {
    const rows = [], warnings = [], pool = drawable(comp);
    if (comp.format === 'poules') {
      const { count, size } = comp.opt.poules, names = pouleNames(comp);
      for (let i = 0; i < count; i++) rows.push({ label: 'Poule ' + names[i], cells: Array.from({ length: size }, cell) });
      if (pool.length > count * size) warnings.push(pool.length + ' clubs pour ' + count * size + ' places : augmentez le nombre ou la taille des poules.');
      if (pool.length < count * size) warnings.push((count * size - pool.length) + ' place(s) resteront vides.');
      return { rows, warnings };
    }
    const secs = sectorsOf(comp);
    let groups = [['', pool]];
    if (comp.opt.bySector) {
      if (!secs.length) warnings.push('Tirage par secteur activé, mais aucun club n\'a de secteur.');
      else {
        groups = secs.map(s => [s, pool.filter(c => String(c.sector || '').trim() === s)]);
        const none = pool.filter(c => !String(c.sector || '').trim());
        if (none.length) warnings.push(none.length + ' club(s) sans secteur ne seront pas tirés : ' + none.map(c => c.name).join(', '));
      }
    }
    let k = 1;
    for (const [s, list] of groups) {
      for (let i = 0; i < Math.floor(list.length / 2); i++) rows.push({ sector: s, label: 'Rencontre ' + (k++), cells: [cell(), cell()] });
      if (list.length % 2) rows.push({ sector: s, label: 'Exempt', exempt: true, cells: [cell()] });
    }
    return { rows, warnings };
  }

  /* ---------- Règles ---------- */
  function ctxOf(comp) {
    const R = comp.rules;
    return {
      po: comp.format === 'poules', fh: new Set(nums(R.forceHome)), fa: new Set(nums(R.forceAway)),
      avoid: pairs(R.avoidPairs).map(p => p.sort((a, b) => a - b).join('-')),
      pots: !!comp.opt.pots, potHome: String(comp.opt.potHome).trim(), potAway: String(comp.opt.potAway).trim()
    };
  }
  /* Conflit entre deux clubs réunis (match ou poule) */
  function pairConflict(comp, ctx, a, b) {
    const R = comp.rules;
    if (R.sameLevel && a.level && norm(a.level) === norm(b.level)) return 'Deux clubs de même niveau (' + a.level + ')';
    if (R.sameTag && a.tag && norm(a.tag) === norm(b.tag)) return 'Même poule d\'origine (' + a.tag + ')';
    if (ctx.avoid.includes([a.n, b.n].sort((x, y) => x - y).join('-'))) return 'Confrontation interdite (' + a.name + ' / ' + b.name + ')';
    if (+R.maxKm > 0) { const d = km(a, b); if (d != null && d > +R.maxKm) return 'Distance ' + Math.round(d) + ' km (max ' + R.maxKm + ' km)'; }
    if (!ctx.po) {
      if (ctx.fh.has(a.n) && ctx.fh.has(b.n)) return 'Deux clubs imposés recevants';
      if (ctx.fa.has(a.n) && ctx.fa.has(b.n)) return 'Deux clubs imposés visiteurs';
    }
    return null;
  }
  /* Le couple (h recevant, a visiteur) est-il valide ? (KO) */
  function koPairOK(comp, ctx, h, a) {
    if (ctx.pots && (String(h.pot).trim() !== ctx.potHome || String(a.pot).trim() !== ctx.potAway)) return false;
    return !pairConflict(comp, ctx, h, a);
  }
  function koAnyOK(comp, ctx, x, y) { return koPairOK(comp, ctx, x, y) || koPairOK(comp, ctx, y, x); }
  /* Règle propre à une case (sans tenir compte des autres clubs) */
  function slotRule(comp, ctx, row, j, club) {
    if (!ctx.po) {
      if (comp.opt.bySector && row.sector && String(club.sector || '').trim() !== row.sector) return 'Club du secteur « ' + (club.sector || 'aucun') + ' », pas « ' + row.sector + ' »';
      if (ctx.pots && !row.exempt) {
        const want = j === 0 ? ctx.potHome : ctx.potAway;
        if (String(club.pot).trim() !== want) return (j === 0 ? 'Recevant' : 'Visiteur') + ' à tirer dans le chapeau ' + want;
      }
    } else if (ctx.pots && comp.opt.potSlot && String(club.pot).trim() !== String(j + 1)) return 'Ligne réservée au chapeau ' + (j + 1);
    return null;
  }
  /* Orientation effective d'une rencontre (inversions automatiques) */
  function orient(comp, ctx, h, a) {
    if (ctx.fh.has(a.n) && !ctx.fh.has(h.n)) return { home: a, away: h, note: 'Inversion : ' + a.name + ' est imposé recevant' };
    if (ctx.fa.has(h.n) && !ctx.fa.has(a.n)) return { home: a, away: h, note: 'Inversion : ' + h.name + ' est imposé visiteur' };
    const gap = +comp.rules.lowerHosts;
    if (gap > 0) {
      const rh = levelRank(comp, h.level), ra = levelRank(comp, a.level);
      if (rh != null && ra != null && ra - rh >= gap) return { home: a, away: h, note: 'Inversion : ' + a.name + ' évolue ' + (ra - rh) + ' niveau(x) en dessous et reçoit' };
    }
    return { home: h, away: a, note: '' };
  }

  /* ---------- Analyse complète ---------- */
  function analyze(comp) {
    const byN = new Map(comp.clubs.map(c => [c.n, c])), ex = new Set(nums(comp.opt.exemptClubs)), ctx = ctxOf(comp);
    const used = new Map(), st = comp.rows.map(r => r.cells.map(() => ({ s: 'empty' })));
    // 1) identité des clubs
    comp.rows.forEach((row, i) => row.cells.forEach((cl, j) => {
      const v = String(cl.v || '').trim(); if (!v) return;
      const club = /^\d+$/.test(v) ? byN.get(parseInt(v, 10)) : null;
      if (!club) { st[i][j] = { s: 'err', m: 'Numéro ' + v + ' inconnu' }; return; }
      let m = null;
      if (ex.has(club.n)) m = 'Club exempté (hors tirage)';
      else if (used.has(club.n)) {
        const u = used.get(club.n);
        m = u.r === i ? (ctx.po ? 'Club déjà dans cette poule' : 'Même club en recevant et visiteur') : 'Déjà tiré (' + comp.rows[u.r].label + ')';
      } else m = slotRule(comp, ctx, row, j, club);
      if (m && !cl.force) { st[i][j] = { s: 'err', club, m }; return; }
      st[i][j] = { s: 'ok', club, force: !!m, m: m ? 'Exception autorisée : ' + m : '' };
      if (!used.has(club.n)) used.set(club.n, { r: i, c: j });
    }));
    // 2) règles entre clubs réunis (la case saisie en dernier porte l'erreur)
    comp.rows.forEach((row, i) => {
      const okIdx = row.cells.map((_, j) => j).filter(j => st[i][j].s === 'ok').sort((x, y) => (row.cells[x].t || 0) - (row.cells[y].t || 0));
      const kept = [];
      for (const j of okIdx) {
        const c = st[i][j].club; let m = null;
        for (const k of kept) { m = pairConflict(comp, ctx, st[i][k].club, c); if (m) break; }
        if (!m && ctx.po && ctx.pots && c.pot !== '' && c.pot != null) {
          const same = kept.filter(k => String(st[i][k].club.pot) === String(c.pot)).length;
          if (same >= (+comp.opt.potMax || 1)) m = 'Chapeau ' + c.pot + ' déjà représenté dans cette poule';
        }
        if (m && !row.cells[j].force) { st[i][j] = { s: 'err', club: c, m }; if (used.get(c.n) && used.get(c.n).r === i && used.get(c.n).c === j) used.delete(c.n); continue; }
        if (m) st[i][j] = { s: 'ok', club: c, force: true, m: 'Exception autorisée : ' + m };
        kept.push(j);
      }
    });
    // 3) synthèse par ligne
    const info = comp.rows.map((row, i) => {
      if (ctx.po) return { complete: row.cells.every((_, j) => st[i][j].s === 'ok'), count: row.cells.filter((_, j) => st[i][j].s === 'ok').length };
      if (row.exempt) return { complete: st[i][0].s === 'ok', exempt: true };
      const h = st[i][0].s === 'ok' ? st[i][0].club : null, a = st[i][1].s === 'ok' ? st[i][1].club : null;
      if (h && a) { const o = orient(comp, ctx, h, a); return { complete: true, home: o.home, away: o.away, swapped: o.home !== h, note: o.note }; }
      return { complete: false, home: h, away: a };
    });
    const pool = drawable(comp);
    const remaining = pool.filter(c => !used.has(c.n)).sort((x, y) => x.n - y.n);
    const secs = !ctx.po && comp.opt.bySector ? sectorsOf(comp) : [];
    const sectors = secs.map(s => {
      const idx = comp.rows.map((r, i) => i).filter(i => comp.rows[i].sector === s);
      return { name: s, total: pool.filter(c => String(c.sector || '').trim() === s).length, drawn: [...used.values()].filter(u => comp.rows[u.r].sector === s).length, done: idx.length > 0 && idx.every(i => info[i].complete) };
    });
    const matches = comp.rows.filter(r => !r.exempt);
    return {
      st, info, used: new Set(used.keys()), remaining, sectors,
      stats: { drawn: used.size, total: pool.length, rest: remaining.length, done: info.filter((x, i) => x.complete && !comp.rows[i].exempt).length, rows: ctx.po ? comp.rows.length : matches.length },
      errors: st.flatMap((r, i) => r.map((c, j) => c.s === 'err' ? { r: i, c: j, m: c.m } : null)).filter(Boolean)
    };
  }

  /* ---------- Solveurs : faisabilité, tirage et répartition automatiques ---------- */
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function koProblem(comp, A, sector) {
    const ctx = ctxOf(comp), halves = [], emptyRows = [], exRows = [];
    comp.rows.forEach((r, i) => {
      if (comp.opt.bySector && (r.sector || '') !== sector) return;
      if (r.exempt) { if (A.st[i][0].s !== 'ok') exRows.push(i); return; }
      const h = A.st[i][0].s === 'ok' ? A.st[i][0].club : null, a = A.st[i][1].s === 'ok' ? A.st[i][1].club : null;
      if (h && a) return;
      if (h) halves.push({ r: i, c: 1, ok: x => koPairOK(comp, ctx, h, x), with: h });
      else if (a) halves.push({ r: i, c: 0, ok: x => koPairOK(comp, ctx, x, a), with: a });
      else emptyRows.push(i);
    });
    const rem = A.remaining.filter(c => !comp.opt.bySector || String(c.sector || '').trim() === sector);
    return { ctx, halves, emptyRows, exRows, rem };
  }

  function koSolve(comp, A, sector, rnd) {
    const P = koProblem(comp, A, sector), need = P.halves.length + P.exRows.length + 2 * P.emptyRows.length;
    const label = sector ? ' (secteur ' + sector + ')' : '';
    if (P.rem.length !== need) return { ok: false, msg: P.rem.length + ' club(s) restant(s) pour ' + need + ' place(s)' + label + '. Relancez « Préparer le tirage ».' };
    const budget = { n: 30000 }, ctx = P.ctx;
    function search(rem, halves, nEmpty, nEx) {
      if (budget.n-- <= 0) throw new Error('budget');
      if (halves.length) {
        let bi = -1, bc = null;
        halves.forEach((h, i) => { const c = rem.filter(h.ok); if (!bc || c.length < bc.length) { bi = i; bc = c; } });
        if (!bc.length) return null;
        if (rnd) shuffle(bc);
        const rest = halves.filter((_, i) => i !== bi);
        for (const x of bc) { const r = search(rem.filter(y => y !== x), rest, nEmpty, nEx); if (r) return [{ half: halves[bi], x }].concat(r); }
        return null;
      }
      if (!rem.length) return [];
      let bx = null, bp = null;
      for (const x of rem) { const p = rem.filter(y => y !== x && koAnyOK(comp, ctx, x, y)); if (!bp || p.length < bp.length) { bx = x; bp = p; } }
      const opts = bp.map(y => ({ y }));
      if (nEx > 0) opts.push({ ex: true });
      if (rnd) shuffle(opts);
      for (const o of opts) {
        if (o.ex) { const r = search(rem.filter(z => z !== bx), [], nEmpty, nEx - 1); if (r) return [{ ex: bx }].concat(r); continue; }
        if (nEmpty <= 0) continue;
        const r = search(rem.filter(z => z !== bx && z !== o.y), [], nEmpty - 1, nEx);
        if (r) { const pair = koPairOK(comp, ctx, bx, o.y) ? [bx, o.y] : [o.y, bx]; if (rnd && koPairOK(comp, ctx, o.y, bx) && Math.random() < .5) pair.reverse(); return [{ pair }].concat(r); }
      }
      return null;
    }
    let sol;
    try { sol = search(P.rem.slice(), P.halves, P.emptyRows.length, P.exRows.length); }
    catch (e) { return { ok: null, msg: 'Vérification trop longue' + label + ' : faisabilité non garantie.' }; }
    if (sol) return { ok: true, sol, P };
    return { ok: false, msg: explainKO(comp, P) + label };
  }
  function explainKO(comp, P) {
    for (const h of P.halves) if (!P.rem.some(h.ok)) return 'Aucun adversaire compatible pour ' + h.with.name + ' (' + comp.rows[h.r].label + ') parmi les clubs restants';
    if (!P.exRows.length) for (const x of P.rem) if (!P.rem.some(y => y !== x && koAnyOK(comp, P.ctx, x, y))) return x.name + ' ne peut plus affronter aucun club restant avec les contraintes actives';
    if (P.ctx.pots) {
      const h = P.rem.filter(c => String(c.pot).trim() === P.ctx.potHome).length, a = P.rem.filter(c => String(c.pot).trim() === P.ctx.potAway).length;
      if (h !== a) return 'Chapeaux déséquilibrés : ' + h + ' club(s) dans le chapeau ' + P.ctx.potHome + ', ' + a + ' dans le chapeau ' + P.ctx.potAway;
    }
    return 'Aucune combinaison ne permet de terminer le tirage avec les contraintes actives';
  }

  function pouleSolve(comp, A, rnd, geo) {
    const ctx = ctxOf(comp), size = comp.rows.length;
    const members = comp.rows.map((r, i) => r.cells.map((_, j) => A.st[i][j].s === 'ok' ? A.st[i][j].club : null));
    const free = members.reduce((s, m) => s + m.filter(x => !x).length, 0);
    const rem = A.remaining.slice();
    if (rem.length > free) return { ok: false, msg: rem.length + ' club(s) restant(s) pour ' + free + ' place(s) libre(s) : augmentez le nombre ou la taille des poules.' };
    const potMax = +comp.opt.potMax || 1;
    const places = (c, M) => {
      const out = [];
      M.forEach((m, i) => {
        const inside = m.filter(Boolean);
        if (inside.some(o => pairConflict(comp, ctx, o, c))) return;
        if (ctx.pots && c.pot !== '' && inside.filter(o => String(o.pot) === String(c.pot)).length >= potMax) return;
        const j = m.findIndex((x, k) => !x && (!(ctx.pots && comp.opt.potSlot) || String(c.pot).trim() === String(k + 1)));
        if (j >= 0) out.push([i, j]);
      });
      return out;
    };
    const centroid = m => { const p = m.filter(Boolean).map(coords).filter(Boolean); return p.length ? [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length] : null; };
    const budget = { n: 30000 };
    // répartition géographique : graines éloignées
    if (geo && members.every(m => m.every(x => !x))) {
      const withC = rem.filter(coords), seeds = [];
      if (withC.length >= size) {
        seeds.push(withC[0]);
        while (seeds.length < size) {
          let best = null, bd = -1;
          for (const c of withC) if (!seeds.includes(c)) { const d = Math.min(...seeds.map(s => km(s, c))); if (d > bd) { bd = d; best = c; } }
          seeds.push(best);
        }
      }
      for (let i = 0; i < seeds.length; i++) { const pl = places(seeds[i], members).find(p => p[0] === i); if (pl) { members[i][pl[1]] = seeds[i]; rem.splice(rem.indexOf(seeds[i]), 1); } }
    }
    const seeded = members.map(m => m.slice());
    function search(rem, M) {
      if (budget.n-- <= 0) throw new Error('budget');
      if (!rem.length) return [];
      let bc = null, bp = null;
      for (const c of rem) { const p = places(c, M); if (!bp || p.length < bp.length) { bc = c; bp = p; } if (!p.length) return null; }
      if (geo && coords(bc)) {
        const pc = coords(bc);
        bp.sort((x, y) => { const cx = centroid(M[x[0]]), cy = centroid(M[y[0]]); return (cx ? Math.hypot(cx[0] - pc[0], cx[1] - pc[1]) : 9e9) - (cy ? Math.hypot(cy[0] - pc[0], cy[1] - pc[1]) : 9e9); });
      } else if (rnd) shuffle(bp);
      else bp.sort((x, y) => M[x[0]].filter(Boolean).length - M[y[0]].filter(Boolean).length);
      for (const [i, j] of bp) {
        M[i][j] = bc;
        const r = search(rem.filter(x => x !== bc), M);
        if (r) return [{ r: i, c: j, club: bc }].concat(r);
        M[i][j] = null;
      }
      return null;
    }
    let sol;
    try { sol = search(rem, members); }
    catch (e) { return { ok: null, msg: 'Vérification trop longue : faisabilité non garantie.' }; }
    if (!sol) {
      for (const c of rem) if (!places(c, seeded).length) return { ok: false, msg: c.name + ' ne peut entrer dans aucune poule avec les contraintes actives' };
      return { ok: false, msg: 'Aucune répartition ne respecte toutes les contraintes actives' };
    }
    seeded.forEach((m, i) => m.forEach((c, j) => { if (c && !(A.st[i][j].s === 'ok')) sol.unshift({ r: i, c: j, club: c }); }));
    return { ok: true, sol };
  }

  /* Faisabilité globale : renvoie {ok:true|false|null, msgs:[]} */
  function feasibility(comp, A) {
    A = A || analyze(comp);
    if (!comp.rows.length) return { ok: true, msgs: [] };
    if (comp.format === 'poules') { const r = pouleSolve(comp, A, false, false); return { ok: r.ok, msgs: r.ok ? [] : [r.msg] }; }
    const secs = comp.opt.bySector ? sectorsOf(comp) : [''];
    const msgs = []; let ok = true;
    for (const s of secs) { const r = koSolve(comp, A, s, false); if (r.ok !== true) { msgs.push(r.msg); if (r.ok === false) ok = false; else if (ok) ok = null; } }
    return { ok, msgs };
  }
  /* Complète automatiquement les cases vides. Renvoie {ok, msg, fills:[{r,c,n}]} */
  function autoFill(comp, geo) {
    const A = analyze(comp), fills = [];
    if (comp.format === 'poules') {
      const r = pouleSolve(comp, A, true, geo); if (!r.ok) return { ok: false, msg: r.msg };
      r.sol.forEach(s => fills.push({ r: s.r, c: s.c, n: s.club.n }));
      return { ok: true, fills };
    }
    const secs = comp.opt.bySector ? sectorsOf(comp) : [''];
    for (const s of secs) {
      const r = koSolve(comp, A, s, true); if (!r.ok) return { ok: false, msg: r.msg };
      const er = r.P.emptyRows.slice(), xr = r.P.exRows.slice();
      shuffle(r.sol).forEach(p => {
        if (p.half) fills.push({ r: p.half.r, c: p.half.c, n: p.x.n });
        else if (p.ex) fills.push({ r: xr.shift(), c: 0, n: p.ex.n });
        else { const i = er.shift(); fills.push({ r: i, c: 0, n: p.pair[0].n }, { r: i, c: 1, n: p.pair[1].n }); }
      });
    }
    return { ok: true, fills };
  }
  /* Adversaires encore possibles pour un club déjà placé en recevant */
  function partners(comp, A, i) {
    const ctx = ctxOf(comp), row = comp.rows[i], h = A.st[i][0].s === 'ok' ? A.st[i][0].club : null;
    if (!h || comp.format === 'poules' || row.exempt) return null;
    return A.remaining.filter(c => (!comp.opt.bySector || String(c.sector || '').trim() === row.sector) && koPairOK(comp, ctx, h, c));
  }

  /* ---------- Import / export ---------- */
  const H = {
    n: /^(n°|n|no|num|numero|numéro|#|n °)$/i, name: /(club|equipe|équipe|nom)/i, level: /(niveau|division|div)/i,
    sector: /(secteur|groupe|zone)/i, tag: /(poule|origine)/i, commune: /(commune|ville|localit)/i, pot: /(chapeau|pot)/i
  };
  function splitCSV(text) {
    const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return [];
    const f = lines[0], d = [';', '\t', ','].sort((a, b) => f.split(b).length - f.split(a).length)[0];
    return lines.map(l => {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
        else if (ch === d && !q) { out.push(cur); cur = ''; } else cur += ch;
      }
      out.push(cur); return out.map(s => s.trim());
    });
  }
  /* Tableau de lignes (CSV ou Excel) -> clubs numérotés */
  function rowsToClubs(rows) {
    rows = rows.map(r => r.map(x => x == null ? '' : String(x).trim())).filter(r => r.some(Boolean));
    if (!rows.length) return [];
    let map = null;
    const head = rows[0], hits = {};
    head.forEach((h, i) => { for (const k in H) if (hits[k] == null && H[k].test(h)) { hits[k] = i; break; } });
    if (hits.name != null) { map = hits; rows = rows.slice(1); }
    const clubs = [];
    rows.forEach(r => {
      let c;
      if (map) c = { n: map.n != null ? parseInt(r[map.n], 10) : NaN, name: r[map.name] || '', level: map.level != null ? r[map.level] : '', sector: map.sector != null ? r[map.sector] : '', tag: map.tag != null ? r[map.tag] : '', commune: map.commune != null ? r[map.commune] : '', pot: map.pot != null ? r[map.pot] : '' };
      else if (/^\d+$/.test(r[0]) && r[1]) c = { n: parseInt(r[0], 10), name: r[1], level: r[2] || '', sector: r[3] || '', tag: '', commune: '', pot: '' };
      else c = { n: NaN, name: r[0], level: r[1] || '', sector: r[2] || '', tag: '', commune: '', pot: '' };
      if (!c.name || /^(club|nom)$/i.test(c.name)) return;
      const m = c.name.match(/\s*\(([A-Za-z]{0,3}\s?\d{1,2}|[A-Za-z]{1,4})\)(.*)$/);
      if (m) { if (!c.level) c.level = m[1].toUpperCase().replace(/\s/g, ''); c.name = c.name.slice(0, m.index).trim(); }
      clubs.push(c);
    });
    const taken = new Set(); let auto = 1;
    clubs.forEach(c => { if (Number.isInteger(c.n) && c.n > 0 && !taken.has(c.n)) taken.add(c.n); else c.n = NaN; });
    clubs.forEach(c => { if (!Number.isInteger(c.n)) { while (taken.has(auto)) auto++; c.n = auto; taken.add(auto); } });
    clubs.forEach(c => { if (!c.commune) c.commune = guessCommune(c.name) || ''; else c.commune = findCommune(c.commune) || c.commune; });
    return clubs.sort((a, b) => a.n - b.n);
  }
  function parseCSV(text) { return rowsToClubs(splitCSV(text)); }
  function resultsTable(comp) {
    const A = analyze(comp), d = digits(comp), out = [];
    const name = c => c ? c.name : '', lv = c => c ? c.level || '' : '', no = c => c ? pad(c.n, d) : '';
    if (comp.format === 'poules') {
      out.push(['Poule', 'Position', 'N°', 'Club', 'Niveau', 'Commune']);
      comp.rows.forEach((r, i) => r.cells.forEach((_, j) => { const c = A.st[i][j].s === 'ok' ? A.st[i][j].club : null; out.push([r.label, j + 1, no(c), name(c), lv(c), c ? c.commune || '' : '']); }));
    } else {
      out.push(['Secteur', 'Rencontre', 'N° recevant', 'Recevant', 'Niveau', 'N° visiteur', 'Visiteur', 'Niveau', 'Remarque']);
      comp.rows.forEach((r, i) => {
        const x = A.info[i];
        if (r.exempt) { const c = A.st[i][0].s === 'ok' ? A.st[i][0].club : null; out.push([r.sector || '', 'Exempt', no(c), name(c), lv(c), '', '', '', '']); return; }
        out.push([r.sector || '', r.label, no(x.home), name(x.home), lv(x.home), no(x.away), name(x.away), lv(x.away), x.note || '']);
      });
    }
    return out;
  }
  function toCSV(table) { return '﻿' + table.map(r => r.map(v => { v = String(v == null ? '' : v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n'); }

  root.L = { norm, uid, nums, pad, cell, setMap, findCommune, guessCommune, coords, km, defComp, sectorsOf, drawable, pouleNames, digits, levelRank, prepare, analyze, feasibility, autoFill, partners, splitCSV, rowsToClubs, parseCSV, resultsTable, toCSV, communes: () => MAP ? Object.keys(MAP.communes) : [] };
  if (typeof module !== 'undefined') module.exports = root.L;
})(typeof window !== 'undefined' ? window : globalThis);
