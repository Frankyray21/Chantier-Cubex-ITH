// console-echelle.js (v71) : la console IP67 selon l'appareil (js/console.js) : sa taille à l'écran, et sa consigne sans
// rappels de clavier sur écran tactile. À part pour pouvoir l'essayer sans le reste du jeu (essais/interface.test.mjs).

// La console est dessinée pour 820 points de large ; sa boîte fait 392 points de haut. Au-dessus, à 4 points, la languette
// de repli : elle garde sa taille à l'écran quelle que soit l'échelle (28 points, 40 sur écran tactile).
export const LARGE = 820, HAUT_BOITE = 392, MARGE_LANGUETTE = 4, BANDE = 44;
export const hautLanguette = tactile => (tactile ? 40 : 28);
/** Hauteur à l'écran de la console ouverte, languette comprise (place du message bref au-dessus d'elle). */
export const hautConsole = (k, tactile) => (HAUT_BOITE + MARGE_LANGUETTE) * k + hautLanguette(tactile);
/**
 * Échelle de la console selon l'écran. l, h : largeur et hauteur de la fenêtre ; tactile : écran tactile ;
 * marges : { haut, bas, gauche, droite } prises par l'encoche et la barre de gestes. Renvoie { k, compacte }.
 *  - écran bas et large (téléphone à l'horizontale, 480 points de haut au plus) : disposition compacte. La consigne tient
 *    dans une bande de BANDE points en haut, la console prend toute la hauteur qui reste (elle n'en prenait que 72 %,
 *    languette comprise, et la consigne la recouvrait) ;
 *  - sinon, comme avant : au plus 48 % de la hauteur (ordinateur) ou 72 % (écran tactile, console repliable), languette
 *    comprise.
 * Jamais plus large que l'écran (plancher de 0,36 : téléphone de 320 points tenu à la verticale ; il était de 0,42 et la
 * console y dépassait de 12 points de chaque côté).
 */
export function echelleConsole({ l, h, tactile = false, marges = {} }) {
  const { haut = 0, bas = 0, gauche = 0, droite = 0 } = marges;
  const compacte = h <= 480 && l > h;
  const large = (l - 8 - gauche - droite) / LARGE;
  const k = compacte ? Math.min(1, large, (h - BANDE - 8 - haut - bas) / HAUT_BOITE)
    : Math.min(1, large, (h * (tactile ? 0.72 : 0.48) - hautLanguette(tactile)) / (HAUT_BOITE + MARGE_LANGUETTE));
  return { k: Math.max(0.36, k), compacte };
}

/**
 * Consigne sans ses rappels de clavier, pour un écran tactile (pas de clavier : « (touche 0) », « Maj+6 », « (W) »,
 * « ↓ » n'y disent rien et prennent la place de la consigne dans la bande d'une ligne du téléphone).
 */
export const sansClavier = t => String(t)
  .replace(/ \((?:ou )?(?:touches? [^)]+|Espace|Maj\+\d|[WS]|[↑↓])\)/g, '')
  .replace(/, (?:ou )?(?:touches? [^)]+|Maj\+\d|[↑↓])\)/g, ')');

/**
 * Commandes que la consigne « Que faire ? » demande de toucher, pour les cercler sur la console : elle les nomme par leur
 * place (« clavier 12, colonne 6 en haut »), qui n'est écrite nulle part. mode : celui de la clé MODE ; s'il n'est pas le
 * bon, c'est lui qu'il faut changer d'abord. Renvoie « 8:i:r », « 12:i:r » (colonne i, rangée r : 0 en haut, 1 en bas),
 * « mode:… », « joyG:1 », « joyG:-1 », « joyD:1 », « joyD:-1 » (vers le haut, vers le bas) ou « estop ».
 */
export function visees(t, mode) {
  if (/bouton rouge/.test(t)) return ['estop'];
  if (/bouton vert du clavier 8/.test(t)) return ['8:3:0'];
  if (/ou forez/.test(t)) return [];   // plusieurs suites possibles : rien n'est demandé en particulier
  const L = [...t.matchAll(/colonne (\d) en (haut|bas)/g)].map(m => `12:${m[1] - 1}:${m[2] === 'bas' ? 1 : 0}`);
  for (const m of t.matchAll(/joystick (gauche|droit) vers le (haut|bas)/g)) L.push(`joy${m[1] === 'gauche' ? 'G' : 'D'}:${m[2] === 'haut' ? 1 : -1}`);
  if (/Continuez la rotation avant/.test(t)) L.push('joyD:1');
  const voulu = /Mode SET-UP/.test(t) ? 'miseEnPlace' : 'forage';
  return !L.length ? [] : mode === voulu ? L : ['mode:' + voulu];
}
