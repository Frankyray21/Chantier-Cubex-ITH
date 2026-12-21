// Essais du mode « Entretien mensuel » (js/entretien-logique.js, donnees/entretien_mensuel.json) :
// node --test essais/entretien.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tirePartie, aleatoire, enSpec, lecture, repond, tourneVis, cadenasse, finitEssais, restantes, bilan, constat, tachesDe } from '../js/entretien-logique.js';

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

test('changer : seul le bon choix fait la ligne ; juste seulement du premier coup', () => {
  const p = tirePartie(fiche, 'tout', aleatoire(5));
  for (const t of p.taches.filter(t => t.type === 'changer')) {
    const e = p.etats[t.id];
    assert.deepEqual([...e.choix].sort(), [...t.choix].sort());
    assert.ok(!repond(t, e, t.choix[1]).juste); assert.equal(e.reponse, null);
    assert.ok(repond(t, e, t.choix[0]).juste); assert.equal(e.reponse.juste, false); assert.equal(e.reponse.choix, 'verifie');
  }
});

test('déroulement : essais en marche, puis énergies dans l\'ordre (essai de démarrage en dernier), puis foreuse arrêtée', () => {
  const p = tirePartie(fiche, 'pneumatique', aleatoire(9));
  assert.equal(p.phase, 'marche');
  assert.ok(restantes(p, 'marche').every(t => t.marche)); assert.ok(restantes(p, 'arret').every(t => !t.marche));
  assert.equal(finitEssais(p), 'cadenassage');
  assert.equal(cadenasse(fiche, p, 'essai').raison, 'essai-trop-tot');
  // l'eau avant l'électricité : refusé, et rien n'est noté
  const r = cadenasse(fiche, p, fiche.energies[3].id);
  assert.equal(r.raison, 'ordre'); assert.equal(r.avant.id, fiche.energies[0].id); assert.deepEqual(p.energies, {});
  for (const e of fiche.energies.slice(0, -1)) assert.ok(cadenasse(fiche, p, e.id).ok);
  assert.equal(cadenasse(fiche, p, 'air').raison, 'deja');
  assert.equal(p.phase, 'cadenassage');
  assert.ok(cadenasse(fiche, p, 'essai').fini); assert.equal(p.phase, 'arret');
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
});

test('cadenassage : mêmes gestes que la fiche CUBEX de l\'erreur D20', () => {
  const g = id => fiche.energies.find(e => e.id === id).geste;
  for (const m of [/arrêt à la console/i, /arrêt d'urgence/, /disjoncteur/, /pince de verrouillage/, /cadenas personnel/]) assert.match(g('electricite'), m);
  assert.match(g('essai'), /console.*panneau de la Cubex/);
});
