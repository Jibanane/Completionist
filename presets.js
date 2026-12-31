window.PRESETS = (function () { const module = { exports: [] };
'use strict';
/* Listes de conditions de 100 % prêtes à l'emploi pour des jeux console sans succès.
   Chaque condition est soit une case à cocher (texte), soit un compteur ({ name, target }).
   Les listes restent modifiables dans la fiche du jeu : ajoute, retire ou renomme ce que tu veux. */
module.exports = [
  {
    id: 'botw', name: 'The Legend of Zelda: Breath of the Wild', console: 'Nintendo Switch',
    aliases: ['breath of the wild', 'botw', 'zelda botw'],
    items: [
      { name: 'Sanctuaires terminés', target: 120 },
      { name: 'Graines de Korogu', target: 900 },
      { name: 'Créatures divines libérées', target: 4 },
      'Tous les lieux de la carte découverts',
      { name: 'Tours Sheikah activées', target: 15 },
      { name: 'Souvenirs retrouvés', target: 13 },
      { name: 'Quêtes annexes', target: 76 },
      { name: 'Quêtes de sanctuaire', target: 42 },
      "Épée de légende obtenue",
      'Ganon vaincu',
    ],
  },
  {
    id: 'totk', name: 'The Legend of Zelda: Tears of the Kingdom', console: 'Nintendo Switch',
    aliases: ['tears of the kingdom', 'totk', 'zelda totk'],
    items: [
      { name: 'Sanctuaires terminés', target: 152 },
      { name: 'Racines de lumière activées', target: 120 },
      { name: 'Graines de Korogu', target: 1000 },
      { name: "Tours d'observation activées", target: 15 },
      { name: 'Grottes explorées', target: 147 },
      { name: 'Joyaux Bubbul', target: 147 },
      { name: 'Puits explorés', target: 58 },
      'Toutes les larmes du dragon (géoglyphes)',
      'Tous les temples régionaux terminés',
      'Toutes les quêtes annexes et aventures secondaires',
      'Tous les panneaux de Hudson',
      'Ganondorf vaincu',
    ],
  },
  {
    id: 'odyssey', name: 'Super Mario Odyssey', console: 'Nintendo Switch',
    aliases: ['mario odyssey', 'super mario odyssey'],
    items: [
      'Histoire terminée (Bowser vaincu)',
      { name: 'Lunes uniques', target: 880 },
      { name: 'Lunes au total (avec les achats)', target: 999 },
      'Toutes les pièces violettes de chaque royaume',
      'Toutes les captures',
      'Tous les costumes',
      'Tous les souvenirs et autocollants',
    ],
  },
  {
    id: 'wonder', name: 'Super Mario Bros. Wonder', console: 'Nintendo Switch',
    aliases: ['mario wonder', 'super mario bros wonder', 'mario bros wonder'],
    items: [
      'Boss final vaincu',
      'Tous les niveaux terminés',
      'Toutes les graines prodige',
      'Toutes les pièces fleur 10',
      'Tous les drapeaux touchés au sommet',
      { name: 'Badges', target: 24 },
      'Tous les standees',
      'Niveau secret final terminé',
    ],
  },
  {
    id: 'dread', name: 'Metroid Dread', console: 'Nintendo Switch',
    aliases: ['metroid dread'],
    items: [
      'Boss final vaincu',
      'Énergie au maximum (1299)',
      'Missiles au maximum (275)',
      'Bombes de puissance au maximum (15)',
      '100 % des objets',
      'Mode Difficile terminé',
      'Mode Redoutable terminé',
    ],
  },
];
; return module.exports; })();
