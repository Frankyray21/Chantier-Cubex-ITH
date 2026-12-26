// pas-a-pas.test.mjs : « Changer le marteau », geste par geste. Les gestes suivent PRO-OP-ITH-016 (34 points, pages 2 à 7),
// PRO-OP-ITH-001 (points 6 à 11) et PRO-OP-ITH-014 (points 3 g à k) ; tout mauvais choix est refusé avec sa raison et sa
// source ; le bilan compte juste ; l'écran est joué du début à la fin, erreurs de débutant comprises.
// Lancer : node --test essais/pas-a-pas.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gestesDe, reference, cartes, attente, Partie, installePasAPas } from '../js/pas-a-pas.js';

const lis = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const D = JSON.parse(lis('donnees/gestes_pas_a_pas.json')), serie = id => D.series.find(s => s.id === id);
/** Hasard rejouable : le même tirage à chaque essai. */
const graine = n => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };

test('les 34 points de PRO-OP-ITH-016, une fois chacun : dépose 18 à 34, puis pose 1 à 17, pages 2 à 7', () => {
  const G = gestesDe(D, serie('complet')), suite = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  assert.deepEqual(G.map(g => g.point), [...suite(18, 34), ...suite(1, 17)]);
  const pages = { 2: [1, 5], 3: [6, 11], 4: [12, 17], 5: [18, 20], 6: [21, 29], 7: [30, 34] };
  for (const g of G) { const [a, b] = pages[g.page]; assert.ok(g.point >= a && g.point <= b, `point ${g.point}, page ${g.page}`); assert.equal(g.partie.procedure, 'PRO-OP-ITH-016'); }
  assert.deepEqual(gestesDe(D, serie('bit-main')).map(g => [g.point, g.page]), [[6, 3], [7, 3], [8, 3], [9, 4], [10, 4], [11, 4]]);
  assert.equal(gestesDe(D, serie('collet')).length, 5);
});

test('chaque geste dit pourquoi il attend, et ce qu\'il attend vient avant lui ; textes courts, sans tiret long', () => {
  for (const s of D.series) {
    const G = gestesDe(D, s);
    G.forEach((g, i) => {
      assert.ok(g.texte && g.raison, `${s.id} ${g.point}`); assert.ok(!/[—–]/.test(g.texte + g.raison + g.partie.rappel.texte + (g.partie.note || '')), `tiret long : ${g.texte}`);
      assert.ok(g.texte.split(' ').length <= 22 && g.raison.split(' ').length <= 24, `trop long : ${g.texte} / ${g.raison}`);
      if (i) { const j = G.findIndex(x => x.partie.procedure === g.partie.procedure && x.point === g.voir); assert.equal(j, i - 1, `${s.id} : le geste ${g.point} attend ${g.voir}`); }
    });
  }
});

test('aucune pression, aucun couple, aucun poids : la procédure n\'en donne pas pour ces gestes, le jeu n\'en invente pas', () => {
  for (const p of D.parties) for (const t of [p.rappel.texte, p.note || '', ...p.etapes.flatMap(e => [e.texte, e.raison])])
    assert.ok(!/\b(psi|kpa|bar|kg|lb|livres?|n·?m|pi-lb)\b/i.test(t), t);
  // les seuls nombres : tailles des marteaux et des bits (po), « 2 tours » (PRO-OP-ITH-001, point 11), renvois à un point ou à une page
  const nombres = D.parties.flatMap(p => [p.rappel.texte, p.note || '', ...p.etapes.flatMap(e => [e.texte, e.raison])]).flatMap(t => t.match(/(?:point |pages? )?\d+(?: (?:po|tours|et \d+ po|ou \d+ po|à \d+))?/g) || []);
  assert.deepEqual([...new Set(nombres)].sort(), ['2 tours', '3 et 4 po', '6', '6 po', '8 ou 10 po', 'page 2', 'pages 5 à 9', 'point 8']);
});

test('cartes : le bon geste y est toujours, trois ou quatre choix, jamais deux gestes pareils, jamais de doublon', () => {
  for (const s of D.series) for (let n = 1; n <= 40; n++) {
    const G = gestesDe(D, s), h = graine(n * 7919);
    for (let k = 0; k < G.length; k++) {
      const c = cartes(G, k, h), nom = `${s.id}, geste ${k + 1}, tirage ${n}`;
      assert.ok(c.includes(k), nom); assert.ok(c.length >= 3 && c.length <= 4, `${nom} : ${c.length} cartes`); assert.equal(new Set(c).size, c.length, nom);
      assert.equal(new Set(c.map(i => G[i].texte)).size, c.length, `${nom} : deux textes identiques`);
      assert.ok(c.every(i => i <= k + 2 || G[i].partie === G[k].partie), `${nom} : un geste d'une autre partie vient trop tôt`);
      const p = c.map(i => G[i].pareil).filter(Boolean); assert.equal(new Set(p).size, p.length, `${nom} : deux gestes pareils (${p})`);
    }
  }
});

test('tout mauvais choix est refusé, avec une raison et un point qui vient avant ce geste, et la page', () => {
  for (const s of D.series) for (let n = 1; n <= 12; n++) {
    const p = new Partie(D, s, graine(n * 104729));
    while (!p.finie) {
      const k = p.k, G = p.G;
      for (const i of p.offre.filter(i => i !== k)) {
        const r = p.choisit(i); assert.equal(r.juste, false); assert.equal(p.k, k, 'un refus ne fait pas avancer');
        assert.ok(r.texte.length > 9, r.texte); assert.equal(p.choisit(i), null, 'la même carte ne compte pas deux fois');
        if (i > k) { assert.match(r.texte, /^Pas encore\. /); assert.ok(r.texte.includes(G[i].raison)); } else assert.equal(r.texte, 'Déjà fait.');
        if (s.id === 'collet') assert.equal(r.ref, 'PRO-OP-ITH-014, points 3 g à k'); else {
          assert.match(r.ref, /^PRO-OP-ITH-0(16|01), point \d+, page \d$/);
          // le point cité est à faire ou déjà fait avant le geste refusé : jamais un point qui vient après
          const cite = G.findIndex(g => reference(g) === r.ref); assert.ok(cite >= 0 && (i > k ? cite < i : cite === i), `${r.ref} pour ${G[i].texte}`);
        }
      }
      assert.equal(p.choisit(k).juste, true); assert.equal(p.k, k + 1);
    }
    assert.equal(p.choisit(0), null);
  }
});

test('« fermer » l\'interrupteur ne se lit pas à l\'envers : la carte, la raison du geste suivant et la fiche D12 disent OFF ; le chariot approché trop tôt cite le point 34', () => {
  const [, , , ferme, nettoie] = gestesDe(D, serie('collet')); assert.match(ferme.texte, /^Fermer l'interrupteur de la foreuse \(le mettre à OFF\)$/); assert.match(nettoie.raison, /à OFF\.$/);
  const D12 = JSON.parse(lis('donnees/dangers_ith004.json')).dangers.find(d => d.id === 'D12'); assert.ok(D12.regles_complementaires.some(t => /« Fermer » l'interrupteur, .* veut dire le mettre à OFF\./.test(t)));
  const p = new Partie(D, serie('complet'), graine(7)), i = p.G.findIndex(g => g.partie.id === 'pose-marteau'); while (p.k < i - 1) p.choisit(p.k);
  assert.match(p.G[i].texte, /^Approcher le chariot/); assert.deepEqual(p.choisit(i), { juste: false, texte: 'Pas encore. L\'ancien marteau doit d\'abord être attaché et sorti avec le chariot.', ref: 'PRO-OP-ITH-016, point 34, page 7' });
});

test('bilan : sans faute, tout du premier coup ; en se trompant une fois par geste, zéro, avec raison et pages à relire', () => {
  const parfait = new Partie(D, serie('complet'), graine(3)); while (!parfait.finie) parfait.choisit(parfait.k);
  assert.deepEqual({ ...parfait.bilan() }, { sur: 34, bons: 34, revoir: [], pages: [], atteint: true });
  const debutant = new Partie(D, serie('complet'), graine(5)); while (!debutant.finie) { debutant.choisit(debutant.offre.find(i => i !== debutant.k)); debutant.choisit(debutant.k); }
  const b = debutant.bilan(); assert.equal(b.bons, 0); assert.equal(b.revoir.length, 34);
  assert.deepEqual(b.pages, ['PRO-OP-ITH-016, page 5', 'PRO-OP-ITH-016, page 6', 'PRO-OP-ITH-016, page 7', 'PRO-OP-ITH-016, page 2', 'PRO-OP-ITH-016, page 3', 'PRO-OP-ITH-016, page 4']);
  for (const r of b.revoir) assert.ok(r.pourquoi.length > 20 && /PRO-OP-ITH-016, point \d+, page \d/.test(r.ref));
  // une seule erreur : le visseur dévisse le marteau avant d'avoir glissé le chariot dessous
  const p = new Partie(D, serie('enleve-marteau'), graine(1)); p.choisit(0); p.choisit(1); assert.equal(p.G[p.k].texte, 'Ouvrir les jaws');
  const tot = p.offre.find(i => i > p.k); p.choisit(tot); while (!p.finie) p.choisit(p.k);
  assert.deepEqual([p.bilan().bons, p.bilan().sur, p.bilan().revoir.length, p.bilan().pages], [6, 7, 1, ['PRO-OP-ITH-016, page 7']]);
});

// ---------- l'écran, avec un DOM réduit ----------
class El {
  constructor(tag) { this.tag = tag; this.enfants = []; this.dataset = {}; this.style = {}; this.attributs = {}; this.hidden = false; this.className = ''; this._t = ''; this.scrollTop = 0; }
  set innerHTML(h) { this._t = h; this.enfants = h === '<i></i>' ? [new El('i')] : []; } get innerHTML() { return this._t; }
  set textContent(t) { this._t = t; } get textContent() { return (this._t.replace(/<[^>]+>/g, ' ') + this.enfants.map(e => e.textContent).join(' ')).replace(/&amp;/g, '&'); }
  get firstElementChild() { return this.enfants[0]; } get lastElementChild() { return this.enfants.at(-1); }
  append(...e) { this.enfants.push(...e); } replaceChildren(...e) { this.enfants = e; } setAttribute(n, v) { this.attributs[n] = v; } focus() { }
  contains(e) { return this.tous(x => x === e).length > 0; }
  tous(f) { return [...(f(this) ? [this] : []), ...this.enfants.flatMap(e => e.tous(f))]; }
}
function ecran(options = {}) {
  const touches = []; globalThis.document = { createElement: t => new El(t), querySelectorAll: () => options.dessus || [], head: new El('head'), body: new El('body') };
  globalThis.addEventListener = (n, f) => { if (n === 'keydown') touches.push(f); };
  let menus = 0; const m = installePasAPas({ onMenu: () => menus++, lis: async () => D, ...options });
  const texte = () => m.racine.textContent.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');
  const boutons = () => m.racine.tous(e => e.tag === 'button'), bouton = t => boutons().find(b => b.textContent.replace(/[\u00a0\u202f]/g, ' ').trim().startsWith(t));
  return { m, texte, boutons, bouton, touche: (code, e) => touches.forEach(f => f({ code, preventDefault() { }, ...e })), menus: () => menus };
}

test('écran : la liste des séries, la partie jouée avec une erreur par geste, le bilan, la suite et le menu', async () => {
  const e = ecran(); await e.m.ouvre();
  for (const s of D.series) assert.ok(e.bouton(s.titre), s.titre);
  e.bouton('Visser le marteau').onclick(); assert.match(e.texte(), /Geste 1 sur 10 · PRO-OP-ITH-016, points 1 à 10/); assert.match(e.texte(), /Marteaux de 3 et 4 po/);
  for (let k = 0; k < 10; k++) {
    const p = e.m.partie, faux = p.offre.find(i => i !== p.k); assert.equal(p.k, k);
    e.bouton(p.G[faux].texte).onclick(); assert.match(e.texte(), /✕ (Pas encore|Déjà fait)/); assert.equal(e.boutons().filter(b => b.className === 'faux').length, 1); assert.equal(p.k, k);
    e.bouton(p.G[faux].texte).onclick(); assert.equal(p.manques.get(k), 1, 'retoucher la carte refusée ne compte pas');
    e.touche(`Digit${p.offre.indexOf(k) + 1}`); assert.equal(p.k, k + 1);
  }
  assert.match(e.texte(), /Bilan 0 \/ 10 gestes trouvés du premier coup/); assert.match(e.texte(), /Pages à relire PRO-OP-ITH-016, page 2 ; PRO-OP-ITH-016, page 3/);
  e.bouton('Suite : mettre la bit').onclick(); assert.match(e.texte(), /Geste 1 sur 7/); assert.ok(e.m.partie.serie.id === 'pose-bit');
  e.bouton('Autre série').onclick(); assert.ok(e.bouton('Nettoyer le collet')); assert.equal(e.m.partie, null);
  e.bouton('Menu').onclick(); assert.equal(e.menus(), 1); assert.equal(e.m.racine.hidden, true);
  e.touche('Digit1');   // fenêtre fermée : les chiffres ne font rien
  await e.m.ouvre('pose-marteau'); assert.match(e.texte(), /Geste 1 sur 10/);
});

test('écran : une série sans faute dit « Réussi », et la dernière de la procédure ne propose pas de suite', async () => {
  const e = ecran(); await e.m.ouvre('pose-bit'); while (!e.m.partie.finie) e.bouton(e.m.partie.G[e.m.partie.k].texte).onclick();
  assert.match(e.texte(), /7 \/ 7/); assert.match(e.texte(), /Réussi/); assert.ok(!e.bouton('Suite')); assert.ok(e.bouton('Recommencer'));
  e.bouton('Recommencer').onclick(); assert.match(e.texte(), /Geste 1 sur 7/);
});

test('écran : données introuvables, un message clair et le menu ; refermé pendant le chargement, rien ne revient', async () => {
  const e = ecran({ lis: async () => { throw new Error('réseau'); } }); await e.m.ouvre(); assert.match(e.texte(), /ne se chargent pas/); assert.ok(e.bouton('Menu'));
  let donne; const f = ecran({ lis: () => new Promise(r => { donne = r; }) }), o = f.m.ouvre(); f.bouton('Menu').onclick(); donne(D); await o; assert.equal(f.m.racine.hidden, true); assert.equal(f.m.partie, null);
});

/** Stockage du navigateur, le temps d'un essai : le même pour deux chargements de la page. */
async function avecStockage(f, donnees = {}) {
  globalThis.localStorage = { getItem: c => donnees[c] ?? null, setItem: (c, v) => { donnees[c] = String(v); } };
  try { await f(donnees); } finally { delete globalThis.localStorage; }
}
const CLE = 'chantierCubex.marteau.v1';

test('« Menu » ou « Autre série » au milieu : la reprise est offerte au bon geste, avec les fautes déjà comptées', () => avecStockage(async garde => {
  const dits = [], e = ecran({ toast: t => dits.push(t) }); await e.m.ouvre(); e.bouton('Changer le marteau de 6 po').onclick();
  const faute = () => e.bouton(e.m.partie.G[e.m.partie.offre.find(i => i !== e.m.partie.k)].texte).onclick(), juste = () => e.bouton(e.m.partie.G[e.m.partie.k].texte).onclick();
  for (let k = 0; k < 20; k++) { if (k === 3 || k === 17) faute(); juste(); }
  assert.match(e.texte(), /Geste 21 sur 34/); e.bouton('Autre série').onclick();
  assert.match(e.texte(), /Changer le marteau de 6 po, au complet En cours : geste 21 sur 34 Enlever la bit 10 gestes · PRO-OP-ITH-016/);
  // « Autre série », puis la même : une question, jamais la partie de quelqu'un d'autre sans le dire
  e.bouton('Changer le marteau de 6 po').onclick(); assert.equal(e.m.partie, null);
  assert.match(e.texte(), /Série laissée au geste 21, le \d+ \S+ à \d+ h \d\d\. Ce n'est pas la vôtre \? Recommencez à neuf\./); assert.match(e.texte(), /20 gestes faits sur 34, 2 à revoir/);
  e.bouton('Reprendre au geste 21').onclick(); assert.match(e.texte(), /Geste 21 sur 34/); juste(); faute();
  e.bouton('Menu').onclick(); assert.equal(e.menus(), 1); assert.match(dits.join(), /Série gardée dans cet appareil : « Changer le marteau » la reprend au geste 22\./);
  // la page est rechargée ; la série se finit, et son bilan compte les trois fautes
  const f = ecran(); await f.m.ouvre(); f.bouton('Changer le marteau de 6 po').onclick(); f.bouton('Reprendre au geste 22').onclick();
  while (!f.m.partie.finie) f.bouton(f.m.partie.G[f.m.partie.k].texte).onclick();
  assert.match(f.texte(), /Bilan 31 \/ 34/); assert.equal(f.m.partie.bilan().revoir.length, 3); assert.deepEqual(JSON.parse(garde[CLE]), {});
  f.bouton('Autre série').onclick(); assert.ok(!/En cours/.test(f.texte()), 'une série finie ne se reprend plus');
}));

test('double toucher : le second ne répond jamais à la place de la personne, ni aux cartes, ni aux touches 1 à 4', async () => {
  const vrai = globalThis.Event; let T = 1e5; globalThis.Event = class { timeStamp = T; };   // l'horloge des touchers, arrêtée : T est l'heure du dernier dessin
  try {
    const e = ecran(), apres = ms => ({ timeStamp: T + ms }), touche = (b, ms) => { const t = apres(ms); T += Math.max(0, ms); b.onclick(t); }, place = i => e.boutons()[i];   // place : ce qui est sous le doigt
    await e.m.ouvre(); const b = e.bouton('Changer le marteau de 6 po');
    b.onclick(apres(100)); assert.equal(e.m.partie, null, 'ouverture par un double toucher au menu : aucune série ne part'); touche(b, 450);
    for (let k = 0; k < 10; k++) {
      const i = e.m.partie.offre.indexOf(k); touche(place(i), 450); assert.equal(e.m.partie.k, k + 1);
      for (const ms of [5, 180, 390]) place(i).onclick(apres(ms));       // second toucher
      place(i).onclick(apres(-300));                                     // page lente : touché avant que la carte soit dessinée
      for (const n of [1, 2, 3, 4]) e.touche(`Digit${n}`, apres(150));
      assert.deepEqual([e.m.partie.k, e.m.partie.manques.size], [k + 1, 0]);
    }
    e.touche(`Digit${e.m.partie.offre.indexOf(10) + 1}`, apres(450)); assert.equal(e.m.partie.k, 11, 'les touches répondent ensuite');
    // au bilan aussi : « Recommencer » ou « Suite » ne partent pas avec le dernier toucher
    while (e.m.partie.k < 34) touche(place(e.m.partie.offre.indexOf(e.m.partie.k)), 450);
    e.bouton('Recommencer').onclick(apres(200)); assert.match(e.texte(), /34 \/ 34/); touche(e.bouton('Recommencer'), 450); assert.match(e.texte(), /Geste 1 sur 34/);
    // une horloge des touchers décalée d'une heure ne bloque pas l'écran plus de 2 s
    const A = attente(), vieux = { timeStamp: T - 36e5 }; A.neuf(); T += 1900; assert.equal(A.tropTot(vieux), true); T += 200; assert.equal(A.tropTot(vieux), false);
  } finally { globalThis.Event = vrai; }
});

test('aide ouverte par-dessus (H) : les touches 1 à 4 ne comptent rien ; elle se ferme, elles répondent de nouveau', async () => {
  const aide = { ouverte: true, getClientRects() { return this.ouverte ? [1] : []; } }, e = ecran({ dessus: [aide] }); await e.m.ouvre('complet');
  for (const n of [1, 2, 3, 4]) { e.touche(`Digit${n}`); e.touche(`Numpad${n}`); } assert.deepEqual([e.m.partie.k, e.m.partie.manques.size], [0, 0]);
  aide.ouverte = false; e.touche(`Digit${e.m.partie.offre.indexOf(0) + 1}`); assert.equal(e.m.partie.k, 1);
  // la fenêtre du jeu elle-même porte aussi aria-modal : elle ne se bloque pas
  const f = ecran({ dessus: [] }); await f.m.ouvre('complet'); const moi = f.m.racine.enfants[0]; moi.getClientRects = () => [1]; globalThis.document.querySelectorAll = () => [moi];
  f.touche(`Digit${f.m.partie.offre.indexOf(0) + 1}`); assert.equal(f.m.partie.k, 1);
});

test('série en cours : « Recommencer à neuf » l\'efface, le bilan du mât la propose aussi, une garde abîmée est ignorée', () => avecStockage(async garde => {
  let e = ecran(); await e.m.ouvre('pose-marteau'); assert.match(e.texte(), /Geste 1 sur 10/); assert.equal(garde[CLE], undefined, 'rien n\'est fait : rien à garder');
  e.bouton('Menu').onclick(); await e.m.ouvre('pose-marteau'); assert.match(e.texte(), /Geste 1 sur 10/);
  e.bouton(e.m.partie.G[e.m.partie.offre.find(i => i !== 0)].texte).onclick(); e.bouton('Menu').onclick();   // une faute, aucun geste fait : elle compte encore
  await e.m.ouvre('pose-marteau'); assert.equal(e.m.partie, null); assert.match(e.texte(), /0 geste fait sur 10, 1 à revoir/);
  e.touche('Digit1'); assert.equal(e.m.partie, null, 'les touches 1 à 4 ne répondent pas à la question');
  e.bouton('Recommencer à neuf').onclick(); assert.match(e.texte(), /Geste 1 sur 10/); assert.equal(e.m.partie.manques.size, 0); assert.deepEqual(JSON.parse(garde[CLE]), {});
  // aucun nom n'est gardé : le geste, les fautes, l'heure
  e.bouton(e.m.partie.G[0].texte).onclick(); assert.deepEqual(Object.keys(JSON.parse(garde[CLE])['pose-marteau']).sort(), ['k', 'manques', 'quand', 'sur']);
  for (const abime of ['"x"', '[', 'null', '{"complet":3}', '{"complet":{"k":40,"sur":34,"manques":[]}}', '{"complet":{"k":5,"sur":33,"manques":[]}}', '{"complet":{"k":5,"sur":34,"manques":[[9,1]]}}', '{"complet":{"k":5,"sur":34,"manques":[null]}}']) {
    garde[CLE] = abime; e = ecran(); await e.m.ouvre('complet'); assert.match(e.texte(), /Geste 1 sur 34/, abime);
    e.bouton(e.m.partie.G[0].texte).onclick(); assert.equal(JSON.parse(garde[CLE]).complet.k, 1, abime);
  }
}));

test('le mode est au menu, sa fenêtre suit le clavier des autres, et ses fichiers sont prêts pour le hors ligne', () => {
  const page = lis('index.html'), main = lis('js/main.js'), ui = lis('js/interface.js'), liste = lis('hors-ligne.json');
  assert.match(page, /<button id="btn-marteau" class="sec">Changer le marteau/); assert.match(main, /\$\('#btn-marteau'\)\.onclick/);
  assert.ok(main.indexOf('installePasAPas({') < main.indexOf('installeInterface({'), 'la fenêtre existe avant que le clavier la cherche');
  assert.match(ui, /panneauOuvert = \(\) => \[[^\]]*'#pas-a-pas'/); assert.match(ui, /\['#pas-a-pas', null\]/);
  // mât levé : le bilan du pilotage mène au marteau, par une série qui existe
  assert.match(lis('js/piloter.js'), /btnMarteau\.onclick = \(\) => \{ fermeBilan\(\); onMarteau\(\); \}/); assert.ok(serie(/onMarteau: .*marteau\('([^']+)'\)/.exec(main)[1]));
  for (const f of ['js/pas-a-pas.js', 'donnees/gestes_pas_a_pas.json']) assert.ok(liste.includes(f), f);
});
