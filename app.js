'use strict';
/* ============================================================
   Completionist : interface du tracker de 100% (Steam + RetroAchievements)
   ============================================================ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CDN = 'https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps';
const RA_BASE = 1000000000;
const MANUAL_BASE = 2000000000; // jeux console ajoutés à la main (checklist de 100 %)
const isManual = g => g.platform === 'manual' || Number(g.appid) >= MANUAL_BASE;
const isRa = g => !isManual(g) && ((g.platform === 'ra') || Number(g.appid) >= RA_BASE);
const STATUS = [['todo', 'À faire'], ['playing', 'En cours'], ['done', 'Fini'], ['dropped', 'Abandonné']];
const STATUS_LABEL = { ...Object.fromEntries(STATUS), 100: '100 %' };
const CONSOLES = ['Nintendo Switch', 'Nintendo Switch 2', 'Wii U', 'Wii', 'Nintendo 3DS', 'Nintendo DS', 'GameCube', 'Nintendo 64', 'Game Boy / GBA', 'SNES / NES', 'PlayStation', 'Xbox', 'Autre'];
const cssUrl = u => `url("${String(u).replace(/["\\\n]/g, '')}")`;
// « Graines de Korogu | 900 » → compteur ; une ligne simple → case à cocher
const parseItems = text => text.split('\n').map(l => {
  const [name, t] = l.split('|'); const n = name.trim(), target = parseInt(t, 10);
  return !n ? null : target > 1 ? { name: n, target } : n;
}).filter(Boolean);
const itemsToText = items => items.map(it => typeof it === 'string' ? it : it.target ? `${it.name} | ${it.target}` : it.name).join('\n');
const normName = x => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms));

const state = {
  config: null,
  games: [],
  library: {},
  librarySource: 'steam',
  view: 'gallery',
  sort: 'percent',
  search: '',
  current: null,
  currentCard: null,
  tab: 'achievements',
  achFilter: 'all',
  busy: false, // empêche d'ouvrir plusieurs fiches en même temps
};
const iconStyle = () => state.config?.iconStyle || 'crystal';
const icon = (tier, cls = '') => `<span class="ico ${cls}">${achIcon(iconStyle(), tier)}</span>`;

// dégradés SVG partagés (étoiles, anneaux)
document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="starGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd86b"/><stop offset="1" stop-color="#e39b0b"/></linearGradient>
  <linearGradient id="starBlue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8cc8ef"/><stop offset="1" stop-color="#3f7fb5"/></linearGradient>
  <linearGradient id="ringBlue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9cc9ea"/><stop offset="1" stop-color="#3f7fb5"/></linearGradient>
  <linearGradient id="ringViolet" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c7b5ff"/><stop offset="1" stop-color="#7a55f0"/></linearGradient>
  <linearGradient id="ringGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset=".5" stop-color="#f0b429"/><stop offset="1" stop-color="#d98e00"/></linearGradient>
</defs></svg>`);

// ---------- effets sonores (synthétisés, aucun fichier) ----------
const sfx = (() => {
  let ctx = null;
  const on = () => localStorage.getItem('sound') !== 'off';
  const ac = () => { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; };
  function tone(freq, to, dur, { type = 'sine', gain = .06, delay = 0 } = {}) {
    const c = ac(), t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, from, to, gain = .05, delay = 0) {
    const c = ac(), t = c.currentTime + delay;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + dur * .3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(c.destination); src.start(t); src.stop(t + dur);
  }
  const play = fn => { if (on()) try { fn(); } catch { /* audio indisponible */ } };
  return {
    enabled: on,
    toggle() { localStorage.setItem('sound', on() ? 'off' : 'on'); return on(); },
    tick: () => play(() => tone(2400, 1800, .035, { gain: .025, type: 'triangle' })),
    // passage d'un écran à l'autre : souffle d'air + petite note de verre, plus aiguë vers la droite
    // changement de page : une seule petite note douce, rien d'autre
    page: (dir = 1) => play(() => tone(dir > 0 ? 880 : 740, dir > 0 ? 1040 : 880, .09, { gain: .016 })),
    tab: () => play(() => { tone(990, 1480, .09, { gain: .02 }); tone(1980, 0, .12, { gain: .007, delay: .04 }); }),
    toggleOn: () => play(() => { tone(660, 0, .07, { gain: .03, type: 'triangle' }); tone(990, 0, .1, { gain: .03, type: 'triangle', delay: .07 }); }),
    toggleOff: () => play(() => { tone(990, 0, .07, { gain: .028, type: 'triangle' }); tone(620, 0, .1, { gain: .028, type: 'triangle', delay: .07 }); }),
    check: () => play(() => { tone(784, 1175, .08, { gain: .03 }); tone(1568, 0, .16, { gain: .014, delay: .06 }); }),
    hover: () => play(() => tone(1500, 1700, .03, { gain: .012 })),
    pop: () => play(() => { tone(320, 880, .11, { gain: .07 }); tone(1320, 1760, .08, { gain: .02, delay: .05 }); }),
    open: () => play(() => { noise(.42, 350, 2600, .045); tone(523, 784, .25, { gain: .035, delay: .12 }); tone(1046, 1568, .3, { gain: .018, delay: .2 }); }),
    close: () => play(() => { noise(.25, 2000, 400, .03); tone(700, 330, .14, { gain: .04 }); }),
    // « vwip » : bulle qui monte (ouverture d'un succès) / qui redescend (fermeture)
    bubble: () => play(() => { tone(260, 1180, .09, { gain: .05 }); tone(900, 2100, .05, { gain: .012, delay: .055 }); tone(1600, 1900, .04, { gain: .007, delay: .1 }); }),
    softHover: () => play(() => tone(1900, 2300, .025, { gain: .006 })),
    unbubble: () => play(() => { tone(900, 300, .08, { gain: .03 }); }),
    // ratable : petite alerte « danger » mais légère (deux notes qui descendent, un demi-ton d'écart)
    danger: () => play(() => { tone(988, 932, .11, { type: 'triangle', gain: .045 }); tone(740, 698, .16, { type: 'triangle', gain: .045, delay: .1 }); tone(370, 349, .18, { gain: .02, delay: .1 }); }),
    undanger: () => play(() => { tone(698, 988, .1, { type: 'triangle', gain: .03 }); }),
    // lien de guide : petit souffle qui part + ping
    link: () => play(() => { noise(.16, 900, 4200, .025); tone(1320, 1760, .09, { gain: .03, delay: .05 }); }),
    sparkle: () => play(() => [2093, 2637, 3136, 3951, 3136].forEach((f, i) => tone(f, f * 1.01, .22, { type: 'sine', gain: .011 - i * .0012, delay: i * .055 }))),
    // ouverture de l'historique : petit souffle de pages + deux notes qui montent
    // historique : deux notes rondes qui s'ouvrent doucement
    // historique : petit arpège façon marimba, légèrement désaccordé et feutré pour un rendu plus naturel
    history: () => play(() => [[659, 0], [880, .065], [1319, .13]].forEach(([f, d], i) => {
      const g = .026 - i * .005, len = .2 - i * .02, j = 1 + (Math.random() - .5) * .006;
      tone(f * .996 * j, f * .994 * j, len, { type: 'sine', gain: g, delay: d });
      tone(f * 1.004 * j, f * 1.002 * j, len * .9, { type: 'sine', gain: g * .8, delay: d + .004 });
      tone(f * 2.01 * j, f * 2 * j, .07, { type: 'triangle', gain: g * .18, delay: d });
    })),
    // fermeture par la croix : « clac » sec façon console qu'on referme
    snap: () => play(() => { noise(.06, 1400, 500, .018); tone(260, 110, .12, { type: 'triangle', gain: .035 }); tone(520, 300, .07, { gain: .012, delay: .03 }); }),
    tileHover: () => play(() => tone(1500, 1650, .03, { gain: .005 })),
    chime: () => play(() => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, null, .7, { gain: .05, delay: i * .09, type: 'triangle' }))),
  };
})();

// ---------- API ----------
async function api(path, opts = {}) {
  if (window.CLOUD_API) return window.CLOUD_API(path, opts); // version dans Claude : pas de serveur
  const res = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => { el.style.transition = 'opacity .4s, transform .4s'; el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; setTimeout(() => el.remove(), 400); }, 3600);
}

// ---------- liquid glass : pastille qui suit l'onglet actif ----------
function liquid(container) {
  if (container._liquid) return container._liquid.update();
  const pill = document.createElement('span');
  pill.className = 'liquid-pill';
  container.prepend(pill);
  let lastX = null;
  const moveTo = (btn, ghost = false) => {
    if (!btn || !btn.offsetWidth) return;
    const x = btn.offsetLeft;
    pill.classList.toggle('ghost', ghost);
    if (!ghost && lastX !== null && Math.abs(x - lastX) > 4 && !reduceMotion()) { pill.classList.remove('squish'); void pill.offsetWidth; pill.classList.add('squish'); }
    pill.style.transform = `translate(${x}px, ${btn.offsetTop}px)`;
    pill.style.width = btn.offsetWidth + 'px';
    pill.style.height = btn.offsetHeight + 'px';
    lastX = x;
  };
  const active = () => $('button.active', container);
  let hovered = null;
  container.addEventListener('mouseover', e => {
    const b = e.target.closest('button');
    if (b && container.contains(b) && b !== hovered) { hovered = b; if (b.classList.contains('active')) moveTo(b); else { moveTo(b, true); sfx.hover(); } }
  });
  container.addEventListener('mouseleave', () => { hovered = null; moveTo(active()); });
  new ResizeObserver(() => { pill.style.transition = 'none'; moveTo(active()); requestAnimationFrame(() => { pill.style.transition = ''; }); }).observe(container);
  container._liquid = { update: () => moveTo(active()) };
  requestAnimationFrame(() => moveTo(active()));
}
function setActive(container, btn) {
  $$('button', container).forEach(b => b.classList.toggle('active', b === btn));
  liquid(container);
}

// ---------- roue façon réveil iPhone ----------
// items : [{ id, label, html? }] ; onSelect(id) appelé quand la roue s'arrête sur un élément
function createWheel(root, items, { onSelect, step = 42, angle = 21, fit = false, onTop = null } = {}) {
  root.innerHTML = '<div class="wheel-band"></div><div class="wheel-items"></div>';
  root.tabIndex = 0;
  root.style.setProperty('--step', step + 'px');
  if (fit) { root.classList.add('fit'); root.style.height = Math.round(step * (items.length + .7)) + 'px'; }
  const wrap = $('.wheel-items', root);
  let index = 0, pos = 0, target = 0, raf = null, lastTick = 0;
  const radius = step / (2 * Math.tan((angle * Math.PI / 180) / 2));
  const render = () => {
    wrap.innerHTML = items.map((it, i) => `<div class="wheel-item" data-i="${i}">${it.html || esc(it.label)}</div>`).join('');
    layout();
  };
  const layout = () => {
    $$('.wheel-item', wrap).forEach((el, i) => {
      const d = i - pos;
      const a = -d * angle;
      el.style.transform = `translateZ(${-radius}px) rotateX(${a}deg) translateZ(${radius}px)`;
      el.style.opacity = Math.abs(a) > 80 ? 0 : String(Math.max(0.15, 1 - Math.abs(d) * 0.28));
      el.style.visibility = Math.abs(a) > 90 ? 'hidden' : '';
    });
  };
  const animate = () => {
    cancelAnimationFrame(raf);
    const stepFn = () => {
      pos += (target - pos) * (reduceMotion() ? 1 : 0.2);
      const rounded = Math.round(pos);
      if (rounded !== lastTick) { lastTick = rounded; sfx.tick(); }
      if (Math.abs(target - pos) < 0.002) pos = target;
      layout();
      if (pos !== target) raf = requestAnimationFrame(stepFn);
    };
    raf = requestAnimationFrame(stepFn);
  };
  const go = (i, notify = true) => {
    i = Math.max(0, Math.min(items.length - 1, i));
    const changed = i !== index;
    index = i; target = i; animate();
    if (notify && changed) onSelect?.(items[i].id, i);
  };
  // molette : un cran = un élément
  let wheelAcc = 0, wheelTimer = null, lastWheel = 0;
  // geste en cours sur la roue : les crans suivants restent pour elle, même si la page a glissé sous la souris
  addEventListener('wheel', e => {
    if (root.contains(e.target) || !document.contains(root) || performance.now() - lastWheel > 450) return;
    onWheel(e);
  }, { passive: false, capture: true });
  root.addEventListener('wheel', e => onWheel(e), { passive: false });
  function onWheel(e) {
    lastWheel = performance.now();
    e.preventDefault();
    if (e.deltaY < 0 && index === 0 && onTop) { onTop(); return; }
    wheelAcc += e.deltaY;
    if (Math.abs(wheelAcc) >= 40) { go(index + Math.sign(wheelAcc)); wheelAcc = 0; }
    clearTimeout(wheelTimer); wheelTimer = setTimeout(() => { wheelAcc = 0; }, 150);
  }
  // glisser à la souris
  let drag = null;
  root.addEventListener('pointerdown', e => { drag = { y: e.clientY, start: pos, moved: false }; root.setPointerCapture(e.pointerId); });
  root.addEventListener('pointermove', e => {
    if (!drag) return;
    const dy = e.clientY - drag.y;
    if (Math.abs(dy) > 3) drag.moved = true;
    target = Math.max(-0.4, Math.min(items.length - 0.6, drag.start - dy / step));
    animate();
  });
  root.addEventListener('pointerup', e => {
    if (!drag) return;
    const wasDrag = drag.moved; drag = null;
    if (wasDrag) { go(Math.round(target)); return; }
    const it = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.classList?.contains('wheel-item') && root.contains(el));
    if (it) go(Number(it.dataset.i)); else go(index);
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); go(index + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); go(index - 1); }
  });
  render();
  return {
    set(id, notify = false) { const i = items.findIndex(it => it.id === id); if (i >= 0) go(i, notify); },
    setItems(next) { const cur = items[index]?.id; items = next; if (fit) root.style.height = Math.round(step * (items.length + .7)) + 'px'; render(); const i = Math.max(0, items.findIndex(it => it.id === cur)); index = i; pos = target = lastTick = i; layout(); },
    get value() { return items[index]?.id; },
  };
}

// ---------- illustrations ----------
function generatedArt(game, kind) {
  const [c1, c2] = game.cover?.colors || hashColors(game.name || String(game.appid));
  const glyph = game.cover?.glyph || (game.name || '?').trim()[0].toUpperCase();
  const w = kind === 'hero' ? 1920 : 920, h = kind === 'hero' ? 620 : 430;
  const withTitle = kind !== 'hero';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
    <radialGradient id="r" cx=".8" cy=".2" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <linearGradient id="b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".6" stop-color="#000" stop-opacity="0"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#r)"/>
    ${Array.from({ length: 7 }, (_, i) => `<circle cx="${w * (0.45 + i * 0.09)}" cy="${h * (0.25 + (i % 3) * 0.25)}" r="${40 + i * 22}" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2"/>`).join('')}
    <text x="${w * 0.76}" y="${h * 0.52}" text-anchor="middle" dominant-baseline="middle" font-size="${h * 0.55}" fill="#fff" fill-opacity=".85">${esc(glyph)}</text>
    ${withTitle ? `<rect width="100%" height="100%" fill="url(#b)"/><text x="48" y="${h - 56}" font-family="Outfit,Segoe UI,sans-serif" font-weight="800" font-size="64" fill="#fff">${esc(game.name || '')}</text>` : ''}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function hashColors(str) {
  let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) | 0;
  const hue = Math.abs(h) % 360;
  return [`hsl(${hue},40%,22%)`, `hsl(${(hue + 40) % 360},65%,60%)`];
}
function artSources(game, kind) {
  if (game.cover?.colors || window.CLOUD_API) return [];
  const id = game.appid;
  if (isManual(game)) return kind === 'hero' ? [game.heroArt || game.art].filter(Boolean) : [game.art].filter(Boolean);
  if (isRa(game)) return kind === 'hero' ? [game.heroArt].filter(Boolean) : [game.art].filter(Boolean);
  if (kind === 'hero') return [game.heroArt, `${CDN}/${id}/library_hero.jpg`].filter(Boolean);
  return [game.art, `${CDN}/${id}/header.jpg`, `${CDN}/${id}/capsule_616x353.jpg`].filter(Boolean);
}
function artImg(game, kind = 'grid') {
  const img = new Image();
  img.alt = game.name || '';
  img.decoding = 'async';
  img.draggable = false;
  const srcs = artSources(game, kind);
  let i = 0;
  const next = () => {
    if (i < srcs.length) img.src = srcs[i++];
    else if (kind === 'hero' && !game.cover?.colors) img.dataset.failed = '1';
    else img.src = generatedArt(game, kind);
  };
  img.addEventListener('error', () => { if (!img.src.startsWith('data:')) next(); });
  next();
  return img;
}

// ---------- utilitaires ----------
const fmtHours = min => !min ? '0 h' : min < 60 ? `${min} min` : `${Math.round(min / 6) / 10} h`.replace('.', ',');
const fmtDate = ts => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtPct = p => (Math.round(p * 10) / 10).toString().replace('.', ',') + ' %';
const fmtNum = n => String(n).replace('.', ',');
const relTime = ts => {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  if (s < 86400 * 30) return `il y a ${Math.floor(s / 86400)} j`;
  return fmtDate(ts);
};
function gaugeHTML(pct, big = false) {
  return `<div class="gauge ${pct >= 100 ? 'done' : ''} ${big ? 'big' : ''}"><i data-w="${Math.min(100, pct)}"></i></div>`;
}
function animateGauges(root) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    $$('.gauge > i[data-w]', root).forEach(i => { i.style.width = i.dataset.w + '%'; });
  }));
}
function avatarHTML(name, color, url) {
  if (url) return `<img class="avatar" src="${esc(url)}" alt="">`;
  return `<div class="avatar" style="background:${esc(color || '#c9d5e0')}">${esc((name || '?')[0])}</div>`;
}
function ringHTML(pct, { cls = '', label = 'complété', doneIcon = true } = {}) {
  const r = 52, c = 2 * Math.PI * r;
  const done = pct >= 100;
  return `<div class="ring ${done ? 'done' : ''} ${cls}" data-pct="${Math.min(100, pct)}">
    <svg class="r" viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="${r}"/><circle class="val" cx="60" cy="60" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-off="${c * (1 - Math.min(100, pct) / 100)}"/></svg>
    <div class="inner">${done && doneIcon ? icon('platinum') : ''}<b>${done ? '100 %' : fmtPct(pct)}</b>${done ? '' : `<span>${label}</span>`}</div>
  </div>`;
}
// le cercle se remplit vraiment depuis 0 (bleu), puis passe à l'or s'il atteint 100 %
const RING_MS = 800;
function animateRings(root, onDone) {
  const vals = $$('.ring .val', root);
  if (!vals.length) { if (onDone) onDone(); return; }
  vals.forEach(v => {
    const ring = v.closest('.ring');
    if (ring.classList.contains('done')) { ring.classList.toggle('done', false); ring.classList.toggle('just-done', false); ring.classList.add('to-done'); }
    v.style.transition = 'none';
    v.style.strokeDashoffset = v.getAttribute('stroke-dasharray');
    // le pourcentage reste caché pendant le remplissage, puis apparaît d'un coup
    if (!reduceMotion()) { ring.classList.toggle('pop', false); ring.classList.add('filling'); }
    // le logo démarre centré dans le cercle, puis glisse vers le haut pour laisser la place au %
    const ico = $('.inner .ico', ring);
    if (ico && !reduceMotion()) ring.style.setProperty('--drop', (ring.offsetHeight / 2 - (ico.offsetTop + ico.offsetHeight / 2)).toFixed(1) + 'px');
  });
  requestAnimationFrame(() => requestAnimationFrame(() => vals.forEach(v => { v.style.transition = ''; v.style.strokeDashoffset = v.dataset.off; })));
  setTimeout(() => {
    $$('.ring.to-done', root).forEach(r => { r.classList.toggle('to-done', false); r.classList.add('done', 'just-done'); });
    $$('.ring.filling', root).forEach(r => { r.classList.toggle('filling', false); void r.offsetWidth; r.classList.add('pop'); });
    if (onDone) onDone();
  }, reduceMotion() ? 0 : RING_MS);
}

// ---------- thème ----------
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $('#themeToggle').textContent = t === 'dark' ? '☀' : '☾';
  localStorage.setItem('theme', t);
}
$('#themeToggle').addEventListener('click', () => { applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); sfx.pop(); });
$('#soundToggle').addEventListener('click', () => { const on = sfx.toggle(); $('#soundToggle').textContent = on ? '🔊' : '🔇'; if (on) sfx.pop(); });

// ---------- navigation ----------
const VIEWS = ['gallery', 'library', 'feed', 'journal', 'settings'];
let viewTimer = 0;
function setView(view, { fromNav = false } = {}) {
  const prev = state.view;
  state.view = view;
  setActive($('#nav'), $(`#nav [data-view="${view}"]`));
  if (fromNav && prev !== view) {
    // la pastille part tout de suite ; le nouvel écran se construit une fois qu'elle a pris son élan
    sfx.page(VIEWS.indexOf(view) >= VIEWS.indexOf(prev) ? 1 : -1);
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => { if (state.view === view) showView(view, VIEWS.indexOf(view) >= VIEWS.indexOf(prev) ? 1 : -1); }, mobileMQ.matches ? 170 : 90);
    return;
  }
  showView(view, 0);
}
function showView(view, dir) {
  $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'view-' + view));
  const el = $('#view-' + view);
  if (dir && el && !reduceMotion()) el.animate([{ opacity: 0, transform: `translateX(${dir * 18}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  if (view === 'gallery') renderGallery();
  if (view === 'library') loadLibrary();
  if (view === 'feed') renderFeed();
  if (view === 'journal') renderJournal();
  if (view === 'settings') renderSettings();
  window.scrollTo({ top: 0, behavior: dir ? 'auto' : 'smooth' });
}
$('#nav').addEventListener('click', e => { const b = e.target.closest('button[data-view]'); if (b) setView(b.dataset.view, { fromNav: true }); });
document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) setView(g.dataset.goto); });

function renderProfile() {
  const c = state.config;
  $('#demoBanner').classList.toggle('hidden', !c.demo && !c.cloud);
  if (c.cloud) {
    $('#demoBanner').innerHTML = c.saved === 'cloud'
      ? 'Version dans Claude : tes jeux console, coches et reviews sont sauvegardés ici. Tes jeux Steam se mettent à jour depuis le PC.'
      : c.saved === 'local'
        ? 'Version compatible : tes données sont gardées sur ce téléphone. <button class="link" id="copyData">Copier mes données</button> pour les envoyer à Claude (synchro avec le PC).'
        : '⚠ La sauvegarde n\'est pas disponible ici : ce que tu fais sera perdu en fermant la page.';
    $('#copyData')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(window.CLOUD_EXPORT()); toast('Données copiées : colle-les à Claude dans le fil', 'ok'); }
      catch { toast('Copie refusée par le navigateur', 'err'); }
    });
  }
  $('#profile').innerHTML = c.profile && !c.demo
    ? `<img src="${esc(c.profile.avatar)}" alt=""><span>${esc(c.profile.name)}</span>`
    : `<span class="faint">Démo</span>`;
}

// ---------- vitrine des 100 % ----------
// vitrine : défilement horizontal à la molette (un jeu par cran) et en glissant, calé sur chaque jeu
function shelfScroll(shelf) {
  // la 1re carte s'aligne sur le titre « Vitrine », et chaque cran de défilement aussi
  const alignPad = () => {
    const title = shelf.parentElement?.querySelector('.shelf-title');
    const pad = title ? Math.round(title.getBoundingClientRect().left - shelf.getBoundingClientRect().left) : 0;
    if (pad > 0) { shelf.style.paddingLeft = pad + 'px'; shelf.style.scrollPaddingLeft = pad + 'px'; }
    else shelf.style.scrollPaddingLeft = getComputedStyle(shelf).paddingLeft;
  };
  alignPad(); requestAnimationFrame(alignPad); setTimeout(alignPad, 400); addEventListener('resize', alignPad);
  shelf.addEventListener('touchstart', alignPad, { passive: true, once: true });
  shelf.scrollLeft = 0;
  const max = () => shelf.scrollWidth - shelf.clientWidth;
  const stops = () => {
    const first = shelf.children[0]?.offsetLeft || 0; // (la 1re carte = position 0)
    const list = [...shelf.children].map(it => Math.min(max(), Math.max(0, it.offsetLeft - first)));
    return [...new Set(list)];
  };
  const nearest = x => stops().reduce((best, v) => Math.abs(v - x) < Math.abs(best - x) ? v : best, 0);
  let anim = null, target = 0;
  const glideTo = (to, ms = 420) => {
    cancelAnimationFrame(anim);
    target = Math.max(0, Math.min(max(), to));
    const from = shelf.scrollLeft, t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 4);
      shelf.scrollLeft = from + (target - from) * e;
      anim = k < 1 ? requestAnimationFrame(step) : null;
    };
    anim = requestAnimationFrame(step);
  };
  let lock = 0;
  shelf.addEventListener('wheel', e => {
    if (max() <= 0) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const st = stops(), cur = anim ? target : nearest(shelf.scrollLeft);
    const i = st.indexOf(cur), next = st[i + Math.sign(delta)];
    if (next === undefined) return; // au bord : la page reprend la main
    e.preventDefault();
    const now = performance.now();
    if (now - lock < 90) return; // un cran = un jeu, même avec un pavé tactile
    lock = now;
    glideTo(next);
  }, { passive: false });
  let drag = null, moved = false;
  shelf.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || max() <= 0) return;
    cancelAnimationFrame(anim); anim = null;
    drag = { x: e.clientX, left: shelf.scrollLeft, t: performance.now(), v: 0, lx: e.clientX };
    moved = false;
  });
  addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!moved && Math.abs(dx) > 6) { moved = true; shelf.classList.add('dragging'); }
    if (!moved) return;
    const now = performance.now();
    drag.v = drag.v * .6 + ((e.clientX - drag.lx) / Math.max(1, now - drag.t)) * .4; drag.lx = e.clientX; drag.t = now;
    shelf.scrollLeft = drag.left - dx;
  });
  addEventListener('pointerup', () => {
    if (!drag) return;
    if (moved) { shelf.classList.remove('dragging'); glideTo(nearest(shelf.scrollLeft - drag.v * 180), 480); }
    drag = null;
  });
  // petit tic de la roue à chaque jeu qui passe (molette, glissé ou glisse finale)
  let lastIdx = 0;
  shelf.addEventListener('scroll', () => {
    const st = stops(), x = shelf.scrollLeft;
    const idx = st.reduce((bi, v, i) => Math.abs(v - x) < Math.abs(st[bi] - x) ? i : bi, 0);
    if (idx !== lastIdx) { lastIdx = idx; sfx.tick(); }
  }, { passive: true });
  // un glissé n'ouvre pas le jeu
  shelf.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
}
function renderShowcase() {
  const g = state.games;
  const done = g.filter(x => x.percent >= 100).sort((a, b) => b.lastUnlock - a.lastUnlock);
  const unlocked = g.reduce((s, x) => s + x.done, 0), total = g.reduce((s, x) => s + x.total, 0);
  const avg = g.length ? g.reduce((s, x) => s + x.percent, 0) / g.length : 0;
  const hours = g.reduce((s, x) => s + (x.playtime || 0), 0);
  const rare = g.reduce((s, x) => s + (x.rareCount || 0), 0);
  const month = g.reduce((s, x) => s + (x.recentUnlocks || 0), 0);
  const points = g.filter(isRa).reduce((s, x) => s + (x.points || 0), 0);
  const ratio = g.length ? done.length / g.length * 100 : 0;
  // 3 derniers mois, 4 périodes par mois (1-7, 8-14, 15-21, 22-fin)
  const now = new Date();
  const months = [2, 1, 0].map(back => new Date(now.getFullYear(), now.getMonth() - back, 1));
  const buckets = months.flatMap(m => [0, 1, 2, 3].map(q => ({ m, q, n: 0,
    start: new Date(m.getFullYear(), m.getMonth(), 1 + q * 7),
    end: q === 3 ? new Date(m.getFullYear(), m.getMonth() + 1, 1) : new Date(m.getFullYear(), m.getMonth(), 8 + q * 7) })));
  g.forEach(x => (x.recentTimes || []).forEach(t => {
    const d = new Date(t * 1000), bk = buckets.find(k => d >= k.start && d < k.end); if (bk) bk.n++;
  }));
  const sumW = buckets.reduce((s2, k) => s2 + k.n, 0), maxW = Math.max(1, ...buckets.map(k => k.n));
  const monthName = m => m.toLocaleDateString('fr-FR', { month: 'long' });
  const range = k => `du ${k.start.getDate()} au ${new Date(k.end - 86400000).getDate()} ${monthName(k.m)}`;
  const D = (cls, icon, v, k) => `<div class="detail ${cls}"><span class="d-ico">${icon}</span><div><div class="v">${v}</div><div class="k">${k}</div></div></div>`;
  const I = {
    ach: '<svg viewBox="0 0 24 24"><path d="M7 4h10v3a5 5 0 0 1-10 0V4zm-3 1h3v2a3 3 0 0 1-3-2zm16 0h-3v2a3 3 0 0 0 3-2zM10 13h4l1 4H9l1-4zm-2 5h8v2H8v-2z"/></svg>',
    rare: '<svg viewBox="0 0 24 24"><path d="M12 2l3 7 7 .6-5.3 4.6L18.4 21 12 17.3 5.6 21l1.7-6.8L2 9.6 9 9z"/></svg>',
    month: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
    avg: '<svg viewBox="0 0 24 24"><path d="M4 20V10h3v10H4zm6 0V4h3v16h-3zm6 0v-7h3v7h-3z"/></svg>',
    time: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v5.4l4 2.4-1 1.7-5-3V7h2z"/></svg>',
    pts: '<svg viewBox="0 0 24 24"><path d="M7 6h10a5 5 0 0 1 5 5v2a5 5 0 0 1-9 3h-2a5 5 0 0 1-9-3v-2a5 5 0 0 1 5-5zm0 3v2H5v2h2v2h2v-2h2v-2H9V9H7zm9 1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>',
  };
  $('#showcase').innerHTML = `
    <div class="showcase-bg" id="showcaseBg"></div>
    <div class="showcase-hex"></div>
    <div class="showcase-grid">
      <div>
        <div class="hero-count">
          <span class="trophy-big ico">${achIcon(iconStyle(), 'platinum')}</span>
          <div class="trophy-count" title="jeux terminés à 100 %"><div class="big" id="countUp">0</div></div>
        </div>
        <div class="ratio">${done.length} sur ${g.length} jeux suivis · ${fmtPct(ratio)}${gaugeHTML(ratio)}</div>
      </div>
      ${ringHTML(total ? unlocked / total * 100 : 0, { cls: 'big-ring', label: 'des succès', doneIcon: false })}
      <div class="detail-grid">
        ${D('c-blue', I.ach, unlocked.toLocaleString('fr-FR'), `succès sur ${total.toLocaleString('fr-FR')}`)}
        ${D('c-gold', I.rare, rare, 'succès rares (moins de 10 %)')}
        ${D('c-pink', I.month, month, 'débloqués ces 30 jours')}
        ${D('c-green', I.avg, fmtPct(avg), 'complétion moyenne')}
        ${D('c-cyan', I.time, fmtHours(hours), 'de jeu sur Steam')}
        ${D('c-violet', I.pts, points.toLocaleString('fr-FR'), 'points RetroAchievements')}
      </div>
    </div>
    <div class="showcase-bottom">
      <div class="activity-card">
        <div class="shelf-title">Activité</div>
        <div class="act-head"><b>${sumW}</b> succès obtenus ces 3 derniers mois</div>
        <div class="months">${months.map((m, mi) => `<div class="month">
          <div class="weeks">${buckets.slice(mi * 4, mi * 4 + 4).map((k, i) => `<div class="week ${k.start > now ? 'future' : ''} ${k.start <= now && now < k.end ? 'now' : ''}" style="--hue:${205 + (mi * 4 + i) * 9};--k:${k.n ? Math.max(.06, k.n / maxW) : 0}" title="${k.n} succès ${range(k)}">
            <i style="--d:${(mi * 4 + i) * 30}ms"></i><span class="wn">${k.n || ''}</span></div>`).join('')}</div>
          <div class="mlabel">${monthName(m)}</div></div>`).join('')}</div>
        <div class="act-more">Voir l'historique ›</div>
      </div>
      <div class="shelf-wrap">
        <div class="shelf-title">Vitrine des 100 %</div>
        <div class="shelf" id="shelf">${done.length ? '' : '<div class="shelf-empty">Ton premier 100 % viendra briller ici.</div>'}</div>
      </div>
    </div>`;
  if (done[0]) $('#showcaseBg').append(artImg(done[0]));
  $('.activity-card').addEventListener('click', openHistory);
  const shelf = $('#shelf');
  for (const game of done) {
    const it = document.createElement('div');
    it.className = 'shelf-item';
    const cover = document.createElement('div'); cover.className = 'card-cover'; cover.append(artImg(game));
    it.append(cover);
    it.insertAdjacentHTML('beforeend', `<div class="when"><b>${esc(game.name)}</b><span>${game.lastUnlock ? fmtDate(game.lastUnlock * 1000) : ''}</span></div>`);
    it.addEventListener('click', () => openGame(game.appid, it));
    shelf.append(it);
  }
  shelfScroll(shelf);
  animateGauges($('#showcase')); animateRings($('#showcase'));
  const el = $('#countUp'); const t0 = performance.now();
  const step = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(done.length * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// ---------- collection en sections ----------
const SECTIONS = [
  { id: 'done', label: '100 %', tier: 'platinum', test: g => !isRa(g) && g.percent >= 100 },
  { id: 'almost', label: 'Presque fini', tier: 'gold', test: g => !isRa(g) && g.percent >= 75 && g.percent < 100 },
  { id: 'progress', label: 'En cours', tier: 'silver', test: g => !isRa(g) && g.percent > 0 && g.percent < 75 },
  { id: 'todo', label: 'Pas commencé', tier: 'locked', test: g => !isRa(g) && g.percent === 0 },
  { id: 'ra', label: 'RetroAchievements', tier: 'bronze', test: g => isRa(g) },
];
const SORTS = [
  { id: 'percent', label: 'Progression' },
  { id: 'recent', label: 'Récents' },
  { id: 'name', label: 'Nom (A–Z)' },
  { id: 'time', label: 'Temps de jeu' },
  { id: 'left', label: 'Succès restants' },
];
const sorters = {
  percent: (a, b) => b.percent - a.percent || a.name.localeCompare(b.name),
  recent: (a, b) => Math.max(b.lastUnlock, b.lastPlayed || 0) - Math.max(a.lastUnlock, a.lastPlayed || 0),
  name: (a, b) => a.name.localeCompare(b.name, 'fr'),
  time: (a, b) => (b.playtime || 0) - (a.playtime || 0),
  left: (a, b) => (a.total - a.done) - (b.total - b.done),
};
let catWheel = null, sortWheel = null, spyLock = 0;

// mode développeur : uniquement les jeux fictifs ; mode normal : uniquement tes vrais jeux
// (sans compte Steam connecté, la démo garde ses jeux fictifs visibles)
const scopeName = () => devMode.on() ? 'fake' : (state.config?.demo && !state.config?.cloud) ? 'all' : 'real';
const inScope = g => { const sc = scopeName(); return sc === 'all' || (sc === 'fake') === !!g.fake; };
async function seedFakes() {
  const have = new Set((state.allGames || []).map(g => g.appid));
  for (const id of [9000001, 9000002, 9000003, 9000004, 9000005, 9000008, 9000009, 9000010, 9000011, 9000012, 1000090001, 1000090002])
    if (!have.has(id)) await api('/games/' + id, { method: 'POST', body: {} }).catch(() => {});
}
async function applyScope() {
  if (devMode.on() && !(state.allGames || []).some(g => g.fake)) await seedFakes();
  state.library = {};
  await loadGames({ celebrate: false });
  if (state.view === 'gallery') renderGallery(); else setView(state.view);
}
async function loadGames({ celebrate = true } = {}) {
  const before = new Map(state.games.map(g => [g.appid, g.percent]));
  state.allGames = await api('/games');
  state.games = state.allGames.filter(inScope);
  if (celebrate) {
    const newly = state.games.filter(g => g.percent >= 100 && before.has(g.appid) && before.get(g.appid) < 100);
    if (newly.length) celebrateGame(newly[0]);
  }
}
function groupedGames() {
  const q = state.search.trim().toLowerCase();
  const list = state.games.filter(g => !q || g.name.toLowerCase().includes(q));
  return SECTIONS.map(s => ({ ...s, games: list.filter(s.test).sort(sorters[state.sort]) }));
}
function cardEl(g, idx) {
  const done = g.percent >= 100;
  const card = document.createElement('div');
  card.className = 'card' + (done ? ' complete' : '');
  card.style.animationDelay = Math.min(idx * 30, 400) + 'ms';
  card.tabIndex = 0;
  card.dataset.appid = g.appid;
  const cover = document.createElement('div');
  cover.className = 'card-cover';
  cover.append(artImg(g));
  if (isRa(g)) cover.insertAdjacentHTML('beforeend', `<span class="badge-ra">RA · ${esc(g.console || 'Rétro')}</span>`);
  if (isManual(g)) {
    if (g.artTall && g.art) { cover.classList.add('tall'); cover.style.setProperty('--art', cssUrl(g.art)); }
    cover.insertAdjacentHTML('beforeend', `<span class="badge-ra badge-console">🎮 ${esc(g.console || 'Console')}</span>`);
  }
  if (done) cover.insertAdjacentHTML('beforeend', `<span class="badge-100">${icon('platinum')}100 %</span>`);
  else if (g.percent >= 75) cover.insertAdjacentHTML('beforeend', `<span class="badge-almost">Presque ! ${g.total - g.done} restant${g.total - g.done > 1 ? 's' : ''}</span>`);
  card.append(cover);
  const meta = isManual(g) ? `${g.done} / ${g.total} conditions · ${STATUS_LABEL[g.status] || 'En cours'}` : isRa(g) ? `${g.done} / ${g.total} succès · ${g.points || 0} pts` : `${g.done} / ${g.total} succès · ${fmtHours(g.playtime)}`;
  card.insertAdjacentHTML('beforeend', `
    <div class="card-name" title="${esc(g.name)}">${done ? icon('gold') : ''}${esc(g.name)}</div>
    ${gaugeHTML(g.percent)}
    <div class="card-meta"><span>${meta}</span><span class="pct">${fmtPct(g.percent)}</span></div>`);
  card.addEventListener('click', () => openGame(g.appid, card));
  card.addEventListener('keydown', e => { if (e.key === 'Enter') openGame(g.appid, card); });
  return card;
}
function renderGallery({ showcase = true } = {}) {
  $('#view-gallery').classList.toggle('is-empty', !!state.config?.cloud && !state.games.length);
  if (showcase) renderShowcase();
  const root = $('#gallery');
  const groups = groupedGames();
  const shown = groups.reduce((s, x) => s + x.games.length, 0);
  $('#collectionCount').textContent = state.games.length ? `· ${shown}` : '';
  root.innerHTML = '';
  if (!state.games.length) {
    root.innerHTML = state.config?.cloud
      ? `<div class="empty empty-start glass"><div class="big">🎮</div><h3>Ta collection est vide</h3><p>Ajoute ton premier jeu console : l'image et les conditions du 100 % sont trouvées pour toi, tu n'as plus qu'à cocher.</p><button class="btn" id="startManual">＋ Ajouter un jeu console</button></div>`
      : `<div class="empty"><h3>Ta collection est vide</h3><p>Ajoute tes jeux Steam ou RetroAchievements en un clic.</p><br><button class="btn" data-goto="library">＋ Ajouter des jeux</button></div>`;
    $('#startManual')?.addEventListener('click', () => { state.librarySource = 'manual'; setActive($('#librarySource'), $('#librarySource [data-src="manual"]')); setView('library', { fromNav: true }); });
  } else if (!shown) {
    root.innerHTML = `<div class="empty"><h3>Aucun jeu trouvé</h3><p>Change ta recherche.</p></div>`;
  }
  let idx = 0;
  for (const s of groups) {
    if (!s.games.length) continue;
    const sec = document.createElement('section');
    sec.className = 'section ' + s.id;
    sec.id = 'sec-' + s.id;
    sec.innerHTML = `<h3 class="section-title">${icon(s.tier)}${esc(s.label)}<span class="n">${s.games.length}</span><span class="line"></span></h3><div class="gallery"></div>`;
    const grid = $('.gallery', sec);
    s.games.forEach(g => grid.append(cardEl(g, idx++)));
    root.append(sec);
  }
  animateGauges(root);
  // roues de la barre latérale
  const catItems = [{ id: 'all', label: 'Tout', html: `${icon('silver')}<span>Tout</span><span class="cnt">${shown}</span>` },
    ...groups.filter(s => s.games.length).map(s => ({ id: s.id, label: s.label, html: `${icon(s.tier)}<span>${esc(s.label)}</span><span class="cnt">${s.games.length}</span>` }))];
  if (!catWheel) {
    catWheel = createWheel($('#catWheel'), catItems, { step: 32, angle: 9, fit: true, onTop: () => scrollTo({ top: 0, behavior: 'smooth' }), onSelect: id => scrollToSection(id) });
    sortWheel = createWheel($('#sortWheel'), SORTS, { step: 28, angle: 22, onSelect: id => { state.sort = id; renderGallery({ showcase: false }); } });
  } else catWheel.setItems(catItems);
}
function scrollToSection(id) {
  spyLock = Date.now() + 900;
  if (id === 'all') return window.scrollTo({ top: $('.collection-layout').offsetTop - 90, behavior: 'smooth' });
  const el = $('#sec-' + id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  else toast('Aucun jeu dans cette catégorie pour l\'instant.');
}
// la roue suit la section visible pendant que tu fais défiler la page
let spyRaf = 0;
window.addEventListener('scroll', () => { if (!spyRaf) spyRaf = requestAnimationFrame(() => { spyRaf = 0; spyScroll(); }); }, { passive: true });
function spyScroll() {
  if (state.view !== 'gallery' || !catWheel || Date.now() < spyLock) return;
  const secs = $$('#gallery .section');
  let current = 'all';
  for (const s of secs) if (s.getBoundingClientRect().top < 160) current = s.id.slice(4);
  if (catWheel.value !== current) catWheel.set(current);
}
$('#gallerySearch').addEventListener('input', e => { state.search = e.target.value; renderGallery({ showcase: false }); });
$('#syncAll').addEventListener('click', async e => {
  const btn = e.currentTarget; btn.disabled = true; btn.textContent = '⟳ Synchronisation…';
  try {
    const r = await api('/sync-all', { method: 'POST' });
    await loadGames(); renderGallery();
    toast(r.errors.length ? `${r.errors.length} jeu(x) en erreur pendant la synchro` : 'Succès et heures de jeu à jour', r.errors.length ? 'err' : 'ok');
  } catch (err) { toast(err.message, 'err'); }
  btn.disabled = false; btn.textContent = '⟳ Synchroniser';
});

// ---------- célébration d'un 100 % ----------
function confetti() {
  if (reduceMotion()) return;
  const cv = $('#confetti'), ctx = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  const colors = ['#ffd86b', '#f0b429', '#ffffff', '#8cbde0', '#3f7fb5', '#b9a4ff'];
  const parts = Array.from({ length: 180 }, () => ({
    x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .45,
    vx: (Math.random() - .5) * 16, vy: -Math.random() * 16 - 4, r: Math.random() * 6 + 3,
    c: colors[Math.floor(Math.random() * colors.length)], a: Math.random() * 6, va: (Math.random() - .5) * .3,
  }));
  const t0 = performance.now();
  const frame = t => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of parts) {
      p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
    }
    if (t - t0 < 3500) requestAnimationFrame(frame); else ctx.clearRect(0, 0, cv.width, cv.height);
  };
  requestAnimationFrame(frame);
}
function celebrateGame(g) {
  const el = document.createElement('div');
  el.className = 'celebrate';
  el.innerHTML = `<div class="celebrate-card glass">
    <span class="ico">${achIcon(iconStyle(), 'platinum')}</span>
    <h2>100 % !</h2>
    <p class="muted">Tu as obtenu tous les succès de <b>${esc(g.name)}</b>. Il rejoint ta vitrine.</p>
    <br><button class="btn gold">Écrire ma review</button> <button class="btn ghost">Plus tard</button></div>`;
  document.body.append(el);
  confetti(); sfx.chime();
  const close = () => el.remove();
  el.addEventListener('click', e => { if (e.target === el) close(); });
  $('.btn.ghost', el).addEventListener('click', close);
  $('.btn.gold', el).addEventListener('click', () => { close(); setView('gallery'); openGame(g.appid, $(`.card[data-appid="${g.appid}"]`), 'review'); });
}

// ---------- ajout d'un jeu console (sans succès) ----------
async function renderManualForm() {
  const root = $('#library');
  root.innerHTML = '<div class="spinner"></div>';
  state.presets ||= await api('/presets').catch(() => []);
  root.innerHTML = `<div class="manual-form glass">
    <div class="mf-left">
      <h3>Ajouter un jeu console</h3>
      <p class="muted" style="margin:4px 0 14px">Pour les jeux sans succès (Nintendo, vieilles consoles…). Tu listes les conditions de 100 %, tu les coches, et la jauge se remplit.</p>
      <div class="mf-row">
        <input class="input" id="mfName" placeholder="Nom du jeu (ex : Zelda Breath of the Wild)" autocomplete="off">
        <select class="select" id="mfConsole">${CONSOLES.map(c => `<option>${c}</option>`).join('')}</select>
      </div>
      <div class="mf-preset" id="mfPreset"></div>
      <label class="mf-label">Conditions de 100 % <span class="faint">· une par ligne, « | nombre » pour un compteur</span></label>
      <textarea class="input" id="mfItems" rows="9" placeholder="Histoire terminée&#10;Graines de Korogu | 900&#10;Tous les sanctuaires | 120"></textarea>
      ${window.CLOUD_FIND_CONDITIONS ? '<button class="btn ghost small" id="mfFind" style="margin-top:10px">✨ Chercher les conditions sur internet</button><div class="mf-sources" id="mfSources"></div>' : ''}
      <div class="mf-chips"><span class="faint">Listes prêtes :</span>${state.presets.map(p => `<button class="chip-btn" data-p="${esc(p.id)}">${esc(p.name.replace('The Legend of Zelda: ', 'Zelda '))}</button>`).join('')}</div>
      <button class="btn" id="mfAdd" style="margin-top:14px">＋ Ajouter à ma collection</button>
      <div class="wish glass" id="wishBox"></div>
    </div>
    <div class="mf-right">
      <div class="mf-art" id="mfArt"><span class="faint">L'image du jeu apparaîtra ici</span></div>
      <p class="faint" style="font-size:12px;margin:8px 0 0">Trouvée automatiquement (SteamGridDB si tu as la clé, sinon la jaquette Wikipédia). Tu pourras la changer dans la fiche.</p>
    </div>
  </div>`;
  let found = null, artTimer = null, artToken = 0;
  const nameEl = $('#mfName'), itemsEl = $('#mfItems');
  const usePreset = p => {
    sfx.pop();
    nameEl.value = p.name; $('#mfConsole').value = CONSOLES.includes(p.console) ? p.console : 'Autre';
    itemsEl.value = itemsToText(p.items); $('#mfPreset').innerHTML = ''; searchArt();
  };
  const matchPreset = v => {
    const n = normName(v); if (n.length < 3) return null;
    return state.presets.find(p => [p.name, ...(p.aliases || [])].some(a => { const x = normName(a); return n.includes(x) || (n.length >= 4 && x.includes(n)); }));
  };
  const showArt = () => {
    const box = $('#mfArt');
    if (!found?.art) { box.innerHTML = `<span class="faint">${nameEl.value.trim() ? 'Pas d\'image trouvée : une illustration sera générée' : 'L\'image du jeu apparaîtra ici'}</span>`; return; }
    box.innerHTML = ''; box.classList.toggle('tall', !!found.artTall); box.style.setProperty('--art', cssUrl(found.art));
    const im = new Image(); im.src = found.art; im.alt = ''; box.append(im);
  };
  const searchArt = () => {
    clearTimeout(artTimer);
    const q = nameEl.value.trim(); if (q.length < 2) { found = null; showArt(); return; }
    artTimer = setTimeout(async () => {
      const token = ++artToken;
      $('#mfArt').innerHTML = '<div class="spinner"></div>';
      const r = await api('/artsearch?name=' + encodeURIComponent(q)).catch(() => null);
      if (token !== artToken) return;
      found = r; showArt();
    }, 700);
  };
  nameEl.addEventListener('input', () => {
    const p = matchPreset(nameEl.value);
    $('#mfPreset').innerHTML = p && !itemsEl.value.trim() ? `<div class="info-box">Liste de 100 % prête pour <b>${esc(p.name)}</b> <button class="link" id="mfUse">L'utiliser</button></div>` : '';
    if (p) $('#mfUse')?.addEventListener('click', () => usePreset(p));
    searchArt();
  });
  $$('.chip-btn', root).forEach(b => b.addEventListener('click', () => usePreset(state.presets.find(p => p.id === b.dataset.p))));
  renderWishlist();
  $('#mfFind')?.addEventListener('click', async e => {
    const btn = e.currentTarget, name = nameEl.value.trim();
    if (!name) return toast("Tape d'abord le nom du jeu", 'err');
    btn.disabled = true; btn.textContent = '✨ Claude cherche…'; sfx.tick();
    try {
      const r = await window.CLOUD_FIND_CONDITIONS(name);
      if (!r.items.length) throw new Error('Aucune condition trouvée');
      itemsEl.value = itemsToText(r.items); sfx.pop();
      const box = $('#mfSources'); box.replaceChildren();
      const head = document.createElement('span'); head.className = 'faint';
      head.textContent = r.sources.length ? 'Sources : ' : (r.searched ? 'Pas de source citée : vérifie la liste.' : 'Liste écrite de mémoire par Claude (sans recherche web) : vérifie-la.');
      box.append(head);
      r.sources.forEach(src => { const a = document.createElement('a'); a.href = src.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = src.title; box.append(a); });
      toast(`${r.items.length} conditions trouvées : relis-les avant d'ajouter`, 'ok');
    } catch (err) { toast(err.message || 'La recherche a échoué', 'err'); }
    btn.disabled = false; btn.textContent = '✨ Chercher les conditions sur internet';
  });
  $('#mfAdd').addEventListener('click', async e => {
    const btn = e.currentTarget, name = nameEl.value.trim(), items = parseItems(itemsEl.value);
    if (!name) return toast('Donne un nom au jeu', 'err');
    if (!items.length) return toast('Ajoute au moins une condition de 100 %', 'err');
    btn.disabled = true; sfx.pop();
    try {
      const s = await api('/manual', { method: 'POST', body: { name, console: $('#mfConsole').value, items, ...(found?.art ? found : {}) } });
      await loadGames({ celebrate: false });
      toast(`${s.name} ajouté : ${s.total} condition${s.total > 1 ? 's' : ''} à remplir`, 'ok');
      renderManualForm();
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; }
  });
}

// ---------- librairie (ajout en 1 clic) ----------
// ---------- jeux dont tu veux une liste prête : tu les notes ici, tu copies, tu les envoies à Claude ----------
const wish = {
  get: () => { try { return JSON.parse(localStorage.getItem('wishPresets') || '[]'); } catch { return []; } },
  set: list => localStorage.setItem('wishPresets', JSON.stringify(list)),
};
function renderWishlist() {
  const box = $('#wishBox'); if (!box) return;
  const list = wish.get();
  const ready = name => { const n = normName(name); return (state.presets || []).find(p => [p.name, ...(p.aliases || [])].some(a => { const x = normName(a); return n === x || n.includes(x) || (n.length >= 4 && x.includes(n)); })); };
  box.innerHTML = `
    <div class="wish-head"><b>📝 Listes à demander</b><span class="faint">Note les jeux pour lesquels tu veux une liste de 100 % toute prête.</span></div>
    <div class="wish-add"><input class="input" id="wishName" placeholder="Nom du jeu" autocomplete="off"><button class="btn small" id="wishAdd">Ajouter</button></div>
    <ul class="wish-list">${list.map((n, i) => { const p = ready(n); return `<li class="${p ? 'ok' : ''}"><span>${esc(n)}</span>${p ? `<button class="link" data-use="${esc(p.id)}">✓ liste prête, l'utiliser</button>` : '<span class="faint">en attente</span>'}<button class="wish-x" data-i="${i}" title="Retirer">×</button></li>`; }).join('') || '<li class="faint">Aucun jeu pour l\'instant.</li>'}</ul>
    ${list.some(n => !ready(n)) ? '<button class="btn ghost small" id="wishCopy">Copier la demande pour Claude</button>' : ''}`;
  const add = () => {
    const v = $('#wishName').value.trim().slice(0, 100); if (!v) return;
    const l = wish.get(); if (!l.some(x => normName(x) === normName(v))) l.push(v);
    wish.set(l); sfx.pop(); renderWishlist(); $('#wishName')?.focus();
  };
  $('#wishAdd').addEventListener('click', add);
  $('#wishName').addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
  $$('.wish-x', box).forEach(b => b.addEventListener('click', () => { const l = wish.get(); l.splice(Number(b.dataset.i), 1); wish.set(l); sfx.tick(); renderWishlist(); }));
  $$('[data-use]', box).forEach(b => b.addEventListener('click', () => { const p = state.presets.find(x => x.id === b.dataset.use); if (p) { $('#mfName').value = p.name; $('#mfName').dispatchEvent(new Event('input')); $('#mfUse')?.click(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }));
  $('#wishCopy')?.addEventListener('click', async () => {
    const todo = wish.get().filter(n => !ready(n));
    const text = `Ajoute des listes de 100 % préfaites au tracker pour : ${todo.join(', ')}`;
    try { await navigator.clipboard.writeText(text); toast('Demande copiée : colle-la à Claude', 'ok'); } catch { toast('Copie refusée par le navigateur', 'err'); }
  });
}

async function loadLibrary() {
  // version web : Steam / Rétro ne listent que les jeux tests, donc visibles seulement en mode dev
  const webOnly = state.config?.cloud && !devMode.on();
  $$('#librarySource [data-src="steam"], #librarySource [data-src="ra"]').forEach(b => b.classList.toggle('hidden', webOnly));
  if (webOnly && state.librarySource !== 'manual') { state.librarySource = 'manual'; setActive($('#librarySource'), $('#librarySource [data-src="manual"]')); }
  liquid($('#librarySource'));
  const src = state.librarySource;
  const root = $('#library');
  $('#librarySearch').classList.toggle('hidden', src === 'manual');
  if (src === 'manual') return renderManualForm();
  if (!state.library[src]) {
    root.innerHTML = '<div class="spinner"></div>';
    try { state.library[src] = await api('/library' + (src === 'ra' ? '?source=ra' : '?x=1') + (devMode.on() ? '&dev=1' : '')); }
    catch (e) { root.innerHTML = `<div class="info-box warn">${esc(e.message)}</div>`; return; }
  }
  renderLibrary();
}
$('#librarySource').addEventListener('click', e => {
  const b = e.target.closest('button[data-src]'); if (!b) return;
  state.librarySource = b.dataset.src; setActive($('#librarySource'), b); sfx.tab(); loadLibrary();
});
function renderLibrary() {
  const src = state.librarySource;
  const root = $('#library');
  const q = $('#librarySearch').value.trim().toLowerCase();
  const tracked = new Set(state.games.map(g => g.appid));
  const list = state.library[src].filter(g => !q || g.name.toLowerCase().includes(q));
  root.innerHTML = '';
  if (src === 'ra' && state.config.raDemo) root.insertAdjacentHTML('beforeend', '<div class="info-box" style="grid-column:1/-1">Jeux RetroAchievements fictifs : <button class="link" data-goto="settings">ajoute ton pseudo et ta clé RA</button> pour voir ta vraie liste.</div>');
  if (!list.length) { root.insertAdjacentHTML('beforeend', '<div class="empty"><h3>Aucun jeu trouvé</h3></div>'); return; }
  for (const g of list.slice(0, 400)) {
    const item = document.createElement('div');
    item.className = 'lib-item glass';
    const thumb = document.createElement('div'); thumb.className = 'lib-thumb'; thumb.append(artImg(g));
    const isTracked = tracked.has(g.appid);
    const sub = src === 'ra' ? `${esc(g.console || '')} · ${g.done} / ${g.total} succès` : `${g.playtime ? fmtHours(g.playtime) + ' de jeu' : 'Jamais lancé'}${g.hasStats ? '' : ' · sans succès'}`;
    item.append(thumb);
    item.insertAdjacentHTML('beforeend', `
      <div class="lib-info"><b>${esc(g.name)}</b><span>${sub}</span></div>
      <button class="add-btn ${isTracked ? 'tracked' : ''}" title="${isTracked ? 'Déjà dans ta collection' : 'Ajouter à la collection'}" ${g.hasStats ? '' : 'disabled style="opacity:.3"'}>${isTracked ? '✓' : '＋'}</button>`);
    const btn = $('.add-btn', item);
    btn.addEventListener('click', async () => {
      if (btn.classList.contains('tracked') || btn.classList.contains('loading')) return;
      btn.classList.add('loading'); sfx.pop();
      try {
        const s = await api('/games/' + g.appid, { method: 'POST', body: { name: g.name, playtime: g.playtime } });
        btn.classList.remove('loading'); btn.classList.add('tracked'); btn.textContent = '✓';
        await loadGames({ celebrate: false });
        toast(`${g.name} ajouté : ${s.total} succès scannés (${fmtPct(s.percent)})`, 'ok');
      } catch (e) { btn.classList.remove('loading'); toast(`${g.name} : ${e.message}`, 'err'); }
    });
    root.append(item);
  }
}
$('#librarySearch').addEventListener('input', () => state.library[state.librarySource] && renderLibrary());

// ---------- fiche de jeu : ouverture façon console portable ----------
async function openGame(appid, fromEl, startTab = 'achievements') {
  if (state.busy || !$('#modalRoot').classList.contains('hidden')) return;
  const summary = state.games.find(g => g.appid === appid);
  if (!summary) return;
  state.busy = true;
  try {
    state.currentCard = fromEl || null;
    state.tab = startTab; state.achFilter = 'all';
    const root = $('#modalRoot'), modal = $('#modal'), backdrop = $('#modalBackdrop'), hero = $('#modalHero');
    const fromCover = fromEl?.querySelector('.card-cover') || null;
    const motion = fromCover && !reduceMotion() && !mobileMQ.matches;

    // 1. appui sur la carte + son, et on charge la fiche en parallèle
    sfx.pop();
    if (motion) fromEl.classList.add('pressed');
    const detailP = api('/games/' + appid);
    await wait(motion ? 70 : 0);
    fromEl?.classList.remove('pressed');

    // la fiche est entièrement prête avant d'apparaître : plus d'image coupée qui attend le reste
    state.current = await detailP.catch(() => null);
    const g = state.current || summary;
    const base = artImg(g, 'grid');
    const hi = artImg(g, 'hero'); hi.classList.add('hi');
    hi.addEventListener('load', () => hi.classList.add('ready'));
    hero.replaceChildren(base, hi);
    hero.classList.toggle('tall', isManual(g) && g.artTall && !!g.art);
    if (hero.classList.contains('tall')) hero.style.setProperty('--art', cssUrl(g.art));
    fillHead(g);
    setActive($('#tabs'), $(`#tabs [data-tab="${startTab}"]`));
    if (state.current) renderTab(); else $('#tabBody').innerHTML = '<div class="info-box warn">Impossible de charger ce jeu.</div>';
    root.classList.remove('hidden');
    $('#modalScroll').scrollTop = 0;
    document.body.style.overflow = 'hidden';
    liquid($('#tabs'));

    if (!motion) {
      sfx.open();
      const mob = mobileMQ.matches;
      backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: mob ? 300 : 250 });
      modal.animate(mob ? [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 0, transform: 'scale(.98)' }, { opacity: 1, transform: 'none' }],
        { duration: mob ? 340 : 250, easing: 'cubic-bezier(.2,.8,.2,1)' });
      root.classList.add('open'); animateRings(modal, () => glow100(g));
      return;
    }

    // 2. une seule image : la jaquette devient l'image d'en-tête (aucun doublon, rien de coupé net)
    const D = 700, EASE = 'cubic-bezier(.32,.72,0,1)';
    const a = fromCover.getBoundingClientRect();
    const heroR = hero.getBoundingClientRect();
    const nameEl = fromEl.querySelector('.card-name'), h2 = $('#modalHead h2');
    let fly = null;
    if (nameEl && h2) {
      const nr = nameEl.getBoundingClientRect(), hr = h2.getBoundingClientRect();
      const fs0 = parseFloat(getComputedStyle(nameEl).fontSize), fs1 = parseFloat(getComputedStyle(h2).fontSize);
      fly = document.createElement('div');
      fly.className = 'fly-title';
      fly.textContent = g.name;
      Object.assign(fly.style, { left: nr.left + 'px', top: nr.top + 'px', fontSize: fs1 + 'px' });
      document.body.append(fly);
      const k = fs0 / fs1;
      h2.style.visibility = 'hidden';
      nameEl.style.visibility = 'hidden';
      fly.animate([
        { transform: `scale(${k})`, color: getComputedStyle(nameEl).color, textShadow: '0 0 0 rgba(0,0,0,0)' },
        { transform: `translate(${hr.left - nr.left}px, ${hr.top - nr.top}px) scale(1)`, color: '#fff', textShadow: '0 2px 18px rgba(10,25,40,.5)' },
      ], { duration: 700, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' }).finished.then(() => {
        h2.style.visibility = ''; nameEl.style.visibility = ''; fly.replaceWith();
      });
    }
    const clone = document.createElement('div');
    clone.className = 'open-clone';
    const img = new Image(); img.src = fromCover.querySelector('img').src; clone.append(img);
    // pendant le vol, la jaquette se fond dans l'image d'en-tête (celle que la fiche affichera), sans logo coupé
    const heroImg = artImg(g, 'hero'); heroImg.className = 'clone-hero';
    heroImg.addEventListener('error', () => { if (heroImg.dataset.failed) heroImg.src = base.src; });
    if (heroImg.dataset.failed) heroImg.src = base.src;
    clone.append(heroImg);
    Object.assign(clone.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
    document.body.append(clone);
    hero.style.opacity = '0';
    heroImg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: D * .3, easing: 'ease-out', fill: 'both' });
    sfx.open();
    backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: D * .8, easing: 'ease-out', fill: 'backwards' });
    modal.animate([{ opacity: 0, transform: 'scale(.965)' }, { opacity: 1, transform: 'none' }], { duration: D * .75, delay: D * .12, easing: EASE, fill: 'backwards' });
    const ripple = document.createElement('div');
    ripple.className = 'ripple';
    Object.assign(ripple.style, { left: a.left + a.width / 2 - 40 + 'px', top: a.top + a.height / 2 - 40 + 'px', width: '80px', height: '80px' });
    document.body.append(ripple);
    ripple.animate([{ transform: 'scale(1)', opacity: .7 }, { transform: `scale(${Math.max(innerWidth, innerHeight) / 45})`, opacity: 0 }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(() => ripple.remove());
    $$('#modalHead > .ring, #modalHead .chips-info, #modalHead .head-actions, .tiles .tile, #tabs, #tabBody', modal).forEach((el, i) => el.animate(
      [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 380, delay: D * .6 + i * 22, easing: EASE, fill: 'backwards' }));
    clone.animate([
      { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', borderRadius: '16px', boxShadow: '0 10px 30px rgba(20,30,60,.25)' },
      { borderRadius: '24px', boxShadow: '0 30px 70px rgba(20,30,60,.35)', offset: .5 },
      { left: heroR.left + 'px', top: heroR.top + 'px', width: heroR.width + 'px', height: heroR.height + 'px', borderRadius: '26px 26px 18px 18px', boxShadow: '0 0 0 rgba(20,30,60,0)' },
    ], { duration: D, easing: EASE, fill: 'forwards' }).finished.then(() => {
      hero.style.opacity = '';
      clone.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out', fill: 'forwards' }).finished.then(() => clone.remove());
    });
    root.classList.add('open');
    await wait(D);
    animateRings(modal, () => glow100(g));
  } finally {
    state.busy = false;
  }
}

// fiche d'un jeu à 100 % : halo doré + scintillement, une fois l'ouverture finie
function glow100(g) {
  const modal = $('#modal');
  modal.classList.remove('glow100');
  if (!g || g.percent < 100 || $('#modalRoot').classList.contains('hidden')) return;
  void modal.offsetWidth; modal.classList.add('glow100');
  sfx.sparkle();
}
async function closeGame(opts = {}) {
  const root = $('#modalRoot');
  if (root.classList.contains('hidden') || state.busy) return;
  state.busy = true;
  opts && opts.snap ? sfx.snap() : sfx.close();
  const card = state.currentCard && document.contains(state.currentCard) ? state.currentCard.querySelector('.card-cover') : null;
  const modal = $('#modal'), backdrop = $('#modalBackdrop');
  const cardVisible = card && (() => { const r = card.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })();
  if (cardVisible && !reduceMotion() && !mobileMQ.matches) {
    // même mouvement que l'ouverture, à l'envers : la fenêtre se referme sur la jaquette qui rejoint sa carte
    const m = modal.getBoundingClientRect(), b = card.getBoundingClientRect();
    const hr = $('#modalHero').getBoundingClientRect();
    const from = { left: hr.left, top: hr.bottom < m.top + 40 ? m.top : hr.top, width: hr.width, height: hr.height };
    const D = 560, EASE = 'cubic-bezier(.4,0,.2,1)';
    const clone = document.createElement('div');
    clone.className = 'open-clone';
    const img = new Image(); img.src = card.querySelector('img').src; clone.append(img);
    Object.assign(clone.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' });
    document.body.append(clone);
    const ins = r => `inset(${r.top - m.top}px ${m.right - (r.left + r.width)}px ${m.bottom - (r.top + r.height)}px ${r.left - m.left}px round 14px)`;
    modal.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.965)' }], { duration: D * .6, easing: EASE, fill: 'forwards' });
    $('#modalHero').style.opacity = '0';
    backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: D, easing: 'ease-in', fill: 'forwards' });
    await clone.animate([
      { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px', borderRadius: '26px 26px 0 0', opacity: 0 },
      { opacity: 1, offset: .3 },
      { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', borderRadius: '14px', opacity: 1 },
    ], { duration: D, easing: EASE, fill: 'forwards' }).finished.catch(() => {});
    clone.remove();
  } else {
    await modal.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.98)' }], { duration: 200, fill: 'forwards' }).finished.catch(() => {});
  }
  modal.getAnimations().forEach(a => a.cancel());
  modal.classList.remove('glow100'); $('#modalHero').style.opacity = '';
  backdrop.getAnimations().forEach(a => a.cancel());
  root.classList.add('hidden'); root.classList.remove('open');
  document.body.style.overflow = '';
  state.current = null;
  state.busy = false;
}
$('#modalClose').addEventListener('click', () => closeGame({ snap: true }));
document.addEventListener('click', e => { if (e.target.closest('.guide-link')) sfx.link(); });
$('#modalBackdrop').addEventListener('click', closeGame);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const c = $('.celebrate'); if (c) c.remove(); else closeGame(); } });

// met à jour le compteur de ratables sans relancer les animations de la fiche
function refreshMissable(g) {
  const missCount = g.achievements.filter(a => a.missable && !a.achieved).length;
  $('#tabs [data-tab="missable"]').innerHTML = 'Ratables' + (missCount ? `<span class="count">${missCount}</span>` : '');
  liquid($('#tabs'));
  const chips = $('#modalHead .chips-info');
  $('.chip-info.warn', chips)?.remove();
  if (g.missableLeft && g.percent < 100) chips.insertAdjacentHTML('beforeend', `<span class="chip-info warn">⚠ ${g.missableLeft} ratable${g.missableLeft > 1 ? 's' : ''} à surveiller</span>`);
}
function starsText(v) { return v ? `★ ${fmtNum(v)}/5` : ''; }
function setTabsFor(g) {
  const m = isManual(g);
  $('#tabs [data-tab="achievements"]').textContent = m ? 'Checklist' : 'Succès';
  $('#tabs [data-tab="missable"]').classList.toggle('hidden', m);
  $('#tabs [data-tab="friends"]').classList.toggle('hidden', m);
}
function manualTilesHTML(g) {
  const last = g.achievements?.filter(a => a.achieved).sort((a, b) => b.unlocktime - a.unlocktime)[0];
  const left = g.total - g.done;
  const pad = '<svg class="glyph" viewBox="0 0 24 24"><path d="M7 7h10a5 5 0 0 1 4.9 6l-1 4.6A2.3 2.3 0 0 1 17 19l-2.6-3H9.6L7 19a2.3 2.3 0 0 1-3.9-1.4l-1-4.6A5 5 0 0 1 7 7zm1 3v2H6v2h2v2h2v-2h2v-2h-2v-2zm8.5 1a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm-2 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>';
  const flag = '<svg class="glyph" viewBox="0 0 24 24"><path d="M5 3h2v18H5zm3 1h10l-2 4 2 4H8z"/></svg>';
  return `
    <div class="tile t-blue" id="tConds"><div class="t-top"><span class="t-ico">${achIcon(iconStyle(), g.percent >= 100 ? 'platinum' : g.done ? 'gold' : 'locked')}</span><div class="k">Conditions</div></div>
      <div class="v">${g.done} <small>/ ${g.total}</small></div><div class="s">${left ? `${left} restante${left > 1 ? 's' : ''}` : 'Tout est coché ✦'}</div><div class="t-bar"><i style="--w:${g.percent}%"></i></div></div>
    ${last ? `<div class="tile t-pink t-ach" data-api="${esc(last.apiname)}" title="Aller à cette condition"><div class="t-text"><div class="k">Dernière validée</div><div class="t-name">${esc(last.name)}</div><div class="t-stat">${last.unlocktime ? (relTime(last.unlocktime * 1000) || "à l'instant") : 'validée'}</div></div></div>`
      : '<div class="tile t-pink"><div class="t-text"><div class="k">Dernière validée</div><div class="t-name muted">Pas encore</div></div></div>'}
    <div class="tile t-gold"><div class="t-top"><span class="t-ico">${flag}</span><div class="k">Statut</div></div><div class="v">${STATUS_LABEL[g.status] || 'En cours'}</div><div class="s">${g.status === '100' ? 'Toutes les conditions remplies' : 'Change-le dans la checklist'}</div></div>
    <div class="tile t-violet"><div class="t-top"><span class="t-ico">${pad}</span><div class="k">Console</div></div><div class="v" style="font-size:17px">${esc(g.console || 'Console')}</div><div class="s">Ajouté ${relTime(g.addedAt || Date.now())}</div></div>`;
}
function fillHeadManual(g) {
  const review = g.review || g.meta?.review;
  $('#modalHead').innerHTML = `
    ${ringHTML(g.percent)}
    <div class="head-main">
      <h2>${esc(g.name)}</h2>
      <div class="chips-info"><span class="chip-info">🎮 ${esc(g.console || 'Console')}</span><span class="chip-info" id="chipStatus">${STATUS_LABEL[g.status] || 'En cours'}</span></div>
      <div class="head-actions"><button class="btn gold review-cta" id="reviewCta">${review ? `Ma review <span>${starsText(review.game)}</span>` : '★ Noter et reviewer ce jeu'}</button></div>
    </div>`;
  $('#reviewCta').addEventListener('click', () => {
    if (!state.current) return;
    sfx.tick();
    state.tab = 'review'; setActive($('#tabs'), $('#tabs [data-tab="review"]')); renderTab();
    $('#modalScroll').scrollTo({ top: $('#tabs').offsetTop - 10, behavior: 'smooth' });
  });
  if (!$('#modalRoot').classList.contains('hidden')) animateRings($('#modalHead'));
  $('.tiles')?.remove();
  const tiles = document.createElement('div');
  tiles.className = 'tiles';
  tiles.innerHTML = manualTilesHTML(g);
  bindManualTiles(tiles);
  $('#modalHead').after(tiles);
  setTabsFor(g);
  liquid($('#tabs'));
}
function bindManualTiles(tiles) {
  $$('.t-ach', tiles).forEach(t => t.addEventListener('click', () => goToAchievement(t.dataset.api)));
  $$('.tile', tiles).forEach(t => t.addEventListener('mouseenter', () => sfx.tileHover()));
}
// met la fiche à jour après un coche, sans relancer les animations d'entrée
function refreshManualHead(g, wasDone) {
  const ring = $('#modalHead .ring');
  if (ring && g.percent >= 100 && !wasDone) {
    ring.outerHTML = ringHTML(g.percent);
    animateRings($('#modalHead'), () => { glow100(g); toast(`${g.name} : 100 % ! ✦`, 'ok'); });
  } else if (ring && g.percent < 100) {
    if (ring.classList.contains('done')) { ring.outerHTML = ringHTML(g.percent); const v = $('#modalHead .ring .val'); v.style.strokeDashoffset = v.dataset.off; }
    else { $('.val', ring).style.strokeDashoffset = 2 * Math.PI * 52 * (1 - g.percent / 100); $('.inner b', ring).textContent = fmtPct(g.percent); }
  }
  const chip = $('#chipStatus'); if (chip) chip.textContent = STATUS_LABEL[g.status] || 'En cours';
  const seg = $('#statusSeg');
  if (seg) { const b = $(`[data-s="${g.status}"]`, seg); if (b) setActive(seg, b); else { $$('button', seg).forEach(x => x.classList.toggle('active', false)); liquid(seg); } }
  const tiles = $('.tiles');
  if (tiles) { tiles.innerHTML = manualTilesHTML(g); tiles.classList.add('still'); bindManualTiles(tiles); }
  if (g.percent < 100) $('#modal').classList.toggle('glow100', false);
}
function fillHead(g) {
  if (isManual(g)) return fillHeadManual(g);
  setTabsFor(g);
  const review = g.review || g.meta?.review;
  const ach = g.achievements;
  const ra = isRa(g);
  $('#modalHead').innerHTML = `
    ${ringHTML(g.percent)}
    <div class="head-main">
      <h2>${esc(g.name)}</h2>
      <div class="chips-info">
        ${ra ? `<span class="chip-info">🕹 ${esc(g.console || 'RetroAchievements')}</span><span class="chip-info">${g.points || 0} points</span>`
             : `<span class="chip-info">⏱ ${fmtHours(g.playtime)} sur Steam</span>
                ${g.playtime2w ? `<span class="chip-info">${fmtHours(g.playtime2w)} ces 2 dernières semaines</span>` : ''}
                ${g.lastPlayed ? `<span class="chip-info">Joué ${relTime(g.lastPlayed * 1000)}</span>` : ''}`}
        ${g.missableLeft && g.percent < 100 ? `<span class="chip-info warn">⚠ ${g.missableLeft} ratable${g.missableLeft > 1 ? 's' : ''} à surveiller</span>` : ''}
      </div>
      <div class="head-actions">
        <button class="btn gold review-cta" id="reviewCta">${review ? `Ma review <span>${starsText(review.game)}</span>` : '★ Noter et reviewer ce jeu'}</button>
      </div>
    </div>`;
  $('#reviewCta').addEventListener('click', () => {
    if (!state.current) return;
    sfx.tick();
    state.tab = 'review'; setActive($('#tabs'), $('#tabs [data-tab="review"]')); renderTab();
    $('#modalScroll').scrollTo({ top: $('#tabs').offsetTop - 10, behavior: 'smooth' });
  });
  if (!$('#modalRoot').classList.contains('hidden')) animateRings($('#modalHead'));

  $('.tiles')?.remove();
  const rarest = ach?.filter(a => a.achieved && a.globalPercent != null).sort((a, b) => a.globalPercent - b.globalPercent)[0];
  const last = ach?.filter(a => a.achieved).sort((a, b) => b.unlocktime - a.unlocktime)[0];
  const tiles = document.createElement('div');
  tiles.className = 'tiles';
  const icoOf = a => a?.icon ? `<img src="${esc(a.icon)}" alt="" loading="lazy">` : achIcon(iconStyle(), a ? rarityTier(a.globalPercent) : 'locked');
  const left = g.total - g.done;
  const T = (cls, k, v, sub, visual) => `<div class="tile t-${cls}"><div class="t-top"><span class="t-ico">${visual}</span><div class="k">${k}</div></div><div class="v">${v}</div><div class="s">${sub}</div></div>`;
  const A = (cls, k, ach, stat, empty) => ach
    ? `<div class="tile t-${cls} t-ach" data-api="${esc(ach.apiname)}" title="Aller à ce succès">
        <div class="t-text"><div class="k">${k}</div><div class="t-name">${esc(ach.name)}</div><div class="t-stat">${stat}</div></div>
        <span class="t-img">${icoOf(ach)}</span></div>`
    : `<div class="tile t-${cls}"><div class="t-text"><div class="k">${k}</div><div class="t-name muted">${empty}</div></div></div>`;
  const clock = '<svg class="glyph" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v5.4l4 2.4-1 1.7-5-3V7h2z"/></svg>';
  const coin = '<svg class="glyph" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4l1.8 3.9 4.2.4-3.2 2.8 1 4.1L12 15l-3.8 2.2 1-4.1L6 10.3l4.2-.4z"/></svg>';
  const twoW = g.playtime ? Math.min(100, (g.playtime2w || 0) / g.playtime * 100) : 0;
  tiles.innerHTML = `
    ${T('blue', 'Succès', `${g.done} <small>/ ${g.total}</small>`, left ? `${left} restant${left > 1 ? 's' : ''}` : 'Tout est débloqué ✦',
        achIcon(iconStyle(), g.percent >= 100 ? 'platinum' : g.done ? 'gold' : 'locked'))}
    ${A('gold', 'Plus rare obtenu', rarest, rarest ? `${fmtPct(rarest.globalPercent)} des joueurs` : '', 'Aucun pour l\'instant')}
    ${A('pink', 'Dernier succès', last, last ? `Obtenu ${relTime(last.unlocktime * 1000)}` : '', 'Pas encore')}
    ${ra ? T('violet', 'Points', g.points || 0, 'RetroAchievements', coin)
         : T('cyan', 'Temps de jeu', fmtHours(g.playtime), g.playtime2w ? `${fmtHours(g.playtime2w)} ces 2 semaines` : 'Donnée Steam', clock)}`;
  const bars = [g.percent, rarest ? Math.max(4, 100 - rarest.globalPercent) : 0, last ? Math.max(6, 100 - Math.min(100, (Date.now() / 1000 - last.unlocktime) / 86400 / 3.65)) : 0, ra ? (g.total ? g.done / g.total * 100 : 0) : Math.max(twoW, g.playtime ? 6 : 0)];
  [...tiles.children].forEach((t, i) => t.insertAdjacentHTML('beforeend', `<div class="t-bar"><i style="--w:${bars[i]}%"></i></div>`));
  $$('.t-ach', tiles).forEach(t => t.addEventListener('click', () => goToAchievement(t.dataset.api)));
  $$('.tile', tiles).forEach(t => t.addEventListener('mouseenter', () => sfx.tileHover()));
  $('#modalHead').after(tiles);
  const missCount = ach?.filter(a => a.missable && !a.achieved).length;
  $('#tabs [data-tab="missable"]').innerHTML = 'Ratables' + (missCount ? `<span class="count">${missCount}</span>` : '');
  liquid($('#tabs'));
}

$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]'); if (!b || !state.current) return;
  state.tab = b.dataset.tab;
  setActive($('#tabs'), b); sfx.tab();
  renderTab();
});
// depuis une case : ouvre l'onglet Succès, déroule le succès et le fait briller
function goToAchievement(api) {
  if (!state.current) return;
  sfx.bubble();
  if (state.tab !== 'achievements' || state.achFilter !== 'all') {
    state.tab = 'achievements'; state.achFilter = 'all';
    setActive($('#tabs'), $('#tabs [data-tab="achievements"]')); renderTab();
  }
  const row = $$('#tabBody .ach').find(r => r.dataset.api === api);
  if (!row) return;
  if (!row.classList.contains('open')) row.classList.add('open');
  row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
}
function renderTab() {
  const sc = $('#modalScroll'), top = $('#tabs').offsetTop - 10;
  if (sc.scrollTop > top) sc.scrollTop = top;
  ({ achievements: isManual(state.current) ? tabChecklist : tabAchievements, missable: tabMissable, friends: tabFriends, posts: tabPosts, review: tabReview })[state.tab]($('#tabBody'));
}

async function patchMeta(patch) {
  const appid = state.current.appid;
  const g = await api(`/games/${appid}/meta`, { method: 'PATCH', body: patch });
  if (state.current?.appid === appid) state.current = g;
  const i = state.games.findIndex(x => x.appid === appid);
  if (i >= 0) state.games[i] = { ...state.games[i], missableLeft: g.missableLeft, review: g.review };
  return g;
}

// ----- onglet Succès -----
function rarityTag(p) {
  if (p == null) return '';
  if (p < 2) return `<span class="tag ultra">Ultra rare</span>`;
  if (p < 10) return `<span class="tag rare">Rare</span>`;
  return '';
}
// liens de guide ciblés sur ce succès précis
function guideLinks(game, a) {
  const exact = `"${game.name}" "${a.name}"`;
  const links = isRa(game) ? [
    ['🏆', 'Page du succès (RA)', `https://retroachievements.org/achievement/${encodeURIComponent(a.apiname)}`],
    ['📘', 'Fiche du jeu (RA)', `https://retroachievements.org/game/${Number(game.appid) - RA_BASE}`],
    ['▶', 'Vidéo YouTube', `https://www.youtube.com/results?search_query=${encodeURIComponent(`${game.name} ${a.name} retroachievements`)}`],
    ['🔎', 'Guide sur le web', `https://www.google.com/search?q=${encodeURIComponent(`${exact} retroachievements`)}`],
  ] : [
    ['📘', 'Guides Steam', `https://steamcommunity.com/app/${game.appid}/guides/?searchText=${encodeURIComponent(a.name)}&browsefilter=toprated`],
    ['▶', 'Vidéo YouTube', `https://www.youtube.com/results?search_query=${encodeURIComponent(`${game.name} ${a.name} achievement`)}`],
    ['💬', 'Discussions Steam', `https://www.google.com/search?q=${encodeURIComponent(`site:steamcommunity.com/app/${game.appid}/discussions "${a.name}"`)}`],
    ['🔎', 'Guide sur le web', `https://www.google.com/search?q=${encodeURIComponent(`${exact} achievement guide`)}`],
  ];
  return links.map(([i, label, url]) => `<a class="guide-link" href="${esc(url)}" target="_blank" rel="noopener"><i>${i}</i>${label}</a>`).join('');
}
const missLabel = a => a.missableSource === 'official' ? '⚠ Ratable' : a.missableSource === 'auto' ? '⚠ Ratable ?' : '⚠ Ratable';
function achRow(a, game) {
  const row = document.createElement('div');
  row.className = 'ach ' + (a.achieved ? 'unlocked' : 'locked');
  row.dataset.api = a.apiname;
  const realIcon = a.achieved ? a.icon : (a.iconGray || a.icon);
  const tier = a.achieved ? rarityTier(a.globalPercent) : 'locked';
  const showDesc = !a.hidden || a.achieved || a._reveal;
  const typeTag = a.raType === 'progression' ? '<span class="tag prog">Progression</span>' : a.raType === 'win_condition' ? '<span class="tag prog">Fin du jeu</span>' : '';
  row.innerHTML = `
    <div class="ach-main">
      <div class="ach-icon">${realIcon ? `<img src="${esc(realIcon)}" alt="" loading="lazy">` : achIcon(iconStyle(), tier)}</div>
      <div>
        <div class="ach-name">${esc(a.name)}
          ${a.missable ? `<span class="tag miss ${a.missableSource === 'auto' ? 'auto' : ''}" title="${a.missableSource === 'official' ? 'Marqué ratable par RetroAchievements' : a.missableSource === 'auto' ? 'Détecté automatiquement depuis la description : à confirmer' : 'Marqué comme ratable'}">${missLabel(a)}</span>` : ''}
          ${a.points ? `<span class="tag pts">${a.points} pts</span>` : ''}
          ${typeTag}
          ${a.hidden ? '<span class="tag hid">Caché</span>' : ''}
          ${rarityTag(a.globalPercent)}
        </div>
        <div class="ach-desc ${showDesc ? '' : 'hidden-desc'}">${showDesc ? esc(a.description || 'Pas de description.') : 'Succès caché : ouvre-le pour révéler la description'}</div>
      </div>
      <div class="ach-side">
        ${a.achieved ? `<span class="date">✓ ${fmtDate(a.unlocktime * 1000)}</span>` : ''}
        ${a.globalPercent != null ? `<div class="rarity" title="Pourcentage des joueurs qui l'ont">${fmtPct(a.globalPercent)} des joueurs${gaugeHTML(a.globalPercent)}</div>` : ''}
        ${realIcon ? `<span class="tier ico" title="Rareté">${achIcon(iconStyle(), tier)}</span>` : ''}
        <span class="chev">▾</span>
      </div>
    </div>
    <div class="ach-guide"><div><div class="guide-links">
      ${guideLinks(game, a)}
      <button class="miss-toggle ${a.missable ? 'on' : ''}">${a.missable ? 'Retirer de « ratables »' : '⚠ Marquer ratable'}</button>
    </div></div></div>`;
  $('.ach-main', row).addEventListener('mouseenter', () => { const n = performance.now(); if (n - (achRow.lastHover || 0) > 45) { achRow.lastHover = n; sfx.softHover(); } });
  $('.ach-main', row).addEventListener('click', () => {
    if (a.hidden && !a.achieved && !a._reveal) { a._reveal = true; const d = $('.ach-desc', row); d.classList.remove('hidden-desc'); d.textContent = a.description || 'Pas de description.'; }
    row.classList.toggle('open'); row.classList.contains('open') ? sfx.bubble() : sfx.unbubble();
  });
  $('.miss-toggle', row).addEventListener('click', async () => {
    // manuel -> retour à l'automatique ; automatique/officiel ratable -> non ratable ; rien -> ratable
    const value = !a.missable;
    const g = await patchMeta({ missable: { apiname: a.apiname, value } });
    const fresh = g.achievements.find(x => x.apiname === a.apiname);
    toast(fresh.missable ? `« ${a.name} » marqué ratable` : `« ${a.name} » n'est plus ratable`);
    fresh.missable ? sfx.danger() : sfx.undanger();
    const nr = achRow(fresh, g); nr.classList.add('open', 'still'); row.replaceWith(nr);
    $$('.gauge > i[data-w]', nr).forEach(i => { i.style.transition = 'none'; i.style.width = i.dataset.w + '%'; });
    refreshMissable(g);
  });
  animateGauges(row);
  return row;
}

function tabAchievements(body) {
  const g = state.current;
  const counts = { all: g.achievements.length, locked: g.achievements.filter(a => !a.achieved).length, unlocked: g.done };
  body.innerHTML = `
    ${g.privateProgress ? '<div class="info-box warn">Steam ne renvoie pas ta progression pour ce jeu : vérifie que « Détails des jeux » est Public dans la confidentialité de ton profil.</div>' : ''}
    <div class="ach-toolbar">
      <div class="segmented liquid" id="achFilter">
        <button data-f="all">Tous · ${counts.all}</button>
        <button data-f="locked">À obtenir · ${counts.locked}</button>
        <button data-f="unlocked">Obtenus · ${counts.unlocked}</button>
      </div>
      <div style="display:flex;gap:8px">
        <input class="search" id="achSearch" placeholder="Filtrer les succès…" style="width:200px">
        <button class="btn ghost small" id="resync">⟳ Resynchroniser</button>
      </div>
    </div>
    <p class="faint" style="margin:-4px 0 14px;font-size:13px">Ordre officiel ${isRa(g) ? 'de RetroAchievements' : 'de Steam'}. Clique sur un succès pour ouvrir ses guides.</p>
    <div class="ach-list" id="achList"></div>`;
  const draw = () => {
    const q = $('#achSearch').value.trim().toLowerCase();
    setActive($('#achFilter'), $(`#achFilter [data-f="${state.achFilter}"]`));
    const list = g.achievements
      .filter(a => state.achFilter === 'all' || (state.achFilter === 'locked' ? !a.achieved : a.achieved))
      .filter(a => !q || `${a.name} ${a.description}`.toLowerCase().includes(q));
    const root = $('#achList');
    root.replaceChildren(...list.map(a => achRow(a, g)));
    if (!list.length) root.innerHTML = '<div class="empty"><h3>Rien ici</h3></div>';
  };
  $('#achFilter').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { state.achFilter = b.dataset.f; sfx.tick(); draw(); } });
  $('#achSearch').addEventListener('input', draw);
  $('#resync').addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Synchro…';
    try {
      state.current = await api(`/games/${g.appid}/sync`, { method: 'POST' });
      await loadGames(); fillHead(state.current); renderTab();
      if (state.view === 'gallery') { renderGallery(); state.currentCard = $(`.card[data-appid="${g.appid}"]`); }
      toast('Succès mis à jour', 'ok');
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; btn.textContent = '⟳ Resynchroniser'; }
  });
  draw();
}

// ----- onglet Checklist (jeux console) -----
let manualSyncTimer = null;
async function patchManual(body) {
  const g = state.current, wasDone = g.percent >= 100;
  try {
    state.current = await api(`/games/${g.appid}/manual`, { method: 'PATCH', body });
  } catch (err) { toast(err.message, 'err'); return; }
  refreshManualHead(state.current, wasDone);
  clearTimeout(manualSyncTimer);
  manualSyncTimer = setTimeout(async () => {
    await loadGames({ celebrate: false });
    if (state.view === 'gallery') { renderGallery(); state.currentCard = $(`.card[data-appid="${g.appid}"]`); }
  }, 500);
  return state.current;
}
function chkRow(a) {
  const row = document.createElement('div');
  row.className = 'ach chk ' + (a.achieved ? 'unlocked' : 'locked');
  row.dataset.api = a.apiname;
  row.innerHTML = `
    <div class="ach-main">
      <button class="chk-box ${a.achieved ? 'on' : ''}" title="${a.achieved ? 'Décocher' : 'Cocher'}"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
      <div>
        <div class="ach-name">${esc(a.name)}</div>
        ${a.target ? `<div class="chk-gauge">${gaugeHTML(a.value / a.target * 100)}</div>` : ''}
      </div>
      <div class="ach-side">
        ${a.target ? `<div class="chk-count"><button data-d="-1" title="−1 (Maj : −10)">−</button><input type="number" min="0" max="${a.target}" value="${a.value || 0}"><span>/ ${a.target}</span><button data-d="1" title="+1 (Maj : +10)">+</button></div>` : ''}
        ${a.achieved && a.unlocktime ? `<span class="date">✓ ${fmtDate(a.unlocktime * 1000)}</span>` : ''}
      </div>
    </div>`;
  $$('.gauge > i[data-w]', row).forEach(i => { i.style.width = i.dataset.w + '%'; });
  row.addEventListener('mouseenter', () => sfx.softHover());
  $('.chk-box', row).addEventListener('click', async e => {
    e.stopPropagation();
    const on = !a.achieved;
    on ? sfx.bubble() : sfx.unbubble();
    row.classList.toggle('unlocked', on); row.classList.toggle('locked', !on); $('.chk-box', row).classList.toggle('on', on);
    const g = await patchManual({ check: { apiname: a.apiname, value: on } });
    if (g) row.replaceWith(chkRow(g.achievements.find(x => x.apiname === a.apiname)));
  });
  if (a.target) {
    const input = $('.chk-count input', row);
    let t = null;
    const commit = v => {
      v = Math.max(0, Math.min(a.target, Math.round(v) || 0));
      input.value = v;
      const bar = $('.chk-gauge .gauge > i', row); if (bar) bar.style.width = (v / a.target * 100) + '%';
      clearTimeout(t);
      t = setTimeout(async () => {
        const g = await patchManual({ count: { apiname: a.apiname, value: v } });
        const fresh = g?.achievements.find(x => x.apiname === a.apiname);
        if (fresh && fresh.achieved !== a.achieved) { fresh.achieved ? sfx.bubble() : sfx.unbubble(); row.replaceWith(chkRow(fresh)); }
        else if (fresh) Object.assign(a, fresh);
      }, 350);
    };
    $$('.chk-count button', row).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); sfx.tick(); commit((Number(input.value) || 0) + Number(b.dataset.d) * (e.shiftKey ? 10 : 1)); }));
    input.addEventListener('click', e => e.stopPropagation());
    input.addEventListener('change', () => commit(Number(input.value)));
  }
  return row;
}
function tabChecklist(body) {
  const g = state.current;
  body.innerHTML = `
    <div class="ach-toolbar">
      <div class="segmented liquid" id="statusSeg">${STATUS.map(([k, l]) => `<button data-s="${k}">${l}</button>`).join('')}</div>
      <div style="display:flex;gap:8px">
        <button class="btn ghost small" id="chkEdit">✎ Modifier la liste</button>
        <button class="btn ghost small" id="chkArt">🖼 Image</button>
      </div>
    </div>
    <div id="chkArtBox" class="chk-artbox hidden">
      <input class="input" id="chkArtUrl" placeholder="Colle l'adresse d'une image… ou laisse vide pour relancer la recherche">
      <button class="btn small" id="chkArtOk">OK</button>
    </div>
    <p class="faint" style="margin:-4px 0 14px;font-size:13px">${g.percent >= 100 ? '100 % atteint ✦ toutes les conditions sont remplies.' : 'Coche chaque condition (ou fais monter les compteurs) : la jauge se remplit, et le jeu passe à 100 % quand tout est rempli.'}</p>
    <div class="ach-list" id="achList"></div>`;
  const seg = $('#statusSeg');
  const markStatus = () => { const b = $(`#statusSeg [data-s="${state.current.status}"]`); if (b) setActive(seg, b); else $$('button', seg).forEach(x => x.classList.toggle('active', false)); };
  markStatus(); liquid(seg);
  seg.addEventListener('click', async e => {
    const b = e.target.closest('button[data-s]'); if (!b) return;
    sfx.tick(); setActive(seg, b);
    await patchManual({ status: b.dataset.s }); markStatus();
  });
  $('#achList').replaceChildren(...g.achievements.map(chkRow));
  $('#chkArt').addEventListener('click', () => { sfx.tick(); $('#chkArtBox').classList.toggle('hidden'); $('#chkArtUrl').focus(); });
  $('#chkArtOk').addEventListener('click', async () => {
    const url = $('#chkArtUrl').value.trim();
    let body = { refreshArt: true };
    if (url) {
      if (!/^https?:\/\//.test(url)) return toast("Colle une adresse qui commence par http", 'err');
      const tall = await new Promise(r => { const im = new Image(); im.onload = () => r(im.naturalHeight > im.naturalWidth); im.onerror = () => r(false); im.src = url; });
      body = { art: url, artTall: tall };
    }
    const fresh = await patchManual(body);
    if (fresh) { setHeroArt(fresh); toast(fresh.art ? 'Image mise à jour' : "Aucune image trouvée : colle une adresse d'image", fresh.art ? 'ok' : 'err'); $('#chkArtBox').classList.add('hidden'); }
  });
  $('#chkEdit').addEventListener('click', () => {
    sfx.tick();
    const list = $('#achList');
    list.innerHTML = `<div class="chk-editor">
      <p class="faint" style="margin:0 0 8px;font-size:13px">Une condition par ligne. Pour un compteur, ajoute « | nombre » (ex : Graines de Korogu | 900). Ce qui est déjà coché reste coché.</p>
      <textarea class="input" id="chkText" rows="${Math.min(18, state.current.achievements.length + 3)}">${esc(itemsToText(state.current.achievements))}</textarea>
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn small" id="chkSave">Enregistrer</button><button class="btn ghost small" id="chkCancel">Annuler</button></div>
    </div>`;
    $('#chkCancel').addEventListener('click', () => { sfx.tick(); renderTab(); });
    $('#chkSave').addEventListener('click', async () => {
      const items = parseItems($('#chkText').value);
      if (!items.length) return toast('Garde au moins une condition', 'err');
      sfx.pop();
      if (await patchManual({ items })) renderTab();
    });
  });
}
function setHeroArt(g) {
  const hero = $('#modalHero');
  const tall = isManual(g) && g.artTall && !!g.art;
  hero.classList.toggle('tall', tall);
  if (tall) hero.style.setProperty('--art', cssUrl(g.art));
  const base = artImg(g, 'grid'), hi = artImg(g, 'hero'); hi.classList.add('hi');
  hi.addEventListener('load', () => hi.classList.add('ready'));
  hero.replaceChildren(base, hi);
}

// ----- onglet Ratables -----
function tabMissable(body) {
  const g = state.current;
  const list = g.achievements.filter(a => a.missable);
  const left = list.filter(a => !a.achieved);
  body.innerHTML = `
    <div class="info-box">${isRa(g)
      ? 'RetroAchievements marque officiellement certains succès comme « ratables » : ils sont repris ici. Tu peux en ajouter ou en retirer en ouvrant un succès.'
      : 'Steam n\'a pas de catégorie officielle « ratable ». L\'outil repère les candidats probables d\'après leur description (« sans mourir », « avant le chapitre… », difficulté max, toutes les fins…) avec un contour en pointillé. Ouvre un succès pour le confirmer ou le retirer, en t\'aidant de ses guides.'}
    </div>
    <h3 style="margin:6px 0 12px">${left.length ? `${left.length} succès ratable${left.length > 1 ? 's' : ''} à surveiller` : list.length ? 'Tous les succès ratables sont obtenus 🎉' : 'Aucun succès ratable repéré'}</h3>
    <div class="ach-list" id="missList"></div>
    ${list.length - left.length ? `<h4 class="muted" style="margin:24px 0 10px">Déjà obtenus</h4><div class="ach-list" id="missDone"></div>` : ''}`;
  $('#missList').replaceChildren(...left.map(a => achRow(a, g)));
  if ($('#missDone')) $('#missDone').replaceChildren(...list.filter(a => a.achieved).map(a => achRow(a, g)));
}

// ----- onglet Amis -----
async function tabFriends(body) {
  const g = state.current;
  body.innerHTML = '<div class="spinner"></div><p class="muted" style="text-align:center">On regarde la progression de tes amis sur ce jeu…</p>';
  try {
    const r = await api(`/games/${g.appid}/friends`);
    if (state.current?.appid !== g.appid || state.tab !== 'friends') return;
    const me = { name: state.config.profile?.name || 'Toi', avatar: state.config.demo ? null : state.config.profile?.avatar, color: '#ffe08a', done: g.done, total: g.total, percent: g.percent, me: true };
    const rows = [me, ...r.friends].sort((a, b) => b.percent - a.percent);
    body.innerHTML = `
      ${r.error ? `<div class="info-box warn">${esc(r.error)}</div>` : ''}
      ${r.demo ? '<div class="info-box">Amis fictifs (mode démo).</div>' : ''}
      ${r.checked ? `<p class="muted" style="margin-top:0">${r.friends.length} ami${r.friends.length > 1 ? 's' : ''} sur ${r.checked} ont joué à ce jeu avec un profil public.</p>` : ''}
      <div id="friendList"></div>`;
    $('#friendList').innerHTML = rows.map((f, i) => `
      <div class="friend">
        ${avatarHTML(f.name, f.color, f.avatar)}
        <div><b>${i + 1}. ${esc(f.name)}</b>${f.me && f.name !== 'Toi' ? '<span class="me-tag">toi</span>' : ''}${f.percent >= 100 ? ` <span class="ico" style="width:18px;height:18px;vertical-align:-3px">${achIcon(iconStyle(), 'platinum')}</span>` : ''}${f.url ? ` <a href="${esc(f.url)}" target="_blank" rel="noopener" class="faint" style="font-size:12px">profil</a>` : ''}<div class="muted" style="font-size:13px">${f.done} / ${f.total} succès</div></div>
        <div><div style="display:flex;justify-content:space-between;font-size:13px"><span class="muted">Complétion</span><b>${fmtPct(f.percent)}</b></div>${gaugeHTML(f.percent)}</div>
      </div>`).join('');
    animateGauges(body);
  } catch (e) { body.innerHTML = `<div class="info-box warn">${esc(e.message)}</div>`; }
}

// ----- Posts + Feed -----
async function composer(root, { appid = null, onPost }) {
  let selected = null;
  const games = state.games.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  root.innerHTML = `
    <div class="composer glass">
      <textarea placeholder="${appid ? 'Partage ton avancement sur ce jeu…' : 'Quoi de neuf dans ta quête du 100 % ?'}"></textarea>
      <div class="selected-shot hidden"><img alt=""><button class="btn ghost small">Retirer</button></div>
      <div class="shot-picker hidden"></div>
      <div class="composer-row">
        <div style="display:flex;gap:8px;align-items:center">
          ${appid ? '' : `<select class="select game-select"><option value="">Aucun jeu</option>${games.map(g => `<option value="${g.appid}">${esc(g.name)}</option>`).join('')}</select>`}
          <button class="btn ghost small shots-btn">📷 Captures Steam</button>
        </div>
        <button class="btn small post-btn">Publier</button>
      </div>
    </div>`;
  const ta = $('textarea', root), picker = $('.shot-picker', root), sel = $('.selected-shot', root);
  const currentApp = () => appid || $('.game-select', root)?.value || null;
  $('.shots-btn', root).addEventListener('click', async () => {
    const id = currentApp();
    if (!id) return toast('Choisis d\'abord un jeu pour voir ses captures.');
    picker.classList.remove('hidden'); picker.innerHTML = '<span class="muted" style="font-size:13px">Recherche des captures…</span>';
    const r = await api('/screenshots/' + id);
    if (!r.shots.length) {
      picker.innerHTML = `<span class="muted" style="font-size:13px">${state.config.demo ? 'Les captures Steam sont lues sur ton PC une fois ton compte connecté.' : 'Aucune capture trouvée pour ce jeu (touche F12 en jeu pour en faire). Si Steam est installé ailleurs, indique son dossier dans Réglages.'}</span>`;
      return;
    }
    picker.innerHTML = '';
    r.shots.slice(0, 40).forEach(s => {
      const img = new Image(); img.src = s.url; img.loading = 'lazy'; img.title = fmtDate(s.date);
      img.addEventListener('click', () => {
        selected = s.url; $$('img', picker).forEach(x => x.classList.toggle('sel', x === img));
        $('img', sel).src = s.url; sel.classList.remove('hidden');
      });
      picker.append(img);
    });
  });
  $('button', sel).addEventListener('click', () => { selected = null; sel.classList.add('hidden'); $$('img', picker).forEach(x => x.classList.remove('sel')); });
  $('.post-btn', root).addEventListener('click', async () => {
    if (!ta.value.trim() && !selected) return toast('Écris quelque chose ou choisis une capture.');
    try {
      await api('/posts', { method: 'POST', body: { appid: currentApp(), text: ta.value.trim(), screenshot: selected } });
      toast('Publié', 'ok'); sfx.pop(); onPost();
    } catch (e) { toast(e.message, 'err'); }
  });
}
function postHTML(p, showGame = true) {
  return `<div class="post glass" data-id="${esc(p.id)}">
    <div class="post-head">
      ${p.avatar ? `<img class="av" src="${esc(p.avatar)}" alt="">` : avatarHTML(p.author, '#ffe08a')}
      <div class="who"><b>${esc(p.author)}</b><span>${relTime(p.createdAt)}</span></div>
      ${showGame && p.gameName ? `<span class="post-game" data-open="${p.appid}">${esc(p.gameName)}</span>` : ''}
      <button class="icon-btn" data-del="${esc(p.id)}" title="Supprimer">✕</button>
    </div>
    ${p.text ? `<div class="post-text">${esc(p.text)}</div>` : ''}
    ${p.screenshot ? `<img class="post-shot" src="${esc(p.screenshot)}" alt="" loading="lazy">` : ''}
    ${p.progress != null ? `<div class="post-progress">Progression au moment du post : <b>${fmtPct(p.progress)}</b>${gaugeHTML(p.progress)}</div>` : ''}
  </div>`;
}
function bindPosts(root, refresh) {
  root.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]');
    if (del) { await api('/posts/' + del.dataset.del, { method: 'DELETE' }); refresh(); }
    const open = e.target.closest('[data-open]');
    if (open) { setView('gallery'); const id = Number(open.dataset.open); openGame(id, $(`.card[data-appid="${id}"]`)); }
  });
}
async function tabPosts(body) {
  const g = state.current;
  body.innerHTML = `<div style="max-width:680px"><div id="pComposer"></div><div id="pList"></div></div>`;
  const refresh = async () => {
    const posts = await api('/posts?appid=' + g.appid);
    $('#pList').innerHTML = posts.length ? posts.map(p => postHTML(p, false)).join('') : '<p class="muted">Pas encore de post sur ce jeu.</p>';
    animateGauges($('#pList'));
    composer($('#pComposer'), { appid: g.appid, onPost: refresh });
  };
  bindPosts($('#pList'), refresh);
  refresh();
}
async function renderFeed() {
  const refresh = async () => {
    const posts = await api('/posts');
    $('#feed').innerHTML = posts.length ? posts.map(p => postHTML(p)).join('') : '<div class="empty"><h3>Le feed est vide</h3><p>Poste ton premier avancement, avec une capture d\'écran Steam si tu veux.</p></div>';
    animateGauges($('#feed'));
    composer($('#feedComposer'), { onPost: refresh });
  };
  if (!$('#feed').dataset.bound) { bindPosts($('#feed'), refresh); $('#feed').dataset.bound = '1'; }
  refresh();
}

// ----- Review -----
// Étoiles en SVG : chaque étoile est symétrique dans sa case, donc une demi-case = une demi-étoile exacte.
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2.2l2.95 6.3 6.85.8-5.1 4.7 1.4 6.8L12 17.4l-6.1 3.4 1.4-6.8-5.1-4.7 6.85-.8z"/></svg>';
function starsWidget(value, onChange, cls = '') {
  const el = document.createElement('div');
  el.className = 'stars ' + cls + (onChange ? '' : ' readonly');
  el.innerHTML = `<div class="row base">${STAR.repeat(5)}</div><div class="fill"><div class="row">${STAR.repeat(5)}</div></div>`;
  const fill = $('.fill', el);
  const show = v => { fill.style.width = (v / 5 * 100) + '%'; };
  show(value || 0);
  if (!onChange) return el;
  const valueAt = e => {
    const r = $('.base', el).getBoundingClientRect();
    const x = Math.min(Math.max(e.clientX - r.left, 0), r.width - 0.01);
    return Math.ceil((x / r.width) * 10) / 2;
  };
  el.addEventListener('pointermove', e => show(valueAt(e)));
  el.addEventListener('pointerleave', () => show(value || 0));
  el.addEventListener('click', e => {
    const v = valueAt(e);
    value = v === value ? 0 : v;
    show(value); onChange(value); sfx.tick();
    if (!reduceMotion()) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
  });
  return el;
}
function diffColor(n) { return `hsl(${140 - (n - 1) * 15}, 60%, 48%)`; }
function tabReview(body) {
  const g = state.current;
  const r = { game: 0, completion: 0, difficulty: 0, completedAt: '', liked: false, text: '', ...(g.meta.review || {}) };
  if (!r.completedAt && g.percent >= 100) r.completedAt = new Date(Math.max(...g.achievements.map(a => a.unlocktime)) * 1000).toISOString().slice(0, 10);
  body.innerHTML = `
    <div class="review-grid">
      <div class="review-card glass">
        <h4>Le jeu</h4><p>Ta note du jeu en lui-même.</p>
        <div id="rGame" style="display:inline-block"></div><span class="stars-value" id="vGame"></span>
        <div class="sub-label">Coup de cœur</div>
        <button class="heart ${r.liked ? 'on' : ''}" id="rLike" title="Coup de cœur">♥</button>
      </div>
      <div class="review-card glass">
        <h4>Le 100 %</h4><p>La chasse aux succès : plaisir et difficulté.</p>
        <div id="rComp" style="display:inline-block"></div><span class="stars-value" id="vComp"></span>
        <div class="sub-label">Difficulté du 100 %</div>
        <div class="difficulty" id="rDiff"></div>
      </div>
      <div class="review-card glass review-full">
        <div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start">
          <div><h4>Ta review</h4><p>Ce que tu as pensé du jeu et de son 100 %.</p></div>
          <div style="display:flex;gap:16px;align-items:center;font-size:13px;color:var(--muted);flex-wrap:wrap">
            ${isRa(g) ? `<span>🕹 <b style="color:var(--text)">${esc(g.console || '')}</b></span>` : `<span>⏱ <b style="color:var(--text)">${fmtHours(g.playtime)}</b> sur Steam</span>`}
            <label>100 % le <input class="input" id="rDate" type="date" value="${esc(r.completedAt)}" style="padding:6px 10px"></label>
          </div>
        </div>
        <textarea class="input" id="rText" placeholder="Le meilleur moment, le succès le plus frustrant, tes conseils…">${esc(r.text)}</textarea>
        <div class="review-actions">
          <span class="save-state" id="saveState">${g.meta.review ? 'Enregistré ✓' : 'Tes notes s\'enregistrent automatiquement'}</span>
          ${g.meta.review ? '<button class="btn danger small" id="rDel">Supprimer la review</button>' : ''}
        </div>
      </div>
    </div>`;
  const stateEl = $('#saveState');
  let timer = null;
  const save = (delay = 350) => {
    clearTimeout(timer);
    stateEl.textContent = 'Enregistrement…'; stateEl.classList.remove('ok');
    timer = setTimeout(async () => {
      try {
        await patchMeta({ review: { ...r, hours: Math.round((g.playtime || 0) / 6) / 10 } });
        stateEl.textContent = 'Enregistré ✓'; stateEl.classList.add('ok');
        fillHead(state.current);
      } catch (e) { stateEl.textContent = 'Erreur : ' + e.message; }
    }, delay);
  };
  const showVal = () => { $('#vGame').textContent = r.game ? fmtNum(r.game) : ''; $('#vComp').textContent = r.completion ? fmtNum(r.completion) : ''; };
  $('#rGame').append(starsWidget(r.game, v => { r.game = v; showVal(); save(); }));
  $('#rComp').append(starsWidget(r.completion, v => { r.completion = v; showVal(); save(); }, 'blue'));
  showVal();
  const diff = $('#rDiff');
  const drawDiff = () => {
    diff.innerHTML = '';
    for (let n = 1; n <= 10; n++) {
      const b = document.createElement('button'); b.textContent = n;
      if (n <= r.difficulty) { b.className = 'on'; b.style.background = diffColor(r.difficulty); }
      b.addEventListener('click', () => { r.difficulty = r.difficulty === n ? 0 : n; drawDiff(); sfx.tick(); save(); });
      diff.append(b);
    }
  };
  drawDiff();
  $('#rLike').addEventListener('click', e => { r.liked = !r.liked; e.currentTarget.classList.toggle('on', r.liked); sfx.pop(); save(); });
  $('#rDate').addEventListener('change', e => { r.completedAt = e.target.value; save(); });
  $('#rText').addEventListener('input', e => { r.text = e.target.value; save(900); });
  $('#rDel')?.addEventListener('click', async () => { clearTimeout(timer); await patchMeta({ review: null }); fillHead(state.current); toast('Review supprimée'); tabReview(body); });
}

// ---------- journal ----------
function renderJournal() {
  const root = $('#journal');
  const list = state.games.filter(g => g.review).sort((a, b) => (b.review.updatedAt || 0) - (a.review.updatedAt || 0));
  if (!list.length) { root.innerHTML = '<div class="empty"><h3>Aucune review pour l\'instant</h3><p>Ouvre un jeu et clique sur « Noter et reviewer ce jeu ».</p></div>'; return; }
  root.innerHTML = '';
  for (const g of list) {
    const r = g.review;
    const item = document.createElement('div');
    item.className = 'journal-item glass';
    const poster = document.createElement('div'); poster.className = 'poster card-cover'; poster.append(artImg(g));
    item.append(poster);
    const info = document.createElement('div');
    info.innerHTML = `
      <h3>${esc(g.name)} ${g.percent >= 100 ? `<span class="tag ultra">100 %</span>` : `<span class="tag hid">${fmtPct(g.percent)}</span>`} ${r.liked ? '<span style="color:#e0507c">♥</span>' : ''}</h3>
      <div class="journal-scores">
        <div>Jeu <span class="js-g"></span></div>
        <div>100 % <span class="js-c"></span></div>
        ${r.difficulty ? `<div>Difficulté <b style="color:${diffColor(r.difficulty)}">${r.difficulty}/10</b></div>` : ''}
        ${g.playtime ? `<div>⏱ ${fmtHours(g.playtime)}</div>` : ''}
        ${r.completedAt ? `<div>🏆 ${fmtDate(r.completedAt)}</div>` : ''}
      </div>
      <div class="post-text muted">${esc(r.text || '')}</div>`;
    $('.js-g', info).append(starsWidget(r.game, null));
    $('.js-c', info).append(starsWidget(r.completion, null, 'blue'));
    item.append(info);
    item.addEventListener('click', () => { setView('gallery'); setTimeout(() => openGame(g.appid, $(`.card[data-appid="${g.appid}"]`), 'review'), 350); });
    root.append(item);
  }
}

// ---------- réglages ----------
// ---------- mode développeur : nom des éléments au survol ----------
const devMode = (() => {
  // du plus précis au plus général : le premier qui correspond en remontant depuis l'élément survolé l'emporte
  const NAMES = [
    ['#nav button', 'Onglet du menu'], ['#nav', 'Menu du haut'], ['#soundToggle', 'Bouton son'], ['#themeToggle', 'Bouton thème'],
    ['#profile', 'Profil'], ['#demoBanner', 'Bandeau démo'],
    ['.trophy-big', 'Trophée du résumé'], ['#countUp', 'Compteur de 100 %'], ['.ratio', 'Barre des jeux finis'], ['.big-ring', 'Cercle des succès'],
    ['.detail', 'Case de stat'], ['.detail-grid', 'Cases de stats'],
    ['.week', 'Barre de la semaine'], ['.weeks', 'Graphique des semaines'], ['.activity-card', 'Panneau Activité'],
    ['.shelf-item', 'Jeu de la vitrine'], ['.shelf', 'Vitrine'], ['#showcase', 'Résumé 100 %'],
    ['#catWheel', 'Roue des catégories'], ['#sortWheel', 'Roue du tri'], ['.side-title', 'Titre de la roue'], ['.side-block', 'Cadre de la roue'], ['.sidebar', 'Colonne de gauche'],
    ['#gallerySearch', 'Recherche'], ['#syncAll', 'Bouton synchroniser'],
    ['.card .gauge', 'Jauge du jeu'], ['.card .card-cover', 'Image du jeu'], ['.card .card-meta', 'Infos sous la carte'], ['.card', 'Carte de jeu'],
    ['.section-title', 'Titre de catégorie'], ['.section', 'Catégorie'],
    ['#librarySource', 'Choix Steam / Rétro'], ['#librarySearch', 'Recherche'],
    ['#modalClose', 'Bouton fermer'], ['#modalHero', 'Grande image du jeu'], ['#modalHead .ring', 'Cercle de progression'],
    ['#reviewCta', 'Bouton review'], ['.chip-info', 'Pastille info'], ['#modalHead h2', 'Nom du jeu'], ['#modalHead', 'Haut de la fiche'],
    ['.tile', "Case sous l'image"], ['.tiles', "Cases sous l'image"],
    ['#tabs button', 'Onglet du jeu'], ['#tabs', 'Onglets du jeu'], ['#achFilter', 'Filtres des succès'],
    ['.guide-link', 'Lien de guide'], ['.miss-toggle', 'Bouton ratable'], ['.ach-icon', 'Icône du succès'], ['.tag.miss', 'Étiquette Ratable'], ['.ach', 'Ligne de succès'],
    ['.stars', 'Étoiles'], ['#tabBody', "Contenu de l'onglet"], ['#modal', 'Fiche du jeu'],
    ['.icon-style', "Style d'icônes"], ['.panel', 'Panneau des réglages'], ['.toast', 'Notification'], ['.btn', 'Bouton'], ['.input', 'Champ texte'],
  ];

  let tip = null, box = null, last = null, enabled = localStorage.getItem('devMode') === 'on';
  const tech = el => (el.id ? '#' + el.id : el.tagName.toLowerCase()) + [...el.classList].filter(c => !/^(glass|on|open|pressed|hidden|ready)$/.test(c)).slice(0, 3).map(c => '.' + c).join('');
  function describe(target) {
    for (let el = target; el && el !== document.body && el.matches; el = el.parentElement) {
      for (const [sel, name] of NAMES) if (el.matches(sel)) return { el, name, tech: tech(el) };
    }
    return { el: target, name: 'Élément', tech: target.matches ? tech(target) : '' };
  }
  function move(e) {
    if (!tip || !(e.target instanceof Element)) return;
    const d = describe(e.target);
    if (d.el !== last) {
      last = d.el;
      tip.textContent = d.name;
      const r = d.el.getBoundingClientRect();
      Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', display: 'block' }); box.classList.add('on');
    }
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
    const y = e.clientY + 18 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 18;
    tip.style.transform = `translate(${x}px, ${y}px)`; tip.style.display = 'block';
  }
  function click(e) {
    if (!e.altKey || !(e.target instanceof Element)) return;
    e.preventDefault(); e.stopPropagation();
    const d = describe(e.target);
    navigator.clipboard?.writeText(`${d.name} (${d.tech})`).then(() => toast('Copié : ' + d.name, 'ok'), () => {});
  }
  function onScroll() { last = null; if (box) box.classList.remove('on'); }
  function apply() {
    document.documentElement.classList.toggle('dev', enabled);
    if (enabled && !tip) {
      tip = document.createElement('div'); tip.className = 'dev-tip';
      box = document.createElement('div'); box.className = 'dev-box';
      document.body.append(box, tip);
      addEventListener('mousemove', move, true); addEventListener('click', click, true); addEventListener('scroll', onScroll, true);
    } else if (!enabled && tip) {
      removeEventListener('mousemove', move, true); removeEventListener('click', click, true); removeEventListener('scroll', onScroll, true);
      tip.replaceWith(); box.replaceWith(); tip = box = last = null;
    }
  }
  function set(v) { enabled = v; localStorage.setItem('devMode', v ? 'on' : 'off'); apply(); if (state.config) applyScope(); }
  addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
      e.preventDefault(); set(!enabled);
      toast(enabled ? 'Mode développeur activé' : 'Mode développeur désactivé');
      const t = $('#devToggle'); if (t) t.checked = enabled;
    }
  });
  apply();
  return { on: () => enabled, set };
})();

// ---------- motif d'alvéoles en fond (réglable) ----------
function applyHex(on) {
  document.documentElement.classList.toggle('hex-on', on);
  localStorage.setItem('hex', on ? 'on' : 'off');
}
applyHex(localStorage.getItem('hex') !== 'off');
function applyDeep(on) {
  document.documentElement.classList.toggle('deep', on);
  localStorage.setItem('deep', on ? 'on' : 'off');
}
applyDeep(localStorage.getItem('deep') !== 'off');

// ---------- historique des succès (prototype) ----------
async function openHistory() {
  if ($('.history-root')) return;
  sfx.history();
  const root = document.createElement('div');
  root.className = 'history-root';
  root.innerHTML = `<div class="history-backdrop"></div><div class="history glass">
    <div class="history-head"><div><h2>Historique des succès</h2><div class="muted" id="histCount">Chargement…</div></div>
      <button class="modal-close" id="histClose" aria-label="Fermer">✕</button></div>
    <div class="history-body" id="histBody"></div></div>`;
  document.body.append(root);
  document.body.style.overflow = 'hidden';
  const close = () => { sfx.close(); root.classList.add('out'); setTimeout(() => { root.replaceWith(); document.body.style.overflow = ''; }, 260); removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  addEventListener('keydown', onKey, true);
  $('#histClose', root).addEventListener('click', close);
  $('.history-backdrop', root).addEventListener('click', close);
  let list = [];
  try { list = await api('/activity?scope=' + scopeName()); } catch (err) { $('#histBody', root).innerHTML = `<div class="info-box warn">${esc(err.message)}</div>`; return; }
  $('#histCount', root).textContent = `${list.length} succès obtenus, du plus récent au plus ancien`;
  const dayKey = t => new Date(t * 1000).toDateString();
  const dayLabel = t => {
    const d = new Date(t * 1000), today = new Date(), y = new Date(Date.now() - 86400000);
    if (d.toDateString() === today.toDateString()) return "Aujourd'hui";
    if (d.toDateString() === y.toDateString()) return 'Hier';
    return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
  };
  let html = '', last = '';
  for (const a of list) {
    const k = dayKey(a.unlocktime);
    if (k !== last) { html += `${last ? '</div>' : ''}<div class="h-day"><div class="h-date">${dayLabel(a.unlocktime)}</div>`; last = k; }
    const tier = rarityTier(a.globalPercent);
    html += `<div class="h-item" data-appid="${a.appid}" data-api="${esc(a.apiname)}">
      <span class="h-ico">${a.icon ? `<img src="${esc(a.icon)}" alt="" loading="lazy">` : achIcon(iconStyle(), tier)}</span>
      <div class="h-text"><b>${esc(a.name)}</b><span>${esc(a.game)}${a.platform === 'ra' ? ' · RetroAchievements' : ''}</span></div>
      <div class="h-side">${a.globalPercent != null ? `<span class="h-rar t-${tier}">${fmtPct(a.globalPercent)}</span>` : a.points ? `<span class="h-rar">${a.points} pts</span>` : ''}
        <span class="h-time">${new Date(a.unlocktime * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span></div></div>`;
  }
  $('#histBody', root).innerHTML = (html ? html + '</div>' : '<p class="muted">Aucun succès obtenu pour l\'instant.</p>');
  $$('.h-item', root).forEach(el => el.addEventListener('click', async () => {
    const appid = +el.dataset.appid, api2 = el.dataset.api;
    close(); await wait(280);
    const card = $$('.card').find(c => +c.dataset.appid === appid) || null;
    await openGame(appid, card);
    goToAchievement(api2);
  }));
}

function renderSettings() {
  const c = state.config;
  $('#settings').innerHTML = `
    <div>
      <div class="panel glass">
        <h3>Connexion à Steam</h3>
        ${c.profile && !c.demo ? `<div class="info-box">Connecté en tant que <b>${esc(c.profile.name)}</b>.</div>` : ''}
        <div class="field"><label>Clé API Steam</label>
          <input class="input" id="sKey" type="password" placeholder="${c.hasKey ? '•••••••••• (déjà enregistrée, laisse vide pour la garder)' : 'Colle ta clé ici'}">
          <small>Elle reste sur ton ordinateur, dans le dossier data/ de l'outil.</small></div>
        <div class="field"><label>Ton profil Steam</label>
          <input class="input" id="sProfile" placeholder="https://steamcommunity.com/id/tonpseudo ou SteamID64" value="${esc(c.steamId || '')}"></div>
        <div class="field"><label>Clé SteamGridDB (optionnelle, pour de plus belles illustrations)</label>
          <input class="input" id="sSgdb" type="password" placeholder="${c.hasSgdbKey ? '•••••••••• (déjà enregistrée)' : 'Clé API SteamGridDB'}">
          <small>Crée un compte sur <a href="https://www.steamgriddb.com/profile/preferences/api" target="_blank" rel="noopener">steamgriddb.com › Préférences › API</a>. Sans clé, l'outil utilise l'art officiel Steam.</small></div>
        <div class="field"><label>Dossier d'installation de Steam (pour les captures d'écran)</label>
          <input class="input" id="sPath" placeholder="${esc(c.detectedSteamPaths[0] || 'C:\\Program Files (x86)\\Steam')}" value="${esc(c.steamPath)}">
          <small>${c.detectedSteamPaths.length ? 'Détecté automatiquement : ' + esc(c.detectedSteamPaths.join(', ')) : 'Pas détecté automatiquement : renseigne-le si tu veux poster tes captures.'}</small></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn" id="sSave">Enregistrer</button>
          ${c.demo ? '' : '<button class="btn ghost" id="sDemo">Revenir au mode démo</button>'}
        </div>
      </div>
      <div class="panel glass">
        <h3>RetroAchievements</h3>
        ${!c.raDemo ? `<div class="info-box">Connecté en tant que <b>${esc(c.raUser)}</b>.</div>` : ''}
        <div class="field"><label>Pseudo RetroAchievements</label><input class="input" id="raUser" value="${esc(c.raUser)}" placeholder="TonPseudo"></div>
        <div class="field"><label>Clé Web API</label><input class="input" id="raKey" type="password" placeholder="${c.hasRaKey ? '•••••••••• (déjà enregistrée)' : 'Ta clé Web API'}">
          <small>Sur <a href="https://retroachievements.org/settings" target="_blank" rel="noopener">retroachievements.org › Paramètres</a>, section « Clés », copie la « Web API Key ».</small></div>
        <button class="btn" id="raSave">Connecter RetroAchievements</button>
      </div>
      <div class="panel glass">
        <h3>Style d'icônes des succès</h3>
        <p class="muted" style="margin-top:-6px;font-size:14px">Utilisé pour les trophées, la vitrine et les succès sans icône officielle.</p>
        <div class="icon-styles">${ICON_STYLES.map(s => `
          <div class="icon-style ${iconStyle() === s.id ? 'on' : ''}" data-style="${s.id}">
            <div class="ics">${['locked', 'bronze', 'gold', 'platinum'].map(t => `<span class="ico">${achIcon(s.id, t)}</span>`).join('')}</div>
            <b>${esc(s.label)}</b>
          </div>`).join('')}
        </div>
      </div>
      <div class="panel glass">
        <h3>Apparence</h3>
        <div class="dev-row">
          <p class="muted" style="margin:0;font-size:14px">Motif d'alvéoles dans le résumé du haut et la fiche des jeux.</p>
          <label class="switch"><input type="checkbox" id="hexToggle" ${localStorage.getItem('hex') !== 'off' ? 'checked' : ''}><span></span></label>
        </div>
        <div class="dev-row" style="margin-top:12px">
          <p class="muted" style="margin:0;font-size:14px">Teintes plus sombres (décoche pour revenir aux couleurs d'avant).</p>
          <label class="switch"><input type="checkbox" id="deepToggle" ${localStorage.getItem('deep') !== 'off' ? 'checked' : ''}><span></span></label>
        </div>
      </div>
      <div class="panel glass">
        <h3>Mode développeur</h3>
        <div class="dev-row">
          <p class="muted" style="margin:0;font-size:14px">Survole n'importe quel élément pour voir son nom et l'utiliser dans tes demandes. <b>Alt + clic</b> copie le nom. Raccourci : <b>Ctrl + Maj + D</b>.</p>
          <label class="switch"><input type="checkbox" id="devToggle" ${devMode.on() ? 'checked' : ''}><span></span></label>
        </div>
      </div>
    </div>
    <div class="panel glass" style="align-self:start">
      <h3>Comment obtenir ta clé Steam</h3>
      <ol class="steps">
        <li>Va sur <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noopener">steamcommunity.com/dev/apikey</a> et connecte-toi.</li>
        <li>Dans « Nom de domaine », mets <b>localhost</b>, accepte les conditions et valide.</li>
        <li>Copie la clé et colle-la à gauche avec l'URL de ton profil.</li>
        <li>Dans Steam : <b>Profil › Modifier le profil › Confidentialité</b>, mets « Détails des jeux » sur <b>Public</b>, sinon Steam ne renvoie ni tes succès ni tes heures.</li>
        <li>Pour voir les amis, leur profil doit aussi être public.</li>
      </ol>
    </div>`;
  $('#hexToggle').addEventListener('change', e => { applyHex(e.target.checked); e.target.checked ? sfx.toggleOn() : sfx.toggleOff(); });
  $('#deepToggle').addEventListener('change', e => { applyDeep(e.target.checked); e.target.checked ? sfx.toggleOn() : sfx.toggleOff(); });
  $('#devToggle').addEventListener('change', e => { devMode.set(e.target.checked); e.target.checked ? sfx.toggleOn() : sfx.toggleOff(); });
  $$('.icon-style').forEach(el => el.addEventListener('click', async () => {
    await api('/config', { method: 'POST', body: { iconStyle: el.dataset.style } });
    state.config.iconStyle = el.dataset.style;
    sfx.pop(); renderSettings();
  }));
  $('#raSave').addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Connexion…';
    try {
      const body = { raUser: $('#raUser').value.trim() };
      const k = $('#raKey').value.trim(); if (k) body.raKey = k;
      await api('/config', { method: 'POST', body });
      state.config = await api('/config'); state.library.ra = null;
      await loadGames({ celebrate: false });
      toast('RetroAchievements connecté ! Ajoute tes jeux rétro.', 'ok');
      state.librarySource = 'ra'; setView('library'); setActive($('#librarySource'), $('#librarySource [data-src="ra"]'));
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; btn.textContent = 'Connecter RetroAchievements'; }
  });
  $('#sSave').addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Connexion…';
    try {
      const body = { profile: $('#sProfile').value.trim(), steamPath: $('#sPath').value.trim() };
      const key = $('#sKey').value.trim(); if (key) body.apiKey = key;
      const sg = $('#sSgdb').value.trim(); if (sg) body.sgdbKey = sg;
      if (!body.profile && !key && !sg) throw new Error('Remplis au moins ta clé Steam et ton profil.');
      await api('/config', { method: 'POST', body });
      state.config = await api('/config'); state.library = {};
      await loadGames({ celebrate: false }); renderProfile();
      if (!body.profile) { toast('Clé SteamGridDB enregistrée, illustrations mises à jour', 'ok'); setView('gallery'); return; }
      toast('Steam connecté ! Ajoute maintenant tes jeux.', 'ok');
      setView('library');
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; btn.textContent = 'Enregistrer'; }
  });
  $('#sDemo')?.addEventListener('click', async () => {
    await api('/config', { method: 'POST', body: { demo: true } });
    location.reload();
  });
}

// ---------- rechargement automatique quand l'outil est mis à jour ----------
function liveReload() {
  if (window.CLOUD_API) return;
  try {
    const es = new EventSource('/api/live');
    es.onmessage = e => { if (e.data === 'reload') location.reload(); };
  } catch { /* navigateur sans EventSource */ }
}

// ---------- musique d'ambiance : lofi lent, accords rêveurs, petite mélodie 8-bit, craquements de vinyle ----------
// Tout est synthétisé en direct (aucun fichier). Elle ne démarre qu'après un premier toucher (règle des navigateurs).
const music = (() => {
  let ctx = null, master = null, echo = null, timer = null, nextT = 0, step = 0, playing = false;
  const want = () => localStorage.getItem('music') !== 'off';
  const BPM = 70, S16 = 60 / BPM / 4;
  const N = n => 440 * Math.pow(2, (n - 69) / 12);
  // Fmaj7 – Em7 – Dm9 – Cmaj7 (doux et lumineux)
  const CHORDS = [[53, 57, 60, 64, 69], [52, 55, 59, 62, 67], [50, 57, 60, 64, 65], [48, 55, 59, 62, 64]];
  const BASS = [41, 40, 38, 36];
  const PENTA = [72, 74, 76, 79, 81, 84];
  let noiseBuf = null;
  function setup() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = .3;
    master.connect(lp); lp.connect(ctx.destination);
    echo = ctx.createDelay(1); echo.delayTime.value = S16 * 3;
    const fb = ctx.createGain(); fb.gain.value = .32; const eg = ctx.createGain(); eg.gain.value = .5;
    echo.connect(fb); fb.connect(echo); echo.connect(eg); eg.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // craquements de vinyle
    const crackle = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), c = crackle.getChannelData(0);
    for (let i = 0; i < c.length; i++) c[i] = Math.random() < .0009 ? (Math.random() * 2 - 1) * .8 : (Math.random() * 2 - 1) * .015;
    const cs = ctx.createBufferSource(); cs.buffer = crackle; cs.loop = true;
    const cg = ctx.createGain(); cg.gain.value = .09; const ch = ctx.createBiquadFilter(); ch.type = 'highpass'; ch.frequency.value = 1200;
    cs.connect(ch); ch.connect(cg); cg.connect(master); cs.start();
  }
  function keys(t, notes, dur, vel) {
    for (const n of notes) for (const [type, mul, g] of [['sine', 1, .05], ['triangle', 2, .012]]) {
      const o = ctx.createOscillator(), v = ctx.createGain();
      o.type = type; o.frequency.value = N(n) * mul; o.detune.value = (Math.random() - .5) * 10;
      v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g * vel, t + .03); v.gain.exponentialRampToValueAtTime(.0001, t + dur);
      o.connect(v); v.connect(master); o.start(t); o.stop(t + dur + .05);
    }
  }
  function bass(t, n, dur) {
    const o = ctx.createOscillator(), v = ctx.createGain(); o.type = 'sine'; o.frequency.value = N(n);
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.16, t + .02); v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(v); v.connect(master); o.start(t); o.stop(t + dur + .05);
  }
  function kick(t) {
    const o = ctx.createOscillator(), v = ctx.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + .18);
    v.gain.setValueAtTime(.32, t); v.gain.exponentialRampToValueAtTime(.0001, t + .32);
    o.connect(v); v.connect(master); o.start(t); o.stop(t + .35);
  }
  function hiss(t, dur, freq, gain, type = 'highpass') {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = type === 'bandpass' ? 1.2 : .5;
    v.gain.setValueAtTime(gain, t); v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f); f.connect(v); v.connect(master); s.start(t, Math.random()); s.stop(t + dur + .02);
  }
  function chip(t, n, dur) {
    const o = ctx.createOscillator(), v = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'square'; o.frequency.value = N(n); f.type = 'lowpass'; f.frequency.value = 1900;
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.022, t + .01); v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(f); f.connect(v); v.connect(master); v.connect(echo); o.start(t); o.stop(t + dur + .05);
  }
  function schedule() {
    while (nextT < ctx.currentTime + .4) {
      const bar = Math.floor(step / 16) % 4, s16 = step % 16, t = nextT + (s16 % 2 ? S16 * .16 : 0); // léger swing
      if (s16 === 0) { keys(t, CHORDS[bar], S16 * 14, 1); bass(t, BASS[bar], S16 * 6); }
      if (s16 === 10) keys(t, CHORDS[bar].slice(1, 4), S16 * 5, .55);
      if (s16 === 8) bass(t, BASS[bar] + (bar % 2 ? 7 : 12), S16 * 5);
      if (s16 === 0 || s16 === 7 || s16 === 10) kick(t);
      if (s16 === 4 || s16 === 12) hiss(t, .18, 1800, .05, 'bandpass');
      if (s16 % 2 === 0) hiss(t, .05, 7000, s16 % 4 ? .012 : .02);
      // petite mélodie 8-bit, une mesure sur deux
      if ((Math.floor(step / 16) % 8) >= 4 && [0, 3, 6, 8, 11, 14].includes(s16) && Math.random() < .8) chip(t, PENTA[(bar * 2 + s16) % PENTA.length], S16 * 2.5);
      nextT += S16; step++;
    }
  }
  function start() {
    if (playing) return;
    try { if (!ctx) setup(); } catch { return; }
    ctx.resume(); playing = true;
    nextT = ctx.currentTime + .1;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(.55, ctx.currentTime + 3);
    timer = setInterval(schedule, 120); schedule();
    $('#musicToggle')?.classList.toggle('off', false);
  }
  function stop() {
    if (!playing) return;
    playing = false; clearInterval(timer);
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + .8);
    setTimeout(() => { if (!playing) ctx.suspend(); }, 900);
    $('#musicToggle')?.classList.toggle('off', true);
  }
  $('#musicToggle')?.classList.toggle('off', !want());
  $('#musicToggle')?.addEventListener('click', e => {
    e.stopPropagation();
    if (playing) { localStorage.setItem('music', 'off'); stop(); toast('Musique coupée'); }
    else { localStorage.setItem('music', 'on'); start(); toast('Musique : lofi chill ♫'); }
  });
  // premier toucher n'importe où : la musique démarre si elle est activée
  const first = e => { if (e.target.closest && e.target.closest('#musicToggle')) return removeEventListener('pointerdown', first, true); if (want()) start(); removeEventListener('pointerdown', first, true); };
  addEventListener('pointerdown', first, true);
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (playing) ctx.resume(); });
  return { start, stop, playing: () => playing };
})();

// ---------- pas de zoom sur la page (Safari ignore parfois user-scalable=no) ----------
['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd < 300 && !e.target.closest('input, textarea, select')) e.preventDefault(); // double appui
  lastTouchEnd = now;
}, { passive: false });

// ---------- mobile : menu en barre d'onglets en bas de l'écran ----------
const mobileMQ = matchMedia('(max-width: 700px)');
function placeNav() {
  const nav = $('#nav'), top = $('.topbar');
  if (mobileMQ.matches && nav.parentElement !== document.body) document.body.append(nav);
  else if (!mobileMQ.matches && nav.parentElement === document.body) top.insertBefore(nav, $('.top-actions'));
  document.documentElement.classList.toggle('mobile', mobileMQ.matches);
  requestAnimationFrame(() => liquid(nav));
}
mobileMQ.addEventListener('change', placeNav);
placeNav();

// ---------- démarrage ----------
(async function init() {
  applyTheme(localStorage.getItem('theme') || 'light');
  $('#soundToggle').textContent = sfx.enabled() ? '🔊' : '🔇';
  liveReload();
  try {
    state.config = await api('/config');
    renderProfile();
    await loadGames({ celebrate: false });
    if (state.config.demo && !state.config.cloud && !state.games.some(g => !isRa(g)) && !localStorage.getItem('demoSeeded')) {
      localStorage.setItem('demoSeeded', '1');
      for (const id of [9000001, 9000002, 9000003, 9000004, 9000005]) await api('/games/' + id, { method: 'POST', body: {} });
    }
    // démo : quelques jeux 100 % en plus pour voir la vitrine défiler
    if (state.config.demo && !state.config.cloud && !localStorage.getItem('demoSeeded2')) {
      localStorage.setItem('demoSeeded2', '1');
      for (const id of [9000008, 9000009, 9000010, 9000011, 9000012]) if (!state.games.some(g => g.appid === id)) await api('/games/' + id, { method: 'POST', body: {} }).catch(() => {});
    }
    if (state.config.raDemo && !state.config.cloud && !state.games.some(isRa) && !localStorage.getItem('raSeeded')) {
      localStorage.setItem('raSeeded', '1');
      for (const id of [1000090001, 1000090002]) await api('/games/' + id, { method: 'POST', body: {} }).catch(() => {});
    }
    await loadGames({ celebrate: false });
    if (devMode.on() && !state.allGames.some(g => g.fake)) { await seedFakes(); await loadGames({ celebrate: false }); }
    liquid($('#nav'));
    setView('gallery');
    const stale = state.games.some(g => Date.now() - (g.syncedAt || 0) > 30 * 60e3);
    if ((!state.config.demo || !state.config.raDemo) && stale) {
      api('/sync-all', { method: 'POST' }).then(async () => { await loadGames(); if (state.view === 'gallery' && $('#modalRoot').classList.contains('hidden')) renderGallery(); }).catch(() => {});
    }
  } catch (e) {
    document.querySelector('main').innerHTML = `<div class="info-box warn">Le serveur ne répond pas : lance « start.bat » puis recharge la page.<br>${esc(e.message)}</div>`;
  }
})();
