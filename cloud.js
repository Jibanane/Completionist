'use strict';
/* Version « dans Claude » du tracker : la même interface, mais sans le serveur du PC.
   Toutes les routes /api/... sont rejouées ici, dans le navigateur, et les données sont
   gardées dans la base de l'artifact (elles restent d'une visite à l'autre et d'un appareil à l'autre).
   Ce qui demande le PC (Steam, RetroAchievements, images en ligne, captures) est désactivé proprement. */
(function () {
  const DEMO = window.DEMO, PRESETS = window.PRESETS || [];
  const RA_BASE = 1000000000, MANUAL_BASE = 2000000000;
  const isManual = id => Number(id) >= MANUAL_BASE;
  const isRa = id => Number(id) >= RA_BASE && !isManual(id);
  const isFake = id => DEMO.isFake(Number(id));

  let games = {}, posts = [], config = {}, store = null, saved = 'cloud';
  // version « compatible » (anciens iOS) : pas de base Claude, tout est gardé dans le téléphone
  const LS = 'completionist-data';
  const loadLocal = () => { try { const d = JSON.parse(localStorage.getItem(LS) || 'null'); if (d) { games = d.games || {}; posts = d.posts || []; config = d.config || {}; } return true; } catch { return false; } };
  let lsTimer = null;
  const saveLocal = () => { clearTimeout(lsTimer); lsTimer = setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify({ games, posts, config })); } catch (e) { window.toast?.("Pas pu enregistrer sur ce téléphone", 'err'); } }, 300); };
  // iPhone : on enregistre tout de suite quand l'app passe en arrière-plan ou se ferme
  const flushLocal = () => { if (saved !== 'local' || !lsTimer) return; clearTimeout(lsTimer); lsTimer = 0; try { localStorage.setItem(LS, JSON.stringify({ games, posts, config })); } catch {} };
  addEventListener('pagehide', flushLocal); document.addEventListener('visibilitychange', () => { if (document.hidden) flushLocal(); });
  window.CLOUD_EXPORT = () => JSON.stringify({ games: Object.fromEntries(Object.entries(games).filter(([id]) => !isFake(id))), posts, config });
  const clone = o => JSON.parse(JSON.stringify(o));

  // ---------- base de l'artifact ----------
  const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
  const ready = (async () => {
    try {
      store = window.CLOUD_LOCAL_ONLY ? null : await withTimeout(window.claude?.use?.('db') || Promise.resolve(null), 12000);
      if (!store) { saved = loadLocal() ? 'local' : false; return; }
      const [g, p, c] = await Promise.all([store.collection('games').get(), store.collection('posts').get(), store.doc('meta/config').get()]);
      for (const d of g.docs) { const x = clone(d.data()); games[x.appid] = x; }
      posts = p.docs.map(d => clone(d.data()));
      config = c.exists ? clone(c.data()) : {};
    } catch (e) { console.warn('db', e); store = null; saved = loadLocal() ? 'local' : false; }
  })();
  const queues = {};
  function put(path, data) {
    if (!store) { if (saved === 'local') saveLocal(); return; }
    const body = data ? clone(data) : null;
    queues[path] = (queues[path] || Promise.resolve())
      .then(() => body ? store.doc(path).set(body) : store.doc(path).delete())
      .catch(e => { console.warn('save', path, e); window.toast?.("Pas pu enregistrer : " + (e.message || e.code), 'err'); });
  }
  const saveGame = g => put('games/' + g.appid, g);
  const saveConfig = () => put('meta/config', config);

  // ---------- logique reprise du serveur ----------
  const MISSABLE_HINTS = [
    /sans (jamais|mourir|prendre|subir|être|utiliser|aucun)/i, /without (dying|taking|being|using|ever|getting)/i,
    /\bne (jamais|pas)\b/i, /\bnever\b/i, /ratable|missable/i, /point of no return|point de non-retour/i,
    /\bavant (de|d'|la|le)\b/i, /\bbefore\b/i, /en une (seule )?(partie|session|vie)/i, /in (a single|one) (run|playthrough|life|sitting)/i,
    /(difficulté|difficulty) (maximale|max|hard|difficile|cauchemar|nightmare|insane)/i,
    /\b(toutes?|tous|all) (les )?(fins|endings|choix|choices)\b/i, /speedrun|en moins de|in under|under \d+/i,
    /(chapitre|chapter|acte|act) \d+/i, /no damage|sans dégâts/i,
  ];
  const missableHint = a => a.raType === 'missable' || (!a.hidden && MISSABLE_HINTS.some(r => r.test(`${a.name} ${a.description}`)));
  function isMissable(g, a) {
    const flag = g.meta?.missable?.[a.apiname];
    if (flag === true || flag === false) return flag;
    if (isManual(g.appid)) return false;
    return missableHint(a);
  }
  const emptyMeta = () => ({ guide: '', notes: {}, missable: {}, review: null });
  function unlockWeeks(achievements) {
    const now = Date.now() / 1000, W = 7 * 86400, out = new Array(12).fill(0);
    for (const a of achievements) {
      if (!a.achieved || !a.unlocktime) continue;
      const ago = Math.floor((now - a.unlocktime) / W);
      if (ago >= 0 && ago < 12) out[11 - ago]++;
    }
    return out;
  }
  const itemProgress = a => a.target ? Math.min(1, (a.value || 0) / a.target) : (a.achieved ? 1 : 0);
  function gameSummary(g) {
    const ach = g.achievements || [];
    const total = ach.length, done = ach.filter(a => a.achieved).length, manual = isManual(g.appid);
    const pct = manual
      ? (total ? Math.floor(ach.reduce((t, a) => t + itemProgress(a), 0) / total * 1000) / 10 : 0)
      : (total ? Math.floor((done / total) * 1000) / 10 : 0);
    const now = Date.now() / 1000;
    return {
      status: manual ? (total && done === total ? '100' : g.status || 'playing') : undefined, artTall: false,
      appid: g.appid, name: g.name, total, done, fake: isFake(g.appid), percent: pct,
      playtime: g.playtime || 0, playtime2w: g.playtime2w || 0, lastPlayed: g.lastPlayed || 0, addedAt: g.addedAt, syncedAt: g.syncedAt,
      lastUnlock: Math.max(0, ...ach.map(a => a.unlocktime || 0)),
      cover: g.cover || null, art: null, heroArt: null,
      platform: g.platform || 'steam', console: g.console || null, points: ach.reduce((s, a) => s + (a.achieved ? a.points || 0 : 0), 0),
      rareCount: ach.filter(a => a.achieved && a.globalPercent != null && a.globalPercent < 10).length,
      recentUnlocks: ach.filter(a => a.achieved && a.unlocktime > now - 30 * 86400).length, review: g.meta?.review || null, privateProgress: !!g.privateProgress,
      missableLeft: ach.filter(a => !a.achieved && isMissable(g, a)).length,
      weeks: unlockWeeks(ach),
      recentTimes: ach.filter(a => a.achieved && a.unlocktime > now - 130 * 86400).map(a => a.unlocktime),
    };
  }
  function gameDetail(g) {
    return {
      ...gameSummary(g), meta: g.meta,
      achievements: g.achievements.map(a => ({
        ...a, icon: null, iconGray: null, // les images en ligne ne s'affichent pas ici : icônes dessinées à la place
        missable: isMissable(g, a),
        missableSource: g.meta?.missable?.[a.apiname] !== undefined ? 'manual' : a.raType === 'missable' ? 'official' : missableHint(a) ? 'auto' : null,
        note: g.meta?.notes?.[a.apiname] || '',
      })),
    };
  }
  function manualItems(list, prevItems = []) {
    const byName = new Map(prevItems.map(a => [a.name.toLowerCase(), a]));
    let n = Math.max(0, ...prevItems.map(a => Number(String(a.apiname).slice(1)) || 0));
    return (list || []).map(it => {
      const name = String(typeof it === 'string' ? it : it.name || '').trim().slice(0, 140);
      if (!name) return null;
      const target = typeof it === 'object' && Number(it.target) > 1 ? Math.min(100000, Math.round(Number(it.target))) : 0;
      const old = (it.apiname && prevItems.find(a => a.apiname === it.apiname)) || byName.get(name.toLowerCase());
      const value = target ? Math.min(target, old?.value ?? (old?.achieved ? target : 0)) : 0;
      const achieved = target ? value >= target : !!old?.achieved;
      return { apiname: old?.apiname || 'c' + (++n), name, description: target ? `Compteur : ${target}` : '', target, value,
        achieved, unlocktime: achieved ? (old?.unlocktime || Math.floor(Date.now() / 1000)) : 0, globalPercent: null };
    }).filter(Boolean);
  }
  const isDemoCfg = () => config.demo !== false;
  function syncGame(appid, extra = {}) {
    const prev = games[appid];
    if (isManual(appid)) { if (!prev) throw new Error('Jeu introuvable'); return prev; }
    let fresh = null;
    if (isFake(appid)) fresh = isRa(appid) ? DEMO.raGame(appid) : DEMO.game(appid);
    else if (prev) { prev.syncedAt = Date.now(); return prev; } // vrai jeu Steam : il se met à jour depuis le PC
    else throw new Error('Ajouter un jeu Steam se fait depuis le PC (Claude peut ensuite le recopier ici).');
    if (!fresh) throw new Error('Jeu introuvable');
    games[appid] = {
      appid, name: extra.name || prev?.name || fresh.name, playtime: fresh.playtime ?? 0, playtime2w: fresh.playtime2w ?? 0, lastPlayed: fresh.lastPlayed ?? 0,
      cover: fresh.cover || prev?.cover || null, platform: fresh.platform || 'steam', console: fresh.console || null,
      achievements: fresh.achievements, privateProgress: false, addedAt: prev?.addedAt || Date.now(), syncedAt: Date.now(), meta: prev?.meta || emptyMeta(),
    };
    saveGame(games[appid]);
    return games[appid];
  }
  const fail = (status, error) => { const e = new Error(error); e.status = status; throw e; };

  // ---------- routes ----------
  async function route(path, opts) {
    await ready;
    const url = new URL(path, 'https://x.local/');
    const parts = url.pathname.split('/').filter(Boolean), method = opts.method || 'GET', body = opts.body || {};
    const q = k => url.searchParams.get(k);

    if (parts[0] === 'config' && method === 'GET') return { demo: isDemoCfg(), hasKey: false, hasSgdbKey: false, raUser: '', hasRaKey: false, raDemo: true, steamId: null,
      profile: config.profile || null, steamPath: '', iconStyle: config.iconStyle || 'crystal', detectedSteamPaths: [], lan: [], cloud: true, saved };
    if (parts[0] === 'config' && method === 'POST') {
      if (body.iconStyle) { config.iconStyle = String(body.iconStyle); saveConfig(); return { ok: true }; }
      if (body.demo === true) { config.demo = true; saveConfig(); return { ok: true }; }
      fail(400, 'Les comptes Steam et RetroAchievements se branchent depuis le PC.');
    }
    if (parts[0] === 'games' && !parts[1] && method === 'GET') return Object.values(games).map(gameSummary);
    if (parts[0] === 'sync-all') return { ok: true, errors: [] };
    if (parts[0] === 'presets') return PRESETS;
    if (parts[0] === 'artsearch') return { art: null, heroArt: null, artTall: false };
    if (parts[0] === 'activity') {
      const scope = q('scope') || 'all', list = [];
      for (const g of Object.values(games)) {
        const fake = isFake(g.appid);
        if ((scope === 'fake' && !fake) || (scope === 'real' && fake)) continue;
        for (const a of g.achievements || []) if (a.achieved && a.unlocktime)
          list.push({ appid: g.appid, game: g.name, platform: g.platform || 'steam', apiname: a.apiname, name: a.name, description: a.description || '', icon: null, unlocktime: a.unlocktime, globalPercent: a.globalPercent ?? null, points: a.points || 0 });
      }
      return list.sort((x, y) => y.unlocktime - x.unlocktime).slice(0, 600);
    }
    if (parts[0] === 'library') {
      const dev = q('dev') === '1';
      if (q('source') === 'ra') {
        if (!dev && !isDemoCfg()) fail(400, 'La liste RetroAchievements se charge depuis le PC.');
        return DEMO.raLibrary().map(g => ({ ...g, tracked: !!games[g.appid] }));
      }
      if (!dev && !isDemoCfg()) fail(400, 'Ta bibliothèque Steam se charge depuis le PC. Ici, tu peux ajouter des jeux console (onglet Console).');
      return DEMO.library().map(g => ({ appid: g.appid, name: g.name, playtime: g.playtime_forever || 0, hasStats: true, tracked: !!games[g.appid], cover: g.cover || null }));
    }
    if (parts[0] === 'manual' && method === 'POST') {
      const name = String(body.name || '').trim().slice(0, 120);
      if (!name) fail(400, 'Donne un nom au jeu.');
      const items = manualItems(body.items);
      if (!items.length) fail(400, 'Ajoute au moins une condition de 100 %.');
      const appid = Math.max(MANUAL_BASE, ...Object.keys(games).map(Number).filter(isManual)) + 1;
      games[appid] = { appid, name, platform: 'manual', console: String(body.console || '').slice(0, 40) || 'Console', status: 'playing',
        playtime: 0, playtime2w: 0, lastPlayed: 0, cover: null, art: null, heroArt: null, artTall: false, achievements: items,
        addedAt: Date.now(), syncedAt: Date.now(), meta: emptyMeta() };
      saveGame(games[appid]);
      return gameSummary(games[appid]);
    }
    if (parts[0] === 'games' && parts[1]) {
      const appid = Number(parts[1]), g = games[appid];
      if (!parts[2] && method === 'POST') return gameSummary(syncGame(appid, body));
      if (!g) fail(404, 'Jeu non suivi');
      if (!parts[2] && method === 'GET') return gameDetail(g);
      if (!parts[2] && method === 'DELETE') { delete games[appid]; put('games/' + appid, null); return { ok: true }; }
      if (parts[2] === 'sync') return gameDetail(syncGame(appid));
      if (parts[2] === 'manual' && method === 'PATCH' && isManual(appid)) {
        const now = Math.floor(Date.now() / 1000);
        const find = api => g.achievements.find(a => a.apiname === api);
        const settle = a => { const was = a.achieved; a.achieved = a.target ? a.value >= a.target : a.achieved; if (a.achieved && !was) a.unlocktime = now; if (!a.achieved) a.unlocktime = 0; };
        if (body.check) { const a = find(body.check.apiname); if (a) { if (a.target) a.value = body.check.value ? a.target : 0; else a.achieved = !!body.check.value; settle(a); } }
        if (body.count) { const a = find(body.count.apiname); if (a?.target) { a.value = Math.max(0, Math.min(a.target, Math.round(Number(body.count.value) || 0))); settle(a); } }
        if (Array.isArray(body.items)) { const items = manualItems(body.items, g.achievements); if (items.length) g.achievements = items; }
        if (['todo', 'playing', 'done', 'dropped'].includes(body.status)) g.status = body.status;
        if (typeof body.name === 'string' && body.name.trim()) g.name = body.name.trim().slice(0, 120);
        if (typeof body.console === 'string') g.console = body.console.slice(0, 40);
        saveGame(g);
        return gameDetail(g);
      }
      if (parts[2] === 'meta' && method === 'PATCH') {
        g.meta ||= emptyMeta();
        if (typeof body.guide === 'string') g.meta.guide = body.guide;
        if (body.review !== undefined) g.meta.review = body.review ? { ...body.review, updatedAt: Date.now() } : null;
        if (body.note) g.meta.notes[body.note.apiname] = String(body.note.text || '');
        if (body.missable) { const { apiname, value } = body.missable; if (value === null) delete g.meta.missable[apiname]; else g.meta.missable[apiname] = !!value; }
        saveGame(g);
        return gameDetail(g);
      }
      if (parts[2] === 'friends') {
        if (isFake(appid) && !isRa(appid)) return DEMO.friends(g);
        return { friends: [], checked: 0, error: 'Les amis Steam se chargent depuis le PC.' };
      }
    }
    if (parts[0] === 'screenshots') return { dir: null, shots: [] };
    if (parts[0] === 'posts' && method === 'GET') {
      const id = q('appid');
      return posts.filter(p => !id || String(p.appid) === id).sort((a, b) => b.createdAt - a.createdAt);
    }
    if (parts[0] === 'posts' && method === 'POST') {
      if (!body.text) fail(400, 'Post vide');
      const g = games[body.appid];
      const post = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), appid: body.appid ? Number(body.appid) : null, gameName: g?.name || null,
        text: String(body.text || '').slice(0, 2000), screenshot: null, progress: g ? gameSummary(g).percent : null, author: config.profile?.name || 'Moi', avatar: null, createdAt: Date.now() };
      posts.push(post); put('posts/' + post.id, post);
      return post;
    }
    if (parts[0] === 'posts' && parts[1] && method === 'DELETE') { posts = posts.filter(p => p.id !== parts[1]); put('posts/' + parts[1], null); return { ok: true }; }
    fail(404, 'Pas disponible dans la version Claude');
  }
  window.CLOUD_API = (path, opts = {}) => route(path, opts);

  // ---------- conditions de 100 % cherchées sur internet par Claude ----------
  if (!window.CLOUD_LOCAL_ONLY) window.CLOUD_FIND_CONDITIONS = async name => {
    const sample = await withTimeout(window.claude?.use?.('sample') || Promise.resolve(null), 8000);
    if (!sample) throw new Error("La recherche par Claude n'est pas disponible ici.");
    const lim = await sample.limits().catch(() => ({}));
    const prompt = `Tu aides quelqu'un à suivre la complétion à 100 % d'un jeu vidéo qui n'a pas de succès officiels (jeu console).
Jeu : « ${String(name).slice(0, 120)} ».
Liste ce qu'il faut faire pour le terminer à 100 % : collectibles, quêtes, boss, objets, etc. Écris en français, avec les nombres exacts quand il y en a.
Réponds uniquement avec ce JSON : {"game":"nom officiel du jeu","items":[{"name":"Graines de Korogu","target":900},{"name":"Ganon vaincu"}],"sources":[{"title":"titre","url":"https://..."}]}
Mets "target" seulement pour un compteur (un nombre supérieur à 1). Entre 4 et 20 conditions, des noms courts. Si tu n'es pas sûr d'un nombre, mets la condition sans "target".`;
    const r = await sample.json(prompt, { webSearch: !!lim.webSearch, modelTier: 'default' });
    const items = (r?.items || []).map(it => ({ name: String(it.name || '').slice(0, 140), target: Number(it.target) > 1 ? Math.round(Number(it.target)) : 0 })).filter(it => it.name);
    const sources = (r?.sources || []).filter(s => /^https:\/\//.test(String(s.url || ''))).slice(0, 5).map(s => ({ title: String(s.title || s.url).slice(0, 120), url: String(s.url) }));
    return { game: String(r?.game || ''), items, sources, searched: !!lim.webSearch };
  };
})();
