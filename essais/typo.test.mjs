// Essais de la typographie (js/typo.js) : node --test essais/typo.test.mjs
//  - ce qui ne se coupe pas au bout d'une ligne : nombre et unité, « 3 / 17 », intérieur des guillemets, « R-55 », « PRO-OP-ITH-004 » ;
//  - tout le texte écrit en dur dans index.html, et toutes les phrases de js/equipements/ une fois passées par fr(), comme à l'écran.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fr, ordinaire } from '../js/typo.js';

const lit = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
// une espace ou un trait d'union ordinaires là où la ligne ne doit pas se couper (écrit à part de js/typo.js : il ne se corrige pas lui-même)
const COUPES = [/\d (?:kg|lb|bars?|psi|PSI|po|pi|mm|cm|km|m|m²|m³|V|A|kW|W|HP|Hz|°C|°F|%|Mo|Go|L|min|s|h|t\/min|tr\/min)(?![\p{L}\d])/u, /\d \/ \d/, /\d \d{3}(?!\d)/, /« | »/, / [:;!?]/, /R-55/, /PRO-|OP-ITH|ITH-\d/];
const coupes = textes => textes.filter(t => COUPES.some(r => r.test(t))).map(t => t.trim().slice(0, 160));
// chaînes d'un fichier de code, commentaires à part, gabarits compris (« ${…} » remplacé par un nombre)
const chaines = code => [...code.replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, '').matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)]
  .map(m => (m[1] ?? m[2]).replace(/\$\{[^{}]*\}/g, '7').replace(/\\u([\da-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1'));

test('nombre et unité, fraction, milliers, guillemets et numéros de procédure ne se coupent pas', () => {
  for (const [t, attendu] of [
    ['Pression : 100 psi', 'Pression\u00a0: 100\u00a0psi'], ['tige de 5 pi, 78 lb (35 kg)', 'tige de 5\u00a0pi, 78\u00a0lb (35\u00a0kg)'], ['3 / 17', '3\u00a0/\u00a017'], ['1 904 psi', '1\u00a0904\u00a0psi'],
    ['Touchez « Jouer » ; prêt ?', 'Touchez «\u00a0Jouer\u00a0»\u202f; prêt\u202f?'], ['le Compresseur R-55 (PRO-OP-ITH-004, point 15)', 'le Compresseur R\u201155 (PRO\u2011OP\u2011ITH\u2011004, point 15)'],
    // rien de changé : un nombre suivi d'un mot, un trait d'union ordinaire
    ['5 personnes, 2 mains, 3 points, 1 homme', '5 personnes, 2 mains, 3 points, 1 homme'], ['aide-foreur, demi-tour', 'aide-foreur, demi-tour'],
  ]) { assert.equal(fr(t), attendu); assert.equal(fr(fr(t)), attendu, 'le repasser ne change rien'); assert.equal(ordinaire(attendu), t); }
});

test('index.html : aucun texte fixe ne se coupe entre un nombre et son unité, ni dans un numéro ou des guillemets', () => {
  const html = lit('index.html'), corps = html.slice(html.indexOf('<body>')), signes = { nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"' };
  const texte = corps.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').split(/<[^>]+>/).map(t => t.replace(/&(?:#(\d+)|(\w+));/g, (e, n, m) => n ? String.fromCharCode(n) : signes[m] ?? e)).filter(t => /\S/.test(t));
  assert.ok(texte.length > 200, `${texte.length} textes`); assert.ok(texte.some(t => /\d\u00a0(?:psi|m|kg|Mo)/.test(t)), 'témoin'); assert.deepEqual(coupes(texte), []);
  // les messages des petits scripts de la page (chargement, échec), qui n'ont pas js/typo.js sous la main
  const dits = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].flatMap(m => chaines(m[1])).filter(t => /\p{L} \p{L}/u.test(t));
  assert.ok(dits.some(t => /^Premier chargement/.test(t)), 'témoin'); assert.deepEqual(coupes(dits), []);
});

test('js/equipements/ : aucune phrase ne se coupe une fois à l\'écran', () => {
  let n = 0;
  for (const f of readdirSync(new URL('../js/equipements/', import.meta.url))) { const phrases = chaines(lit('js/equipements/' + f)).filter(t => /\p{L}/u.test(t)); n += phrases.length; assert.deepEqual(coupes(phrases.map(fr)), [], f); }
  assert.ok(n > 200, `${n} phrases`);
});
