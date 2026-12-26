// Essais des rechargements demandés au menu : node --test essais/rechargement.test.mjs
// La page simulée ne garde que ce que le module touche : une liste, un bouton, des messages, une horloge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { creeConfirmation, installeQualite } from '../js/demarrage.js';

const NOMS = { auto: 'Auto (selon l\'appareil)', haute: 'Haute (ordinateur)', mobile: 'Tablette', legere: 'Économie (téléphone, batterie)' };
function menu({ depart = 'auto' } = {}) {
  const M = { partie: false, possible: true, attente: null, gardee: null, dits: [], recharges: 0 };
  let change; const sel = { value: depart, addEventListener: (t, f) => { assert.equal(t, 'change'); change = f; }, get selectedOptions() { return [{ textContent: NOMS[this.value] }]; } };
  const bouton = { textContent: 'Recharger maintenant', hidden: false };
  installeQualite({ sel, bouton, enCours: () => M.partie, rechargeable: async () => { await M.attente; if (M.possible instanceof Error) throw M.possible; return M.possible; },
    garde: v => { M.gardee = v; }, dit: t => M.dits.push(t), recharge: () => { M.recharges++; } });
  const calme = () => new Promise(r => setImmediate(r));
  return Object.assign(M, { bouton, choisit: async v => { sel.value = v; change(); await calme(); }, touche: async () => { assert.equal(bouton.hidden, false, 'le bouton est visible'); bouton.onclick(); await calme(); }, calme });
}

test('qualité, rien en cours et jeu rechargeable : la page se recharge tout de suite, sans question', async () => {
  const M = menu(); assert.equal(M.bouton.hidden, true, 'pas de bouton tant qu\'on n\'a rien choisi');
  await M.choisit('mobile'); assert.equal(M.recharges, 1); assert.equal(M.gardee, 'mobile'); assert.deepEqual(M.dits, []); assert.equal(M.bouton.hidden, true);
});

test('qualité, partie en cours : le choix est retenu, un message le dit, et rien n\'est perdu sans un second toucher', async () => {
  const M = menu(); M.partie = true;
  await M.choisit('haute'); assert.equal(M.recharges, 0); assert.equal(M.gardee, 'haute');
  assert.match(M.dits.pop(), /^Qualité « Haute » retenue pour la prochaine ouverture du jeu\. Votre partie continue\..*« Recharger maintenant » : le chantier repart à neuf\.$/);
  await M.touche(); assert.equal(M.recharges, 1);
  // revenu à la qualité en cours : plus rien à recharger, le bouton s'en va
  const N = menu(); N.partie = true; await N.choisit('haute'); await N.choisit('auto'); assert.equal(N.recharges, 0); assert.equal(N.gardee, 'auto'); assert.equal(N.bouton.hidden, true);
});

test('qualité, sans réseau et jeu incomplet : la page reste ouverte, avec ou sans partie, même après « Recharger maintenant »', async () => {
  for (const partie of [false, true]) for (const possible of [false, new Error('stockage refusé')]) {
    const M = menu(); M.partie = partie; M.possible = possible;
    await M.choisit('mobile'); if (partie) { assert.match(M.dits.pop(), /Votre partie continue/); await M.touche(); }
    assert.equal(M.recharges, 0); assert.equal(M.gardee, 'mobile'); const d = M.dits.pop();
    assert.match(d, /^Pas de réseau, et le jeu n'est pas au complet dans cet appareil : il ne rouvrirait pas\./); assert.match(d, /Qualité « Tablette » retenue pour la prochaine ouverture : reconnectez-vous, puis touchez « Recharger maintenant »/);
    assert.equal(/Votre partie est gardée/.test(d), partie);
    M.possible = true; await M.touche(); assert.equal(M.recharges, 1, 'réseau revenu : le même bouton recharge');
  }
});

test('qualité, pendant qu\'on cherche le réseau : une activité commencée ou un autre choix n\'est pas emporté par le rechargement', async () => {
  const M = menu(); let ouvre; M.attente = new Promise(r => { ouvre = r; });
  await M.choisit('mobile'); assert.equal(M.recharges, 0); M.partie = true; ouvre(); await M.calme();
  assert.equal(M.recharges, 0); assert.match(M.dits.pop(), /Votre partie continue/); assert.equal(M.bouton.hidden, false);
  const N = menu(); N.attente = new Promise(r => { ouvre = r; });
  await N.choisit('mobile'); await N.choisit('haute'); await N.choisit('auto'); ouvre(); await N.calme(); assert.equal(N.recharges, 0, 'revenu au départ'); assert.equal(N.gardee, 'auto');
});

test('qualité dans la page : le menu suit cette règle, avec les mêmes moyens que « repartir d\'un chantier neuf »', async () => {
  const main = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /installeQualite\(\{ sel, bouton: oui, enCours: \(\) => partieEnCours\(\) \|\| \$\('#accueil'\)\.hidden, rechargeable: \(\) => horsLigne\.rechargeable\(\)/);
  assert.match(main, /partieEnCours = \(\) => !!\(ch\.pilote\?\.prend/);
  assert.equal(main.match(/location\.(replace|reload)\(/g).length, 4, 'perte de la carte graphique (2), qualité, chantier neuf : aucun autre rechargement');
});

test('second toucher de confirmation : refusé avant une seconde, bon ensuite pendant dix secondes, un bouton à la fois', () => {
  let t = 5000; const demande = creeConfirmation({ horloge: () => t });
  for (const d of [0, 80, 200, 400, 700]) { t += 20000; assert.equal(demande('a'), 'avertir'); t += d; assert.equal(demande('a'), 'attendre', `double toucher à ${d} ms`); t += 1000 - d; assert.equal(demande('a'), 'oui', 'une seconde après l\'avertissement'); }
  assert.equal(demande('a'), 'avertir', 'une confirmation ne sert qu\'une fois');
  t += 9900; assert.equal(demande('a'), 'oui'); demande('a'); t += 10001; assert.equal(demande('a'), 'avertir', 'trop tard : l\'avertissement revient');
  t += 20000; demande('a'); for (let i = 0; i < 200; i++) { t += 33; assert.equal(demande('a'), 'attendre', 'touche Entrée tenue : elle ne confirme pas'); } t += 1000; assert.equal(demande('a'), 'oui');
  t += 3000; assert.equal(demande('b'), 'avertir', 'un autre bouton a son propre avertissement'); t += 3000; assert.equal(demande('a'), 'avertir');
});

test('départs à neuf : tous passent par la même confirmation', async () => {
  const lis = f => readFile(new URL('../js/' + f, import.meta.url), 'utf8'), main = await lis('main.js');
  assert.match(main, /const confirme = creeConfirmation\(\);\s+\/\/ sans réseau/); assert.match(await lis('ajout-tige.js'), /const confirme = creeConfirmation\(\{ horloge \}\);/);
  assert.doesNotMatch(main + await lis('ajout-tige.js'), /neuf\.fin/);
});
