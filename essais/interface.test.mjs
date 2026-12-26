// Essais de l'interface selon l'appareil (v71) : node --test essais/interface.test.mjs
//  - console de pilotage (js/console-echelle.js) : disposition et tailles selon l'écran, inscriptions des touches, consigne ;
//  - menu pendant le chargement (js/demarrage.js) : l'activité touchée est retenue, annulée d'un second toucher, lancée
//    une seule fois quand le chantier est prêt ; échec du chargement ; carte graphique qui lâche.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as THREE from '../vendor/three.module.min.js';
import { CIBLE, TOUCHES12, formeConsole, inclinaison, inscription, nommeTouches, sansClavier, visee, visees } from '../js/console-echelle.js';
import { nomActivite, texteAttente, installeDemarrage } from '../js/demarrage.js';

// [largeur, hauteur, tactile, disposition attendue]
const ECRANS = [
  [568, 320, 1, 'paysage'], [640, 300, 1, 'paysage'], [658, 320, 1, 'paysage'], [740, 360, 1, 'paysage'], [780, 280, 1, 'paysage'], [800, 360, 1, 'paysage'], [844, 390, 1, 'paysage'], [932, 430, 1, 'paysage'],
  [320, 658, 1, 'portrait'], [360, 640, 1, 'portrait'], [360, 740, 1, 'portrait'], [390, 844, 1, 'portrait'], [412, 915, 1, 'portrait'], [600, 960, 1, 'portrait'], [480, 480, 1, 'portrait'],
  [712, 1138, 1, 'haute'], [768, 1024, 1, 'haute'], [800, 1280, 1, 'haute'],
  [1024, 768, 1, 'large'], [1138, 712, 1, 'large'], [1280, 800, 1, 'large'],
  [1000, 520, 0, 'large'], [1280, 720, 0, 'large'], [1366, 650, 0, 'large'], [1560, 590, 0, 'large'], [1920, 1080, 0, 'large'],
];

test('console : une disposition par écran, jamais une réduction (touches et inscriptions gardent leur taille)', () => {
  for (const [l, h, t, forme] of ECRANS) for (const grand of [false, true]) {
    const f = formeConsole({ l, h, tactile: !!t, grand }), ou = `${l}×${h}${grand ? ' texte grand' : ''}`;
    assert.equal(f.forme, forme, ou);
    // au doigt : chaque touche du clavier 12 fait au moins 44 points ; la version 79 en donnait 18 à 44 (820 points réduits)
    // (téléphone de 320 points tenu droit : 48 ; ordinateur : la souris n'en demande pas tant, mais elles les font aussi)
    assert.ok(f.touche >= CIBLE, `${ou} : touche de ${f.touche.toFixed(1)}`);
    assert.ok(f.joy >= 2 * CIBLE - 4, `${ou} : joystick de ${f.joy.toFixed(0)}`);
    // lisible : 12 points et plus au téléphone et à l'ordinateur, 14 et plus sur tablette
    assert.ok(f.texte >= (t && (forme === 'large' || forme === 'haute') ? 14 : 12), `${ou} : texte de ${f.texte}`);
    assert.equal(!!f.basse, forme === 'large' && h < 700, `${ou} : fenêtre basse`);
    if (grand) assert.ok(f.texte > formeConsole({ l, h, tactile: !!t }).texte, `${ou} : « Texte : grand » ne change rien`);
  }
});

test('vue du pilotage : la coche à la table tombe à la hauteur demandée, à tous les écrans, même vue de côté', () => {
  const coche = new THREE.Vector3(2.1, 0.9, 0.2);
  for (const [l, h] of ECRANS) for (const part of [0.36, 0.5, 0.75]) for (const oeil of [new THREE.Vector3(4.3, 1.95, 0.4), new THREE.Vector3(3.6, 2.05, -2.1)]) {
    const cam = new THREE.PerspectiveCamera(68, l / h, 0.05, 60), v = visee(oeil, new THREE.Vector3(2.0, 1.2, -0.15), coche, part, cam.fov);
    cam.rotation.order = 'YXZ'; cam.rotation.set(v.tangage, v.lacet, 0); cam.position.copy(oeil); cam.updateMatrixWorld();
    const y = (1 - coche.clone().project(cam).y) / 2;
    assert.ok(Math.abs(y - part) * h < 0.5, `${l}×${h} : la coche est à ${Math.round(y * h)} points, ${Math.round(part * h)} demandés`);
  }
});

test('console : téléphone à l\'horizontale, les deux moitiés laissent la scène libre entre elles', () => {
  for (const [l, h, , forme] of ECRANS.filter(e => e[3] === 'paysage')) {
    const f = formeConsole({ l, h, tactile: true }), milieu = l - 2 * f.cote;
    assert.ok(milieu >= 0.58 * l, `${l}×${h} : ${milieu} points libres au milieu`);
    // colonnes : sélecteur ou E-STOP (140 points) au-dessus du joystick et de ses deux décalques, le tout dans la hauteur
    assert.ok(140 + f.joy + 2 * (1.15 * 12 + 4) + 12 <= h - 8 + 26, `${l}×${h} : colonne trop haute`);
  }
});

test('console : encoche et barre de gestes comptées', () => {
  const sans = formeConsole({ l: 800, h: 360, tactile: true }), avec = formeConsole({ l: 800, h: 360, tactile: true, marges: { gauche: 40, bas: 16 } });
  assert.ok(avec.touche < sans.touche); assert.ok(avec.joy <= sans.joy);
  assert.equal(formeConsole({ l: 760, h: 1000, tactile: true, marges: { gauche: 40, droite: 40 } }).forme, 'portrait');   // 680 points utiles
  // une fenêtre carrée ou haute n'est jamais en deux moitiés
  assert.notEqual(formeConsole({ l: 480, h: 480, tactile: true }).forme, 'paysage');
  assert.notEqual(formeConsole({ l: 400, h: 481, tactile: true }).forme, 'paysage');
});

test('inscriptions du clavier 12 : la même fonction que celle que la touche commande (js/pilotage.js)', async () => {
  register('./carte-import.mjs', import.meta.url);   // « three » : la copie servie avec le jeu
  const { FONCTIONS } = await import('../js/pilotage.js'), mots = t => t.toLowerCase().split(/[ :]+/).filter(Boolean);
  for (const mode of ['forage', 'miseEnPlace']) for (let i = 0; i < 6; i++) for (const r of [0, 1]) {
    const commande = mots(r ? FONCTIONS[mode][i].bas : FONCTIONS[mode][i].haut), [nom, ...actions] = TOUCHES12[mode][i];
    const ecrit = mots(`${nom} ${actions[r]}`).filter(m => commande.some(c => /[↑↓]/.test(c)) || !/^[↑↓]$/.test(m));   // flèche en plus du mot : seulement sur la touche
    for (const m of ecrit) assert.ok(commande.includes(m), `${mode}, colonne ${i + 1} : « ${m} » n'est pas dans « ${commande.join(' ')} »`);
    assert.ok(inscription(mode, i, r).startsWith(nom + ' ') && inscription(mode, i, r).length > nom.length + 1);
  }
  assert.equal(inscription('forage', 5, 0), 'Slips fermer'); assert.equal(inscription('miseEnPlace', 5, 1), 'Extension ↓');
});

test('consigne : les touches sont nommées par leur inscription, plus jamais par leur place', async () => {
  const cas = [
    ['fermez les slips (clavier 12, colonne 6 en haut, touche 6).', 'fermez les slips (touche « Slips fermer », ou 6 au clavier).', 'fermez les slips (touche « Slips fermer »).'],
    ['Ouvrez les slips (colonne 6 en bas, Maj+6) : le train pend à la tête.', 'Ouvrez les slips (touche « Slips ouvrir », ou Maj+6 au clavier) : le train pend à la tête.', 'Ouvrez les slips (touche « Slips ouvrir ») : le train pend à la tête.'],
    ['Mât couché. Mode SET-UP : relevez le mât (clavier 12, colonne 4 en haut, touche 4).', 'Mât couché. Mode SET-UP : relevez le mât (touche « Mât relever », ou 4 au clavier).', 'Mât couché. Mode SET-UP : relevez le mât (touche « Mât relever »).'],
    ['Démarrez le groupe hydraulique : bouton vert du clavier 8 (touche 0), joysticks au neutre.', 'Démarrez le groupe hydraulique : touche verte « START » (touche 0), joysticks au neutre.', 'Démarrez le groupe hydraulique : touche verte « START », joysticks au neutre.'],
    ['Pivot (colonne 5) et glissière (colonne 3) ; stingers (colonnes 1 et 2) appuient le mât.', 'Pivot et glissière ; stingers appuient le mât.', 'Pivot et glissière ; stingers appuient le mât.'],
    ['Ouvrez l\'air (clavier 12, colonne 1).', 'Ouvrez l\'air.', 'Ouvrez l\'air.'],
    ['Montez le train de 0,42 m : joystick gauche vers le haut.', 'Montez le train de 0,42 m : joystick gauche vers le haut.', 'Montez le train de 0,42 m : joystick gauche vers le haut.'],
  ];
  for (const [t, ordi, doigt] of cas) { assert.equal(nommeTouches(t), ordi); assert.equal(nommeTouches(sansClavier(t)), doigt); }
  // toutes les phrases de js/piloter.js et de js/pilotage.js qui citent une place : aucune n'en garde
  const { readFile } = await import('node:fs/promises');
  let citees = 0;
  for (const f of ['piloter.js', 'pilotage.js']) {
    const src = (await readFile(new URL('../js/' + f, import.meta.url), 'utf8')).replace(/^\s*\/\/.*$/gm, '');
    for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\\n]|\\.)*)`/g)) {
      const t = (m[1] ?? m[2]).replace(/\\'/g, '\''); if (!/colonnes? \d|clavier (8|12)/.test(t)) continue; citees++;
      for (const u of [nommeTouches(t), nommeTouches(sansClavier(t))]) { assert.doesNotMatch(u, /colonnes? \d|clavier (8|12)/, u); assert.doesNotMatch(u, / {2}| [,.)]|\(\)|\( /, u); }
    }
  }
  assert.ok(citees >= 9, `${citees} phrases citent une touche par sa place`);
});

test('consigne du pilotage sur écran tactile : sans les rappels de clavier', () => {
  const cas = [
    ['Arrêt d\'urgence enfoncé. Touchez le bouton rouge (ou Espace) pour le tirer, puis redémarrez le groupe.', 'Arrêt d\'urgence enfoncé. Touchez le bouton rouge pour le tirer, puis redémarrez le groupe.'],
    ['Démarrez le groupe hydraulique : bouton vert du clavier 8 (touche 0), joysticks au neutre.', 'Démarrez le groupe hydraulique : bouton vert du clavier 8, joysticks au neutre.'],
    ['Mât couché. Mode SET-UP : relevez le mât (clavier 12, colonne 4 en haut, touche 4).', 'Mât couché. Mode SET-UP : relevez le mât (clavier 12, colonne 4 en haut).'],
    ['descendez l\'extension pour poser le pied au sol (colonne 6 en bas, Maj+6).', 'descendez l\'extension pour poser le pied au sol (colonne 6 en bas).'],
    ['fermez les slips (clavier 12, colonne 6 en haut, touche 6). Passez d\'abord en mode Drilling (touche M).', 'fermez les slips (clavier 12, colonne 6 en haut). Passez d\'abord en mode Drilling.'],
    ['Montez le train de 0,42 m : joystick gauche vers le haut (W), jusqu\'à ce que le joint arrive à la table.', 'Montez le train de 0,42 m : joystick gauche vers le haut, jusqu\'à ce que le joint arrive à la table.'],
    ['Un coup bref de rotation inverse (joystick droit vers le bas, ↓) casse le joint du saver sub, puis relâchez.', 'Un coup bref de rotation inverse (joystick droit vers le bas) casse le joint du saver sub, puis relâchez.'],
    ['Tige posée dans la table. Un coup bref de rotation inverse (↓) casse le joint du saver sub, puis relâchez.', 'Tige posée dans la table. Un coup bref de rotation inverse casse le joint du saver sub, puis relâchez.'],
    ['Rotation inverse : joystick droit vers le bas (↓). La tête dévisse le joint tige sur tige, l\'avance suit le filet.', 'Rotation inverse : joystick droit vers le bas. La tête dévisse le joint tige sur tige, l\'avance suit le filet.'],
    ['Faites signe à l\'aide-foreur (bouton jaune de cette consigne, ou touche G).', 'Faites signe à l\'aide-foreur (bouton jaune de cette consigne).'],
    ['joystick gauche vers le bas (S), ou avance rapide (colonne 4 en haut, touche 4). Encore 0,31 m.', 'joystick gauche vers le bas, ou avance rapide (colonne 4 en haut). Encore 0,31 m.'],
    ['Rotation avant lente (joystick droit vers le haut, ↑) : elle se visse.', 'Rotation avant lente (joystick droit vers le haut) : elle se visse.'],
    // rien à retirer : inchangé (parenthèses utiles, flèches hors parenthèses)
    ['Pivot (colonne 5) et glissière (colonne 3) règlent l\'angle et la place du trou.', 'Pivot (colonne 5) et glissière (colonne 3) règlent l\'angle et la place du trou.'],
    ['Ensuite, montez le train d\'une longueur de tige (5 pi).', 'Ensuite, montez le train d\'une longueur de tige (5 pi).'],
    ['L\'aide-foreur travaille à la tige : ne touchez à aucune commande.', 'L\'aide-foreur travaille à la tige : ne touchez à aucune commande.'],
  ];
  for (const [avant, apres] of cas) assert.equal(sansClavier(avant), apres);
});

// toutes les consignes du jeu, telles qu'écrites dans js/piloter.js : aucune ne garde un rappel de clavier, aucune ne
// perd autre chose (ni parenthèse orpheline, ni double espace, ni ponctuation collée)
test('consignes de js/piloter.js : plus aucun rappel de clavier après passage, texte toujours propre', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../js/piloter.js', import.meta.url), 'utf8');
  const debut = src.indexOf('function conseil()'), fin = src.indexOf('// ---------- chaque image', debut);
  assert.ok(debut > 0 && fin > debut);
  const corps = src.slice(debut, fin).replace(/^\s*\/\/.*$/gm, '');   // sans les lignes de commentaire (une apostrophe y ouvrirait une fausse chaîne)
  const textes = [...corps.matchAll(/'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map(m => (m[1] ?? m[2]).replace(/\\'/g, '\'')).filter(t => t.length > 12);
  assert.ok(textes.length >= 30, `${textes.length} textes lus`);
  let retouches = 0;
  for (const t of textes) {
    const r = sansClavier(t);
    assert.doesNotMatch(r, /touche [0-9A-Z]\b|Maj\+|Espace|\((?:W|S|↑|↓)\)|, [↑↓]\)/, r);
    assert.doesNotMatch(r, / {2}| [,.)]|\(\)|\( /, r);
    // parenthèses : le même écart qu'avant (un morceau de phrase peut en laisser une ouverte pour la suite)
    const ecart = x => (x.match(/\(/g) || []).length - (x.match(/\)/g) || []).length;
    assert.equal(ecart(r), ecart(t), r);
    if (r !== t) retouches++;
  }
  assert.ok(retouches >= 10, `${retouches} consignes retouchées`);
});

// JC-A29 : le nombre de tours d'un filet vient d'un calcul, aucun manuel fourni ne le donne : l'écran montre où en est le filet, en pourcentage
test('aucun texte du jeu ne dit en combien de tours un filet se dévisse ; un filet engagé se lit en pourcentage', async () => {
  const { readdir, readFile } = await import('node:fs/promises'), racine = new URL('../js/', import.meta.url);
  const fichiers = (await readdir(racine, { recursive: true })).filter(f => f.endsWith('.js')); assert.ok(fichiers.length > 60, `${fichiers.length} fichiers lus`);
  for (const f of fichiers) (await readFile(new URL(f, racine), 'utf8')).split('\n').forEach((l, i) => {
    const code = l.replace(/^\s*(?:\/\/|\/?\*).*$/, '').replace(/\s\/\/ .*$/, '');   // sans les commentaires
    assert.doesNotMatch(code, /(?:\d|\$\{TOURS\}|TOURS \+ ')\s*tours\b|tours (?:vissés )?sur \$|\/ \$\{TOURS\}/, `js/${f}, ligne ${i + 1}`);
  });
  const { visseA, TOURS } = await import('../js/cycle.js');
  assert.deepEqual([0, TOURS / 2, TOURS * 0.999, TOURS, -1, TOURS + 1].map(visseA), ['vissé à 0 %', 'vissé à 50 %', 'vissé à 99 %', 'vissé à 100 %', 'vissé à 0 %', 'vissé à 100 %']);
  for (const e of [1, 2, 3, 4, 5, 6].map(k => k * TOURS / 10)) assert.equal(visseA(e), `vissé à ${Math.round(100 * e / TOURS)} %`);
});

// la commande que chaque consigne demande est cerclée sur la console, et son inscription dit bien la même chose
test('consignes de js/piloter.js : la commande nommée est cerclée sur la console (essai sur toutes)', async () => {
  const { readFile } = await import('node:fs/promises'), lit = f => readFile(new URL('../js/' + f, import.meta.url), 'utf8');
  const src = await lit('piloter.js'), debut = src.indexOf('function conseil()'), corps = src.slice(debut, src.indexOf('// ---------- chaque image', debut)).replace(/^\s*\/\/.*$/gm, '');
  // première phrase de chaque « return [… » : celle que la consigne affiche en gros
  const textes = [...corps.matchAll(/return \[(?:'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`)/g)].map(m => (m[1] ?? m[2]).replace(/\\'/g, '\'').replace(/\$\{d > 0 [^}]*\}(?= le train)/, 'Montez').replace(/\$\{d > 0 [^}]*\}/, 'vers le haut (W)'));
  assert.ok(textes.length >= 20, `${textes.length} consignes lues`);
  let cerclees = 0;
  for (const t of textes) for (const u of [t, sansClavier(t)]) {   // clavier ou écran tactile : même commande
    const mode = /Mode SET-UP/.test(t) ? 'miseEnPlace' : 'forage', L = visees(u, mode), nomme = /colonne \d en|joystick (gauche|droit)|bouton (rouge|vert)|Continuez la rotation|coup bref de rotation inverse/.test(t);
    assert.equal(L.length > 0, nomme, t); assert.deepEqual(visees(u, mode), visees(t, mode));
    if (!nomme) continue; cerclees++;
    if (!/bouton (rouge|vert)/.test(t)) assert.deepEqual(visees(u, 'chenilles'), ['mode:' + mode], 'en TRAM, le mode d\'abord : ' + t);
    for (const x of L) { const [k, i, r] = x.split(':'); if (k !== '12') continue; const dit = inscription(mode, +i, +r).toUpperCase();
      const attendu = /slips/.test(t) && +i === 5 && mode === 'forage' ? /^SLIPS/ : /relevez le mât/.test(t) ? /MÂT RELEVER/ : /descendez l'extension/.test(t) ? /EXTENSION ↓/ : /rentrez le stinger bas/.test(t) ? /STINGER BAS ↑/ : /avance rapide/.test(t) ? /AVANCE RAPIDE ↓/
        : /^Fermez l'air/.test(t) ? /^AIR OFF/ : /^Fermez l'eau/.test(t) ? /^EAU OFF/ : /Ouvrez l'eau/.test(t) ? /^EAU ON/ : /^Arrêtez la pompe à eau/.test(t) ? /^POMPE À EAU OFF/ : null;
      assert.ok(attendu, 'consigne sans vérification : ' + t); assert.match(dit, attendu, t); }
  }
  assert.ok(cerclees >= 24, `${cerclees} consignes cerclées`);
  assert.deepEqual(visees('Démarrez le groupe hydraulique : bouton vert du clavier 8, joysticks au neutre.', 'chenilles'), ['8:3:0']);
  assert.deepEqual(visees('Saver sub vissé. Ouvrez les slips (colonne 6 en bas) : le train pend à la tête.', 'forage'), ['12:5:1']);
  assert.deepEqual(visees('Train suspendu à la tête. Montez-le jusqu\'à la coche suivante, ou forez : air ON, eau ON, rotation avant, avance vers le bas.', 'forage'), []);
});

test('message bref : le temps de le lire, et une faute attend qu\'on touche', async t => {
  register('./carte-import.mjs', import.meta.url);
  const { Jeu, dureeMessage } = await import('../js/jeu.js');
  assert.equal(dureeMessage('Groupe hydraulique en marche.', 1800), 3000);                       // 3 s au moins
  assert.equal(dureeMessage('Sortez de la zone du mât : personne à moins de 1,5 m.', 2600), 4800);  // 12 mots (« : » n'en est pas un)
  assert.equal(dureeMessage('Bref.', 7000), 7000);                                              // jamais moins que demandé
  const el = { hidden: true, lignes: [], append(l) { this.lignes.push(l); }, classList: { toggle() { } } }, ecoutes = new Map(), lus = () => el.lignes.map(l => l.textContent.replace(/[\u00a0\u202f]/g, ' '));
  const avant = [globalThis.document, globalThis.addEventListener, globalThis.removeEventListener];
  globalThis.document = { querySelector: () => el, createElement: () => ({ remove() { el.lignes.splice(el.lignes.indexOf(this), 1); } }) };
  globalThis.addEventListener = (e, f) => ecoutes.set(e, f); globalThis.removeEventListener = e => ecoutes.delete(e);
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] }); const passe = ms => t.mock.timers.tick(ms), touche = () => ecoutes.get('pointerdown')?.();
  const jeu = Object.create(Jeu.prototype);
  jeu.toast('Groupe hydraulique arrêté.', 1800); passe(2900); assert.equal(el.hidden, false); passe(200); assert.equal(el.hidden, true);
  const faute = '⚠ Forage sans eau : poussière de silice. Ouvrez l\'eau.';   // 8 mots : 3,2 s
  jeu.toast(faute, 1000); passe(3000); assert.equal(ecoutes.size, 0);   // pas encore lue : un toucher ne l'efface pas
  passe(600000); assert.equal(el.hidden, false, 'une faute disparaît toute seule');
  touche(); assert.equal(el.hidden, true); assert.equal(ecoutes.size, 0);
  // deux messages de suite : l'un sous l'autre, le premier garde sa durée, et celle du second commence après
  jeu.toast('Consigne.', 4200); jeu.toast('Conseil.', 4200); assert.deepEqual(lus(), ['Consigne.', 'Conseil.']);
  passe(4100); assert.deepEqual(lus(), ['Consigne.', 'Conseil.']); passe(200); assert.deepEqual(lus(), ['Conseil.']);
  passe(4000); assert.deepEqual(lus(), ['Conseil.']); passe(200); assert.equal(el.hidden, true);
  // une faute qui attend un toucher : un message ordinaire se met dessous, il ne la chasse pas
  jeu.toast(faute); passe(5000); jeu.toast('Tige rangée au rack.'); assert.deepEqual(lus(), [faute, 'Tige rangée au rack.']);
  jeu.toast('Coche à la table.'); assert.deepEqual(lus(), [faute, 'Tige rangée au rack.', 'Coche à la table.']);
  jeu.toast('Slips fermés.'); assert.deepEqual(lus(), [faute, 'Coche à la table.', 'Slips fermés.'], 'trois messages au plus, la faute reste');
  passe(60000); assert.deepEqual(lus(), [faute]); jeu.toast('Slips ouverts.'); touche(); assert.deepEqual(lus(), ['Slips ouverts.']); assert.equal(ecoutes.size, 0);
  // redit : le même message repart du début, sans se doubler
  passe(2900); jeu.toast('Slips ouverts.'); assert.deepEqual(lus(), ['Slips ouverts.']); passe(2900); assert.equal(el.hidden, false); passe(200); assert.equal(el.hidden, true);
  // une faute qui n'est plus vraie (« Vous êtes à 1,4 m du mât », puis on recule) part quand le message suivant le dit
  jeu.toast(faute); jeu.toast('⚠ Vous êtes à 1,4 m du mât : le foreur arrête tout.', 4200); passe(1000); jeu.toast('Zone du mât libre : le foreur reprend.', 2600, /Vous êtes à .* m du mât/);
  assert.deepEqual(lus(), [faute, 'Zone du mât libre : le foreur reprend.']); passe(60000); touche(); assert.equal(el.hidden, true); assert.equal(ecoutes.size, 0);
  // au menu : la réponse au dernier bouton touché, seule (deux « Touchez encore… » couvraient la moitié du menu au téléphone)
  jeu.toast('Touchez encore « Mât couché ».', 8000); jeu.toast('Touchez encore « Train dans le trou ».', 8000, /./); assert.deepEqual(lus(), ['Touchez encore « Train dans le trou ».']); passe(8100); assert.equal(el.hidden, true);
  // on change d'activité : les messages de celle qu'on quitte partent, lus ou non (« Cinq erreurs se cachent… » cachait la consigne de la console)
  jeu.toast('Cinq erreurs se cachent dans ce chantier.'); jeu.toast(faute); passe(9000); jeu.toast('Rien d\'anormal ici.'); jeu.oublieMessages();
  assert.equal(el.hidden, true); assert.deepEqual(lus(), []); assert.equal(ecoutes.size, 0); passe(60000); assert.equal(el.hidden, true);
  // toucher le message l'enlève après une seconde (il peut couvrir un bouton) ; pas une faute qu'on n'a pas eu le temps de lire
  jeu.toast(faute); jeu.toast('Slips fermés.', 9000); passe(500); el.onclick(); assert.deepEqual(lus(), [faute, 'Slips fermés.']);
  passe(700); el.onclick(); assert.deepEqual(lus(), [faute]); passe(9000); touche(); assert.equal(el.hidden, true);
  // téléphone couché : deux messages au plus, et la faute reste
  globalThis.innerHeight = 360; jeu.toast(faute); jeu.toast('Tige rangée au rack.'); jeu.toast('Coche à la table.'); assert.deepEqual(lus(), [faute, 'Coche à la table.']); delete globalThis.innerHeight;
  passe(90000); touche(); assert.equal(el.hidden, true);
  [globalThis.document, globalThis.addEventListener, globalThis.removeEventListener] = avant;
  const { readFile } = await import('node:fs/promises'), main = await readFile(new URL('../js/main.js', import.meta.url), 'utf8'), vide = 'jeu.oublieMessages(); ';
  for (const d of ["b.onclick = () => { " + vide, 'onMenu: () => { ' + vide + 'jeu.accueil()', vide + 'enTransport = transport', vide + "jeu.mode = 'entretien'", vide + "jeu.mode = 'ordonner'", vide + 'if (!pil.ouvre(transport))', vide + 'if (!pil.ouvre(false, true))']) assert.equal(main.split(d).length, 2, d);
  for (const d of ['auMenu = (t, ms) => jeu.toast(t, ms, /./)', 'auMenu(`Pas de réseau', "'avertir') auMenu(`", 'toast: auMenu,', 'Jeu.prototype.toast.call(window.__cubex.jeu || avantJeu, t, ms, /./)']) assert.equal(main.split(d).length, 2, d);
});

test('bilans de « Repérer » et du pilotage : le pied reste au bas de la fenêtre, le texte défile derrière lui', async () => {
  const { readFile } = await import('node:fs/promises');
  const [html, pil] = await Promise.all(['index.html', 'js/piloter.js'].map(f => readFile(new URL('../' + f, import.meta.url), 'utf8')));
  for (const [css, pied] of [[html, '#bilan .pied'], [pil, '#pil-bilan .bas']]) {
    const regle = css.slice(css.indexOf(pied + ' {')).match(/\{ (.*?) \}/)[1];
    assert.match(regle, /position: sticky; bottom: 0;/, pied);
    assert.match(regle, /background: var\(--panneau\);/, `${pied} : le texte se lirait au travers`);
  }
  // sans marge sous le pied : le texte y passerait
  assert.match(html, /#bilan \.panneau \{ padding-bottom: 0;/); assert.match(pil, /#pil-bilan \.panneau \{[^}]*overflow: auto; padding: 0 18px; \}/);
  assert.match(pil, /bas\.append\(suite, pied\); carte\.append\(contenu, bas\);/, 'tous les boutons du bilan sont dans ce pied');
});

test('rien ne se pose sur ce qu\'on touche ni ne coupe ce qu\'on lit : lien Unreal, boutons du chariot, ligne d\'état de la console', async () => {
  const { readFile } = await import('node:fs/promises');
  const [html, con] = await Promise.all(['index.html', 'js/console.js'].map(f => readFile(new URL('../' + f, import.meta.url), 'utf8')));
  assert.match(html, /body\.pilote #lien-unreal \{ display: none; \}/, 'un clic à côté d\'une commande ferait quitter la partie');
  assert.match(html, /body:has\(#info-chariot:not\(\[hidden\]\)\) :is\(#btn-boyau, #btn-chariot\) \{ display: none; \}/, 'un bouton jaune couvrirait la fiche du chariot');
  assert.match(con, /@container \(max-width: 572px\) \{ #console-ip67\[data-forme=paysage\] \.ip-mini \{ height: 36px; \} \}/, 'téléphone couché : la ligne d\'état passe sur deux rangs');
});

test('écran de la console : une alarme y tient en une ligne (son titre), la console ne bouge pas sous les doigts', async () => {
  const { readFile } = await import('node:fs/promises'), src = (await readFile(new URL('../js/pilotage.js', import.meta.url), 'utf8')).replace(/^\s*\/\/.*$/gm, '');
  let n = 0;
  for (const m of src.matchAll(/alarme\(('[a-z]+')(?: \+ \w+)?, ([^\n]*)/g)) for (const x of m[2].matchAll(/'((?:[^'\\]|\\.){14,})'|`((?:[^`\\]|\\.){14,})`/g)) {
    const titre = nommeTouches(sansClavier((x[1] ?? x[2]).replace(/\\'/g, '\''))).split(' : ')[0]; n++;
    assert.ok(titre.length <= 44, `${titre.length} signes : ${titre}`);   // écran de la console sur tablette de 1280 points : 46 signes
  }
  assert.ok(n >= 25, `${n} alarmes`);
});

test('repère d\'entretien : son nom ne sort jamais de l\'écran', async () => {
  register('./carte-import.mjs', import.meta.url);
  const { placeNom } = await import('../js/entretien.js');
  for (const W of [320, 360, 390, 740, 1280]) for (const long of [60, 130, 210, 300]) for (let x = 0; x <= W; x += 5) {
    const n = placeNom(x, W, long), large = Math.min(n.max, long);
    // du bord du disque à celui du nom, dans l'écran (sauf un nom de 80 points au moins sur un écran où rien ne tient)
    if (n.gauche) assert.ok(x - 22 - large >= 0, `${W} : ${x}, ${long}`); else assert.ok(x + 22 + large <= W || n.max === 80, `${W} : ${x}, ${long}`);
    assert.ok(n.max * n.lignes >= long);
  }
  assert.deepEqual(placeNom(100, 1280, 210), { gauche: false, max: 1154, lignes: 1 });       // de la place à droite : comme avant
  assert.equal(placeNom(330, 360, 210).gauche, true); assert.equal(placeNom(180, 360, 240).lignes, 2);
});

// ---------- faux éléments de page, juste ce que demarrage.js touche ----------
class Faux {
  constructor(nom, attrs = {}) {
    this.nom = nom; this.hidden = false; this.disabled = false; this.textContent = ''; this.style = {}; this.enfants = []; this.parent = null;
    this.ecoutes = []; this.clics = 0; this.classes = new Set(); this.nodeType = 1; this.nodeName = nom.toUpperCase();
    Object.assign(this, attrs);
    this.classList = { add: c => this.classes.add(c), remove: c => this.classes.delete(c), contains: c => this.classes.has(c) };
    for (const c of (attrs.classe || '').split(' ').filter(Boolean)) this.classes.add(c);
  }
  ajoute(...e) { for (const x of e) { x.parent = this; this.enfants.push(x); } return this; }
  get childNodes() { return this.enfants; }
  tous() { return this.enfants.flatMap(e => e.tous ? [e, ...e.tous()] : []); }
  contains(e) { for (let v = e; v; v = v.parent) if (v === this) return true; return false; }
  correspond(sel) {
    return sel.split(',').map(s => s.trim()).some(s => s === 'button' ? this.nom === 'button' : s === '[role=button]' ? this.role === 'button'
      : s.startsWith('.') ? this.classes.has(s.slice(1)) : s.startsWith('#') ? this.id === s.slice(1) : this.nom === s);
  }
  closest(sel) { for (let v = this; v; v = v.parent) if (v.correspond?.(sel)) return v; return null; }
  querySelectorAll(sel) { return this.tous().filter(e => e.correspond(sel)); }
  querySelector(sel) { const dernier = sel.trim().split(/\s+/).at(-1); return this.querySelectorAll(dernier)[0] || null; }
  addEventListener(t, f) { this.ecoutes.push({ t, f }); }
  removeEventListener(t, f) { this.ecoutes = this.ecoutes.filter(x => x.f !== f); }
  click() { this.clics++; }
  // un toucher : passe par les écouteurs posés en capture sur un ancêtre ; s'il n'est pas arrêté, le bouton reçoit le clic
  touche() {
    let arrete = false;
    const e = { target: this, preventDefault() { }, stopPropagation() { arrete = true; } };
    for (let v = this.parent; v; v = v.parent) for (const x of [...v.ecoutes]) if (x.t === 'click') x.f(e);
    if (!arrete) this.click();
    return !arrete;
  }
}
const texte = t => ({ nodeType: 3, nodeName: '#text', textContent: t });
function page() {
  const tuile = (id, nom, desc, classe = '') => new Faux('button', { id, classe }).ajoute(texte(nom), new Faux('small', { textContent: desc }));
  const visite = tuile('btn-visite', 'Visiter librement', 'Le chantier conforme, sans erreur.', 'sec');
  const reperer = tuile('btn-reperer', 'Repérer les erreurs', 'Cinq erreurs cachées.');
  const forage = new Faux('button', { id: 'btn-piloter-forage' }).ajoute(texte('Train dans le trou'));
  const transport = new Faux('button', { id: 'btn-piloter-transport', classe: 'sec' }).ajoute(texte('Mât couché'), new Faux('span', { classe: 'long', textContent: ' (transport)' }));
  const piloter = new Faux('div', { id: 'btn-piloter', role: 'button', classe: 'piloter' })
    .ajoute(new Faux('b', { textContent: 'Piloter la Cubex' }), new Faux('small', { textContent: 'Vraies commandes.' }), new Faux('span', { classe: 'depart' }).ajoute(forage, transport));
  const choix = new Faux('div', { classe: 'choix' }).ajoute(reperer, visite, piloter);
  const barreMenu = new Faux('i'), etatTxt = new Faux('span', { id: 'accueil-charge-txt' });
  const oui = new Faux('button', { id: 'accueil-charge-oui', hidden: true });
  const etat = new Faux('div', { id: 'accueil-charge', hidden: true }).ajoute(etatTxt, oui, new Faux('div', { classe: 'barre' }).ajoute(barreMenu));
  const horsLigne = new Faux('button', { id: 'btn-hors-ligne' }).ajoute(texte('Hors ligne'));
  const accueil = new Faux('div', { id: 'accueil', hidden: true }).ajoute(etat, choix, horsLigne);
  const txt = new Faux('div', { id: 'charge-txt' }), barre = new Faux('i');
  const recharge = new Faux('button', { id: 'charge-recharge', hidden: true });
  const fond = new Faux('div', { id: 'chargement' }).ajoute(txt, new Faux('div', { id: 'barre' }).ajoute(barre), recharge);
  const reglages = { '#sel-texte': new Faux('select'), '#sel-son': new Faux('select'), '#chk-mesure': new Faux('input') };
  const table = { '#accueil': accueil, '#chargement': fond, '#accueil-charge': etat, '#accueil-charge-txt': etatTxt, '#accueil-charge-oui': oui, '#charge-txt': txt, '#barre i': barre, '#charge-recharge': recharge, ...reglages };
  globalThis.document = { querySelector: s => table[s] || null };
  return { accueil, fond, choix, etat, etatTxt, oui, recharge, barreMenu, txt, barre, visite, reperer, piloter, forage, transport, horsLigne, reglages };
}

test('nom d\'une activité du menu, sans sa description', () => {
  const p = page();
  assert.equal(nomActivite(p.visite), 'Visiter librement');
  assert.equal(nomActivite(p.piloter), 'Piloter la Cubex');
  assert.equal(nomActivite(p.forage), 'Piloter la Cubex, train dans le trou');
  assert.equal(nomActivite(p.transport), 'Piloter la Cubex, mât couché');   // sans la précision masquée sur petit écran
});

test('texte d\'attente', () => {
  assert.match(texteAttente('Chargement du chantier… 3 / 40.', ''), /^Chargement du chantier… 3 \/ 40\. Touchez déjà une activité : elle démarrera toute seule\.$/);
  assert.match(texteAttente('Chargement du chantier… 3 / 40.', 'Visiter librement'), /« Visiter librement » démarrera dès que le chantier sera prêt/);
  assert.match(texteAttente('', ''), /^Chargement du chantier…/);
});

test('menu pendant le chargement : affiché tout de suite, réglages inertes, progression aux deux endroits', () => {
  const p = page(), d = installeDemarrage();
  assert.equal(p.accueil.hidden, false); assert.equal(p.etat.hidden, false); assert.ok(p.fond.classes.has('fond'));
  for (const e of Object.values(p.reglages)) assert.equal(e.disabled, true);
  d.progres('Chargement du chantier… 12 / 40.', 0.3);
  assert.equal(p.txt.textContent, 'Chargement du chantier… 12 / 40.');
  assert.match(p.etatTxt.textContent, /^Chargement du chantier… 12 \/ 40\. Touchez déjà/);
  assert.equal(p.barre.style.width, '30%'); assert.equal(p.barreMenu.style.width, '30%');
  d.progres(null, 1);                                   // la barre seule
  assert.equal(p.barre.style.width, '100%'); assert.equal(p.txt.textContent, 'Chargement du chantier… 12 / 40.');
  d.progres('Préparation de l’affichage… shaders.');    // le texte seul
  assert.equal(p.barre.style.width, '100%'); assert.match(p.etatTxt.textContent, /^Préparation de l’affichage… shaders\./);
  d.progres(null, 7); assert.equal(p.barreMenu.style.width, '100%');   // bornée
});

test('premier chargement sur données cellulaires : la question reste à l\'écran jusqu\'au oui, une activité peut déjà être retenue', async () => {
  const p = page(); p.txt.textContent = 'Premier chargement : 63 Mo à télécharger, de préférence en Wi-Fi.';
  const d = installeDemarrage(); assert.match(p.etatTxt.textContent, /^Premier chargement : 63 Mo.* Touchez déjà une activité/);   // le poids est lu dans la page, avant tout
  let parti = false; const q = d.demande('Premier chargement : 63 Mo, sur vos données cellulaires.', 'Charger maintenant (63 Mo)'); q.reponse.then(() => { parti = true; });
  assert.equal(p.oui.hidden, false); assert.equal(p.oui.textContent, 'Charger maintenant (63 Mo)');
  p.visite.touche(); assert.equal(d.retenue, p.visite); assert.match(p.etatTxt.textContent, /données cellulaires\.$/, 'la question reste');
  await new Promise(r => setImmediate(r)); assert.equal(parti, false);
  p.oui.onclick(); await q.reponse; assert.equal(parti, true); assert.equal(p.oui.hidden, true); assert.match(p.etatTxt.textContent, /« Visiter librement » démarrera/);
  // appareil revenu en Wi-Fi : pas besoin de toucher
  const r = installeDemarrage().demande('…', 'Charger'); r.accepte(); await r.reponse; assert.equal(p.oui.hidden, true);
});

test('activité retenue pendant le chargement, lancée une fois quand le chantier est prêt', () => {
  const p = page(), d = installeDemarrage();
  assert.equal(p.visite.touche(), false);               // le toucher est retenu, le bouton ne reçoit rien
  assert.equal(p.visite.clics, 0); assert.ok(p.visite.classes.has('retenu')); assert.equal(d.retenue, p.visite);
  assert.match(p.etatTxt.textContent, /« Visiter librement » démarrera dès que le chantier sera prêt/);
  d.progres('Chargement du chantier… 20 / 40.', 0.5);   // la progression garde le nom retenu
  assert.match(p.etatTxt.textContent, /20 \/ 40\. « Visiter librement »/);
  p.reperer.touche();                                   // un autre choix remplace le premier
  assert.ok(!p.visite.classes.has('retenu')); assert.ok(p.reperer.classes.has('retenu'));
  p.horsLigne.touche();                                 // hors des activités : pas retenu, le bouton marche
  assert.equal(p.horsLigne.clics, 1); assert.equal(d.retenue, p.reperer);
  d.pret();
  assert.equal(p.reperer.clics, 1); assert.equal(p.visite.clics, 0);
  assert.equal(p.fond.hidden, true); assert.ok(!p.fond.classes.has('fond')); assert.equal(p.etat.hidden, true);
  assert.ok(!p.reperer.classes.has('retenu'));
  for (const e of Object.values(p.reglages)) assert.equal(e.disabled, false);
  // après : les boutons marchent normalement, et un second pret() ne relance rien
  assert.equal(p.visite.touche(), true); assert.equal(p.visite.clics, 1);
  d.pret(); assert.equal(p.reperer.clics, 1);
});

test('second toucher : annule ; départ du pilotage retenu sur son bouton', () => {
  const p = page(), d = installeDemarrage();
  p.visite.touche(); p.visite.touche();
  assert.equal(d.retenue, null); assert.ok(!p.visite.classes.has('retenu'));
  assert.match(p.etatTxt.textContent, /Touchez déjà une activité/);
  p.transport.touche();
  assert.equal(d.retenue, p.transport); assert.match(p.etatTxt.textContent, /« Piloter la Cubex, mât couché »/);
  d.pret();
  assert.equal(p.transport.clics, 1); assert.equal(p.piloter.clics, 0); assert.equal(p.forage.clics, 0);
});

test('rien de retenu : aucun bouton lancé ; menu caché entre-temps (vue de contrôle) : rien non plus', () => {
  { const p = page(), d = installeDemarrage(); d.pret(); assert.equal(p.visite.clics + p.reperer.clics + p.piloter.clics, 0); assert.equal(p.accueil.hidden, false); }
  { const p = page(), d = installeDemarrage(); p.visite.touche(); p.accueil.hidden = true; d.pret(); assert.equal(p.visite.clics, 0); assert.equal(p.fond.hidden, true); }
});

test('réglage déjà inerte avant le chargement : laissé tel quel', () => {
  const p = page(); p.reglages['#sel-son'].disabled = true;
  const d = installeDemarrage(); d.pret();
  assert.equal(p.reglages['#sel-son'].disabled, true); assert.equal(p.reglages['#sel-texte'].disabled, false);
});

test('échec du chargement : message dans le menu, rien n\'est lancé', () => {
  const p = page(), d = installeDemarrage();
  p.visite.touche();
  d.erreur('Erreur de chargement : réseau coupé');
  assert.equal(p.etatTxt.textContent, 'Erreur de chargement : réseau coupé'); assert.ok(p.etat.classes.has('mal'));
  assert.ok(p.choix.classes.has('inerte'));             // activités grisées : elles ne démarreraient pas
  assert.equal(p.txt.textContent, 'Erreur de chargement : réseau coupé');
  assert.ok(!p.visite.classes.has('retenu'));
  d.progres('Chargement du chantier… 30 / 40.', 0.7);   // une progression tardive n'efface pas le message du menu
  assert.equal(p.etatTxt.textContent, 'Erreur de chargement : réseau coupé');
  d.pret();
  assert.equal(p.visite.clics, 0); assert.notEqual(p.fond.hidden, true); assert.equal(p.accueil.hidden, false);
});

test('carte graphique qui lâche : le menu laisse la place au message, rien n\'est lancé', () => {
  const p = page(), d = installeDemarrage();
  p.visite.touche();
  d.perdu('Mémoire graphique pleine : rechargement en qualité allégée…');
  assert.equal(p.accueil.hidden, true); assert.equal(p.fond.hidden, false); assert.ok(!p.fond.classes.has('fond'));
  assert.equal(p.txt.textContent, 'Mémoire graphique pleine : rechargement en qualité allégée…');
  d.pret(); assert.equal(p.visite.clics, 0); assert.equal(p.fond.hidden, false);
  // en jeu aussi (chantier prêt depuis longtemps) : l'écran de chargement revient avec le message
  const q = page(), e = installeDemarrage(); e.pret(); q.accueil.hidden = true;
  e.perdu('Cet appareil n’a pas assez de mémoire graphique pour le chantier.');
  assert.equal(q.fond.hidden, false); assert.equal(q.txt.textContent, 'Cet appareil n’a pas assez de mémoire graphique pour le chantier.');
});

test('carte graphique qui lâche pendant le chargement : la suite du chargement n\'efface pas le message (v74)', () => {
  const p = page(), d = installeDemarrage();
  d.progres('Chargement du chantier… 12 / 35.', 0.3);
  d.perdu('Le jeu était en veille : reprise du chantier à la même qualité…');
  d.progres('Chargement du chantier… 13 / 35.', 0.4);   // le chargement continue un instant
  d.progres(null, 0.9); d.progres('Préparation de l’affichage… shaders.');
  assert.equal(p.txt.textContent, 'Le jeu était en veille : reprise du chantier à la même qualité…');
  assert.equal(p.barre.style.width, '30%'); assert.equal(p.barreMenu.style.width, '30%');
  d.erreur('Le chargement a échoué.');                  // une erreur qui suit la perte ne prend pas sa place
  assert.equal(p.txt.textContent, 'Le jeu était en veille : reprise du chantier à la même qualité…');
  assert.ok(!p.etat.classes.has('mal')); assert.equal(p.accueil.hidden, true); assert.equal(p.fond.hidden, false);
  d.perdu('Mémoire graphique pleine : rechargement en qualité allégée…');   // un nouveau message de perte, lui, s'affiche
  assert.equal(p.txt.textContent, 'Mémoire graphique pleine : rechargement en qualité allégée…');
});

test('« Recharger le jeu » : là où rien ne se relance tout seul, et un toucher recharge', () => {
  let n = 0; const avant = globalThis.location; globalThis.location = { reload: () => n++ };
  try {
    // chargement raté : dans le menu, à côté du message ; la question des données cellulaires a rendu le bouton
    const p = page(), d = installeDemarrage(); d.demande('63 Mo', 'Charger maintenant').accepte(); assert.equal(p.oui.hidden, true);
    d.erreur('Il manque des fichiers du jeu.'); assert.equal(p.oui.hidden, false); assert.equal(p.oui.textContent, 'Recharger le jeu'); p.oui.onclick(); assert.equal(n, 1); assert.equal(p.recharge.hidden, true);
    // carte graphique perdue au dernier cran : sur l'écran du message ; une suite est lancée : pas de bouton
    const q = page(), e = installeDemarrage(); e.pret(); e.perdu('Mémoire graphique pleine : rechargement…'); assert.equal(q.recharge.hidden, true);
    e.perdu('Pas assez de mémoire graphique.', true); assert.equal(q.recharge.hidden, false); assert.equal(q.fond.hidden, false); q.recharge.onclick(); assert.equal(n, 2);
  } finally { globalThis.location = avant; }
});

test('page sans menu (éléments absents) : sans erreur', () => {
  globalThis.document = { querySelector: () => null };
  const d = installeDemarrage();
  d.progres('x', 0.5); d.erreur('y'); d.perdu('z'); d.pret();
});

test('écran de la console : le mât se dit debout, incliné ou couché', () => {
  assert.deepEqual([0, 0.004, Math.PI / 6, Math.PI / 2].map(inclinaison), ['debout', 'debout', 'incliné de 30°', 'couché']);
});

test('entretien : des repères voisins s\'écartent, chacun se voit et se touche, sans quitter l\'écran ni leur pièce', async () => {
  const { ecarte } = await import('../js/entretien.js'); let g = 7; const h = () => (g = g * 16807 % 2147483647) / 2147483647;
  for (const [W, H] of [[360, 740], [740, 360], [390, 844], [800, 1280], [1280, 800], [1366, 650]]) for (let k = 0; k < 20; k++) {
    const n = 4 + k, cx = 40 + h() * (W - 80), cy = 80 + h() * (H - 120), P = Array.from({ length: n }, (_, i) => (i === 1 ? null : { x: cx + (h() - 0.5) * 120, y: cy + (h() - 0.5) * 120 })); P[1] = { ...P[0] };   // deux à la même place
    const E = ecarte(P.map(v => ({ ...v })), W, H);
    for (let i = 0; i < n; i++) {
      assert.ok(Math.hypot(E[i].x - P[i].x, E[i].y - P[i].y) < 110, `${W}×${H}, ${n} repères : l'un part à ${Math.round(Math.hypot(E[i].x - P[i].x, E[i].y - P[i].y))} points de sa pièce`);
      if (P[i].x >= 16 && P[i].x <= W - 16 && P[i].y >= 16 && P[i].y <= H - 16) assert.ok(E[i].x >= 15 && E[i].x <= W - 15 && E[i].y >= 15 && E[i].y <= H - 15, 'sorti de l\'écran');
      for (let j = i + 1; j < n; j++) { const x = 30 - Math.abs(E[i].x - E[j].x), y = 30 - Math.abs(E[i].y - E[j].y); assert.ok(x <= 0 || y <= 0 || x * y <= 300, `${W}×${H}, ${n} repères : un disque en cache un autre (${x.toFixed(0)}×${y.toFixed(0)})`); }
    }
  }
  const loin = [{ x: 100, y: 100 }, { x: 200, y: 100 }]; assert.deepEqual(ecarte(loin.map(v => ({ ...v })), 1280, 800), loin);   // rien ne se touche : rien ne bouge
});

test('entretien : le regard compte la hauteur de l\'écran ; ce qu\'il dit voir est bien dans l\'image', async () => {
  const { meilleurRegard } = await import('../js/entretien.js');
  // quatre énergies posées comme sur la foreuse : panneau et vannes à hauteur de main, console et réservoir plus bas
  const P = [[4.6, 1.5, -0.9], [2.2, 0.8, 0.9], [3.1, 1.05, 1.5], [4.9, 1.1, 0.7]].map(p => new THREE.Vector3(...p));
  for (const [W, H, au] of [[360, 740, 3], [740, 360, 4], [390, 844, 3], [800, 1280, 4], [1280, 800, 4], [1366, 650, 4]]) {
    let plus = 0;
    for (const q of [new THREE.Vector3(0.4, 1.7, 0), new THREE.Vector3(3.4, 1.7, -2.3), new THREE.Vector3(7.8, 1.7, 1)]) {
      const r = meilleurRegard(q, P, { fov: 68, aspect: W / H, W, H, haut: 70, bas: 60 }), cam = new THREE.PerspectiveCamera(68, W / H, 0.05, 60);
      cam.rotation.order = 'YXZ'; cam.rotation.set(r.tangage, r.lacet, 0); cam.position.copy(q); cam.updateMatrixWorld();
      for (const i of r.vus) { const s = P[i].clone().project(cam), x = (s.x + 1) / 2 * W, y = (1 - s.y) / 2 * H; assert.ok(s.z < 1 && x > 24 && x < W - 24 && y > 68 && y < H - 58, `${W}×${H} : repère ${i} dit à l'écran, il est à ${x.toFixed(0)}, ${y.toFixed(0)}`); }
      plus = Math.max(plus, r.vus.length);
    }
    assert.ok(plus >= au, `${W}×${H} : ${plus} énergies à l'écran au mieux`);
  }
});
