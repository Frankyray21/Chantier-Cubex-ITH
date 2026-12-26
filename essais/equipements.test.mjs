// Essais des équipements simulés (js/equipements/machines.js) : node --test essais/equipements.test.mjs
// Chaque scénario est joué geste par geste comme le fait la démonstration (commande de l'étape en cours, attente sinon),
// et doit finir sans faute ; les verrouillages de sécurité (cadenas, sectionneur, arrêt d'urgence) sont vérifiés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { MACHINES, R55, BOOSTER, etapeCourante, majEnv } from '../js/equipements/machines.js';
import { readFileSync } from 'node:fs';
import { fr, ordinaire } from '../js/typo.js';

const neuf = () => Object.fromEntries(MACHINES.map(M => [M.id, M.etat0()]));
function pas(E, env, dt, opts) { majEnv(env, E, opts); for (const M of MACHINES) M.pas(E[M.id], dt, env); }

// joue un scénario comme la démonstration ; renvoie les fautes
function joue(E, M, S, env = {}, opts = {}) {
  const s = E[M.id], fautes = []; let i = 0, t = 0;
  if (S.id.endsWith('-demarrer')) s.verifs = {};
  s.tour = false; s.signale = false; s.essai = false; S.prepare?.(s);
  assert.ok(S.depart(s, env) !== false, `${S.id} : départ refusé`);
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
  R55.agir(s, 'sect', {}); assert.match(R55.agir(s, 'v_courroie', {}).refus, /mettez le sectionneur à OFF et posez votre cadenas/);
  assert.ok(!s.verifs.courroie && !s.tour, 'une vérification refusée ne compte pas');
  // arrêté sans cadenas : le scénario commence par couper et cadenasser, puis se joue jusqu'au bout sans faute ni refus
  const titres = S.etapes.filter(e => !e.fait(s, {})).map(e => e.titre);   // moteur arrêté : « Arrêter avec le bouton Arrêt » est déjà faite
  assert.deepEqual(titres.slice(0, 2), ['Mettre le sectionneur à OFF', 'Poser votre cadenas']);
  assert.deepEqual(joue(E, R55, S), []); assert.equal(s.moteur, 'marche');
  // la courroie vérifiée, retirer son cadenas pour démarrer ne ramène pas ces étapes (démonstration du surcompresseur) ; ni « Arrêter »
  assert.deepEqual(S.etapes.slice(0, 3).map(e => e.cmd), ['arret', 'sect', 'cadenas']); assert.ok(S.etapes.slice(0, 3).every(e => e.fait(s, {})));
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

test('vérifications : refusées en marche, sans cadenas ou sous pression, sur les deux machines ; le scénario coupe et vide d\'abord', () => {
  for (const [M, i] of [[R55, 0], [BOOSTER, 0]]) {
    const E = neuf(), env = {}, s = E[M.id], S = M.scenarios[i], V = ['v_huile', 'v_boyaux', ...(M === R55 ? ['v_courroie'] : [])];
    joue(E, M, S, env); s.verifs = {}; assert.ok(s.p >= 100);
    for (const v of V) assert.match(M.agir(s, v, env).refus, /^Moteur en marche/, v);
    M.agir(s, 'arret', env); for (const v of V) assert.match(M.agir(s, v, env).refus, /^Pas cadenassé/, v);
    M.agir(s, 'sect', env); M.agir(s, 'cadenas', env); assert.match(M.agir(s, 'v_boyaux', env).refus, /psi : videz l'air/); assert.deepEqual(s.verifs, {});
    // machine arrêtée, encore sous pression, sans cadenas : le scénario « Démarrer » se joue sans refus ni faute
    M.agir(s, 'cadenas', env); M.agir(s, 'sect', env);
    assert.deepEqual(joue(E, M, S, env), []); assert.equal(s.moteur, 'marche');
  }
});

test('R-55 : lui couper l\'air pendant que le surcompresseur tourne est signalé ; « Arrêter » fait d\'abord arrêter le surcompresseur', () => {
  const E = neuf(), env = {}, s = E.r55, b = E.surcompresseur, ARRET = R55.scenarios[1]; joue(E, BOOSTER, BOOSTER.scenarios[0], env); majEnv(env, E);
  assert.equal(ARRET.depart(s, env), false); assert.match(ARRET.departTxt(env), /surcompresseur tourne encore/);
  for (const id of ['arret', 'sortie']) { const c = { ...s }; assert.match(R55.agir(c, id, env).faute?.texte || '', /^Air du R-55 coupé pendant que le surcompresseur tourne/, id); }
  assert.equal(R55.agir({ ...s, moteur: 'arret' }, 'arret', env).faute, undefined, 'déjà arrêté');
  assert.equal(R55.agir({ ...s, panne: 'chaud' }, 'arret', env).faute, undefined, 'surchauffe : on arrête tout de suite');
  assert.equal(R55.agir({ ...s }, 'urgence', env).faute, undefined, 'arrêt d\'urgence : jamais compté');
  // panne : le surcompresseur s'arrête seul, et la fin dit qu'il reste à cadenasser
  const P = structuredClone(E), eP = {}; assert.deepEqual(joue(P, R55, R55.scenarios[2], eP), []);
  assert.equal(P.surcompresseur.moteur, 'arret'); P.r55.panne = 'chaud'; majEnv(eP, P); assert.match(R55.agir(P.r55, 'signaler', eP).msg, /cadenassée en attendant le mécanicien\. Il reste le surcompresseur/);
  // dans l'ordre : surcompresseur, puis R-55, sans faute ; surcompresseur rangé : rien à signaler
  assert.deepEqual(joue(E, BOOSTER, BOOSTER.scenarios[1], env), []); assert.deepEqual(joue(E, R55, ARRET, env), []); assert.ok(b.cadenas && s.cadenas);
  b.moteur = 'marche'; b.entree = 1; majEnv(env, E, { booster: false }); assert.ok(!env.aval);
});

test('sectionneur : on dit « à ON » ou « à OFF », jamais « ouvrir » ou « fermer » (la fiche CUBEX dit « fermer » pour couper)', () => {
  const textes = []; const lis = x => { if (typeof x === 'string') textes.push(x); else if (typeof x === 'function') textes.push(...[...String(x).matchAll(/'((?:[^'\\\\]|\\\\.)*)'|`((?:[^`\\\\]|\\\\.)*)`/g)].map(m => m[1] ?? m[2])); else if (x && typeof x === 'object') Object.values(x).forEach(lis); };
  lis(MACHINES); const E = neuf(), s = E.r55; textes.push(R55.agir(s, 'sect', {}).refus); R55.agir(s, 'cadenas', {}); textes.push(R55.agir(s, 'demarrer', {}).refus); R55.agir(s, 'sect', {}); textes.push(R55.agir(s, 'cadenas', {}).refus);
  const L = textes.filter(t => /sectionneur/i.test(t)); assert.ok(L.length >= 8, `${L.length} textes`);
  for (const t of L) assert.doesNotMatch(t, /(ouvr|ferm)[a-zé]* (le |un )?sectionneur|sectionneur( 1000 V)?( est)? (ouvert|fermé)/i, t);
});

// ---------- panneau (js/equipements/simulateur.js), page réduite à ce qu'il touche ----------
class El {
  constructor(t) { this.tagName = t; this.children = []; this.dataset = {}; this.style = { setProperty() { } }; this.q = new Map(); this.t = ''; const C = this.C = new Set(); this.classList = { add: c => C.add(c), remove: c => C.delete(c), toggle: (c, v) => { if (v ?? !C.has(c)) C.add(c); else C.delete(c); }, contains: c => C.has(c) }; }
  appendChild(c) { this.children.push(c); return c; } append(...c) { this.children.push(...c); } replaceChildren(...c) { this.children = c; } remove() { } setAttribute() { } addEventListener() { }
  querySelector(s) { if (!this.q.has(s)) this.q.set(s, new El(s)); return this.q.get(s); } querySelectorAll() { return []; } getBoundingClientRect() { return { width: 100, height: 20, left: 0, top: 0, right: 100, bottom: 20 }; } scrollIntoView() { }
  tous() { return this.children.flatMap(c => [c, ...(c.tous?.() || [])]); } contains(c) { return c === this || this.tous().includes(c); }
  // le texte montré, relu avec les signes du clavier (js/typo.js y met les espaces et les traits insécables)
  get textContent() { return this.t; } set textContent(t) { this.brut = t; this.t = ordinaire(t); }
}
globalThis.document = { createElement: t => new El(t), body: new El('body'), getElementById: () => null };
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem() { } }, configurable: true });
Object.assign(globalThis, { innerWidth: 1200, matchMedia: () => ({ matches: false }) });
register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js'), { installeEquipements } = await import('../js/equipements/simulateur.js');
function panneau(presents = () => true) {
  const dits = [], g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1)));
  const E = installeEquipements({ pilote: null }, { place() { }, maj() { } }, { presents: t => presents(t) ? [{ racine: g }] : [] }, { toast: t => dits.push(t), onMenu() { }, majOmbres() { } });
  const p = document.body.children.findLast(c => c.id === 'sim-equip'), avance = s => { for (let i = 0; i < s * 20; i++) E.maj(0.05, true); };
  const cercles = () => p.querySelector('.se-groupes').tous().filter(b => b.C.has('cible')).map(b => b.dataset.cmd), bouton = t => p.querySelector('.se-scen').tous().find(b => b.textContent === t);
  return { E, dits, avance, cercles, bouton, p };
}

test('surcompresseur : R-55 rangé, le scénario « Démarrer » est grisé et dit quoi remettre', () => {
  const { E, dits, p } = panneau(t => t !== 'r55'); E.ouvre('surcompresseur');
  const [demarre, arrete] = p.querySelector('.se-scen').tous().filter(b => b.className?.includes('se-scenario'));
  assert.equal(demarre.disabled, true); assert.ok(!arrete.disabled); assert.match(demarre.tous().map(e => e.textContent).join(' '), /Il faut le Compresseur R-55, et il est rangé/);
  E.lance('booster-demarrer', false); assert.equal(E.scenario, null); assert.match(dits.at(-1), /remettez-le d'abord/);
});

test('« Jouer » : aucun bouton entouré tant qu\'on n\'a ni fait d\'erreur ni demandé ; un geste pendant l\'attente compte', () => {
  const { E, avance, cercles, bouton } = panneau(); E.ouvre('r55'); E.lance('r55-demarrer', false); avance(0.3);
  assert.deepEqual(cercles(), []);
  E.action('demarrer'); assert.deepEqual(cercles(), ['v_huile'], 'après une erreur');          // essai de démarrage : hors de l'ordre
  E.action('v_huile'); avance(0.2); assert.deepEqual(cercles(), [], 'étape suivante : plus rien');
  bouton('Montrer le bouton').onclick(); assert.deepEqual(cercles(), ['v_courroie'], 'sur demande');
  for (const c of ['v_courroie', 'v_boyaux', 'purge', 'purge', 'cadenas', 'sect', 'demarrer']) { E.action(c); avance(0.2); }
  avance(5); const S = E.scenario; assert.ok(S.def.etapes[S.i].attente); assert.ok(E.etats.r55.p < 95);
  E.action('sortie'); assert.match(S.fautes.at(-1).texte, /^Vanne de sortie ouverte à \d+ psi : attendez au moins 100 psi/);
  // arrêté pendant l'attente : on revient à « Démarrer » au lieu d'attendre pour rien
  E.action('sortie'); avance(4); E.action('arret'); avance(0.2); assert.equal(S.def.etapes[S.i].titre, 'Démarrer');
  E.action('demarrer'); avance(30); E.action('sortie'); avance(4); assert.equal(S.fini, true); assert.ok(S.resultat.score < 100, `${S.resultat.score}`);
  // panne : arrêter pendant « Surveiller la température » reste un bon geste
  E.lance('r55-panne', false); avance(1); const n = E.scenario.fautes.length; E.action('arret'); assert.equal(E.scenario.fautes.length, n);
});

const parMachine = id => MACHINES.find(M => M.id === id);
// machine en marche, panneau ouvert dessus, comme après son scénario « Démarrer »
const enMarche = (X, m) => {
  const { E, avance } = X; if (m === 'surcompresseur') enMarche(X, 'r55'); E.ouvre(m);
  for (const c of m === 'r55' ? ['v_huile', 'v_courroie', 'v_boyaux', 'purge', 'purge', 'cadenas', 'sect', 'demarrer'] : ['v_huile', 'v_boyaux', 'entree', 'cadenas', 'sect', 'demarrer']) { E.action(c); avance(c === 'entree' ? 3 : 0.2); }
  avance(m === 'r55' ? 30 : 60); E.action('sortie'); avance(4);
};

// JC-E22 : au téléphone couché, l'encadré de l'étape restait collé au complet, plus haut que l'écran : aucune des douze commandes visible
test('téléphone : seuls l\'étape et son titre restent collés en haut ; la raison et les boutons défilent avec les commandes', () => {
  const { E, p, avance } = panneau(); E.ouvre('r55'); E.lance('r55-demarrer', false); avance(0.3);
  const [encours] = p.querySelector('.se-scen').children, [nom, cap, suite] = encours.children, dit = z => z.tous().map(e => e.textContent).filter(Boolean);
  assert.deepEqual([encours, nom, cap, suite].map(z => z.className), ['se-encours', 'se-nomscen', 'se-cap', 'se-suite']);
  const { def: D, i } = E.scenario, e = D.etapes[i]; assert.equal(nom.textContent, D.titre);
  assert.deepEqual(dit(cap), [`Étape ${i + 1} / ${D.etapes.length}`, e.titre]); assert.deepEqual(dit(suite), [e.pourquoi, '▶ Démonstration', 'Montrer le bouton', 'Abandonner']);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.deepEqual([...html.matchAll(/^ *(\.se-[^{]*?) *\{[^}]*position: sticky/gm)].map(m => m[1]), ['.se-tete', '.se-cap'], 'rien d\'autre de collé');
  assert.match(html, /\.se-scen:has\(\.se-encours\), \.se-encours \{ display: contents; \}/, 'collé dans le panneau lui-même, sinon il part avec l\'encadré');
});

test('scénario commencé, fini ou abandonné : le panneau repart du haut ; d\'une étape à l\'autre, il ne bouge pas', () => {
  const { E, p, avance, bouton } = panneau(); E.ouvre('r55'); p.scrollTop = 300; E.lance('r55-demarrer', false); assert.equal(p.scrollTop, 0, 'commencé');
  avance(0.3); p.scrollTop = 200; const { i } = E.scenario; E.action('v_huile'); avance(0.2); assert.equal(E.scenario.i, i + 1); assert.equal(p.scrollTop, 200, 'étape suivante');
  bouton('Abandonner').onclick(); assert.equal(p.scrollTop, 0, 'abandonné'); enMarche({ E, avance }, 'r55'); E.lance('r55-arreter', false); p.scrollTop = 250;
  for (let k = 0; k < 3000 && !E.scenario.fini; k++) { const e = E.scenario.def.etapes[E.scenario.i]; if (!e.attente) E.action(e.cmd); avance(4); } assert.ok(E.scenario.fini); assert.equal(p.scrollTop, 0, 'bilan : lu par le haut');
});

test('« Montrer le bouton » et la démonstration amènent le bouton à l\'écran ; le doigt ne se pose jamais sur autre chose', () => {
  const { E, p, avance, bouton } = panneau(), amenes = [], doigt = document.body.children.findLast(c => c.id === 'se-doigt'); El.prototype.scrollIntoView = function () { amenes.push(this.dataset.cmd); };
  try {
    E.ouvre('r55'); E.lance('r55-demarrer', false); avance(1); assert.deepEqual(amenes, [], 'en jouant, le panneau ne bouge pas tout seul');
    bouton('Montrer le bouton').onclick(); assert.deepEqual(amenes, ['v_huile']);
    E.lance('r55-demarrer', true); avance(0.1); amenes.length = 0; const cible = p.querySelector('.se-groupes').tous().find(b => b.dataset.cmd === 'v_huile');
    document.elementFromPoint = () => p; avance(0.1); assert.deepEqual([...new Set(amenes)], ['v_huile']); assert.equal(doigt.hidden, true, 'bouton encore caché : pas de doigt sur « Abandonner »');
    document.elementFromPoint = () => cible; avance(0.1); assert.equal(doigt.hidden, false);
    const [, cap, suite] = p.querySelector('.se-scen').children[0].children, a = z => z.tous().map(e => e.textContent); assert.ok(a(cap).includes('⏸ Reprendre les commandes'), 'collé avec l\'étape'); assert.ok(!a(suite).includes('⏸ Reprendre les commandes'));
  } finally { delete document.elementFromPoint; El.prototype.scrollIntoView = () => { }; }
});

// JC-D19 : « Compresseur R- / 55 », « 100 / psi » coupés au bout d'une ligne
test('panneau : aucun texte montré ne se coupe entre un nombre et son unité, dans « R-55 » ou au bord d\'un guillemet', () => {
  const { E, p, avance } = panneau(), vus = new Set(), z = ['.se-titre', '.se-sous', '.se-scen', '.se-cadrans', '.se-voyants', '.se-groupes'].map(s => p.querySelector(s));
  const releve = () => { for (const e of z.flatMap(e => [e, ...e.tous(), ...[...e.q.values()], ...e.tous().flatMap(x => [...x.q.values()])])) if (e.brut) vus.add(e.brut); };
  for (const m of ['r55', 'surcompresseur']) { enMarche({ E, avance }, m); releve(); for (const S of parMachine(m).scenarios) { E.lance(S.id, true); for (let k = 0; k < 400 && !E.scenario?.fini; k++) { avance(1); releve(); } releve(); } }
  assert.ok([...vus].some(t => /R\u201155/.test(t)) && [...vus].some(t => /\d\u00a0psi/.test(t)), 'témoin'); assert.deepEqual([...vus].filter(t => fr(t) !== t), []);
});

test('panne du R-55 : réarmer ou redémarrer est compté à toute température, et le message dit de cadenasser et d\'aviser', () => {
  const jusquAlarme = () => { const X = panneau(), { E, avance } = X; enMarche(X, 'r55'); E.lance('r55-panne', false); for (let k = 0; k < 4000 && !E.etats.r55.defaut; k++) avance(0.05); avance(0.2); X.dits.length = 0; return X; };
  const finit = ({ E, avance }) => { for (const c of ['arret', 'sortie']) { E.action(c); avance(4); } for (const c of ['sect', 'cadenas', 'purge']) { E.action(c); avance(0.3); } avance(200); E.action('demarrer'); avance(0.2); E.action('signaler'); avance(0.3); return E.scenario.resultat; };
  // témoin : « Arrêt » (demandé par le but du scénario) sur un compresseur déjà arrêté tout seul, puis l'essai de démarrage cadenassé
  assert.deepEqual(finit(jusquAlarme()), { score: 100, fautes: [], demo: false });
  for (const [attente, gestes] of [[0, ['rearmer', 'demarrer']], [0, ['demarrer']], [20, ['rearmer']]]) {
    const X = jusquAlarme(), { E, avance, dits } = X; avance(attente); assert.equal(E.etats.r55.T > 95, !attente, `${E.etats.r55.T} °C`);
    for (const c of gestes) { E.action(c); assert.match(dits.at(-1), /^⚠ Réarmer ou redémarrer sans connaître la cause d'une surchauffe.*Cadenassez, puis avisez le superviseur/, c); avance(0.2); }
    const r = finit(X); assert.equal(r.score, 75, `${gestes} : ${JSON.stringify(r.fautes)}`); assert.equal(r.fautes.length, 1, 'une seule faute pour les deux boutons');
  }
  // arrêté à la main avant l'alarme, puis relancé : la même faute ; « Réarmer » sans défaut ne fait rien, et n'est pas compté
  const X = panneau(), { E, avance } = X; enMarche(X, 'r55'); E.lance('r55-panne', false); avance(1); E.action('rearmer'); assert.deepEqual(E.scenario.fautes, []);
  E.action('arret'); avance(0.3); E.action('demarrer'); assert.ok(E.scenario.fautes.some(f => /^Réarmer ou redémarrer/.test(f.texte)));
});

test('obéir à un message n\'est jamais compté comme une faute (chaque commande, à chaque étape des cinq scénarios)', () => {
  const mots = { 'puis mettez le sectionneur à OFF et posez le cadenas': ['arret', 'sect', 'cadenas'], 'tirez-le': ['urgence'], 'Arrêtez et cadenassez': ['arret', 'sect', 'cadenas'], 'mettez le sectionneur à OFF et posez votre cadenas': ['sect', 'cadenas'],
    'posez votre cadenas': ['cadenas'], 'mettez-le à OFF': ['sect', 'cadenas'], 'videz l\'air (purge)': ['purge'], 'puis réarmez': ['rearmer'], 'bouton Arrêt': ['arret'], 'Fermez la vanne de sortie avant': ['sortie'] };
  let demandes = 0;
  for (const M of MACHINES) for (const S of M.scenarios) for (let k = 0; k < S.etapes.length; k++) for (const c of M.groupes.flatMap(g => g.commandes.map(c => c.id))) {
    const X = panneau(), { E, avance, dits } = X, m = M.id; if (!S.id.endsWith('-demarrer')) enMarche(X, m); else if (m !== 'r55') enMarche(X, 'r55');
    E.ouvre(m); E.lance(S.id, false); let n = 0; const scen = E.scenario;
    while (scen.i < k && !scen.fini && n++ < 6000) { const e = S.etapes[scen.i]; if (!e.attente && e.cmd && E.etats[m].sortieCible === undefined) { E.action(e.cmd); avance(0.1); } else avance(0.5); }
    if (scen.i !== k || scen.fini) continue;   // étape déjà faite d'avance
    dits.length = 0; E.action(c); const dit = dits.at(-1) || '', suite = Object.entries(mots).find(([t]) => dit.includes(t)); if (!suite) continue; demandes++;
    const avant = scen.fautes.length; for (const d of suite[1]) { E.action(d); avance(d === 'sortie' ? 3.5 : 0.1); }
    assert.deepEqual(scen.fautes.slice(avant).map(f => f.texte), [], `${S.id}, étape ${k + 1}, ${c} : « ${dit} », puis ${suite[1].join(', ')}`);
  }
  assert.ok(demandes > 60, `${demandes} messages qui demandent un geste`);
  // arrêté par l'arrêt d'urgence, puis cadenassé : le tirer pour l'essai de démarrage, comme le message le demande, ne coûte rien
  const X = panneau(), { E, avance, dits } = X; enMarche(X, 'r55'); E.lance('r55-arreter', false); E.action('sortie'); avance(4);
  for (const c of ['urgence', 'sect', 'cadenas', 'purge']) { E.action(c); avance(0.3); } avance(200); E.action('demarrer'); assert.match(dits.at(-1), /^Arrêt d'urgence enfoncé : tirez-le d'abord/);
  E.action('urgence'); avance(0.3); E.action('demarrer'); avance(0.3); assert.deepEqual(E.scenario.resultat.fautes.map(f => f.texte), ['Hors de l\'ordre : « Arrêt d\'urgence » avant « Arrêter avec le bouton Arrêt ».']);
});

// quelqu'un qui touche le bouton entouré (ou demande « Montrer le bouton »), sans rien savoir d'autre
const suitCercle = (X, m, k, faux) => {
  const { E, cercles, bouton, dits } = X, S = E.scenario, s = E.etats[m], vite = t => { for (let i = 0; i < t * 5; i++) E.maj(0.2, true); }; let der = '', vu = -1, fait = !faux, refuses = 0;
  for (let t = 0; t < 400 && !S.fini; t++) {
    if (!fait && S.i === k) { fait = true; der = ''; E.action(faux); vite(0.4); }
    if (S.i !== vu) { vu = S.i; der = ''; vite(0.4); if (S.fini) break; }
    if (!cercles().length) bouton('Montrer le bouton')?.onclick(); const [c] = cercles();
    if (c && s.sortieCible === undefined && der !== S.i + c) { der = S.i + c; const n = dits.length; E.action(c); if (/d'abord|avant de/.test(dits.slice(n).join())) refuses++; if (refuses > 2) return `« ${c} » entouré et refusé : ${dits.at(-1)}`; if (refuses) der = ''; }
    vite(1);
  }
  return S.fini ? 'fini' : `pris à « ${S.def.etapes[S.i].titre} »`;
};

// départs du balayage : machine neuve ou en marche, et machine arrêtée au bouton (sectionneur à ON, encore sous pression). Un état
// préparé une fois, puis recopié : 1 292 parties en cinq secondes
const DEPARTS = (() => {
  const etat = f => { const X = panneau(); f(X); return structuredClone(X.E.etats); }, arrete = m => X => { enMarche(X, m); X.E.ouvre(m); X.E.action('arret'); X.avance(2); };
  const D = {}; for (const m of ['r55', 'surcompresseur']) { const autre = m === 'r55' ? () => { } : X => enMarche(X, 'r55'); D[m] = { neuve: etat(autre), 'en marche': etat(X => enMarche(X, m)), 'arrêtée au bouton': etat(arrete(m)) }; }
  D.r55['arrêtée, le surcompresseur tourne encore'] = etat(X => { enMarche(X, 'surcompresseur'); X.E.ouvre('r55'); X.E.action('arret'); X.avance(1); });
  return D;
})();
const depuis = (M, S, nom) => { const X = panneau(), { E } = X; for (const [k, v] of Object.entries(structuredClone(DEPARTS[M.id][nom]))) Object.assign(E.etats[k], v); E.maj(0.05, false); E.ouvre(M.id); E.lance(S.id, false); return X; };

// JC-B26, JC-B27 : une seule fausse manœuvre menait à une impasse (purge refermée) ou à une deuxième faute (sectionneur entouré, moteur en marche)
test('une fausse manœuvre, n\'importe laquelle, à n\'importe quelle étape : le bouton entouré ramène au bout, et un seul geste ne coûte qu\'une faute', () => {
  let n = 0;
  for (const M of MACHINES) for (const S of M.scenarios) for (const nom of Object.keys(DEPARTS[M.id]).filter(k => (k === 'en marche') !== S.id.endsWith('-demarrer'))) {
    const cmds = M.groupes.flatMap(g => g.commandes.map(c => c.id));
    for (const faux of [null, ...cmds]) for (let k = 0; k < (faux ? S.etapes.length : 1); k++) {
      const X = depuis(M, S, nom), { E } = X, ou = `${S.id}, ${nom}, étape ${k + 1}, ${faux}`; if (faux && E.scenario.i > k) continue; n++;   // étape déjà faite au départ
      assert.equal(suitCercle(X, M.id, k, faux), 'fini', ou); assert.ok(E.scenario.resultat.fautes.length <= (faux ? 1 : 0), `${ou} : ${JSON.stringify(E.scenario.resultat.fautes)}`);
    }
  }
  assert.ok(n > 1200, `${n} parties`);
});

test('« Boyaux » touché avant 0 psi, purge ouverte : on attend, la purge n\'est ni demandée ni entourée ; refermée par erreur, on revient à « Ouvrir la purge » et le bouton se montre', () => {
  for (const [M, purge, attendre] of [[R55, 'Ouvrir la purge : vider l\'air du réservoir', 'Attendre 0 psi au réservoir'], [BOOSTER, 'Ouvrir la purge HP : vider l\'air', 'Attendre 0 psi en sortie']]) {
    const X = depuis(M, M.scenarios[0], 'arrêtée au bouton'), { E, avance, dits, cercles } = X, S = E.scenario, s = E.etats[M.id], titre = () => S.def.etapes[S.i].titre;
    for (const c of ['sect', 'cadenas', 'v_huile', ...(M === R55 ? ['v_courroie'] : [])]) { E.action(c); avance(0.2); }
    // purge encore fermée : c'est elle qu'on demande
    assert.equal(titre(), purge); E.action('v_boyaux'); assert.match(dits.at(-1), /^Encore \d+ psi : videz l'air \(purge\)/); assert.deepEqual(cercles(), ['purge']); E.action('purge'); avance(1);
    assert.equal(titre(), attendre); E.action('v_boyaux'); assert.match(dits.at(-1), /^Encore \d+ psi : la purge est ouverte, l'air sort\. Attendez 0 psi/); assert.deepEqual(cercles(), []); assert.equal(s.purge, 1);
    // refermée par erreur : une faute, puis le jeu montre comment la rouvrir
    assert.deepEqual(S.fautes, []); E.action('purge'); avance(0.2); assert.equal(titre(), purge); assert.deepEqual(cercles(), ['purge']); assert.equal(S.fautes.length, 1);
    E.action('purge'); avance(0.2); assert.equal(titre(), attendre); avance(90); assert.equal(S.def.etapes[S.i].cmd, 'v_boyaux', `${s.p} psi`); assert.equal(S.fautes.length, 1);
    E.action('v_boyaux'); avance(0.2); assert.ok(s.verifs.boyaux);
  }
});

test('« Démarrer » touché avant les vérifications, sectionneur à ON : on arrête au bouton Arrêt d\'abord, puis sectionneur et cadenas ; une seule faute', () => {
  for (const M of MACHINES) for (const arret of ['arret', 'urgence']) {
    const X = depuis(M, M.scenarios[0], 'arrêtée au bouton'), { E, avance, cercles } = X, S = E.scenario, titre = () => S.def.etapes[S.i].titre;
    assert.match(titre(), /^Mettre le sectionneur .*à OFF$/, 'moteur arrêté : rien à arrêter'); E.action('demarrer'); avance(1.5);
    assert.equal(titre(), 'Arrêter avec le bouton Arrêt'); assert.deepEqual(cercles(), ['arret']);
    E.action(arret); avance(0.2); assert.match(titre(), /^Mettre le sectionneur .*à OFF$/); E.action('sect'); avance(0.2); assert.equal(titre(), 'Poser votre cadenas');
    assert.equal(S.fautes.length, 1, `${M.id}, ${arret} : ${JSON.stringify(S.fautes)}`); assert.equal(suitCercle(X, M.id, -1, null), 'fini'); assert.equal(S.resultat.fautes.length, 1);
  }
});

test('l\'étape change : le bouton de l\'étape finie n\'est plus entouré, pas même un instant (y toucher coûtait une faute)', () => {
  const X = depuis(BOOSTER, BOOSTER.scenarios[0], 'neuve'), { E, avance, cercles } = X, S = E.scenario, titre = () => S.def.etapes[S.i].titre;
  for (let k = 0; k < 900 && titre() !== 'Retirer votre cadenas'; k++) { const e = S.def.etapes[S.i]; if (e.cmd) { E.action(e.cmd); avance(0.2); } else avance(1); }
  E.action('sortie'); avance(0.4); assert.equal(titre(), 'Fermer la sortie HP'); assert.deepEqual(cercles(), ['sortie']); E.action('sortie'); let vues = 0;
  for (let k = 0; k < 40; k++) { E.maj(0.05, true); if (titre() === 'Fermer la sortie HP') continue; vues++; assert.equal(titre(), 'Retirer votre cadenas'); assert.ok(!cercles().includes('sortie'), `encore entouré ${vues * 50} ms après`); }
  assert.ok(vues > 5); assert.equal(suitCercle(X, BOOSTER.id, -1, null), 'fini'); assert.equal(S.resultat.fautes.length, 1);
});

// JC-C22 : le message dit « Fermez la vanne de sortie avant de démarrer » ; arrêter pour le faire coûtait 3 points de plus que ne rien corriger
test('démarrage vanne de sortie ouverte : arrêter, fermer et redémarrer donne la même note que ne rien corriger (arrêt d\'urgence aussi)', () => {
  for (const M of MACHINES) {
    const note = gestes => { const X = depuis(M, M.scenarios[0], 'neuve'), { E, avance } = X, S = E.scenario, s = E.etats[M.id];
      for (let k = 0; k < 900 && S.def.etapes[S.i].cmd !== 'demarrer'; k++) { const e = S.def.etapes[S.i]; if (e.cmd) { E.action(e.cmd); avance(0.2); } else avance(1); }
      E.action('sortie'); avance(4); E.action('demarrer'); avance(1); assert.equal(S.fautes.at(-1).g, 2); const n = S.fautes.length;
      for (const c of gestes) { E.action(c); avance(c === 'sortie' ? 4 : 0.5); } if (gestes.length) assert.equal(s.sortie, 0);
      for (let k = 0; k < 200 && !S.fini; k++) { const e = S.def.etapes[S.i]; if (e.cmd && s.sortieCible === undefined) E.action(e.cmd); avance(1); }
      assert.ok(S.fini); assert.equal(S.fautes.length, n, `${M.id}, ${gestes} : ${JSON.stringify(S.fautes.slice(n))}`); return S.resultat.score; };
    const rien = note([]); assert.equal(note(['arret', 'sortie', 'demarrer']), rien, M.id); assert.equal(note(['urgence', 'sortie', 'urgence', 'demarrer']), rien, M.id);
  }
});

test('geste hors de l\'ordre : dit sur le moment avec l\'étape à faire et sa raison, redit au bilan avec la raison de l\'étape sautée ; suivre le message ne coûte rien', () => {
  let n = 0;
  for (const M of MACHINES) for (const S of M.scenarios) for (let k = 0; k < S.etapes.length; k++) for (const c of M.groupes.flatMap(g => g.commandes.map(c => c.id))) {
    const X = panneau(), { E, avance, dits, cercles } = X, m = M.id; if (!S.id.endsWith('-demarrer')) enMarche(X, m); else if (m !== 'r55') enMarche(X, 'r55');
    E.ouvre(m); E.lance(S.id, false); const scen = E.scenario, s = E.etats[m]; let i = 0;
    while (scen.i < k && !scen.fini && i++ < 6000) { const e = S.etapes[scen.i]; if (!e.attente && e.cmd && s.sortieCible === undefined) { E.action(e.cmd); avance(0.1); } else avance(0.5); }
    if (scen.i !== k || scen.fini) continue;
    dits.length = 0; E.action(c); const f = scen.fautes.find(f => /^Hors de l'ordre/.test(f.texte)), dit = dits.find(t => /^Hors de l'ordre/.test(t)); if (scen.fini) continue;
    assert.equal(!!f, !!dit, `${S.id}, étape ${k + 1}, ${c} : ${dit} / ${f?.texte}`); if (!f) continue; n++;
    const saute = S.etapes[k], e = S.etapes[scen.i]; assert.ok(f.texte.endsWith(`« ${saute.titre} ».${saute.pourquoi ? ' ' + saute.pourquoi : ''}`), f.texte);
    assert.ok(dit.startsWith(`Hors de l'ordre. À faire maintenant : « ${e.titre} ».`) && (!e.pourquoi || dit.endsWith(e.pourquoi)), dit);
    if (!e.cmd) continue; avance(0.2); if (S.etapes[scen.i] === e) assert.deepEqual(cercles(), [scen.suite[0] || e.cmd]); const avant = scen.fautes.length; avance(3.5); if (scen.fini || S.etapes[scen.i] !== e) continue;
    E.action(e.cmd); assert.equal(scen.fautes.length, avant, `${S.id}, étape ${k + 1}, ${c}, puis ${e.cmd} : ${JSON.stringify(scen.fautes.at(-1))}`);
  }
  assert.ok(n > 60, `${n} gestes hors de l'ordre joués`);
});

test('vanne de sortie touchée deux fois : elle se referme, et se reprendre ne coûte rien de plus', () => {
  const X = panneau(), { E, avance } = X, s = E.etats.r55; E.ouvre('r55'); E.lance('r55-demarrer', false); avance(0.3);
  for (const c of ['v_huile', 'v_courroie', 'v_boyaux', 'purge', 'purge', 'cadenas', 'sect', 'demarrer']) { E.action(c); avance(0.2); } avance(4);
  E.action('sortie'); avance(0.5); assert.ok(s.sortie > 0 && s.p < 95); E.action('sortie'); avance(4); assert.equal(s.sortie, 0, 'refermée');
  assert.equal(E.scenario.fautes.length, 1); assert.match(E.scenario.fautes[0].texte, /^Vanne de sortie ouverte à \d+ psi : attendez au moins 100 psi/);
  // rouverte hors de l'ordre : le bilan nomme le geste, pas l'état du bouton
  E.lance('r55-arreter', false); E.action('arret'); avance(0.2); E.action('purge'); assert.match(E.scenario.fautes.at(-1).texte, /^Hors de l'ordre : « Ouvrir la purge » avant «/);
});

// JC-A04 : fermer une vanne mettait le boyau à 0 psi tout seul, et « Arrêter et cadenasser » finissait sans parler de l'air qui y reste
test('vanne fermée : le boyau garde sa pression jusqu\'à la purge ; le surcompresseur qui tourne, lui, le vide et s\'arrête', () => {
  const E = neuf(), env = {}, r = E.r55, b = E.surcompresseur, attend = t => { for (let k = 0; k < t * 10; k++) pas(E, env, 0.1); };
  joue(E, BOOSTER, BOOSTER.scenarios[0], env); BOOSTER.agir(b, 'sortie', env); attend(4); BOOSTER.agir(b, 'arret', env); attend(1);
  R55.agir(r, 'sortie', env); attend(4); const avant = b.pe; assert.ok(avant > 90); attend(30); assert.ok(avant - b.pe < 5, `ligne du R-55 : ${avant} puis ${b.pe} psi`);
  BOOSTER.agir(b, 'entree', env); attend(30); assert.ok(avant - b.pe < 5, `vanne d'entrée fermée : ${b.pe} psi`);
  // démarrer sur l'air qui reste dans le boyau : rien n'arrive, c'est toujours la même faute
  const D = { ...b, tour: true, cadenas: false, sect: true, defaut: null }; assert.match(BOOSTER.agir({ ...D }, 'demarrer', env).faute.texte, /doit être alimenté par le R-55/);
  assert.match(BOOSTER.agir({ ...D, entree: 1 }, 'demarrer', env).faute.texte, /doit être alimenté par le R-55/, 'vanne du R-55 fermée');
  assert.ok(!BOOSTER.scenarios[0].etapes.find(e => e.equipement === 'r55').fait(b, env), 'le R-55 n\'envoie rien');
  BOOSTER.agir(b, 'purge', env); attend(120); assert.ok(b.p < 1 && b.pe < 1, `purge : ${b.pe} psi`); assert.ok(r.ligne > 90, 'l\'autre côté de la vanne reste plein');
  // en marche, vanne du R-55 fermée : il aspire ce qui reste et s'arrête seul
  const F = neuf(), e2 = {}; joue(F, BOOSTER, BOOSTER.scenarios[0], e2); R55.agir(F.r55, 'sortie', e2); for (let k = 0; k < 120; k++) pas(F, e2, 0.1); assert.equal(F.surcompresseur.defaut, 'basse pression d\'entrée');
  // rouverte sur un réservoir plein, la vanne ne fait pas tomber la ligne ; sur un réservoir vidé, elle la vide
  R55.agir(r, 'sortie', env); pas(E, env, 0.1); assert.ok(r.ligne > 90); attend(4); R55.agir(r, 'arret', env); R55.agir(r, 'purge', env); attend(120); assert.ok(r.ligne < 1);
});

test('« Arrêter et cadenasser » dit que le boyau isolé est encore plein, sans changer la note ; boyau vide : rien de plus', () => {
  const bilan = X => X.p.querySelector('.se-scen').tous().map(e => e.textContent).filter(Boolean), texte = X => bilan(X).join(' | ').replace(/\s/g, ' ');
  const arrete = (X, m) => { const { E, avance } = X; E.ouvre(m); E.lance(m === 'r55' ? 'r55-arreter' : 'booster-arreter', false); avance(0.2); const S = E.scenario; let der = -1;
    for (let k = 0; k < 3000 && !S.fini; k++) { const e = S.def.etapes[S.i]; if (!e.attente && der !== S.i) { der = S.i; E.action(e.cmd); } avance(0.5); } assert.ok(S.fini, S.def.etapes[S.i]?.titre); return S; };
  // en service, puis surcompresseur et R-55 arrêtés dans l'ordre
  const X = panneau(); enMarche(X, 'surcompresseur'); const S = arrete(X, 'surcompresseur');
  assert.deepEqual(S.resultat, { score: 100, fautes: [], demo: false }); assert.ok(X.E.etats.surcompresseur.p < 1 && X.E.etats.surcompresseur.ligne > 250);
  assert.match(texte(X), /Aucune faute : séquence complète\. \| Attention : le boyau vers la foreuse et le boyau qui vient du R-55 sont encore pleins d'air sous pression\. .*N'y touchez pas avant 0 psi/);
  arrete(X, 'r55'); assert.match(texte(X), /Attention : le boyau après la vanne de sortie est encore plein d'air sous pression\. Une vanne fermée ne vide rien/);
  // le vérifier ensuite : regardé, pas touché
  X.E.action('v_boyaux'); assert.match(X.dits.at(-1), /encore plein d'air\. Regardez-le sans y toucher/);
  // sortie HP jamais ouverte et R-55 arrêté vide : les boyaux sont vides, la phrase d'avant reste vraie
  const Y = panneau(), { E, avance } = Y; E.ouvre('r55'); E.action('cadenas'); E.lance('r55-arreter', false); avance(0.2); arrete(Y, 'r55');
  assert.match(texte(Y), /séquence complète et sécuritaire/); assert.doesNotMatch(texte(Y), /encore plein/);
  // aucun texte ne dit OÙ vider le boyau : aucun document ne le montre
  assert.doesNotMatch(texte(X), /purgez (le boyau|à)|robinet|raccord de purge/i);
});

// JC-A09 : le texte disait « au moins 80 psi », la faute ne comptait que sous 70
test('surcompresseur : un seul seuil d\'entrée, le même dans l\'étape, le message et la faute ; le panneau ouvert dit que les valeurs sont des exemples', () => {
  const lire = BOOSTER.scenarios[0].etapes.find(e => /pression d'entrée/.test(e.titre)), dit = +/au moins (\d+) psi/.exec(lire.titre)[1];
  const faute = pe => { const s = { ...BOOSTER.etat0(), tour: true, cadenas: false, sect: true, entree: 1, pe }; return BOOSTER.agir(s, 'demarrer', { arriveeR55: pe }).faute?.texte; };
  for (const pe of [0, 69, 71, 75, 79]) { assert.match(faute(pe) || '', new RegExp(`au moins ${dit} psi`), `${pe} psi`); assert.ok(!lire.fait({ pe }), `${pe} psi`); }
  // au cadran, 79,6 psi se lit « 80 psi » : ni faute, ni attente
  for (const pe of [79.6, 80, 95]) { assert.equal(faute(pe), undefined, `${pe} psi`); assert.ok(lire.fait({ pe })); }
  assert.match(panneau().p.innerHTML.replace(/\s/g, ' '), /class="se-cadrans"><\/div> *<p class="aide"[^>]*>Valeurs d'exemple : suivez la plaque de la machine\.<\/p>/);
});
