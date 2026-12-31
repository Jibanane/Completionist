'use strict';
/* Icônes de succès : trois styles au choix (Réglages > Style d'icônes).
   tier : 'locked' | 'bronze' | 'silver' | 'gold' | 'platinum'  (platinum = jeu terminé à 100 %) */
(function () {
  let uid = 0;
  const TIERS = {
    locked:   { a: '#c3ccd6', b: '#8e9aa8', c: '#6b7786', ink: '#ffffff' },
    bronze:   { a: '#f3c19a', b: '#c7814f', c: '#8a4f2a', ink: '#fff6ee' },
    silver:   { a: '#ffffff', b: '#c2ced9', c: '#7f8d9c', ink: '#ffffff' },
    gold:     { a: '#fff1b0', b: '#f2bd3a', c: '#b07a12', ink: '#fffbe8' },
    platinum: { a: '#f4fbff', b: '#86c4f2', c: '#2f6fb4', ink: '#ffffff' },
  };

  // Style « Steam » : badge carré arrondi, sobre, avec une coche ou un cadenas
  function steam(tier) {
    const t = TIERS[tier], id = 'st' + uid++;
    const glyph = tier === 'locked'
      ? `<rect x="38" y="50" width="24" height="18" rx="3" fill="${t.ink}" opacity=".9"/><path d="M42 50v-6a8 8 0 0 1 16 0v6" fill="none" stroke="${t.ink}" stroke-width="4" opacity=".9"/>`
      : tier === 'platinum'
        ? `<path d="M50 24l7.6 15.4 17 2.5-12.3 12 2.9 16.9L50 62.8l-15.2 8 2.9-16.9-12.3-12 17-2.5z" fill="${t.ink}"/>`
        : `<path d="M33 51l11 11 23-25" fill="none" stroke="${t.ink}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`;
    const bg = tier === 'locked' ? ['#5b6776', '#3d4754'] : tier === 'platinum' ? ['#6fc3ff', '#2a6fb3'] : ['#3d8fd1', '#1f4f86'];
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><defs>
      <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient>
      <linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.a}"/><stop offset=".5" stop-color="${t.b}"/><stop offset="1" stop-color="${t.c}"/></linearGradient></defs>
      <rect x="6" y="6" width="88" height="88" rx="18" fill="url(#${id}r)"/>
      <rect x="11" y="11" width="78" height="78" rx="14" fill="url(#${id})"/>
      <path d="M11 40 Q50 22 89 36 V25 a14 14 0 0 0 -14 -14 H25 a14 14 0 0 0 -14 14z" fill="#fff" opacity=".12"/>
      ${glyph}</svg>`;
  }

  // Style « PlayStation » : coupe de trophée, couleur selon la rareté
  function ps(tier) {
    const t = TIERS[tier], id = 'ps' + uid++;
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><defs>
      <linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.a}"/><stop offset=".45" stop-color="${t.b}"/><stop offset="1" stop-color="${t.c}"/></linearGradient>
      <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <path d="M30 16h40v6h13c0 16-7 26-18 28-3 7-8 11-12 12v10h10a4 4 0 0 1 4 4v8H33v-8a4 4 0 0 1 4-4h10V62c-4-1-9-5-12-12C24 48 17 38 17 22h13zm-6 12c1 8 4 13 8 15-1-4-2-9-2-15zm52 0h-6c0 6-1 11-2 15 4-2 7-7 8-15z" fill="url(#${id})" stroke="${t.c}" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M38 20c0 12 2 24 8 30" stroke="url(#${id}s)" stroke-width="4" fill="none" stroke-linecap="round" opacity="${tier === 'locked' ? .3 : .9}"/>
      ${tier === 'platinum' ? '<circle cx="50" cy="34" r="7" fill="#fff" opacity=".95"/><circle cx="50" cy="34" r="12" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>' : ''}
      </svg>`;
  }

  // Création : cristal hexagonal avec un trophée gravé au centre
  const CUP = 'M38 30h24v4h7c0 9-4 15-10 16-2 4-5 6-7 7v5h6a2 2 0 0 1 2 2v4H40v-4a2 2 0 0 1 2-2h6v-5c-2-1-5-3-7-7-6-1-10-7-10-16h7zm-3.5 8c.5 4 2 7 4.5 8.5-.6-2.4-1-5.2-1-8.5zm31 0H62c0 3.3-.4 6.1-1 8.5 2.5-1.5 4-4.5 4.5-8.5z';
  function crystal(tier) {
    const t = TIERS[tier], id = 'cr' + uid++;
    const glow = tier === 'platinum' || tier === 'gold';
    const locked = tier === 'locked';
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><defs>
      <linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.a}"/><stop offset=".5" stop-color="${t.b}"/><stop offset="1" stop-color="${t.c}"/></linearGradient>
      <radialGradient id="${id}g" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="${t.b}" stop-opacity=".6"/><stop offset="1" stop-color="${t.b}" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity=".82"/></linearGradient></defs>
      ${glow ? `<circle cx="50" cy="50" r="49" fill="url(#${id}g)"/>` : ''}
      <path d="M50 8l36 21v42L50 92 14 71V29z" fill="url(#${id})" stroke="#fff" stroke-opacity=".75" stroke-width="2"/>
      <path d="M50 8v84M14 29l72 42M86 29L14 71" stroke="#fff" stroke-opacity=".18" stroke-width="1.5"/>
      <path d="M50 20l25 14.5v29L50 78 25 63.5v-29z" fill="#000" fill-opacity="${locked ? .06 : .1}"/>
      <path d="M14 29L50 8l36 21-36 10z" fill="#fff" opacity=".38"/>
      <path d="${CUP}" fill="${locked ? 'none' : `url(#${id}c)`}" stroke="#fff" stroke-opacity="${locked ? .8 : .35}" stroke-width="${locked ? 2.5 : 1}" stroke-linejoin="round"/>
      ${tier === 'platinum' ? `<path d="M50 35.5l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7z" fill="#5aa0dc"/><g class="plat-shine" style="animation-delay:-${(Math.random() * 6).toFixed(2)}s"><clipPath id="${id}k"><path d="M50 8l36 21v42L50 92 14 71V29z"/></clipPath><g clip-path="url(#${id}k)"><rect class="shn" x="-40" y="-10" width="28" height="130" fill="#fff" opacity="0"/></g><path class="twk" d="M78 6l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff"/></g>` : ''}
      </svg>`;
  }

  const STYLES = { steam, ps, crystal };
  window.ICON_STYLES = [
    { id: 'crystal', label: 'Cristal trophée' },
    { id: 'ps', label: 'Trophées (style console)' },
    { id: 'steam', label: 'Badge (style Steam)' },
  ];
  window.achIcon = (style, tier) => (STYLES[style] || crystal)(tier);
  // tier d'un succès débloqué selon sa rareté mondiale
  window.rarityTier = p => p == null ? 'silver' : p < 10 ? 'gold' : p < 40 ? 'silver' : 'bronze';
})();
