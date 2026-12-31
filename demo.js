window.DEMO = (function () { const exports = {};
// Données de démonstration (jeux fictifs) pour tester l'outil sans clé Steam.
'use strict';

const DAY = 86400;
const NOW = Math.floor(Date.now() / 1000);

const GAMES = [
  {
    appid: 9000001, name: 'Lanterne Abyssale', playtime: 3120, colors: ['#0f2a4a', '#3fd0c9'], glyph: '◈', progress: 1,
    ach: [
      ['Première lueur', "Allume ta première lanterne."], ['Sous la surface', 'Atteins la zone des Récifs.'],
      ['Pêcheur de lumière', 'Récupère 50 éclats.'], ['Le Gardien des marées', 'Vaincs le Gardien des marées.'],
      ['Cartographe', 'Révèle toute la carte.'], ['Sans filet', 'Termine la Fosse sans jamais mourir.'],
      ['Collectionneur', 'Trouve les 12 coquillages chantants.'], ['Écho lointain', 'Écoute toutes les balises.'],
      ['Profondeurs', 'Atteins le fond de l\'Abysse.'], ['Lumière éternelle', 'Termine le jeu.'],
      ['Avant la marée', 'Sauve le pêcheur avant la fin du chapitre 2.'], ['Maître des abysses', 'Obtiens tous les succès.'],
    ],
  },
  {
    appid: 9000002, name: 'Forge des Rois', playtime: 5400, colors: ['#3a1208', '#f29e4c'], glyph: '⚒', progress: 0.62,
    ach: [
      ['Premier lingot', 'Forge ton premier lingot.'], ['Apprenti', 'Atteins le niveau 5 de forge.'],
      ['Compagnon', 'Atteins le niveau 15 de forge.'], ['Maître forgeron', 'Atteins le niveau 30 de forge.'],
      ['Lame royale', 'Forge l\'Épée du Roi.'], ['Marchand avisé', 'Vends pour 10 000 pièces d\'or.'],
      ['Toutes les fins', 'Débloque toutes les fins.'], ['Pacifiste', 'Termine l\'acte 1 sans tuer personne.'],
      ['Choix du peuple', 'Soutiens la révolte avant le couronnement.'], ['Couronné', 'Termine l\'histoire principale.'],
      ['Mode Cauchemar', 'Termine le jeu en difficulté Cauchemar.'], ['Encyclopédiste', 'Débloque toutes les recettes.'],
      ['Ami des nains', 'Termine toutes les quêtes naines.'], ['Le grand banquet', 'Organise un banquet de 20 invités.'],
      ['Feu sacré', 'Allume les 7 brasiers.'], ['Collection d\'armes', 'Possède 40 armes différentes.'],
    ],
  },
  {
    appid: 9000003, name: 'Néon Drift 2088', playtime: 960, colors: ['#1a0533', '#ff3ea5'], glyph: '◢', progress: 0.25,
    ach: [
      ['Contact', 'Termine ta première course.'], ['Podium', 'Finis dans le top 3.'], ['Champion de quartier', 'Gagne la coupe Downtown.'],
      ['Dérapage parfait', 'Fais un drift de 10 secondes.'], ['Garage plein', 'Possède 15 voitures.'],
      ['Sans une égratignure', 'Gagne une course sans aucune collision.'], ['Fantôme', 'Bats tous les temps des développeurs.'],
      ['Légende du néon', 'Gagne le championnat mondial.'], ['Nuit blanche', 'Joue 3 heures en une seule session.'],
      ['Tuning', 'Améliore une voiture au maximum.'], ['Chrono', 'Termine le circuit Orbital en moins de 1:30.'],
      ['Hors-la-loi', 'Échappe à la police 25 fois.'],
    ],
  },
  {
    appid: 9000004, name: 'Le Jardin Silencieux', playtime: 1800, colors: ['#14321f', '#b8e07a'], glyph: '❀', progress: 1,
    ach: [
      ['Graine', 'Plante ta première graine.'], ['Floraison', 'Fais pousser 10 fleurs.'], ['Herbier', 'Découvre toutes les espèces.'],
      ['Printemps', 'Termine la saison 1.'], ['Été', 'Termine la saison 2.'], ['Automne', 'Termine la saison 3.'],
      ['Hiver', 'Termine la saison 4.'], ['Le dernier pétale', 'Découvre le secret du jardin.'],
    ],
  },
  {
    appid: 9000005, name: 'Citadelle Zéro', playtime: 240, colors: ['#1d1f26', '#8aa0ff'], glyph: '⬢', progress: 0.08,
    ach: [
      ['Réveil', 'Sors de la capsule.'], ['Hacker', 'Pirate 20 terminaux.'], ['Infiltration', 'Termine une mission sans être repéré.'],
      ['Ghost', 'Termine le jeu sans jamais déclencher d\'alarme.'], ['Arsenal', 'Débloque toutes les armes.'],
      ['Zéro', 'Termine le jeu.'], ['Les archives', 'Lis tous les journaux audio.'], ['Survivant', 'Termine le jeu en difficulté maximale.'],
      ['Double agent', 'Trahis la Résistance avant le chapitre 5.'], ['Ingénieur', 'Améliore 10 implants.'],
      ['Assassin silencieux', 'Élimine 50 ennemis en furtivité.'], ['Explorateur', 'Visite tous les secteurs.'],
      ['Secret', 'Trouve la salle du développeur.'], ['Perfectionniste', 'Obtiens le rang S sur toutes les missions.'],
    ],
  },
  // jeux 100 % supplémentaires pour remplir la vitrine
  { appid: 9000008, name: 'Brume Polaire', playtime: 2280, colors: ['#0d1b2e', '#9fd8ff'], glyph: '❄', progress: 1,
    ach: [['Premier pas', 'Quitte le camp de base.'], ['Aurore', 'Observe une aurore boréale.'], ['Traîneau', 'Dresse 6 chiens.'], ['Igloo', 'Construis ton premier abri.'], ['Blizzard', 'Survis à une tempête.'], ['Sommet', 'Atteins le pic du Nord.'], ['Expédition', 'Termine le jeu.'], ['Explorateur polaire', 'Obtiens tous les succès.']] },
  { appid: 9000009, name: 'Rythme Cosmique', playtime: 1500, colors: ['#1b0b3a', '#ff9de6'], glyph: '♪', progress: 1,
    ach: [['Premier beat', 'Termine une chanson.'], ['Combo x50', 'Fais un combo de 50.'], ['Parfait', 'Termine une chanson sans faute.'], ['Galaxie', 'Débloque toutes les planètes.'], ['Virtuose', 'Termine une chanson en Expert.'], ['Étoile filante', 'Obtiens le rang S partout.']] },
  { appid: 9000010, name: 'Marée Rouge', playtime: 4200, colors: ['#2d0a0a', '#ff7b54'], glyph: '⚓', progress: 1,
    ach: [['Moussaillon', 'Monte à bord.'], ['Abordage', 'Gagne ton premier abordage.'], ['Trésor', 'Déterre un coffre.'], ['Kraken', 'Vaincs le Kraken.'], ['Capitaine', 'Commande ta propre flotte.'], ['Carte complète', 'Explore toutes les îles.'], ['Légende des mers', 'Termine le jeu.'], ['Pirate accompli', 'Obtiens tous les succès.'], ['Mutinerie', 'Évite la mutinerie du chapitre 3.'], ['Rhum', 'Trinque avec chaque équipage.']] },
  { appid: 9000011, name: 'Pixel Atelier', playtime: 900, colors: ['#10302c', '#ffe07a'], glyph: '✎', progress: 1,
    ach: [['Esquisse', 'Dessine ton premier tableau.'], ['Palette', 'Débloque 20 couleurs.'], ['Exposition', 'Expose 5 œuvres.'], ['Chef-d’œuvre', 'Vends un tableau à 1000 pièces.'], ['Maître', 'Termine le jeu.']] },
  { appid: 9000012, name: 'Échos du Temple', playtime: 2700, colors: ['#2a2410', '#d9b86c'], glyph: '✶', progress: 1,
    ach: [['Entrée', 'Franchis la porte du temple.'], ['Énigme', 'Résous ta première énigme.'], ['Gardien', 'Vaincs le gardien de pierre.'], ['Reliques', 'Trouve les 7 reliques.'], ['Sans indice', 'Termine le jeu sans aide.'], ['Écho final', 'Termine le jeu.'], ['Archéologue', 'Obtiens tous les succès.']] },
];
const LIB_ONLY = [
  { appid: 9000006, name: 'Ciel de Papier', playtime: 600, colors: ['#2b2140', '#ffd36e'], glyph: '✦' },
  { appid: 9000007, name: 'Tour des Mille Marches', playtime: 120, colors: ['#301414', '#ff6b5b'], glyph: '▲' },
];

function seeded(seed) {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function buildGame(def) {
  const rnd = seeded(def.appid);
  const n = def.ach.length;
  const doneCount = Math.round(n * (def.progress || 0));
  const doneSet = new Set();
  // on débloque surtout les premiers succès, comme dans une vraie partie
  const order = def.ach.map((_, i) => i).sort((a, b) => (a + rnd() * n * 0.6) - (b + rnd() * n * 0.6));
  order.slice(0, doneCount).forEach(i => doneSet.add(i));
  return {
    name: def.name,
    playtime: def.playtime,
    playtime2w: Math.round(def.playtime * 0.04),
    lastPlayed: NOW - Math.floor(rnd() * 20 * DAY),
    cover: { colors: def.colors, glyph: def.glyph },
    achievements: def.ach.map(([name, description], i) => {
      const achieved = doneSet.has(i);
      const hidden = i === n - 2 && !achieved;
      return {
        apiname: `ACH_${i + 1}`, order: i, name, description, hidden,
        icon: null, iconGray: null, achieved,
        unlocktime: achieved ? NOW - Math.floor(rnd() * 120 * DAY) : 0,
        globalPercent: Math.round((80 * Math.pow(1 - i / n, 1.6) + rnd() * 8 + 0.4) * 10) / 10,
      };
    }),
  };
}

exports.game = appid => {
  const def = GAMES.find(g => g.appid === appid) || LIB_ONLY.find(g => g.appid === appid);
  if (!def) return null;
  if (!def.ach) {
    def.progress = 0.3;
    def.ach = Array.from({ length: 10 }, (_, i) => [`Étape ${i + 1}`, `Atteins l'étape ${i + 1} de l'aventure.`]);
  }
  return buildGame(def);
};

exports.library = () => [...GAMES, ...LIB_ONLY].map(g => ({
  appid: g.appid, name: g.name, playtime_forever: g.playtime, has_community_visible_stats: true,
  cover: { colors: g.colors, glyph: g.glyph },
}));

const FRIENDS = [
  ['Mila', '#ff7aa8'], ['Kenzo', '#6ec1ff'], ['Lou', '#ffc861'], ['Sacha', '#9cf07a'], ['Inès', '#c49bff'],
];
exports.friends = g => {
  const rnd = seeded(g.appid * 7);
  const total = g.achievements.length;
  const friends = FRIENDS.filter(() => rnd() > 0.25).map(([name, color], i) => {
    const done = Math.min(total, Math.floor(rnd() * (total + 3)));
    return { steamid: `demo${i}`, name, color, done, total, percent: Math.floor((done / total) * 1000) / 10 };
  }).sort((a, b) => b.percent - a.percent);
  return { friends, checked: FRIENDS.length, demo: true };
};

// ---------- RetroAchievements (démo) ----------
const RA_BASE = 1000000000;
const RA_GAMES = [
  {
    id: 90001, name: 'Pixel Chevalier', console: 'Super Nintendo', colors: ['#1d1442', '#7b6cff'], glyph: '⚔', progress: 1,
    ach: [['Premier pas', 'Termine le niveau 1-1.', 'progression'], ['Épée de bois', 'Trouve l\'épée de bois.', null], ['Gardien du pont', 'Vaincs le gardien du pont.', 'progression'],
      ['Cent pièces', 'Ramasse 100 pièces dans un niveau.', null], ['Salle secrète', 'Trouve la salle secrète du monde 2 avant le boss.', 'missable'],
      ['Le Roi Pixel', 'Vaincs le Roi Pixel.', 'win_condition'], ['Sans dégâts', 'Vaincs le Roi Pixel sans être touché.', null]],
  },
  {
    id: 90002, name: 'Turbo Kart 64', console: 'Nintendo 64', colors: ['#3d0f12', '#ff5d5d'], glyph: '◉', progress: 0.45,
    ach: [['Coupe Champignon', 'Gagne la coupe Champignon en 50cc.', 'progression'], ['Coupe Fleur', 'Gagne la coupe Fleur en 50cc.', 'progression'],
      ['Raccourci', 'Prends le raccourci du canyon.', null], ['150cc', 'Gagne toutes les coupes en 150cc.', 'win_condition'],
      ['Contre la montre', 'Bats le fantôme du staff sur le circuit Plage.', null], ['Miroir', 'Débloque le mode miroir.', null],
      ['Sans objet', 'Gagne une course sans utiliser d\'objet.', null], ['Collection', 'Débloque tous les pilotes.', null], ['Drift parfait', 'Enchaîne 10 turbos.', null]],
  },
  {
    id: 90003, name: 'Légende des Abysses', console: 'PlayStation', colors: ['#0b2a33', '#2ec4b6'], glyph: '❖', progress: 0,
    ach: [['Éveil', 'Commence l\'aventure.', 'progression'], ['Premier donjon', 'Termine le premier donjon.', 'progression'], ['Pêcheur', 'Pêche 20 poissons.', null],
      ['Choix du roi', 'Accepte la quête du roi avant le chapitre 3.', 'missable'], ['Fin', 'Termine le jeu.', 'win_condition']],
  },
];
function raBuild(def) {
  const rnd = seeded(def.id);
  const n = def.ach.length, doneCount = Math.round(n * def.progress);
  return {
    name: def.name, console: def.console, platform: 'ra', cover: { colors: def.colors, glyph: def.glyph },
    achievements: def.ach.map(([name, description, type], i) => ({
      apiname: String(i + 1), order: i, name, description, hidden: false, icon: null, iconGray: null,
      achieved: i < doneCount, unlocktime: i < doneCount ? NOW - Math.floor(rnd() * 200 * DAY) : 0,
      points: [5, 10, 25, 50][Math.floor(rnd() * 4)], raType: type,
      globalPercent: Math.round((70 * Math.pow(1 - i / n, 1.4) + rnd() * 6 + 0.5) * 10) / 10,
    })),
  };
}
exports.raGame = appid => { const def = RA_GAMES.find(g => RA_BASE + g.id === Number(appid)); return def ? raBuild(def) : null; };
exports.raLibrary = () => RA_GAMES.map(g => ({
  appid: RA_BASE + g.id, name: g.name, console: g.console, platform: 'ra', hasStats: true,
  done: Math.round(g.ach.length * g.progress), total: g.ach.length, cover: { colors: g.colors, glyph: g.glyph },
}));
exports.RA_DEMO_IDS = RA_GAMES.slice(0, 2).map(g => RA_BASE + g.id);

// vrai si l'appid est un des jeux fictifs (Steam ou RetroAchievements)
exports.isFake = appid => {
  appid = Number(appid);
  return GAMES.some(g => g.appid === appid) || LIB_ONLY.some(g => g.appid === appid) || RA_GAMES.some(g => RA_BASE + g.id === appid);
};
exports.fakeIds = () => [...GAMES.map(g => g.appid), ...RA_GAMES.map(g => RA_BASE + g.id)];
; return exports; })();
