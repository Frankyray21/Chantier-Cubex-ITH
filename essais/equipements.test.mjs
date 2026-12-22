// Essais des équipements simulés (js/equipements/machines.js) : node --test essais/equipements.test.mjs
// Chaque scénario est joué geste par geste comme le fait la démonstration (commande de l'étape en cours, attente sinon),
// et doit finir sans faute ; les verrouillages de sécurité (cadenas, sectionneur, arrêt d'urgence) sont vérifiés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MACHINES, R55, BOOSTER, etapeCourante, majEnv } from '../js/equipements/machines.js';

const neuf = () => Object.fromEntries(MACHINES.map(M => [M.id, M.etat0()]));
function pas(E, env, dt, opts) { majEnv(env, E, opts); for (const M of MACHINES) M.pas(E[M.id], dt, env); }

// joue un scénario comme la démonstration ; renvoie les fautes
function joue(E, M, S, env = {}, opts = {}) {
  const s = E[M.id], fautes = []; let i = 0, t = 0;
  if (S.id.endsWith('-demarrer')) s.verifs = {};
  s.tour = false; s.signale = false; s.essai = false; S.prepare?.(s);
  assert.ok(S.depart(s) !== false, `${S.id} : départ refusé`);
  while (i < S.etapes.length) {
    assert.ok((t += 0.1) < 900, `${S.id} : bloqué à l'étape ${i + 1} « ${S.etapes[i].titre} »`);
    majEnv(env, E, opts);
    i = etapeCourante(S, i, s, env);
    if (i >= S.etapes.length) break;
    const e = S.etapes[i];
    if (e.equipement && !e.fait(s, env)) {   // l'autre machine d'abord (R-55 pour le surcompresseur)
      const N = MACHINES.find(x => x.id === e.equipement); joue(E, N, N.scenarios[0], env, opts); continue;
    }
    if (!e.attente && e.cmd && !(s.sortieCible !== undefined)) { const r = M.agir(s, e.cmd, env) || {}; if (r.faute) fautes.push(r.faute); assert.ok(!r.refus, `${S.id} : refus à « ${e.titre} » : ${r.refus}`); }
    pas(E, env, 0.1, opts);
  }
  S.fin?.(s);
  return fautes;
}

test('R-55 : démarrer, arrêter et cadenasser, sans faute', () => {
  const E = neuf();
  assert.deepEqual(joue(E, R55, R55.scenarios[0]), []);
  assert.equal(E.r55.moteur, 'marche'); assert.ok(E.r55.p >= 100); assert.equal(E.r55.sortie, 1);
  assert.deepEqual(joue(E, R55, R55.scenarios[1]), []);
  assert.equal(E.r55.moteur, 'arret'); assert.ok(E.r55.cadenas); assert.ok(E.r55.p < 1);
});

test('R-55 : la panne de haute température arrête le compresseur', () => {
  const E = neuf(); joue(E, R55, R55.scenarios[0]);
  assert.deepEqual(joue(E, R55, R55.scenarios[2]), []);
  assert.ok(E.r55.moteur === 'arret' && E.r55.signale && E.r55.cadenas); assert.equal(E.r55.panne, null);
});

test('surcompresseur : démarre le R-55 d\'abord, monte à 350 psi, puis s\'arrête cadenassé', () => {
  const E = neuf(), env = {};
  assert.deepEqual(joue(E, BOOSTER, BOOSTER.scenarios[0], env), []);
  assert.equal(E.r55.moteur, 'marche'); assert.equal(E.surcompresseur.moteur, 'marche');
  for (let k = 0; k < 400; k++) pas(E, env, 0.1, { demandeHP: 10 });   // la foreuse tire l'air
  assert.ok(E.surcompresseur.p > 250 && E.surcompresseur.p <= 380, 'HP ' + E.surcompresseur.p);
  assert.ok(E.r55.p > 80, 'R-55 ' + E.r55.p);
  assert.deepEqual(joue(E, BOOSTER, BOOSTER.scenarios[1], env), []);
  assert.ok(E.surcompresseur.cadenas && E.surcompresseur.p < 1);
});

test('cadenassage : rien ne démarre avec un cadenas, un cadenas ne se pose pas sous tension', () => {
  const E = neuf(), s = E.r55;
  assert.ok(R55.agir(s, 'sect', {}).refus);                 // cadenas posé au départ
  R55.agir(s, 'demarrer', {}); assert.ok(s.essai && s.moteur === 'arret');
  R55.agir(s, 'cadenas', {}); R55.agir(s, 'sect', {});
  assert.ok(R55.agir(s, 'cadenas', {}).refus);              // sectionneur fermé
  R55.agir(s, 'urgence', {}); assert.ok(R55.agir(s, 'demarrer', {}).refus);
});

test('fautes : démarrer vanne ouverte, couper au sectionneur en marche', () => {
  const E = neuf(), s = E.r55;
  for (const k of ['v_huile', 'v_courroie', 'v_boyaux', 'cadenas', 'sect']) R55.agir(s, k, {});
  s.sortie = 1;
  assert.equal(R55.agir(s, 'demarrer', {}).faute.g, 2);
  assert.equal(R55.agir(s, 'sect', {}).faute.g, 1);
  assert.equal(s.moteur, 'arret');
});

test('surcompresseur : s\'arrête seul sans air à l\'entrée', () => {
  const E = neuf(), env = {};
  joue(E, BOOSTER, BOOSTER.scenarios[0], env);
  R55.agir(E.r55, 'arret', env); R55.agir(E.r55, 'purge', env);
  for (let k = 0; k < 600 && !E.surcompresseur.defaut; k++) pas(E, env, 0.1, {});
  assert.equal(E.surcompresseur.defaut, 'basse pression d\'entrée');
});

test('recommencer : le surcompresseur redémarre après un cadenassage (purge HP refermée)', () => {
  const E = neuf(), env = {};
  joue(E, BOOSTER, BOOSTER.scenarios[0], env); joue(E, BOOSTER, BOOSTER.scenarios[1], env);
  assert.deepEqual(joue(E, BOOSTER, BOOSTER.scenarios[0], env), []);
  assert.ok(E.surcompresseur.p >= 300);
});

test('recommencer : on redémarre après un arrêt d\'urgence et après un défaut', () => {
  const E = neuf(), env = {}, s = E.r55;
  joue(E, R55, R55.scenarios[0], env); R55.agir(s, 'arret', env); R55.agir(s, 'urgence', env);
  joue(E, R55, R55.scenarios[0], env); assert.equal(s.moteur, 'marche');
  const F = neuf(), e2 = {}; joue(F, BOOSTER, BOOSTER.scenarios[0], e2);
  R55.agir(F.r55, 'arret', e2); R55.agir(F.r55, 'purge', e2);
  for (let k = 0; k < 600; k++) pas(F, e2, 0.1, {});
  assert.ok(F.surcompresseur.defaut);
  joue(F, BOOSTER, BOOSTER.scenarios[0], e2); assert.equal(F.surcompresseur.moteur, 'marche');
});

test('R-55 : la panne de température arrive aussi vanne de sortie fermée, et se finit si on arrête avant 100 °C', () => {
  const E = neuf(), env = {}, P = R55.scenarios[2];
  joue(E, R55, R55.scenarios[0], env); R55.agir(E.r55, 'sortie', env);
  joue(E, R55, P, env); assert.ok(E.r55.cadenas && E.r55.signale);
  const F = neuf(), e2 = {}; joue(F, R55, R55.scenarios[0], e2);
  P.prepare(F.r55); R55.agir(F.r55, 'arret', e2);
  assert.ok(F.r55.T < 100); assert.ok(P.etapes[0].fait(F.r55, e2));
});

test('R-55 : la courroie ne se vérifie que compresseur cadenassé, et le scénario cadenasse d\'abord', () => {
  const E = neuf(), s = E.r55, S = R55.scenarios[0];
  assert.ok(!R55.agir(s, 'v_courroie', {}).refus); s.verifs = {};         // au départ : cadenas posé, sectionneur ouvert
  R55.agir(s, 'cadenas', {}); assert.match(R55.agir(s, 'v_courroie', {}).refus, /posez votre cadenas/);
  R55.agir(s, 'sect', {}); assert.match(R55.agir(s, 'v_courroie', {}).refus, /ouvrez le sectionneur \(OFF\) et posez votre cadenas/);
  assert.ok(!s.verifs.courroie && !s.tour, 'une vérification refusée ne compte pas');
  // arrêté sans cadenas : le scénario commence par couper et cadenasser, puis se joue jusqu'au bout sans faute ni refus
  const titres = S.etapes.filter(e => !e.fait(s, {})).map(e => e.titre);
  assert.deepEqual(titres.slice(0, 2), ['Ouvrir le sectionneur (OFF)', 'Poser votre cadenas']);
  assert.deepEqual(joue(E, R55, S), []); assert.equal(s.moteur, 'marche');
  // la courroie vérifiée, retirer son cadenas pour démarrer ne ramène pas ces deux étapes (démonstration du surcompresseur)
  assert.ok(S.etapes.slice(0, 2).every(e => e.fait(s, {})));
});

test('R-55, panne : essai de démarrage avant la fin ; cadenas retiré ou sectionneur à ON, le scénario revient en arrière', () => {
  const E = neuf(), env = {}, s = E.r55, P = R55.scenarios[2], fin = P.etapes.length; joue(E, R55, R55.scenarios[0], env);
  s.verifs = {}; s.tour = s.signale = s.essai = false; P.prepare(s);
  // signaler trop tôt : la machine n'est pas cadenassée, et le message ne le prétend pas
  R55.agir(s, 'arret', env); assert.match(R55.agir(s, 'signaler', env).msg, /n'est pas cadenassé/);
  for (const c of ['sortie', 'sect', 'cadenas', 'purge']) R55.agir(s, c, env);
  let i = 0; const titre = () => { i = etapeCourante(P, i, s, env); return P.etapes[i]?.titre; };
  for (let k = 0; k < 60; k++) { pas(E, env, 0.1); titre(); } assert.equal(titre(), 'Attendre 0 psi au réservoir');
  for (let k = 0; k < 3000 && s.p >= 1; k++) pas(E, env, 0.1); assert.match(titre(), /^Essayer de démarrer/, 'avisé, purgé et cadenassé : il manque l\'essai');
  R55.agir(s, 'cadenas', env); assert.equal(titre(), 'Poser votre cadenas'); R55.agir(s, 'sect', env); assert.match(titre(), /sectionneur/);
  R55.agir(s, 'demarrer', env); assert.notEqual(i, fin, 'moteur relancé : la panne n\'est pas finie');
  for (const c of ['arret', 'sect', 'cadenas', 'demarrer']) R55.agir(s, c, env);
  assert.match(R55.agir(s, 'signaler', env).msg, /machine cadenassée en attendant/); assert.equal(titre(), undefined); assert.equal(i, fin);
});

test('purge : la démonstration ne fait qu\'un geste, puis attend 0 psi (panne et arrêt du R-55, arrêt du surcompresseur)', () => {
  for (const [M, S] of [[R55, R55.scenarios[1]], [R55, R55.scenarios[2]], [BOOSTER, BOOSTER.scenarios[1]]]) {
    const E = neuf(), env = {}, s = E[M.id]; joue(E, M, M.scenarios[0], env);
    let gestes = 0; const agir = M.agir; try { M.agir = (s, id, env) => { if (id === 'purge') gestes++; return agir(s, id, env); }; joue(E, M, S, env); } finally { M.agir = agir; }
    assert.equal(gestes, 1, `${S.id} : ${gestes} gestes sur la purge`);
    // purge refermée avant 0 psi : on revient à « Ouvrir la purge » au lieu d'attendre pour rien
    const iP = S.etapes.findIndex(e => e.cmd === 'purge'); s.purge = 0; s.p = 40; assert.equal(etapeCourante(S, iP + 1, s, env), iP);
  }
});
