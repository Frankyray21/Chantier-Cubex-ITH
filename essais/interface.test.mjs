// Essais de l'interface selon l'appareil (v71) : node --test essais/interface.test.mjs
//  - taille de la console de pilotage à l'écran (js/console-echelle.js) : téléphone à l'horizontale, tablette, ordinateur,
//    téléphone à la verticale, encoche ;
//  - menu pendant le chargement (js/demarrage.js) : l'activité touchée est retenue, annulée d'un second toucher, lancée
//    une seule fois quand le chantier est prêt ; échec du chargement ; carte graphique qui lâche.
import test from 'node:test';
import assert from 'node:assert/strict';
import { echelleConsole, hautConsole, sansClavier, visees, LARGE, HAUT_BOITE, BANDE } from '../js/console-echelle.js';
import { nomActivite, texteAttente, installeDemarrage } from '../js/demarrage.js';

const pres = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
// échelle de la version 70, pour comparer
const v70 = (l, h, tactile) => Math.max(0.42, Math.min(1, (l - 8) / 820, (h * (tactile ? 0.72 : 0.48)) / 430));

test('console : téléphone à l\'horizontale, disposition compacte', () => {
  const a = echelleConsole({ l: 658, h: 320, tactile: true });
  assert.equal(a.compacte, true); pres(a.k, (320 - BANDE - 8) / HAUT_BOITE);
  const b = echelleConsole({ l: 800, h: 360, tactile: true });
  assert.equal(b.compacte, true); pres(b.k, (360 - BANDE - 8) / HAUT_BOITE);
});

test('console compacte : tient sous la bande, dans la largeur, et plus grande qu\'en version 70', () => {
  // téléphones à l'horizontale : de 280 points de haut (barres du navigateur) à 430 (grand téléphone en plein écran)
  for (const [l, h] of [[568, 320], [640, 300], [658, 320], [740, 360], [780, 360], [800, 360], [780, 280], [832, 384], [915, 412], [932, 430]]) {
    const { k, compacte } = echelleConsole({ l, h, tactile: true });
    assert.equal(compacte, true, `${l}×${h}`);
    assert.ok(LARGE * k <= l - 8 + 1e-6, `${l}×${h} : console plus large que l'écran`);
    assert.ok(BANDE + 4 + HAUT_BOITE * k <= h - 4 + 1e-6, `${l}×${h} : la console passe sous la bande ou sort de l'écran`);
    assert.ok(k >= 1.2 * v70(l, h, true), `${l}×${h} : ${k.toFixed(3)} contre ${v70(l, h, true).toFixed(3)} en version 70`);
  }
});

test('console : tablette et ordinateur comme avant', () => {
  const t = echelleConsole({ l: 1138, h: 712, tactile: true });
  assert.equal(t.compacte, false); assert.equal(t.k, 1);
  const tp = echelleConsole({ l: 712, h: 1138, tactile: true });
  assert.equal(tp.compacte, false); pres(tp.k, 704 / LARGE);
  const o = echelleConsole({ l: 1280, h: 720 });
  assert.equal(o.compacte, false);
  // la console avec sa languette (qui garde sa taille à l'écran) tient dans 48 % de la hauteur, comme en version 70
  pres(hautConsole(o.k, false), 720 * 0.48); pres(o.k, v70(1280, 720, false), 0.004);
  assert.equal(echelleConsole({ l: 1920, h: 1080 }).k, 1);
  // écran tactile en fenêtre moyenne : 72 % de la hauteur, languette de 40 points comprise
  const m = echelleConsole({ l: 1000, h: 520, tactile: true });
  assert.equal(m.compacte, false); pres(hautConsole(m.k, true), 520 * 0.72); assert.ok(m.k < 1);
});

test('console : téléphone à la verticale, jamais plus large que l\'écran', () => {
  const a = echelleConsole({ l: 320, h: 658, tactile: true });
  assert.equal(a.compacte, false); pres(a.k, 312 / LARGE);
  assert.ok(LARGE * a.k <= 320);                    // elle dépassait de 12 points de chaque côté (plancher de 0,42)
  const b = echelleConsole({ l: 360, h: 780, tactile: true });
  pres(b.k, 352 / LARGE); assert.ok(LARGE * b.k <= 360);
  assert.equal(echelleConsole({ l: 240, h: 500, tactile: true }).k, 0.36);   // plancher
});

test('console : petite fenêtre basse d\'ordinateur, et encoche', () => {
  const f = echelleConsole({ l: 900, h: 450 });
  assert.equal(f.compacte, true); assert.equal(f.k, 1);
  const e = echelleConsole({ l: 800, h: 360, tactile: true, marges: { gauche: 40, bas: 16 } });
  pres(e.k, (360 - BANDE - 8 - 16) / HAUT_BOITE);
  const g = echelleConsole({ l: 700, h: 400, tactile: true, marges: { gauche: 44, droite: 44 } });
  pres(g.k, (700 - 8 - 88) / LARGE);                // la largeur limite : l'encoche compte
  // une fenêtre carrée ou haute n'est jamais compacte
  assert.equal(echelleConsole({ l: 480, h: 480, tactile: true }).compacte, false);
  assert.equal(echelleConsole({ l: 400, h: 481, tactile: true }).compacte, false);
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
    ['Rotation avant lente (joystick droit vers le haut, ↑) : il se visse (7 tours).', 'Rotation avant lente (joystick droit vers le haut) : il se visse (7 tours).'],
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

// la commande que chaque consigne demande est cerclée sur la console, et son inscription dit bien la même chose
test('consignes de js/piloter.js : la commande nommée est cerclée sur la console (essai sur toutes)', async () => {
  const { readFile } = await import('node:fs/promises'), lit = f => readFile(new URL('../js/' + f, import.meta.url), 'utf8');
  const src = await lit('piloter.js'), con = await lit('console.js'), debut = src.indexOf('function conseil()'), corps = src.slice(debut, src.indexOf('// ---------- chaque image', debut)).replace(/^\s*\/\/.*$/gm, '');
  const C = Function(con.match(/const COURTS = (\{[\s\S]*?\n\});/)[0] + 'return COURTS;')();
  // première phrase de chaque « return [… » : celle que la consigne affiche en gros
  const textes = [...corps.matchAll(/return \[(?:'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`)/g)].map(m => (m[1] ?? m[2]).replace(/\\'/g, '\'').replace(/\$\{d > 0 [^}]*\}(?= le train)/, 'Montez').replace(/\$\{d > 0 [^}]*\}/, 'vers le haut (W)'));
  assert.ok(textes.length >= 20, `${textes.length} consignes lues`);
  let cerclees = 0;
  for (const t of textes) for (const u of [t, sansClavier(t)]) {   // clavier ou écran tactile : même commande
    const mode = /Mode SET-UP/.test(t) ? 'miseEnPlace' : 'forage', L = visees(u, mode), nomme = /colonne \d en|joystick (gauche|droit)|bouton (rouge|vert)|Continuez la rotation/.test(t);
    assert.equal(L.length > 0, nomme, t); assert.deepEqual(visees(u, mode), visees(t, mode));
    if (!nomme) continue; cerclees++;
    if (!/bouton (rouge|vert)/.test(t)) assert.deepEqual(visees(u, 'chenilles'), ['mode:' + mode], 'en TRAM, le mode d\'abord : ' + t);
    for (const x of L) { const [k, i, r] = x.split(':'); if (k !== '12') continue; const dit = C[mode][i][r];
      const attendu = /slips/.test(t) && +i === 5 && mode === 'forage' ? /^SLIPS/ : /relevez le mât/.test(t) ? /RELEVER/ : /descendez l'extension/.test(t) ? /EXTENSION ↓/ : /avance rapide/.test(t) ? /AVANCE RAPIDE ↓/
        : /^Fermez l'air/.test(t) ? /^AIR OFF/ : /^Fermez l'eau/.test(t) ? /^EAU OFF/ : /^Arrêtez la pompe à eau/.test(t) ? /^POMPE EAU OFF/ : null;
      assert.ok(attendu, 'consigne sans vérification : ' + t); assert.match(dit, attendu, t); }
  }
  assert.ok(cerclees >= 24, `${cerclees} consignes cerclées`);
  assert.deepEqual(visees('Démarrez le groupe hydraulique : bouton vert du clavier 8, joysticks au neutre.', 'chenilles'), ['8:3:0']);
  assert.deepEqual(visees('Saver sub vissé. Ouvrez les slips (colonne 6 en bas) : le train pend à la tête.', 'forage'), ['12:5:1']);
  assert.deepEqual(visees('Train suspendu à la tête. Montez-le jusqu\'à la coche suivante, ou forez : air ON, eau ON, rotation avant, avance vers le bas.', 'forage'), []);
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
  const etat = new Faux('div', { id: 'accueil-charge', hidden: true }).ajoute(etatTxt, new Faux('div', { classe: 'barre' }).ajoute(barreMenu));
  const horsLigne = new Faux('button', { id: 'btn-hors-ligne' }).ajoute(texte('Hors ligne'));
  const accueil = new Faux('div', { id: 'accueil', hidden: true }).ajoute(etat, choix, horsLigne);
  const txt = new Faux('div', { id: 'charge-txt' }), barre = new Faux('i');
  const fond = new Faux('div', { id: 'chargement' }).ajoute(txt, new Faux('div', { id: 'barre' }).ajoute(barre));
  const reglages = { '#sel-texte': new Faux('select'), '#sel-son': new Faux('select'), '#chk-mesure': new Faux('input') };
  const table = { '#accueil': accueil, '#chargement': fond, '#accueil-charge': etat, '#accueil-charge-txt': etatTxt, '#charge-txt': txt, '#barre i': barre, ...reglages };
  globalThis.document = { querySelector: s => table[s] || null };
  return { accueil, fond, choix, etat, etatTxt, barreMenu, txt, barre, visite, reperer, piloter, forage, transport, horsLigne, reglages };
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

test('page sans menu (éléments absents) : sans erreur', () => {
  globalThis.document = { querySelector: () => null };
  const d = installeDemarrage();
  d.progres('x', 0.5); d.erreur('y'); d.perdu('z'); d.pret();
});
