// Essais de « Repérer les erreurs » et « Ordonner les étapes » (js/jeu.js) : node --test essais/jeu.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';

register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { SCENARIOS } = await import('../js/dangers.js');
const lis = f => JSON.parse(fs.readFileSync(new URL('../donnees/' + f, import.meta.url)));
const dangers = lis('dangers_ith004.json'), etapes = lis('etapes_mise_en_place.json');

// ---------- page réduite : des éléments qui gardent leur texte, leurs classes et leurs enfants ----------
class El {
  constructor(tag = 'div') { this.tag = tag; this.style = {}; this.dataset = {}; this.children = []; this.hidden = true; this._h = ''; const C = new Set(); this.classList = { add: c => C.add(c), remove: (...L) => L.forEach(c => C.delete(c)), contains: c => C.has(c) }; }
  set innerHTML(h) { this._h = h; this.children = []; } get innerHTML() { return this._h; }
  set textContent(t) { this._h = String(t); this.children = []; } get textContent() { return this._h.replace(/<[^>]+>/g, '') + this.children.map(c => c.textContent).join(''); }
  append(...L) { for (const c of L) { this.children.push(c); c.parentElement = this; } } appendChild(c) { this.append(c); return c; }
  insertBefore(c, x) { this.children = this.children.filter(y => y !== c); const i = x ? this.children.indexOf(x) : -1; i < 0 ? this.children.push(c) : this.children.splice(i, 0, c); c.parentElement = this; }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(y => y !== this); }
  get previousElementSibling() { const L = this.parentElement.children; return L[L.indexOf(this) - 1] || null; } get nextElementSibling() { const L = this.parentElement.children; return L[L.indexOf(this) + 1] || null; }
  closest() { return this; } focus() { } scrollIntoView() { }
  querySelector(s) { this._q ||= {}; if (s === '.reperees' && !this.children.some(c => c.className === 'reperees')) return null; if (s === '.reperees') return this.children.find(c => c.className === 'reperees'); if (s === 'small' && !/<small>/.test(this._h)) return this._q[s] || null; return this._q[s] ||= Object.assign(new El(s), s === 'small' ? { remove: () => { this._h = this._h.replace(/<small>.*?<\/small>/s, ''); } } : {}); }
}
const E = {}, page = () => { for (const k of Object.keys(E)) delete E[k]; };
globalThis.document = { querySelector: s => { const e = E[s] ||= new El(); if (s === '#cartes' && !e.parentElement) new El().append(e); return e; }, querySelectorAll: () => [], createElement: t => new El(t), body: new El() };
const stock = new Map(); globalThis.localStorage = { getItem: k => stock.get(k) ?? null, setItem: (k, v) => stock.set(k, String(v)) };
const { Jeu, aDeplacer } = await import('../js/jeu.js');
for (const sc of Object.values(SCENARIOS)) sc.applique = () => { };   // la mise en scène demande tout le chantier (essais/dangers.test.mjs)

function chantier() {
  const acteurs = {}, ch = { acteurs, equipements: [], matDebout: () => true, restaure() { }, asseoirTravailleurs() { }, posture() { }, foreur: new THREE.Group(), aide: new THREE.Group() };
  for (const sc of Object.values(SCENARIOS)) for (const a of [...sc.modifie, ...sc.cibles]) acteurs[a] ||= { nom: a, objet: new THREE.Group() };
  // D01 n'est possible que si le ruban a de la place devant le R-55 (bords mesurés dans la scène, comme dans dangers.test.mjs)
  const piece = x => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1, 1)); m.position.x = x; return m; }, r55 = new THREE.Group(); r55.add(piece(21.48));
  ch.equipements.push({ id: 'r55', racine: r55 }); ch.barricade = acteurs.barricade.objet; ch.barricade.add(piece(24.67)); return ch;
}
const jeu = () => { page(); const j = new Jeu(chantier(), { place() { }, actif: true }, { dangers, etapes }); j.dits = []; j.toast = t => j.dits.push(t); return j; };
const juste = etapes.etapes.slice().sort((a, b) => a.ordre - b.ordre);
const deplace = (L, i, k) => { const M = L.slice(), [c] = M.splice(i, 1); M.splice(k, 0, c); return M; };
const suitIndice = (L, i, { haut, voisine }) => { const M = L.slice(), [c] = M.splice(i, 1); M.splice(M.indexOf(voisine) + (haut ? 0 : 1), 0, c); return M; };

test('ordonner : une seule carte déplacée, une seule signalée, et son indice la remet à sa place', () => {
  assert.equal(aDeplacer(juste).size, 0); assert.equal(aDeplacer(deplace(juste, 13, 14)).size, 0, 'E14 et E15 : même groupe permutable');
  for (let i = 0; i < 20; i++) for (let k = 0; k < 20; k++) {
    const L = deplace(juste, i, k), F = aDeplacer(L); if (i === k || F.size === 0) continue;
    assert.equal(F.size, 1, `${juste[i].id} en place ${k + 1}`);
    const [[p, f]] = F; assert.equal(aDeplacer(suitIndice(L, p, f)).size, 0, `${juste[i].id} en place ${k + 1} : l'indice suffit`);
  }
});

test('ordonner : tout mélangé, chaque indice suivi enlève une carte à déplacer', () => {
  for (let n = 0; n < 300; n++) {
    let L = juste.map(e => [Math.random(), e]).sort((a, b) => a[0] - b[0]).map(x => x[1]), F = aDeplacer(L), t = 0;
    while (F.size) { const k = F.size, [p, f] = [...F][0]; L = suitIndice(L, p, f); F = aDeplacer(L); assert.ok(F.size < k); assert.ok(++t < 20); }
  }
});

test('ordonner : le signe double la couleur, une carte déplacée est la seule à perdre le sien, et la solution vient après trois essais', () => {
  const j = jeu(); j.demarreOrdonner(); j.ordre = deplace(juste, 0, 19); j.verifieOrdre();
  const cartes = () => document.querySelector('#cartes').children, R = document.querySelector('#ord-resultat'), fausses = () => cartes().filter(c => c.classList.contains('faux'));
  assert.match(R.textContent, /^19\u00a0\/\u00a020 étapes dans le bon ordre\. Une seule carte à déplacer/); assert.equal(R.children.length, 0);
  assert.equal(fausses().length, 1); assert.equal(fausses()[0].dataset.id, 'E01');
  assert.match(fausses()[0].textContent, /✕ Plus haut\u00a0: avant «\u00a0Installer barricade.*\u00a0»\. Pourquoi\u00a0: PRO\u2011OP\u2011ITH\u2011004 point 1, avant le point 2\./);
  assert.match(cartes()[0].textContent, /✓ PRO\u2011OP\u2011ITH\u2011004 point 2/);
  // au clavier : la carte monte d'un rang, elle seule perd son signe
  const c = fausses()[0]; document.querySelector('#cartes').onkeydown({ key: 'ArrowUp', target: c, preventDefault() { } });
  assert.equal(j.ordre[18].id, 'E01'); assert.equal(cartes().filter(x => x.classList.contains('juste')).length, 19); assert.equal(fausses().length, 0); assert.doesNotMatch(c.textContent, /✕/);
  assert.match(R.textContent, /^Carte déplacée/);
  j.verifieOrdre(); assert.equal(R.children.length, 0); j.verifieOrdre(); assert.match(R.children[0].textContent, /Voir l'ordre de la procédure/);
  R.children[0].onclick(); assert.deepEqual(j.ordre.map(e => e.id), juste.map(e => e.id)); assert.equal(cartes().filter(x => x.classList.contains('juste')).length, 20);
  j.verifieOrdre(); assert.match(R.textContent, /^20\u00a0\/\u00a020 étapes dans le bon ordre\. Séquence conforme/);
});

test('repérer : les erreurs jamais trouvées, ou manquées, sortent en premier ; le menu compte celles qui sont trouvées', () => {
  const parties = [];
  for (let essai = 0; essai < 20; essai++) {
    stock.clear(); const j = jeu(); let n = 0; assert.equal(document.querySelector('#btn-reperer').children.length, 0, 'rien avant la première');
    while (j.trouveesEnTout() < 20 && n < 60) { n++; j.demarreReperer(); for (const e of j.partie.erreurs) { j.choix(e.cibles[0]); } assert.ok(j.partie.erreurs.every(e => e.trouvee)); j.bilan(); }
    parties.push(n);
  }
  parties.sort((a, b) => a - b); assert.ok(parties[10] <= 10, `parties pour voir les vingt : médiane ${parties[10]}, au plus ${parties[19]}`);
  stock.clear(); const j = jeu(); j.demarreReperer(); const [a, b] = j.partie.erreurs; j.choix(a.cibles[0]); j.bilan();
  assert.equal(document.querySelector('#btn-reperer').children[0].textContent, '1 / 20 trouvées');
  assert.match(document.querySelector('#bilan-contenu').textContent, /1 des 20 erreurs du jeu déjà trouvées/);
  // tout trouvé sauf b, manquée une fois : elle revient à la partie suivante, à tout coup
  stock.set('chantierCubex.reperer.v1', JSON.stringify({ trouvees: dangers.dangers.map(d => d.id), revoir: [b.d.id] }));
  for (let i = 0; i < 30; i++) assert.ok(j.tire(5).some(d => d.id === b.d.id));
  // stockage abîmé ou refusé : le jeu marche quand même
  stock.set('chantierCubex.reperer.v1', '{'); assert.equal(j.tire(5).length, 5); stock.set('chantierCubex.reperer.v1', '{"trouvees":3}'); assert.equal(j.trouveesEnTout(), 0);
});

test('repérer : toucher tout ce qui se touche ne donne plus la note parfaite', () => {
  stock.clear(); const j = jeu(); j.demarreReperer(['D01', 'D04', 'D07', 'D10', 'D16']); const tot = j.partie.erreurs.reduce((s, e) => s + e.d.gravite, 0);
  for (const id of Object.keys(j.ch.acteurs)) j.choix(id);
  const n = j.partie.rates; assert.ok(n > tot); j.bilan(); let t = document.querySelector('#bilan-contenu').textContent;
  assert.match(t, new RegExp(`5 / 5 erreurs trouvées0 / ${tot} points`)); assert.match(t, new RegExp(`${n} objets signalés sans raison : revoyez les fiches`)); assert.doesNotMatch(t, /Aucune/);
  // erreurs manquées : la procédure et le point à relire, une seule fois chacun (le nom seul renvoyait à tout le document)
  j.demarreReperer(['D02', 'D05', 'D13', 'D15', 'D18']); j.choix(j.partie.erreurs.find(e => e.d.id === 'D05').cibles[0]); j.bilan();
  assert.match(document.querySelector('#bilan-contenu').innerHTML, /<h3>Procédures à revoir<\/h3><ul><li>PRO-OP-ITH-004, points 6, 11 et 12<\/li><li>PRO-OP-ITH-016, Encadré avant le point 1<\/li><li>STANDARD D'INSTALLATION SITES DE FORAGE \(MRI\), schéma/);
  // sans rien signaler à tort : note parfaite
  j.demarreReperer(['D01', 'D04', 'D07', 'D10', 'D16']); for (const e of j.partie.erreurs) j.choix(e.cibles[0]); j.bilan(); t = document.querySelector('#bilan-contenu').textContent;
  assert.match(t, new RegExp(`${tot} / ${tot} points`)); assert.match(t, /rien signalé sans raison/); assert.match(t, /Aucune : toutes les erreurs ont été trouvées, sans rien signaler à tort/);
});

test('repérer : une personne laissée à moins de 1,5 m du mât, ou le ruban à moins de 3 m du R-55 : « bien vu », avec la règle, sans point en moins', () => {
  const j = jeu(), ch = j.ch, dit = id => { j.dits.length = 0; j.choix(id); return j.dits.join(' | '); }; ch.mat = new THREE.Vector3(6.25, 0, -0.38); ch.animCubex = { axe: () => new THREE.Vector3(6.85, 1.1, -0.4), termine() { } };
  ch.aide.position.set(12.15, 0, 0); ch.foreur.position.set(3.91, 0, 1.55); j.demarreReperer(['D05']);
  // chantier d'origine : rien à leur reprocher, un point en moins comme avant
  for (const id of ['aide_foreur', 'foreur', 'barricade']) assert.match(dit(id), /^Rien d'anormal ici/); assert.equal(j.partie.rates, 3);
  // laissés trop près dans « Aménager » : jamais « rien d'anormal »
  ch.aide.position.set(6.25, 0, 0.62); assert.match(dit('aide_foreur'), /^Bien vu : l'aide-foreur est à 1,0 m du mât, il faut 1,5 m quand une pièce bouge \(PRO-OP-ITH-004, point 15\)\. .*ni point en moins/);
  ch.foreur.position.set(6.25, 0, 1.1); assert.match(dit('foreur'), /^Bien vu : le foreur est à moins de 1,5 m du mât/, '1,48 m ne se lit pas « 1,5 m »');
  ch.barricade.position.x = -2.09; assert.match(dit('barricade'), /^Bien vu : la barricade est à 1,0 m du compresseur R-55, il faut 3 m \(PRO-OP-ITH-004, point 2\)/);
  ch.barricade.position.x = -5.5; assert.match(dit('barricade'), /est contre le compresseur R-55/);
  assert.equal(j.partie.rates, 3, 'aucun point en moins'); assert.ok(!j.partie.erreurs[0].trouvee, 'ce n\'est pas l\'erreur cachée');
  // à 1,5 m et à 3 m, ou sans foreuse : plus rien à redire
  ch.foreur.position.set(6.25, 0, 1.13); ch.barricade.position.x = -0.07; for (const id of ['foreur', 'barricade']) assert.match(dit(id), /^Rien d'anormal/);
  ch.equipements.push({ id: 'cubex', racine: Object.assign(new THREE.Group(), { visible: false }) }); assert.match(dit('aide_foreur'), /^Rien d'anormal/);
});

test('fiche : « point » seulement devant un numéro', () => {
  const j = jeu(), ref = id => { j.fiche(dangers.dangers.find(d => d.id === id), true); return /<p class="ref">(.*?)<\/p>/.exec(document.querySelector('#fiche-contenu').innerHTML)[1]; };
  assert.equal(ref('D09'), 'PRO-OP-ITH-004 · point 15'); assert.equal(ref('D11'), 'PRO-OP-ITH-001 · Encadré du début (règles générales)');
});

// JC-A20 : la règle ne vient pas d'une procédure de forage ITH : la personne doit le lire, sans que la note ni la réponse attendue changent
test('fiche de D18 et de D19 : une phrase dit d\'où vient la règle, dans la section de la règle ; les autres fiches n\'en ont pas besoin', () => {
  const j = jeu(), regle = d => { j.fiche(d, true); return /<h3>La règle<\/h3>([\s\S]*?)<\/section>/.exec(document.querySelector('#fiche-contenu').innerHTML)[1]; };
  const dit = Object.fromEntries(dangers.dangers.map(d => [d.id, /<p class="compl">(Cette règle vient [^<]*)<\/p>/.exec(regle(d))?.[1]]));
  assert.match(dit.D18, /standard écrit pour les sites de forage au diamant ; aucune procédure ITH fournie/); assert.match(dit.D19, /PRO-OP-ITH-005 et 008, écrites pour l(?:'|&#39;)alésage avec la V-30/);
  for (const d of dangers.dangers) { assert.equal(!!dit[d.id], !!d.note_source, d.id); assert.doesNotMatch(document.querySelector('#fiche-contenu').innerHTML, /À valider|François/); }
});

test('fiche : elle décrit l\'erreur jouée, et ne renvoie à rien que la personne ne voit pas', () => {
  const avant = SCENARIOS.D01.applique, desc = () => /<p class="desc">(.*?)<\/p>/.exec(document.querySelector('#fiche-contenu').innerHTML)[1], q = document.querySelectorAll, lien = { dataset: { id: 'D01' } };
  try {
    for (const [cibles, dit, tait] of [[undefined, /ruban DANGER.* à 1 m du compresseur R-55/, /bidon/], [['barricade', 'bidon_entree'], /^Un bidon d.*huile est déposé/, /ruban DANGER.* est posé/]]) {
      SCENARIOS.D01.applique = () => cibles; const j = jeu(); j.demarreReperer(['D01']);
      j.choix('barricade'); assert.match(desc(), dit); assert.doesNotMatch(desc(), tait);
      document.querySelectorAll = s => (s === '#bilan .lien' ? [lien] : []); j.bilan(); document.querySelector('#fiche-contenu').innerHTML = ''; lien.onclick();
      assert.match(desc(), dit, 'relue depuis le bilan'); assert.doesNotMatch(desc(), tait); document.querySelectorAll = q;
    }
  } finally { SCENARIOS.D01.applique = avant; document.querySelectorAll = q; }
  for (const d of dangers.dangers) assert.doesNotMatch([d.description, d.regle.texte, ...(d.regles_complementaires || []), d.question_causerie, d.reponse_attendue].join(' '), /Variante :|ci-dess(ous|us)|ci-contre/, d.id);
});
