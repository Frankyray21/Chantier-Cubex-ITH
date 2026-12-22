// Essais : ce qu'une partie ou une séance d'aménagement laisse derrière elle (js/dangers.js, js/amenagement.js).
//  1) la boîte invisible qui remplace un objet caché (whip check, cône, extincteur) rend sa géométrie et son matériau
//     à la carte graphique quand le chantier est remis en ordre ;
//  2) « Remettre le chantier d'origine » retire aussi l'emprise des machines ajoutées de la liste des obstacles ;
//  3) un équipement ajouté dont le modèle n'arrive pas une fois (réseau coupé) reste dans la place de travail gardée ;
//  4) un équipement qui finit de se charger pendant une partie attend le retour dans « Aménager » pour apparaître ;
//     jeu fermé avant ce retour : il attend toujours au démarrage suivant ;
//  5) « Remettre le chantier d'origine » demande un second toucher quand il y a quelque chose à perdre.
//   node --test essais/memoire.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { SCENARIOS } = await import('../js/dangers.js');
const { Amenagement } = await import('../js/amenagement.js');
const { creeConfirmation } = await import('../js/demarrage.js');
const { Solide } = await import('../js/solides.js');

const boite = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());

test('erreurs « objet manquant » : la boîte invisible est libérée à la remise en ordre', () => {
  const acteurs = {}, scene = new THREE.Scene(), ch = { scene, acteurs, pickables: [], nettoyages: [], extincteur: boite() };
  for (const a of ['whip_bp', 'whip_hp', 'cone']) { acteurs[a] = { objet: boite() }; scene.add(acteurs[a].objet); }
  acteurs.extincteur = { objet: ch.extincteur }; scene.add(ch.extincteur);
  for (const id of ['D04', 'D05', 'D16', 'D18']) {
    SCENARIOS[id].applique(ch);
    const m = ch.pickables[0]; let libere = 0;
    assert.ok(m, id + ' : la place vide se touche');
    m.geometry.addEventListener('dispose', () => libere++); m.material.addEventListener('dispose', () => libere++);
    for (const f of ch.nettoyages) f(); ch.nettoyages = [];
    assert.equal(libere, 2, id + ' : géométrie et matériau libérés');
    assert.equal(ch.pickables.length, 0); assert.ok(!scene.children.includes(m));
  }
});

test('chantier d\'origine : plus aucun obstacle des machines ajoutées, ceux d\'origine restent', () => {
  const scene = new THREE.Scene(), ajoute = (type, plus) => { const r = new THREE.Group(); r.add(boite()); r.position.y = 1; scene.add(r); r.updateMatrixWorld(true);
    const e = { id: type, type, racine: r, solide: new Solide().calcule(r), origine: { p: r.position.clone(), q: r.quaternion.clone() }, ...plus }; ch.solides.push(e.solide); ch.equipements.push(e); return e; };
  const ch = { scene, solides: [], equipements: [] }, liste = ch.solides;   // le boyau tient la même liste : elle ne doit pas être remplacée
  const r55 = ajoute('r55', { ajoute: false });
  const am = Object.assign(Object.create(Amenagement.prototype), { ch, choisit() { }, fin() { }, majCatalogue() { }, toast() { } });
  for (let tour = 0; tour < 3; tour++) { ajoute('r110', { ajoute: true }); ajoute('rodbot', { ajoute: true }); am.origine(); }
  assert.equal(ch.solides, liste); assert.deepEqual(ch.solides, [r55.solide]); assert.deepEqual(ch.equipements, [r55]);
});

test('« Remettre le chantier d\'origine » : une place aménagée demande un second toucher, une place d\'origine non', () => {
  const chantier = () => {
    const scene = new THREE.Scene(), ch = { scene, solides: [], equipements: [] }, dits = []; let t = 0;
    const met = (type, plus) => { const r = new THREE.Group(); scene.add(r); r.position.set(3, 0, 1); const e = { id: type, type, racine: r, ajoute: false, origine: { p: r.position.clone(), q: r.quaternion.clone() }, ...plus }; ch.equipements.push(e); return e; };
    const am = Object.assign(Object.create(Amenagement.prototype), { ch, choisit() { }, fin() { }, majCatalogue() { }, toast: x => dits.push(x), confirme: creeConfirmation({ horloge: () => t }) });
    return { am, ch, met, dits, r55: met('r55'), aide: met('aide', { travailleur: true }), avance: ms => { t += ms; } };
  };
  const change = {
    'équipement ajouté': C => { C.met('rodbot', { ajoute: true }); }, 'équipement déplacé': C => { C.r55.racine.position.x += 0.5; }, 'équipement tourné': C => { C.r55.racine.rotation.y = 0.3; },
    'équipement retiré': C => { C.r55.racine.visible = false; }, 'travailleur déplacé par le joueur': C => { C.aide.choisie = { p: new THREE.Vector3(5, 0, 1), q: new THREE.Quaternion() }; },
    'équipement pas encore arrivé': C => { C.am.attendus = [{ type: 'rodbot' }]; }, 'équipement à poser': C => { C.met('rodbot', { ajoute: true, aPoser: true }).racine.visible = false; },
  };
  for (const [quoi, f] of Object.entries(change)) {
    const C = chantier(); f(C); const avant = JSON.stringify(C.am.etat());
    C.am.demandeOrigine(); assert.match(C.dits.pop(), /sera oublié\. Touchez encore « Remettre le chantier d'origine »/, quoi);
    C.avance(300); C.am.demandeOrigine(); assert.equal(JSON.stringify(C.am.etat()), avant, quoi + ' : double toucher, rien n\'est perdu');
    C.avance(900); C.am.demandeOrigine(); assert.equal(C.dits.pop(), 'Chantier d\'origine remis.', quoi); assert.equal(C.ch.equipements.length, 2); assert.ok(C.r55.racine.visible); assert.equal(C.r55.racine.position.x, 3);
  }
  // rien à perdre : pas de question ; ce qu'une manœuvre a fait de l'aide, ou un équipement ajouté puis retiré, ne compte pas
  for (const f of [() => { }, C => { C.aide.racine.position.x += 4; }, C => { C.met('rodbot', { ajoute: true }).racine.visible = false; }, C => { C.r55.racine.position.y += 0.03; }]) {
    const C = chantier(); f(C); C.am.demandeOrigine(); assert.deepEqual(C.dits, ['Chantier d\'origine remis.']);
  }
});

// éditeur sans page : le modèle du RodBot arrive (ou non) quand l'essai le veut
const CLE = 'chantierCubex.amenagement.v1';
function editeur(charge, plus = {}) {
  const scene = new THREE.Scene(), dits = [], ch = { scene, solides: [], equipements: [], etatInitial: new Map(), charge };
  const cam = new THREE.PerspectiveCamera(); cam.position.set(10, 1.65, 0); cam.updateMatrixWorld(true);
  globalThis.document ??= {}; globalThis.document.body ??= { classList: { add() { }, remove() { } } };
  const am = Object.assign(Object.create(Amenagement.prototype), { ch, cam, modeles: new Map(), panneau: {}, flottant: {}, choisit() { }, majCatalogue() { }, majZones() { }, majOmbres() { }, distances() { }, toast: t => dits.push(t), ...plus });
  return { am, ch, dits };
}
const modele = () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(4, 1.5, 1.4), new THREE.MeshStandardMaterial({ name: 'm' }))); return { scene: g }; };

test('place de travail gardée : un modèle qui n\'arrive pas une fois ne fait pas oublier l\'équipement', async () => {
  const garde = new Map(); globalThis.localStorage = { getItem: k => garde.get(k) ?? null, setItem: (k, v) => garde.set(k, v) };
  const place = { type: 'rodbot', p: [20, 0, -1.5], q: [0, 0, 0, 1], v: true }; garde.set(CLE, JSON.stringify({ e: {}, a: [place] }));
  const erreur = console.error; console.error = () => { };
  try { const { am, ch } = editeur(async () => { throw new Error('réseau coupé'); }); await am.restaure(); assert.equal(ch.equipements.length, 0); } finally { console.error = erreur; }
  assert.deepEqual(JSON.parse(garde.get(CLE)).a, [place], 'toujours gardé après un démarrage sans réseau');
  // démarrage suivant, réseau revenu : à sa place, gardé une seule fois
  const { am, ch } = editeur(async () => modele()); await am.restaure();
  assert.equal(ch.equipements.length, 1); assert.deepEqual(ch.equipements[0].racine.position.toArray(), place.p);
  assert.equal(JSON.parse(garde.get(CLE)).a.length, 1);
  am.origine(); assert.equal(JSON.parse(garde.get(CLE)).a.length, 0, 'chantier d\'origine : plus rien d\'ajouté');
  delete globalThis.localStorage;
});

test('équipement chargé pendant une partie : il n\'apparaît qu\'au retour dans « Aménager »', async () => {
  for (const partie of [true, false]) {
    let arrive, enPartie = false; const { am, ch, dits } = editeur(() => new Promise(r => { arrive = r; }), { enPartie: () => enPartie });
    am.ouvre(); const fini = am.ajoute('rodbot'); am.ferme(); enPartie = partie; arrive(modele()); await fini;
    const e = ch.equipements[0], vus = () => am.presents('rodbot').length;
    assert.equal(vus(), partie ? 0 : 1); assert.equal(dits.some(t => /ajouté devant vous/.test(t)), !partie);
    assert.equal(e.solide.actif, !partie, 'pas d\'obstacle invisible pendant la partie');
    enPartie = false; am.ouvre(); assert.equal(vus(), 1); assert.ok(e.solide.actif); assert.ok(dits.some(t => /ajouté devant vous/.test(t)));
    assert.ok(Math.hypot(e.racine.position.x - 10, e.racine.position.z) > 0.5, 'posé devant le visiteur, pas sur lui');
  }
});

test('équipement arrivé en pleine partie, puis jeu fermé : il n\'est pas oublié, il attend toujours le prochain « Aménager »', async () => {
  const garde = new Map(); globalThis.localStorage = { getItem: k => garde.get(k) ?? null, setItem: (k, v) => garde.set(k, v) };
  let arrive; const { am } = editeur(() => new Promise(r => { arrive = r; }), { enPartie: () => true });
  am.ouvre(); const fini = am.ajoute('rodbot'); am.ferme(); arrive(modele()); await fini; assert.equal(am.presents('rodbot').length, 0);
  // jeu fermé puis rouvert, deux fois de suite sans passer par « Aménager » ; la deuxième, son modèle n'arrive pas (réseau coupé)
  for (const charge of [async () => modele(), async () => { throw new Error('réseau coupé'); }, async () => modele()]) {
    const erreur = console.error; console.error = () => { }; const { am, ch } = editeur(charge); await am.restaure(); console.error = erreur;
    assert.equal(am.presents('rodbot').length, 0, 'il n\'apparaît pas tout seul dans le chantier'); assert.ok(ch.equipements.every(e => !e.solide.actif), 'ni obstacle invisible');
    assert.equal(JSON.parse(garde.get(CLE)).a.length, 1, 'gardé une fois'); assert.equal(am.dOrigine(), false);
  }
  const { am: b, ch, dits } = editeur(async () => modele()); await b.restaure(); b.ouvre();
  assert.equal(b.presents('rodbot').length, 1); assert.ok(ch.equipements[0].solide.actif); assert.match(dits.at(-1), /ajouté devant vous/); assert.equal(JSON.parse(garde.get(CLE)).a[0].aPoser, undefined);
  // rouvert ensuite : à la place où il a été posé
  const { am: c, ch: d } = editeur(async () => modele()); await c.restaure(); assert.equal(c.presents('rodbot').length, 1);
  assert.ok(d.equipements[0].racine.position.distanceTo(ch.equipements[0].racine.position) < 0.001);
  // ajouté puis retiré par le joueur : il ne revient pas (rien à recharger)
  c.retire(d.equipements[0]); const { am: f } = editeur(async () => { throw new Error('demandé pour rien'); }); await f.restaure(); assert.equal(f.liste.length, 0);
  delete globalThis.localStorage;
});
