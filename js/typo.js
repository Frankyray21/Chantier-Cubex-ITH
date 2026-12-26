// typo.js : ce qui ne se coupe pas au bout d'une ligne, dans tout texte montré par le jeu. Espaces insécables avant « : » et
// dans les guillemets, fines avant ; ! ?, entre un nombre et son unité, dans « 3 / 17 » ; traits d'union insécables dans
// « R‑55 » et « PRO‑OP‑ITH‑004 ». Le repasser sur un texte déjà fait ne change rien.
// Pour l'affichage seulement : le code compare et range les textes d'origine (« R-55 » au clavier). Le texte fixe de index.html
// porte déjà ces signes ; essais/typo.test.mjs le vérifie, et essaie toutes les phrases de js/equipements/.
const UNITES = 'psi|PSI|bars?|lb|kg|po|pi|mm|cm|km|m²|m³|m|V|A|kW|W|HP|Hz|°C|°F|%|Mo|Go|L|min|s|h|(?:t|tr)/min';
const NOMBRE = new RegExp(`(\\d) (?=(?:${UNITES})(?![\\p{L}\\d]))`, 'gu');
export const fr = t => String(t)
  .replace(/ ([:»])/g, '\u00a0$1').replace(/ ([;!?])/g, '\u202f$1').replace(/« /g, '«\u00a0')
  .replace(NOMBRE, '$1\u00a0').replace(/(\d) (?=\d{3}(?!\d))/g, '$1\u00a0').replace(/(\d) \/ (?=\d)/g, '$1\u00a0/\u00a0')
  .replace(/\bR-(?:55|110)\b|\bPRO(?:-[A-Z0-9]+)+/g, s => s.replace(/-/g, '\u2011'));
/** Le même texte avec les signes ordinaires, comme on l'écrit au clavier : pour comparer un texte déjà affiché. */
export const ordinaire = t => String(t).replace(/[\u00a0\u202f]/g, ' ').replace(/\u2011/g, '-');
