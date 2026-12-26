// Essais du mode « Entretien mensuel » (js/entretien-logique.js, donnees/entretien_mensuel.json) :
// node --test essais/entretien.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import { tirePartie, aleatoire, enSpec, ecartSpec, specDe, lecture, repond, tourneVis, cadenasse, finitEssais, restantes, remet, enService, bonOrdre, finitInspection, bilan, constat, tachesDe, aGarder, reprend, vides } from '../js/entretien-logique.js';

const fiche = JSON.parse(fs.readFileSync(new URL('../donnees/entretien_mensuel.json', import.meta.url)));

test('fiche : chaque tâche a une zone, un point placé et ce que son type demande', () => {
  const zones = new Set(fiche.zones.map(z => z.id)), ids = new Set();
  assert.ok(fiche.taches.length >= 75, 'toutes les lignes de la fiche');
  for (const t of fiche.taches) {
    assert.ok(!ids.has(t.id), `${t.id} en double`); ids.add(t.id);
    assert.ok(zones.has(t.zone), `${t.id} : zone`);
    assert.ok(fiche.points[t.point]?.chemin?.length, `${t.id} : point ${t.point}`);
    for (const m of t.lexique || []) assert.ok(fiche.lexique[m], `${t.id} : mot ${m} absent du lexique`);
    if (t.type === 'inspecter') { assert.ok(t.normal && t.defauts?.length, `${t.id} : constats`); for (const d of t.defauts) assert.ok(d.constat && d.note); }
    else if (t.type === 'changer') { assert.equal(t.choix.length, 3); assert.equal(new Set(t.choix).size, 3); assert.ok(t.question); }
    else if (t.type === 'regler') {
      const r = t.reglage; assert.ok(r.unite && r.pas > 0 && r.echelle > 0 && r.defaut.length === 2, t.id);
      assert.ok(t.marche, `${t.id} : un réglage se fait foreuse en marche`);
      assert.ok(!enSpec(r, r.defaut[0]) || !enSpec(r, r.defaut[1]), `${t.id} : la plage de défaut sort de la spec`);
    } else assert.fail(`${t.id} : type ${t.type}`);
    if (t.essai) assert.ok(t.marche, `${t.id} : un essai se fait foreuse en marche`);
  }
  for (const z of zones) assert.ok(fiche.taches.some(t => t.zone === z));
  for (const e of fiche.energies) assert.ok(fiche.points[e.point], e.id);
  assert.equal(fiche.energies.at(-1).id, 'essai', 'essai de démarrage en dernier');
});

test('orthographe corrigée : plus aucune faute de la fiche d\'origine', () => {
  const texte = JSON.stringify(fiche);
  for (const f of ['HYDRAUULIQUE', 'pallettes', 'Pignion', 'bearind', 'Reserrer', 'cylindre de', 'menseuel']) assert.ok(!texte.includes(f), f);
});

test('constat normal : aucune mesure que la fiche ne donne pas', () => {
  for (const t of fiche.taches) if (t.normal && !t.spec) assert.doesNotMatch(t.normal, /\d\s*(PSI|bar|mm|cm|GPM|°|lb|N·m)|largeur d'un/i, t.id);
});

test('lectures : un défaut sort toujours de la spec, sinon la lecture y est, sur un cran de la vis', () => {
  const rnd = aleatoire(7);
  for (const t of fiche.taches.filter(t => t.type === 'regler')) for (let i = 0; i < 200; i++) {
    const d = lecture(t.reglage, true, rnd), n = lecture(t.reglage, false, rnd);
    assert.ok(!enSpec(t.reglage, d), `${t.id} défaut ${d}`); assert.ok(enSpec(t.reglage, n), `${t.id} normal ${n}`);
    for (const v of [d, n]) { assert.ok(Math.abs(v / t.reglage.pas - Math.round(v / t.reglage.pas)) < 1e-6, `${t.id} cran ${v}`); assert.ok(v >= 0 && v <= t.reglage.echelle); }
  }
});

test('tirage : environ un tiers de défauts, au moins 2, rejouable avec la même graine', () => {
  for (const z of [...fiche.zones.map(z => z.id), 'tout']) for (let g = 1; g < 60; g++) {
    const p = tirePartie(fiche, z, aleatoire(g)), possibles = p.taches.filter(t => t.type !== 'changer');
    const n = p.taches.filter(t => p.etats[t.id].defaut).length;
    assert.ok(n >= 2 && n <= Math.ceil(possibles.length * 0.34) + 1, `${z} : ${n} défauts sur ${possibles.length}`);
    assert.ok(p.taches.every(t => t.type !== 'changer' || !p.etats[t.id].defaut));
    assert.deepEqual(JSON.stringify(tirePartie(fiche, z, aleatoire(g)).etats), JSON.stringify(p.etats));
  }
});

test('inspecter : « À faire » est juste pour un défaut, « Vérifié » pour un constat normal', () => {
  const p = tirePartie(fiche, 'tram', aleatoire(3));
  for (const t of p.taches.filter(t => t.type === 'inspecter')) {
    const e = p.etats[t.id];
    assert.equal(constat(t, e), e.defaut ? t.defauts[e.variante].constat : t.normal);
    const v = repond(t, e, e.defaut ? 'afaire' : 'verifie'); assert.ok(v.juste);
    const faux = repond(t, { ...e }, e.defaut ? 'verifie' : 'afaire'); assert.ok(!faux.juste);
  }
});

test('régler : la vis ramène la lecture dans la spec ; valider hors spec est une faute', () => {
  for (let g = 1; g < 40; g++) {
    const p = tirePartie(fiche, 'hydraulique', aleatoire(g));
    for (const t of p.taches.filter(t => t.type === 'regler')) {
      const e = p.etats[t.id], r = t.reglage;
      if (!e.defaut) { assert.ok(repond(t, e, null).juste); continue; }
      assert.ok(!repond(t, { ...e }, null).juste, `${t.id} validé hors spec`);
      const but = r.cible ?? (r.max !== undefined && e.valeur > r.max ? r.max : r.min);
      const sens = e.valeur > but ? -1 : 1;
      for (let i = 0; i < 400 && !enSpec(r, e.valeur); i++) tourneVis(t, e, sens);
      const v = repond(t, e, null); assert.ok(v.juste, `${t.id} : ${e.lu} → ${e.valeur}`);
      assert.match(e.reponse.note, /réglé à/);
    }
  }
});

test('régler : zéro n\'est jamais juste, et la pression des Jaw a un minimum avec sa source', () => {
  const regle = (id, v) => { const t = fiche.taches.find(t => t.id === id), e = { lu: v, valeur: v }; return { ...repond(t, e, null), note: e.reponse.note, t }; };
  for (const t of fiche.taches.filter(t => t.type === 'regler')) { const v = regle(t.id, 0); assert.equal(v.juste, false, `${t.id} à 0`); assert.match(v.note, /hors spec \(à zéro, rien n'est réglé\)/); }
  // 1000 PSI au moins, 2000 PSI au plus : PRO-OP-ITH-001 ; la lecture de départ peut être sous le minimum
  for (const [v, juste, dit] of [[975, false, /trop bas/], [1000, true, null], [2000, true, null], [2025, false, /trop haut/]]) { const r = regle('H18', v); assert.equal(r.juste, juste, `Jaw à ${v}`); if (dit) assert.match(r.note, dit); }
  const t = fiche.taches.find(t => t.id === 'H18'); assert.match(specDe(t), /^2000 PSI max ; 1.000 PSI au moins \(PRO-OP-ITH-001\)$/); assert.equal(ecartSpec(t.reglage, 1500), '');
  const rnd = aleatoire(3), L = Array.from({ length: 200 }, () => lecture(t.reglage, true, rnd)); assert.ok(L.some(v => v < 1000) && L.some(v => v > 2000), 'défauts des deux côtés');
});

test('changer : seul le bon choix fait la ligne ; juste seulement du premier coup', () => {
  const p = tirePartie(fiche, 'tout', aleatoire(5));
  for (const t of p.taches.filter(t => t.type === 'changer')) {
    const e = p.etats[t.id];
    assert.deepEqual([...e.choix].sort(), [...t.choix].sort());
    assert.ok(!repond(t, e, t.choix[1]).juste); assert.equal(e.reponse, null);
    assert.ok(repond(t, e, t.choix[0]).juste); assert.equal(e.reponse.juste, false); assert.equal(e.reponse.choix, 'verifie');
    assert.match(e.reponse.note, /^(\S+ installé|Réglé à .+), pas du premier coup$/, `${t.id} : la fiche corrigée dit pourquoi la ligne est rouge`);
  }
});

test('changer : chaque ligne dit à quoi sert la pièce et où le lire ; chaque mauvais choix dit ce que c\'est', () => {
  const L = fiche.taches.filter(t => t.type === 'changer'); assert.equal(L.length, 9);
  for (const t of L) {
    assert.ok(t.sert?.length > 30, `${t.id} : à quoi ça sert`); assert.match(t.lire, /[Ff]iche d'entretien mensuel|[Mm]anuel de pièces P15125-MRI, page F\d\d, repère \d+/, `${t.id} : où le lire`);
    for (const c of t.choix.slice(1)) assert.ok(t.non?.[c] || fiche.pieces[c], `${t.id} : ${c} sans explication`);
  }
  for (const [n, dit] of Object.entries(fiche.pieces)) assert.ok(L.some(t => t.choix.includes(n)) && /page F\d\d, repère|fiche d'entretien mensuel/.test(dit), n);
});

test('arrêts automatiques (P20) : la ligne et la note disent que seul l\'arrêt sur manque d\'eau est vérifié', () => {
  const t = fiche.taches.find(t => t.id === 'P20'), e = { defaut: false, reponse: null };
  assert.match(t.precision, /ne vérifie que l'arrêt sur manque d'eau.*restent à vérifier/); repond(t, e, 'verifie'); assert.ok(e.reponse.juste); assert.match(e.reponse.note, /air et température restent à vérifier/);
});

test('déroulement : essais en marche, puis l\'électricité d\'abord et l\'essai de démarrage en dernier, puis foreuse arrêtée', () => {
  const p = tirePartie(fiche, 'pneumatique', aleatoire(9));
  assert.equal(p.phase, 'marche');
  assert.ok(restantes(p, 'marche').every(t => t.marche)); assert.ok(restantes(p, 'arret').every(t => !t.marche));
  assert.equal(finitEssais(p), 'cadenassage');
  assert.equal(cadenasse(fiche, p, 'essai').raison, 'essai-trop-tot');
  // l'eau avant l'électricité : refusé, et rien n'est noté
  const r = cadenasse(fiche, p, fiche.energies[3].id);
  assert.equal(r.raison, 'ordre'); assert.equal(r.avant.id, fiche.energies[0].id); assert.deepEqual(p.energies, {});
  // l'électricité faite, la personne choisit l'ordre du reste ; l'essai attend que tout soit coupé
  assert.ok(cadenasse(fiche, p, 'electricite').ok);
  for (const id of ['eau', 'air']) assert.ok(cadenasse(fiche, p, id).ok, id);
  assert.equal(cadenasse(fiche, p, 'essai').avant.id, 'hydraulique'); assert.ok(cadenasse(fiche, p, 'hydraulique').ok);
  assert.equal(cadenasse(fiche, p, 'air').raison, 'deja');
  assert.equal(p.phase, 'cadenassage'); assert.equal(p.refus, 3, 'gestes refusés, comptés pour le bilan');
  assert.ok(cadenasse(fiche, p, 'essai').fini); assert.equal(p.phase, 'arret');
  // remise en service : personne sur la foreuse, puis son cadenas, puis les énergies
  assert.equal(finitInspection(p), 'remise'); assert.equal(remet(fiche, p, 'energies').avant.id, 'degage'); assert.equal(remet(fiche, p, 'cadenas').avant.id, 'degage');
  assert.ok(remet(fiche, p, 'degage').ok); assert.equal(remet(fiche, p, 'energies').avant.id, 'cadenas'); assert.ok(!enService(fiche, p));
  const q = reprend(fiche, JSON.parse(JSON.stringify(aGarder(p)))); assert.equal(q.phase, 'remise'); assert.deepEqual(q.remise, { degage: true });
  assert.ok(remet(fiche, p, 'cadenas').ok); assert.ok(remet(fiche, p, 'energies').fini); assert.ok(enService(fiche, p)); assert.equal(p.refus, 6);
  // au bilan : chaque geste fait trop tôt, une fois, avec celui qui passe avant et sa raison ; une fiche gardée d'avant n'en a pas
  assert.deepEqual(bonOrdre(fiche, p).map(t => t.split('. ')[0]), ['« Électricité 600 V » vient avant « Eau sous pression »', '« Essai de démarrage » vient en dernier', '« Tour de la foreuse » vient avant « Mon cadenas »', '« Mon cadenas » vient avant « Retour des énergies »']);
  assert.deepEqual(bonOrdre(fiche, { desordre: { air: 'electricite', hydraulique: 'electricite', eau: 'electricite' } }).map(t => t.split('. ')[0]), ['« Électricité 600 V » vient avant « Air comprimé », « Hydraulique et gravité » et « Eau sous pression »'], 'une même raison ne se lit qu\'une fois');
  assert.ok(bonOrdre(fiche, p).every(t => t.split('. ')[1].length > 20)); assert.deepEqual(bonOrdre(fiche, { refus: 2 }), []); assert.deepEqual(bonOrdre(fiche, q).length, 4);
  // une zone sans essai en marche commence par le cadenassage
  const sans = { ...fiche, taches: fiche.taches.filter(t => !t.marche) };
  assert.equal(tirePartie(sans, 'tram', aleatoire(1)).phase, 'cadenassage');
});

test('bilan : défauts manqués et fausses alertes comptés', () => {
  const p = tirePartie(fiche, 'mat', aleatoire(11));
  const insp = p.taches.filter(t => t.type === 'inspecter');
  const d = insp.find(t => p.etats[t.id].defaut), n = insp.find(t => !p.etats[t.id].defaut);
  repond(d, p.etats[d.id], 'verifie'); repond(n, p.etats[n.id], 'afaire');
  const b = bilan(p);
  assert.ok(b.manques.some(l => l.t.id === d.id)); assert.ok(b.faussesAlertes.some(l => l.t.id === n.id));
  assert.equal(b.faites, 2); assert.equal(b.justes, 0); assert.equal(b.total, tachesDe(fiche, 'mat').length);
  // pièce trouvée au second essai, bon réglage sorti de la spec : nommés aussi (une ligne rouge parmi 76 ne se cherche pas)
  const T = tirePartie(fiche, 'tout', aleatoire(4)), c = T.taches.find(t => t.type === 'changer'), r = T.taches.find(t => t.type === 'regler' && !T.etats[t.id].defaut);
  repond(c, T.etats[c.id], c.choix[1]); repond(c, T.etats[c.id], c.choix[0]); T.etats[r.id].valeur = 0; repond(r, T.etats[r.id], null);
  assert.deepEqual(bilan(T).ratees.map(l => l.t.id).sort(), [c.id, r.id].sort()); assert.ok(!bilan(T).manques.some(l => l.t.id === r.id));
});

test('cadenassage : mêmes gestes que la fiche CUBEX de l\'erreur D20', () => {
  const g = id => fiche.energies.find(e => e.id === id).geste;
  for (const m of [/arrêt à la console/i, /arrêt d'urgence/, /disjoncteur/, /pince de verrouillage/, /cadenas personnel/]) assert.match(g('electricite'), m);
  assert.match(g('essai'), /console.*panneau de la Cubex/);
});

test('mât et train : la fiche fait sortir le train avant de bouger le mât, et appuyer le mât avant de couper le courant', async () => {
  const [premier, , dernier] = fiche.avant.gestes;
  assert.match(premier, /^Sortez toutes les tiges du trou/); assert.match(dernier, /foreuse encore en marche : appuyez le mât et ouvrez les tables\. Ensuite seulement, arrêtez et cadenassez/);
  // toute ligne qui fait bouger le mât rappelle le train : c'est ce que la console refuse (js/pilotage.js)
  const bouge = fiche.taches.filter(t => t.essai && /mât|setup/i.test(t.essai)); assert.deepEqual(bouge.map(t => t.id), ['H19', 'M10', 'M12']);
  for (const t of bouge) assert.match(t.precision, /^Train sorti du trou et personne à moins de 1,5 m du mât/, t.id);
  assert.match(fs.readFileSync(new URL('../js/pilotage.js', import.meta.url), 'utf8'), /Train de tiges dans le trou : le mât ne bouge plus/);
  // plus aucun geste à l'hydraulique après la coupure, et rien à lire à la console une fois le courant coupé
  assert.match(fiche.energies.find(e => e.id === 'hydraulique').geste, /^Mât appuyé et tables ouvertes : c'est fait avant l'arrêt/);
  for (const t of fiche.taches.filter(t => t.point === 'console')) assert.ok(t.marche, `${t.id} se lit à la console : foreuse en marche`);
});

// ---------- défauts qui se voient (js/entretien.js) ----------
register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { resoutReperes, coulure, Entretien } = await import('../js/entretien.js');

// une « foreuse » réduite : un vérin (cylindre debout) sous un nœud numéroté, et au besoin un capot tout autour
function machine(capot) {
  const scene = new THREE.Scene(), cubex = new THREE.Group(), n = new THREE.Group(); scene.add(cubex); cubex.add(n); n.userData.partRef = '24';
  cubex.position.set(4, 0, -0.4); cubex.rotation.y = 0.3; n.position.set(1, 1.3, 0.2);
  n.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 24)));
  if (capot) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.6), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); c.position.copy(n.position); cubex.add(c); }
  const ch = { scene, cubex }; ch.reperesEntretien = resoutReperes(ch, { dump: { chemin: ['24'] } }); return { ch, n };
}

test('fuite visible : les gouttes suivent la surface de la pièce, vers le bas, et la suivent quand la foreuse a bougé', () => {
  const { ch, n } = machine(false); ch.cubex.position.x += 2; ch.cubex.rotation.y = -0.4; ch.scene.updateMatrixWorld(true);
  const m = coulure(ch.cubex, ch.reperesEntretien.dump, { couleur: 0, poli: 0.1 }); assert.ok(m && m.count >= 8);
  const X = new THREE.Matrix4(), p = new THREE.Vector3(), Y = [];
  for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, X); p.setFromMatrixPosition(X); n.worldToLocal(p); assert.ok(Math.abs(Math.hypot(p.x, p.z) - 0.07) < 0.002, `goutte ${i} à ${Math.hypot(p.x, p.z).toFixed(3)} m de l'axe`); Y.push(p.y); }
  assert.ok(Y[0] - Math.min(...Y) > 0.1, 'elle coule');
});

test('fuite visible : rien n\'est dessiné quand un capot cache la pièce', () => {
  const { ch } = machine(true); assert.equal(coulure(ch.cubex, ch.reperesEntretien.dump, { couleur: 0, poli: 0.1 }), null);
});

test('fuite visible : là pendant la tournée si la ligne est en défaut, retirée quand on la quitte', () => {
  const { ch } = machine(false), vues = () => ch.scene.children.filter(o => o.name === 'suintement').length;
  const e = Object.create(Entretien.prototype); Object.assign(e, { ch, reperes: ch.reperesEntretien, p: { taches: [{ id: 'M11', point: 'dump' }], etats: { M11: { defaut: true } } } });
  e.montreDefauts(); assert.equal(vues(), 1); e.p.etats.M11.defaut = false; e.montreDefauts(); assert.equal(vues(), 0);
  e.p.etats.M11.defaut = true; e.montreDefauts(); e.p = null; e.montreDefauts(); assert.equal(vues(), 0);
  for (const id of ['E06', 'M11', 'M16']) assert.match(fiche.taches.find(t => t.id === id).defauts[0].constat, /huile|graisse/i);   // la fiche parle bien d'huile ou de graisse
});

// ---------- fiche gardée : « Menu » ou « Terminer » au milieu ----------
test('fiche gardée : reprise à l\'identique, à la première ligne vide ; refusée si la fiche du jeu a changé', () => {
  const p = tirePartie(fiche, 'tout', aleatoire(21)); let k = 0;
  for (const t of restantes(p, 'marche').slice(0, 20)) { repond(t, p.etats[t.id], t.type === 'inspecter' ? 'verifie' : t.type === 'changer' ? t.choix[0] : null); if (p.etats[t.id].reponse) k++; }
  const texte = JSON.stringify(aGarder(p)), q = reprend(fiche, JSON.parse(texte));
  assert.ok(k >= 15); assert.equal(vides(q), p.taches.length - k); assert.deepEqual(q.etats, p.etats); assert.equal(q.phase, 'marche');
  assert.equal(restantes(q, 'marche')[0]?.id, restantes(p, 'marche')[0]?.id); assert.ok(texte.length < 60000, `${texte.length} caractères gardés`);
  // ligne ajoutée au jeu, choix d'une pièce changé, étape inconnue, texte abîmé : fiche neuve plutôt qu'une fiche fausse
  assert.equal(reprend({ ...fiche, taches: fiche.taches.slice(1) }, JSON.parse(texte)), null);
  assert.equal(reprend({ ...fiche, taches: fiche.taches.map(t => t.type === 'changer' ? { ...t, choix: [t.choix[0], 'autre', 'encore'] } : t) }, JSON.parse(texte)), null);
  assert.equal(reprend(fiche, { ...JSON.parse(texte), phase: 'x' }), null); assert.equal(reprend(fiche, null), null); assert.equal(reprend(fiche, {}), null);
});

test('entretien : « Menu » au milieu garde les réponses ; revenir demande si on reprend ; « Terminer » avec des lignes vides demande avant', () => {
  // page réduite : chaque élément demandé existe et garde ce qu'on y met
  const E = {}, garde = {}, el = () => ({ hidden: true, innerHTML: '', textContent: '', dataset: {}, classList: { toggle() { }, add() { } }, focus() { }, onclick: null, appendChild() { }, addEventListener() { } });
  const avant = [globalThis.document, globalThis.localStorage];
  globalThis.document = { querySelector: s => E[s] ||= el(), querySelectorAll: () => [], createElement: el };
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => garde[k] ?? null, setItem: (k, v) => { garde[k] = v; } }, configurable: true, writable: true });
  const $ = s => globalThis.document.querySelector(s);
  try {
    const dits = [], neuf = () => new Entretien({ scene: new THREE.Scene(), reperesEntretien: {} }, { actif: true }, { camera: {}, fiche, toast: t => dits.push(t), onMenu() { } });
    let e = neuf(); e.ouvre(); e.choisitZone('tout');
    const L = e.p.taches.filter(t => t.marche && t.type === 'inspecter').slice(0, 8);
    for (const t of L) { repond(t, e.p.etats[t.id], 'verifie'); e.majPhase(false); }
    // « Terminer » : une question, pas le bilan
    $('#ent-btn-terminer').onclick(); assert.equal($('#ent-bilan').hidden, true); assert.match($('#ent-carte-contenu').innerHTML, new RegExp(`Terminer avec ${e.p.taches.length - 8} lignes sans réponse`));
    // le même choix depuis la fiche en cours : au téléphone, la barre du haut n'a pas « Terminer »
    $('#ent-rester').onclick(); $('#ent-carte-contenu').innerHTML = ''; $('#ent-btn-fiche').onclick(); assert.equal($('#ent-fiche').hidden, false);
    $('#ent-fiche-terminer').onclick(); assert.equal($('#ent-fiche').hidden, true); assert.match($('#ent-carte-contenu').innerHTML, /lignes sans réponse \?/);
    $('#ent-rester').onclick(); e.ferme(); assert.match(dits.at(-1), /^Fiche gardée/);
    // page rechargée : la zone est « en cours », et on choisit de reprendre
    e = neuf(); e.ouvre(); assert.match($('#ent-zones').innerHTML, /En cours : 8 lignes sur 76/);
    e.choisitZone('tout'); assert.equal(e.p, null, 'rien n\'est effacé sans demander'); assert.match($('#ent-zones').innerHTML, /Reprendre la fiche.*Recommencer à neuf/s);
    $('#ent-reprendre').onclick(); assert.equal(vides(e.p), e.p.taches.length - 8); assert.ok(L.every(t => e.p.etats[t.id].reponse));
    // « Terminer et corriger » : bilan, et la fiche corrigée ne se reprend plus
    $('#ent-btn-terminer').onclick(); $('#ent-finir').onclick(); assert.equal($('#ent-bilan').hidden, false); assert.match($('#ent-bilan-contenu').innerHTML, / \/ 76<\/b>/);
    dits.length = 0; e.ferme(); assert.deepEqual(dits, []); assert.equal(neuf().gardee('tout'), null);
    // jusqu'au bout : cadenas posés, lignes faites, puis la remise en service avant la fiche corrigée
    e = neuf(); e.ouvre(); e.choisitZone('tram'); const suite = $('#ent-btn-suite'), fait = id => { e.carteEnergie(id); $('#ent-cadenasse').onclick(); };
    if (e.p.phase === 'marche') suite.onclick();
    fait('air'); assert.equal($('#ent-refus').hidden, false, 'le refus est écrit dans la carte'); assert.match($('#ent-refus-txt').textContent, /^D'abord «\sÉlectricité 600 V\s»/); assert.equal($('#ent-carte').hidden, false); assert.deepEqual(e.p.energies, {});
    for (const id of ['electricite', 'eau', 'hydraulique', 'air', 'essai']) fait(id);
    assert.equal(e.p.phase, 'arret'); assert.equal(suite.textContent, 'Remettre en service');
    for (const t of e.p.taches) repond(t, e.p.etats[t.id], t.type === 'inspecter' ? (e.p.etats[t.id].defaut ? 'afaire' : 'verifie') : t.type === 'changer' ? t.choix[0] : null);
    suite.onclick(); assert.equal(e.p.phase, 'remise'); assert.equal(suite.textContent, 'Voir la fiche remplie'); assert.match($('#ent-phase').textContent, /^Remise en service · 0 \/ 3$/);
    // la fiche demandée avec le cadenas encore posé : on le dit avant de corriger
    suite.onclick(); assert.equal($('#ent-bilan').hidden, true); assert.match($('#ent-carte-contenu').innerHTML, /Terminer en laissant votre cadenas sur la foreuse \?/); $('#ent-rester').onclick();
    fait('cadenas'); assert.match($('#ent-refus-txt').textContent, /^Faites d'abord le tour/); for (const id of ['degage', 'cadenas', 'energies']) fait(id);
    suite.onclick(); assert.equal($('#ent-bilan').hidden, false); assert.match($('#ent-bilan-contenu').innerHTML, /Cadenassage : Foreuse remise en service\. 2 gestes dans le mauvais ordre\.<ul[^>]*><li>«\sÉlectricité 600 V\s» vient avant «\sAir comprimé\s»\. Le moteur de 115 HP.*?<li>«\sTour de la foreuse\s» vient avant «\sMon cadenas\s»\. La foreuse peut repartir/);
    // pièce trouvée au second essai, fausse alerte : la fiche corrigée les nomme, et dit où lire le numéro
    e = neuf(); e.ouvre(); e.choisitZone('hydraulique'); const c = e.p.taches.find(t => t.id === 'H03'), n = e.p.taches.find(t => t.type === 'inspecter' && !e.p.etats[t.id].defaut);
    repond(c, e.p.etats.H03, '417051'); repond(c, e.p.etats.H03, '401037'); repond(n, e.p.etats[n.id], 'afaire'); e.montreBilan(); const B = $('#ent-bilan-contenu').innerHTML;
    assert.match(B, /Pièces et réglages à revoir\s:<ul[^>]*><li>Changer les filtres haute pression \(2\)<\/li><\/ul>/); assert.match(B, /401037 installé, pas du premier coup\. Où le lire\s: Manuel de pièces P15125-MRI, page F13, repère 18/);
    assert.match(B, /Fausses alertes, il n'y avait rien d'anormal\s:<ul[^>]*><li>[^<]+<\/li><\/ul>/); assert.match(B, /Défauts manqués\s:<ul/); assert.doesNotMatch(B, /undefined|null/);
  } finally { globalThis.document = avant[0]; Object.defineProperty(globalThis, 'localStorage', { value: avant[1], configurable: true, writable: true }); }
});

test('entretien : la carte de départ dit quoi faire du train ; « Arrêter et cadenasser » arrête le groupe démarré à la console', async () => {
  const { Pilotage } = await import('../js/pilotage.js');
  const E = {}, garde = {}, el = () => ({ hidden: true, innerHTML: '', textContent: '', dataset: {}, classList: { toggle() { }, add() { } }, focus() { }, onclick: null, appendChild() { }, addEventListener() { } });
  const avant = [globalThis.document, globalThis.localStorage], $ = s => E[s] ||= el();
  globalThis.document = { querySelector: $, querySelectorAll: () => [], createElement: el };
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => garde[k] ?? null, setItem: (k, v) => { garde[k] = v; } }, configurable: true, writable: true });
  try {
    const dits = [], pilote = Object.assign(Object.create(Pilotage.prototype), { s: {} }), marche = () => Object.assign(pilote.s, { pompe: true, air: true, eau: true, pompeEau: true });
    const neuf = () => { const e = new Entretien({ scene: new THREE.Scene(), reperesEntretien: {}, pilote }, { actif: true }, { camera: {}, fiche, toast: t => dits.push(t), onMenu() { } }); e.ouvre(); return e; };
    let e = neuf(); marche(); e.choisitZone('mat');
    assert.equal($('#ent-carte').hidden, false); assert.match($('#ent-carte-contenu').innerHTML, /<li[^>]*>Sortez toutes les tiges du trou/); assert.deepEqual(dits, []);
    $('#ent-commencer').onclick(); assert.equal($('#ent-carte').hidden, true); assert.match(dits.at(-1), /^Essais foreuse en marche/); assert.equal(pilote.s.pompe, true, 'les essais se font groupe en marche');
    $('#ent-btn-suite').onclick(); assert.deepEqual({ ...pilote.s }, { pompe: false, air: false, eau: false, pompeEau: false }); assert.match(dits.at(-1), /Mât appuyé, tables ouvertes, foreuse arrêtée : cadenassez/);
    // fiche reprise une fois cadenassée, groupe redémarré entre-temps à la console : il s'arrête aussi, et la carte ne revient pas
    e.carteEnergie('electricite'); $('#ent-cadenasse').onclick(); repond(e.p.taches[0], e.p.etats[e.p.taches[0].id], 'verifie'); e.sauve(); e.ferme(); marche(); $('#ent-carte-contenu').innerHTML = '';
    e = neuf(); e.choisitZone('mat'); $('#ent-reprendre').onclick(); assert.equal(pilote.s.pompe, false); assert.equal($('#ent-carte-contenu').innerHTML, '');
  } finally { globalThis.document = avant[0]; Object.defineProperty(globalThis, 'localStorage', { value: avant[1], configurable: true, writable: true }); }
});

/** Page réduite pour les cartes : chaque élément demandé existe ; un bouton qui prend le focus fait défiler sa carte, comme au téléphone. */
function pageReduite() {
  const E = {}, garde = {}, dits = [], avant = [globalThis.document, globalThis.localStorage];
  const el = s => ({ hidden: true, innerHTML: '', textContent: '', dataset: {}, scrollTop: 0, classList: { toggle() { }, add() { } }, onclick: null, appendChild() { }, scrollIntoView() { }, ecoute: [], addEventListener(n, f) { this.ecoute.push(f); },
    focus(o) { D.activeElement = this; if (s !== '#ent-carte .panneau' && !o?.preventScroll) $('#ent-carte .panneau').scrollTop = 312; } });
  const D = globalThis.document = { querySelector: s => E[s] ||= el(s), querySelectorAll: () => [], createElement: el, body: {} }, $ = s => D.querySelector(s); D.activeElement = D.body;
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => garde[k] ?? null, setItem: (k, v) => { garde[k] = v; } }, configurable: true, writable: true });
  const e = new Entretien({ scene: new THREE.Scene(), reperesEntretien: {} }, { actif: true }, { camera: {}, fiche, toast: t => dits.push(t), onMenu() { } }); e.ouvre();
  return { e, $, D, dits, fin() { globalThis.document = avant[0]; Object.defineProperty(globalThis, 'localStorage', { value: avant[1], configurable: true, writable: true }); } };
}

test('entretien : chaque carte s\'ouvre par le haut, « Avant les essais » et « Ligne suivante ici » aussi', () => {
  const { e, $, D, fin } = pageReduite(), P = $('#ent-carte .panneau');
  try {
    P.scrollTop = 200; e.choisitZone('hydraulique'); assert.match($('#ent-carte-contenu').innerHTML, /<h2>Avant les essais/); assert.equal(P.scrollTop, 0, 'le bouton prend le focus sans faire défiler'); assert.equal(D.activeElement, $('#ent-commencer'));
    $('#ent-commencer').onclick();
    // les lignes d'une même pièce, à la suite : la réponse descend au bouton, la ligne d'après repart du haut
    const L = restantes(e.p, 'marche').filter(t => t.type === 'regler'), t = L.find(a => L.filter(b => b.point === a.point).length > 1), n = L.filter(b => b.point === t.point).length;
    e.carteTache(t); assert.equal(P.scrollTop, 0);
    for (let i = 1; i < n; i++) {
      $('#ent-valide').onclick(); assert.equal(P.scrollTop, 312, 'la réponse et son bouton sont amenés à l\'écran'); assert.match($('#ent-retour').innerHTML, /Ligne suivante ici/);
      D.activeElement = D.body;   // le bouton s'en va avec la carte remplacée
      $('#ent-suivant').onclick(); assert.equal(P.scrollTop, 0, `ligne ${i + 1}`); assert.equal(D.activeElement, P, 'le clavier reste dans la carte');
    }
    e.fermeCarte(); P.scrollTop = 50; $('#ent-btn-terminer').onclick(); assert.equal(P.scrollTop, 0);
    // ouverte par un bouton : le focus y reste, js/interface.js le lui rend à la fermeture
    e.fermeCarte(); D.activeElement = $('#ent-btn-terminer'); $('#ent-btn-terminer').onclick(); assert.equal(D.activeElement, $('#ent-btn-terminer'));
  } finally { fin(); }
});

test('entretien : le second toucher d\'un double toucher n\'efface pas une fiche, ne coche rien et ne ferme pas la réponse', () => {
  const vrai = globalThis.Event; let T = 1e5; globalThis.Event = class { timeStamp = T; };   // l'horloge des touchers, arrêtée
  const { e, $, fin } = pageReduite();
  // toucher un bouton de la fenêtre f, ms après le dernier dessin : l'écouteur de la fenêtre passe d'abord, comme dans la page
  const touche = (f, b, ms) => { let arrete = false; const ev = { timeStamp: T + ms, preventDefault() { }, stopPropagation() { arrete = true; } }; T += ms; for (const g of $(f).ecoute) g(ev); if (!arrete) $(b).onclick(ev); return !arrete; };
  try {
    e.choisitZone('hydraulique'); assert.equal(touche('#ent-carte', '#ent-commencer', 200), false); assert.equal($('#ent-carte').hidden, false, '« Avant les essais » reste à lire'); assert.equal(touche('#ent-carte', '#ent-commencer', 300), true);
    const L = restantes(e.p, 'marche').filter(t => t.type === 'regler'), t = L.find(a => L.filter(b => b.point === a.point).length > 1), faites = () => e.p.taches.length - vides(e.p);
    e.carteTache(t); assert.equal(touche('#ent-carte', '#ent-valide', 450), true); assert.equal(faites(), 1);
    assert.equal(touche('#ent-carte', '#ent-suivant', 150), false, 'la réponse ne se referme pas avant d\'être lue'); assert.equal(touche('#ent-carte', '#ent-suivant', 300), true);
    assert.equal(touche('#ent-carte', '#ent-valide', 150), false); assert.equal(faites(), 1, 'la ligne d\'après n\'est pas cochée');
    // zone en cours : la question arrive sous le doigt ; « Recommencer à neuf » attend un vrai toucher
    e.ferme(); T += 5000; e.ouvre(); T += 450; e.choisitZone('hydraulique'); assert.equal(touche('#ent-choix', '#ent-neuf', 120), false); assert.equal(e.p, null); assert.equal(e.gardee('hydraulique').taches.length - vides(e.gardee('hydraulique')), 1);
    assert.equal(touche('#ent-choix', '#ent-reprendre', 400), true); assert.equal(faites(), 1);
    // cadenas refusé : un double toucher compte un seul refus ; et la fiche corrigée ne repart pas à neuf
    finitEssais(e.p); T += 5000; e.carteEnergie('air'); assert.equal(touche('#ent-carte', '#ent-cadenasse', 450), true); assert.equal(touche('#ent-carte', '#ent-cadenasse', 200), false); assert.equal(e.p.refus, 1);
    // « Arrêter et cadenasser », puis « Remettre en service » : le bouton change de nom sous le doigt ; « Terminer… ? » ne s'ouvre pas
    e.p.phase = 'arret'; e.fermeCarte(); T += 5000; assert.equal(touche('#ent-hud', '#ent-btn-suite', 0), true); assert.equal(e.p.phase, 'remise'); assert.equal(touche('#ent-hud', '#ent-btn-suite', 180), false); assert.equal($('#ent-carte').hidden, true); assert.equal(touche('#ent-hud', '#ent-btn-suite', 300), true); assert.equal($('#ent-carte').hidden, false);
    T += 5000; e.montreBilan(); const p = e.p; assert.equal(touche('#ent-bilan', '#ent-bilan-rejouer', 200), false); assert.equal(e.p, p); assert.equal($('#ent-bilan').hidden, false);
  } finally { fin(); globalThis.Event = vrai; }
});
