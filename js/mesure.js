// mesure.js : (v68) fluidité mesurée à l'écran, à la demande (accueil, réglages : « Images par seconde », ou ?mesure=1 dans l'adresse).
// Les essais du jeu se font sur une émulation, sans vraie carte graphique. Ces quatre lignes disent ce que donne le
// jeu sur l'appareil qu'on a en main : images par seconde (et la plus longue image de la dernière demi-seconde),
// netteté choisie par le régulateur (cadence.js) et celle de l'écran, qualité, appels de dessin et triangles par image
// (toutes les passes : ombres, scène, effets), taille de l'image et puce graphique. Rien n'est enregistré ni envoyé :
// c'est seulement affiché.

const NOMS = { max: 'maximale', haute: 'haute', mobile: 'tablette', legere: 'économie' };
const LARGEUR = 42;   // caractères par ligne : la mesure tient sur un téléphone de 320 px de large

// familles de puces graphiques : le nom utile est repris tel quel dans la chaîne du navigateur
const FAMILLES = [
  /Mali-[A-Z]?\d+\w*(?: M[PC]\d+)?/i, /Immortalis-G\d+\w*(?: MC\d+)?/i, /Adreno \(TM\) \d+\w*/i, /Adreno \d+\w*/i, /Xclipse \d+\w*/i,
  /PowerVR \w+ [\w-]+/i, /Apple M\d+[\w ]*|Apple A\d+[\w ]* GPU|Apple GPU/i, /(?:GeForce|Quadro|RTX A\d+)[A-Za-z0-9 ]*/i,
  /Radeon[A-Za-z0-9() ]*/i, /Intel\(R\) [A-Za-z0-9() ]*/i, /SwiftShader/i, /llvmpipe/i,
];

/** Nom court de la puce graphique (« Mali-G72 MP3 », « Adreno (TM) 650 »…), ou '' si le navigateur ne le dit pas. */
export function nomPuce(gl) {
  try {
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    return nomCourt(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch (_) { return ''; }
}

/**
 * « ANGLE (ARM, Mali-G72 MP3, OpenGL ES 3.2) » → « Mali-G72 MP3 ». Une famille connue est reprise telle quelle ; sinon
 * le milieu de la chaîne ANGLE (fabricant et pilote retirés), ou la chaîne entière, coupée à 40 caractères.
 */
export function nomCourt(nom) {
  let s = String(nom || '').replace(/\s+/g, ' ').trim();
  const sansId = t => t.replace(/ ?\(0x[0-9a-f]+\).*$/i, '').replace(/ Direct3D.*$/i, '').trim();
  for (const f of FAMILLES) { const m = f.exec(s); if (m) return sansId(m[0]).slice(0, 40); }
  const m = /^ANGLE \((.*)\)/.exec(s);
  if (m) { const p = m[1].split(', '); s = p.length >= 3 ? p.slice(1, -1).join(', ') : p[p.length - 1]; }
  return sansId(s).slice(0, 40);
}

/**
 * Les lignes affichées, de 42 caractères au plus.
 * e : { ips, pire, plafond, ratio, ecran, appels, triangles, qualite, effets, defaits, calculs, l, h, puce }.
 */
export function texteMesure(e) {
  const fr = (v, d = 0) => v.toFixed(d).replace('.', ',');
  const ips = Math.max(0.1, e.ips);
  const L = [
    `${fr(ips, ips < 9.95 ? 1 : 0)} images/s${e.plafond && ips > e.plafond - 2.5 ? ` (plafond ${e.plafond})` : ''} · pire ${fr(e.pire)} ms`,
    `netteté ${fr(e.ratio, 2)}×${e.ecran ? ` sur ${fr(e.ecran, 2)}×` : ''} · qualité ${NOMS[e.qualite] || e.qualite || '?'}`,
    `${fr(e.appels)} appels · ${fr(e.triangles / 1e6, 2)} M triangles${e.effets ? ' · effets' : ''}`,
  ];
  const taille = `${e.l} × ${e.h} px`;
  if (!e.puce) L.push(taille);
  else if (taille.length + 3 + e.puce.length <= LARGEUR) L.push(`${taille} · ${e.puce}`);
  else L.push(taille, e.puce);
  if (e.defaits) L.push(`regroupements défaits : ${e.defaits}`);
  if (e.calculs) L.push(String(e.calculs).slice(0, LARGEUR));   // (v77) calculs du lancement relus ou gardés (reserve-garde.js)
  return L.join('\n');
}

/**
 * Où poser la mesure : sous la barre du haut, et à côté (sinon en dessous) d'une consigne qui occupe déjà le coin.
 * barres, cartes : rectangles { left, top, right, bottom } des éléments visibles ; w, h : taille de la mesure ;
 * largeur : celle de l'écran. Renvoie { x, y } en pixels.
 */
export function placeMesure({ barres = [], cartes = [], w = 0, h = 0, largeur = 0 }) {
  let x = 10, y = 56;
  if (barres.length) y = Math.max(...barres.map(r => r.bottom)) + 6;
  for (const r of cartes) {
    if (r.bottom <= y || r.top >= y + h || r.left >= x + w || r.right <= x) continue;   // elle ne touche pas la mesure
    if (r.right + 8 + w <= largeur - 10) x = r.right + 8; else y = r.bottom + 6;
  }
  return { x, y };
}

/**
 * renderer : le WebGLRenderer ; etat() → { qualite, effets, defaits } ; plafond : images par seconde visées (30 sur
 * téléphone). Renvoie { actif, regle(oui), debut(), image(t) } : debut() avant le dessin de l'image, image(t) après,
 * t = l'heure du début de l'image en millisecondes.
 */
export function installeMesure({ renderer, etat, plafond }) {
  const el = document.querySelector('#mesure'), coche = document.querySelector('#chk-mesure');
  if (!el) return null;
  const info = renderer.info, puce = nomPuce(renderer.getContext());
  let actif = false, n = 0, t0 = -1, tPrec = -1, pire = 0, appels = 0, triangles = 0;   // t0 < 0 : pas de fenêtre ouverte
  const boite = s => {
    const e = document.querySelector(s);
    if (!e || e.hidden || !e.getBoundingClientRect) return null;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  };
  const pose = () => {
    if (!el.style || !el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    const { x, y } = placeMesure({ barres: ['#hud', '#hud-visite', '#pilote-hud'].map(boite).filter(Boolean),
      cartes: ['#pilote-conseil', '#info-chariot'].map(boite).filter(Boolean), w: r.width, h: r.height, largeur: document.documentElement.clientWidth });
    el.style.left = x > 10 ? x + 'px' : ''; el.style.top = y + 'px';
  };
  const regle = (oui, garde = true) => {
    actif = !!oui; el.hidden = !actif; t0 = -1; tPrec = -1;
    if (actif && !el.textContent) el.textContent = 'mesure…';
    // compteurs de three : remis à zéro par debut() à chaque image quand la mesure est affichée (toutes les passes
    // comptent alors, ombres comprises) ; par three, comme toujours, quand elle ne l'est pas
    info.autoReset = !actif;
    if (coche) coche.checked = actif;
    if (garde) { try { localStorage.setItem('cubex-mesure', actif ? 'oui' : 'non'); } catch (_) { } }
    if (actif) pose();
  };
  if (coche) coche.addEventListener('change', () => regle(coche.checked));
  let choix = null; try { choix = localStorage.getItem('cubex-mesure'); } catch (_) { }
  const p = new URLSearchParams(location.search).get('mesure');
  if (p !== null) regle(p !== '0', false); else if (choix === 'oui') regle(true, false);
  return {
    get actif() { return actif; },
    regle,
    debut() { if (actif) info.reset(); },
    image(t) {
      if (!actif) return;
      const d = tPrec < 0 ? 0 : t - tPrec;
      tPrec = t;
      // première image, ou retour après une pause de plus de 10 s (onglet caché, appli en arrière-plan) : la fenêtre
      // repart de zéro
      if (t0 < 0 || d > 10000) { t0 = t; n = 0; pire = 0; appels = 0; triangles = 0; return; }
      n++; pire = Math.max(pire, d); appels += info.render.calls; triangles += info.render.triangles;
      if (t - t0 < 500) return;
      const s = etat(), c = renderer.domElement;
      el.textContent = texteMesure({ ips: n * 1000 / (t - t0), pire, plafond: plafond < 60 ? plafond : 0,
        ratio: renderer.getPixelRatio(), ecran: window.devicePixelRatio || 0, appels: appels / n, triangles: triangles / n,
        qualite: s.qualite, effets: s.effets, defaits: s.defaits, calculs: s.calculs, l: c.width, h: c.height, puce });
      pose();
      t0 = t; n = 0; pire = 0; appels = 0; triangles = 0;
    },
  };
}
