// console-echelle.js : la console IP67 selon l'appareil (js/console.js) : sa disposition et ses tailles à l'écran, ce qui est
// écrit sur ses touches, et la consigne « Que faire ? » qui nomme ces touches. À part pour pouvoir l'essayer sans le reste
// du jeu (essais/interface.test.mjs).

/** Plus petite cible d'un doigt, gant compris (points d'écran). */
export const CIBLE = 44;
const borne = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Disposition de la console. l, h : largeur et hauteur de la fenêtre ; tactile : écran tactile ; grand : réglage « Texte :
 * grand » ; marges : { haut, bas, gauche, droite } prises par l'encoche et la barre de gestes.
 * Jusqu'à la v79 la console était un dessin de 820 points réduit en bloc : 43 % sur un téléphone tenu droit, soit des
 * inscriptions de 4 points et des touches de 18 × 12. Elle garde maintenant ses tailles et change de disposition :
 *  - paysage (téléphone à l'horizontale, 480 points de haut au plus) : deux moitiés, une sous chaque pouce, et le clavier 12
 *    en bas ; le milieu reste libre pour la foreuse ;
 *  - portrait (téléphone tenu droit) : sélecteur, clavier 12, puis les joysticks ;
 *  - haute (tablette tenue droite) : écran, clavier 8 et clavier 12 l'un sous l'autre, comme sur la vraie console ;
 *  - large (tablette à l'horizontale, ordinateur) : écran et clavier 8 côte à côte au-dessus du clavier 12.
 * Renvoie { forme, texte, cote, joy, touche, dense } : taille du texte, largeur des colonnes de côté, diamètre des
 * joysticks, largeur d'une touche du clavier 12, « dense » (peu de hauteur : onglets de l'écran sur son côté) et « basse »
 * (fenêtre de moins de 700 points de haut : seule l'inscription du mode choisi reste au-dessus de chaque touche).
 */
export function formeConsole({ l, h, tactile = false, grand = false, marges = {} }) {
  const { haut = 0, bas = 0, gauche = 0, droite = 0 } = marges, L = l - gauche - droite, H = h - haut - bas;
  if (h <= 480 && l > h) {
    const cote = L < 640 ? 108 : 124, touche = (L - 8 - 2 * cote - 12 - 6 - 15) / 6;
    const texte = (touche >= 74 ? 13 : 12) + (grand ? 1.5 : 0);
    return { forme: 'paysage', texte, cote, touche, joy: borne(H - 8 - 144 - 2 * (12 * 1.15 + 7) - 6, 84, cote), dense: true };
  }
  if (L < 700) {
    const touche = (L - 8 - 10 - 15) / 6;
    return { forme: 'portrait', texte: (touche >= 66 ? 13 : 12) + (grand ? 1.5 : 0), cote: 116, touche, joy: 104, dense: false };
  }
  const forme = H > 1.15 * L ? 'haute' : 'large', dense = forme === 'large' && (tactile || H < 760), large = Math.min(L - 8, LARGE_MAX);
  const cote = forme === 'haute' ? 140 : large < 1000 ? 132 : 168;
  return { forme, texte: (tactile ? 14 : dense ? 12 : 13) + (grand ? 2 : 0), cote, touche: (large - 30 - 2 * cote - 16 - 52 - 10) / 6, joy: tactile || !dense ? 104 : 88, dense, basse: forme === 'large' && H < 700 };
}
/**
 * Visée de la caméra : { lacet, tangage } pour que « point » tombe à « part » de la hauteur de l'écran (0 : en haut), l'œil
 * tourné vers « vers ». Points { x, y, z } en mètres ; fov : angle de vue vertical, en degrés. Le point peut être de côté :
 * sa hauteur à l'écran ne dépend que de sa distance vers l'avant.
 */
export function visee(oeil, vers, point, part, fov) {
  const dx = vers.x - oeil.x, dz = vers.z - oeil.z, l = Math.hypot(dx, dz), avant = ((point.x - oeil.x) * dx + (point.z - oeil.z) * dz) / l;
  return { lacet: Math.atan2(-dx, -dz), tangage: Math.atan2(point.y - oeil.y, avant) - Math.atan((1 - 2 * part) * Math.tan(fov * Math.PI / 360)) };
}
/** Largeur de la console sur un grand écran : au-delà, la scène reste visible de chaque côté. */
export const LARGE_MAX = 1120;

/**
 * Clavier 12 (F22 ; fonctions : schéma F19), colonnes 1 à 6 : [fonction, touche du haut, touche du bas]. Bande rouge = SET-UP,
 * bande noire = Drilling.
 */
export const TOUCHES12 = {
  forage: [['Air', 'ON', 'OFF'], ['Eau', 'ON', 'OFF'], ['Pompe à eau', 'ON', 'OFF'], ['Avance rapide', '↓', '↑'], ['Centreur', 'fermer', 'ouvrir'], ['Slips', 'fermer', 'ouvrir']],
  miseEnPlace: [['Stinger haut', '↑ sortir', '↓ rentrer'], ['Stinger bas', '↑ rentrer', '↓ sortir'], ['Glissière', '←', '→'], ['Mât', 'relever', 'coucher'], ['Pivot', '⟲', '⟳'], ['Extension', '↑', '↓']],
};
/** Ce qui est écrit pour la touche (colonne i, rangée r : 0 en haut, 1 en bas) dans ce mode : « Slips fermer », « Extension ↓ ». */
export const inscription = (mode, i, r) => { const f = TOUCHES12[mode][i]; return `${f[0]} ${f[1 + r].split(' ')[0]}`; };

/**
 * Consigne sans ses rappels de clavier, pour un écran tactile (pas de clavier : « (touche 0) », « Maj+6 », « (W) »,
 * « ↓ » n'y disent rien et prennent la place de la consigne).
 */
export const sansClavier = t => String(t)
  .replace(/ \((?:ou )?(?:touches? [^)]+|Espace|Maj\+\d|[WS]|[↑↓])\)/g, '')
  .replace(/, (?:ou )?(?:touches? [^)]+|Maj\+\d|[WS]|[↑↓])\)/g, ')');

const voulu = t => (/Mode SET-UP/.test(t) ? 'miseEnPlace' : 'forage');
/**
 * La même consigne, avec les touches nommées par ce qui est écrit dessus. Les textes les repèrent par leur place
 * (« clavier 12, colonne 6 en haut »), que rien n'écrit sur la console : la personne lit « touche « Slips fermer » ».
 * Les places sans rangée (« (colonne 5) », « (clavier 12, colonne 1) ») suivent toujours le nom de la fonction, déjà écrit
 * sur la touche : elles sont retirées. de : la consigne que t précise ; c'est elle qui dit le mode (mât à moitié relevé, la
 * précision nommait « Avance rapide ↑ », du mode Drilling, pour la touche « Mât coucher »).
 */
export function nommeTouches(t, de = t) {
  const m = voulu(de);
  return String(t)
    .replace(/(?:clavier 12, )?colonne (\d) en (haut|bas)/g, (tout, c, r) => (TOUCHES12[m][c - 1] ? `touche « ${inscription(m, c - 1, r === 'bas' ? 1 : 0)} »` : tout))
    .replace(/ \((?:clavier 12, )?colonnes? \d(?: et \d)?\)/g, '')
    .replace(/bouton vert du clavier 8/g, 'touche verte « START »')
    .replace(/clavier 12, rangée du bas/g, 'touches « OFF »')   // air, eau, pompe à eau : les trois se ferment en bas
    // rappel de clavier après une touche nommée (ordinateur) : « touche « Slips fermer », ou 6 au clavier »
    .replace(/ », (?:touche )?((?:Maj\+)?\d)\)/g, ' », ou $1 au clavier)');
}

/**
 * Commandes que la consigne « Que faire ? » demande de toucher, pour les cercler sur la console. t : la consigne telle
 * qu'écrite (js/piloter.js), avant nommeTouches ; mode : celui de la clé MODE ; s'il n'est pas le bon, c'est lui qu'il faut
 * changer d'abord. Renvoie « 8:i:r », « 12:i:r » (colonne i, rangée r : 0 en haut, 1 en bas), « mode:… », « joyG:1 »,
 * « joyG:-1 », « joyD:1 », « joyD:-1 » (vers le haut, vers le bas) ou « estop ».
 */
export function visees(t, mode) {
  if (/bouton rouge/.test(t)) return ['estop'];
  if (/bouton vert du clavier 8/.test(t)) return ['8:3:0'];
  if (/ou forez/.test(t)) return [];   // plusieurs suites possibles : rien n'est demandé en particulier
  const L = [...t.matchAll(/colonne (\d) en (haut|bas)/g)].map(m => `12:${m[1] - 1}:${m[2] === 'bas' ? 1 : 0}`);
  for (const m of t.matchAll(/joystick (gauche|droit) vers le (haut|bas)/g)) L.push(`joy${m[1] === 'gauche' ? 'G' : 'D'}:${m[2] === 'haut' ? 1 : -1}`);
  if (/Continuez la rotation avant/.test(t)) L.push('joyD:1');
  if (!L.length && /coup bref de rotation inverse/.test(t)) L.push('joyD:-1');
  return !L.length ? [] : mode === voulu(t) ? L : ['mode:' + voulu(t)];
}

/** Mât, en mots de chantier (b : bascule en radians ; 0 : debout, un quart de tour : couché). L'écran disait « 0° couché » mât debout. */
export function inclinaison(b) { const d = Math.round(b * 180 / Math.PI); return d <= 0 ? 'debout' : d >= 90 ? 'couché' : `incliné de ${d}°`; }
