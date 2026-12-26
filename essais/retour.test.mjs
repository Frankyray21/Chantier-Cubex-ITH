// Bouton Retour du téléphone, geste du bord de l'écran et Retour du navigateur (js/retour.js) : node --test essais/retour.test.mjs
// Un appui ferme une seule chose, celle du dessus ; au menu, il quitte la page. Le navigateur simulé ici suit la règle
// mesurée dans Chrome 158 : une entrée ajoutée à l'historique sans qu'on ait touché la page depuis le dernier Retour est
// sautée, et le Retour suivant quitte le jeu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { COUCHES, RESERVE, installeRetour, suitHistorique } from '../js/retour.js';

function navigateur(etat = null) {
  const ecoutes = {}, attente = [];
  const n = {
    entrees: [{ page: 'avant' }, { page: 'jeu', state: etat, url: 'jeu?qualite=haute' }], i: 1, active: true, parti: false, ajoutsInterdits: 0, delais: [],
    histoire: {
      get state() { return n.entrees[n.i].state; },
      pushState(s) { if (!n.active) { n.ajoutsInterdits++; for (const e of n.entrees) if (e.page === 'jeu') e.saute = true; } n.entrees.length = n.i + 1; n.entrees.push({ page: 'jeu', state: s, url: n.entrees[n.i].url }); n.i++; },
      replaceState(s, _, u) { n.entrees[n.i].state = s; if (u) n.entrees[n.i].url = u; },
      go(d) { attente.push(() => { const j = n.i + d; if (j < 0 || j >= n.entrees.length) return; n.i = j; n.arrive(); }); },
    },
    fenetre: { addEventListener: (t, f) => (ecoutes[t] ||= []).push(f) },
    delai: (f, ms) => n.delais.push({ f, ms }),
    arrive() { if (n.entrees[n.i].page !== 'jeu') { n.parti = true; return; } for (const f of ecoutes.popstate) f({}); },
    laisse() { while (attente.length) attente.shift()(); },          // les déplacements demandés par la page arrivent
    retour(pose = true) { let j = n.i - 1; while (j > 0 && n.entrees[j].saute) j--; n.i = j; n.active = false; n.arrive(); if (pose) n.laisse(); },
    touche(f) { n.active = true; for (const e of n.entrees) e.saute = false; for (const g of ecoutes.pointerup) g({}); f?.(); n.laisse(); },
    get rang() { return n.i - 1; },
  };
  return n;
}
// pile de choses ouvertes : la dernière est au-dessus
function partie(etat) {
  const nav = navigateur(etat), pile = [], fermees = [];
  const suivi = suitHistorique({ ouvert: () => pile.length > 0, ferme: () => { fermees.push(pile.pop()); suivi?.regle(); }, ...nav });
  const ouvre = (...l) => nav.touche(() => { pile.push(...l); suivi.regle(); });
  const bouton = () => nav.touche(() => { fermees.push(pile.pop()); suivi.regle(); });
  return { nav, pile, fermees, suivi, ouvre, bouton };
}

test('Retour : une chose par appui, du dessus vers le dessous, puis la page, sans jamais toucher l\'écran entre deux', () => {
  const { nav, pile, fermees, ouvre } = partie();
  ouvre('visite', 'plan', 'aide'); assert.equal(nav.rang, RESERVE);
  for (const [k, x] of ['aide', 'plan', 'visite'].entries()) { nav.retour(); assert.deepEqual(fermees, ['aide', 'plan', 'visite'].slice(0, k + 1), x); assert.equal(nav.parti, false); }
  assert.equal(pile.length, 0); assert.equal(nav.rang, 0, 'au menu, l\'historique est revenu au point de départ');
  nav.retour(); assert.equal(nav.parti, true, 'au menu, Retour quitte la page');
  assert.equal(nav.ajoutsInterdits, 0);
});

test('Retour : dix choses ouvertes, dix appuis ; aucune entrée ajoutée sans qu\'on ait touché la page', () => {
  const { nav, fermees, ouvre } = partie(), dix = Array.from({ length: 10 }, (_, i) => 'c' + i);
  ouvre(...dix);
  for (let i = 1; i <= 10; i++) { nav.retour(); assert.equal(fermees.length, i); assert.equal(nav.parti, false); }
  assert.equal(nav.ajoutsInterdits, 0); nav.retour(); assert.equal(nav.parti, true);
});

test('boutons « Fermer », « Menu » et Échap : l\'historique reste juste, un seul Retour quitte ensuite le menu', () => {
  const { nav, ouvre, bouton, fermees } = partie();
  for (let k = 0; k < 4; k++) { ouvre('visite'); ouvre('plan'); bouton(); assert.equal(nav.rang, RESERVE); bouton(); assert.equal(nav.rang, 0); }
  assert.equal(nav.entrees.length, 2 + RESERVE, 'l\'historique ne s\'allonge pas d\'une activité à l\'autre');
  ouvre('visite'); nav.retour(); assert.equal(fermees.at(-1), 'visite'); assert.equal(nav.rang, 0);
  nav.retour(); assert.equal(nav.parti, true);
});

test('appuis rapides sur un appareil lent : jamais plus d\'une chose par appui, et le jeu reste là', () => {
  const { nav, fermees, ouvre } = partie(); ouvre('visite', 'fiche', 'plan');
  nav.retour(false); nav.retour(false); assert.deepEqual(fermees, ['plan', 'fiche']); assert.equal(nav.parti, false);
  nav.laisse(); nav.laisse(); assert.equal(nav.rang, RESERVE); assert.deepEqual(fermees, ['plan', 'fiche'], 'remonter ne ferme rien');
  nav.retour(); assert.deepEqual(fermees, ['plan', 'fiche', 'visite']); assert.equal(nav.rang, 0);
  // les deux appuis fondus en un seul déplacement par le navigateur : deux choses se ferment
  const b = partie(); b.ouvre('visite', 'fiche', 'plan'); b.nav.i -= 2; b.nav.arrive(); b.nav.laisse(); assert.deepEqual(b.fermees, ['plan', 'fiche']);
});

test('« Avancer » du navigateur : rien ne s\'ouvre ni ne se ferme', () => {
  const { nav, fermees, ouvre, bouton } = partie(); ouvre('visite'); bouton();
  nav.i++; nav.arrive(); nav.laisse(); assert.equal(nav.rang, 0); assert.deepEqual(fermees, ['visite']);
});

test('page rechargée au milieu d\'une activité : l\'historique repart du menu ; l\'activité reprise seule garde son Retour', () => {
  const nav = navigateur({ cubex: 3 }); nav.entrees.splice(1, 1, ...[null, { cubex: 1 }, { cubex: 2 }, { cubex: 3 }].map(state => ({ page: 'jeu', state }))); nav.i = 4; nav.active = false;
  let ouvert = false, fermees = 0; const suivi = suitHistorique({ ouvert: () => ouvert, ferme: () => { ouvert = false; fermees++; }, ...nav });
  nav.laisse(); assert.equal(nav.rang, 0);
  ouvert = true; suivi.regle(); nav.laisse(); assert.equal(nav.rang, RESERVE); nav.retour(); assert.equal(fermees, 1); assert.equal(nav.rang, 0); assert.equal(nav.parti, false);
  // activité partie seule dans une page neuve : les entrées attendent le premier toucher (sans lui, elles seraient sautées)
  const n2 = navigateur(); n2.active = false; const s2 = suitHistorique({ ouvert: () => true, ferme() { }, ...n2 }); s2.regle(); n2.laisse();
  assert.equal(n2.rang, 0); n2.touche(); assert.equal(n2.rang, RESERVE); assert.equal(n2.ajoutsInterdits, 0);
});

test('changer d\'adresse (qualité) : d\'abord au point de départ, une seule fois, même si le navigateur n\'arrive jamais', () => {
  const { nav, ouvre, suivi } = partie(); let fait = 0;
  ouvre('réglages'); suivi.adresse('jeu'); assert.equal(nav.entrees[nav.i].url, 'jeu');
  suivi.quitte(() => { fait++; assert.equal(nav.rang, 0); }); assert.equal(fait, 0); nav.laisse(); assert.equal(fait, 1);
  assert.equal(nav.entrees[1].url, 'jeu', 'l\'adresse du menu aussi : la qualité forcée ne revient pas au rechargement');
  for (const d of nav.delais) d.f(); assert.equal(fait, 1);
  const b = partie(); let secours = 0; b.ouvre('partie'); b.nav.histoire.go = () => { }; b.suivi.quitte(() => secours++); assert.equal(secours, 0); b.nav.delais.at(-1).f(); assert.equal(secours, 1);
  const c = partie(); let toutDeSuite = 0; c.suivi.quitte(() => toutDeSuite++); assert.equal(toutDeSuite, 1);
});

// ---------- les cadres et les boutons du jeu ----------
test('chaque cadre et chaque bouton que Retour connaît existe dans le jeu', async () => {
  const lit = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
  const src = (await Promise.all(['index.html', 'js/piloter.js', 'js/console.js', 'js/pas-a-pas.js', 'js/entretien.js', 'js/equipements/simulateur.js'].map(lit))).join('\n');
  const existe = s => { const id = /#([\w-]+)/.exec(s), cl = [...s.matchAll(/\.([\w-]+)/g)].map(m => m[1]); if (id) assert.match(src, new RegExp(`id(="|: '| = ')${id[1]}["']`), s); for (const c of cl) assert.match(src, new RegExp(`['"\\s.]${c}['"\\s,)]`), s); };
  for (const [cadre, b] of COUCHES) { existe(cadre); if (typeof b === 'string') existe(b); }
  // toute fenêtre de la page (role="dialog") est connue de Retour : une fenêtre ajoutée plus tard ne sera pas oubliée
  const page = await lit('index.html'), cadres = COUCHES.map(c => c[0]);
  for (const m of page.matchAll(/<div id="([\w-]+)"[^>]*hidden[^>]*>(?:<div class="panneau" role="dialog")?/g)) if (/role="dialog"/.test(m[0])) assert.ok(cadres.includes('#' + m[1]), `#${m[1]} : Retour ne sait pas le fermer`);
  assert.match(await lit('js/pas-a-pas.js'), /bouton\('Menu'/); assert.match(await lit('js/pas-a-pas.js'), /bouton\('Autre série'/);
  assert.match(await lit('js/piloter.js'), /el\('button', 'sec', 'Menu'\)/); assert.match(await lit('js/console.js'), /text: 'Menu'/);
});

// page réduite : chaque cadre a son bouton, qui le ferme ; ceux que la page n'ouvre pas restent cachés
function page(chargement = false) {
  const nav = navigateur(), E = new Map(), toasts = [], retires = []; let t = 0;
  class Noeud {
    constructor(nom) { this.nom = nom; this._h = true; this.boutons = []; this.obs = []; }
    get hidden() { return this._h; } set hidden(v) { if (v === this._h) return; this._h = v; for (const f of this.obs) f(); }
    getClientRects() { return this._h ? [] : [1]; }
    classe = 'fond'; classList = { contains: c => this.classe === c };
    querySelector() { return this.boutons[0] || null; } querySelectorAll() { return this.boutons.filter(b => !b.cadre?._h); }
    bouton(textContent, clic) { const b = new Noeud(textContent); Object.assign(b, { _h: false, textContent, cadre: this, click: clic }); this.boutons.push(b); return b; }
  }
  const n = s => { if (!E.has(s)) E.set(s, new Noeud(s)); return E.get(s); };
  const jeu = { mode: 'visite', partie: null, ordre: [], toast: m => toasts.push(m), retireToast: m => retires.push(m) };
  const versMenu = () => { for (const [s, x] of E) if (s !== '#accueil' && !x.fixe) x.hidden = true; n('#accueil').hidden = false; jeu.mode = 'visite'; jeu.partie = null; };
  const avant = { document: globalThis.document, MutationObserver: globalThis.MutationObserver };
  globalThis.document = { querySelector: s => (E.has(s) ? E.get(s) : null), querySelectorAll: () => [...E.values()].flatMap(x => x.boutons).filter(b => !b.cadre._h) };
  globalThis.MutationObserver = class { constructor(f) { this.f = f; } observe(x) { x.obs.push(() => this.f()); } };
  n('#accueil').hidden = false;
  for (const s of ['#aide-touches', '#plan', '#hors-ligne', '#fiche', '#bilan', '#ordonner', '#hud', '#pil-bilan', '#pas-a-pas', '#amenager', '#am-sel', ...(chargement ? ['#chargement'] : [])]) n(s);
  for (const [s, b] of [['#aide-touches', '#aide-fermer'], ['#plan', '#plan-fermer'], ['#hors-ligne', '#hl-fermer'], ['#fiche', '#btn-fiche-ok'], ['#amenager', '#am-fermer'], ['#am-sel', '#am-desel']]) { const x = n(b); x._h = false; x.fixe = true; x.click = () => { n(s).hidden = true; if (s === '#amenager') n('#hud').hidden = false; }; }
  for (const s of ['#hud', '#bilan', '#ordonner', '#pil-bilan', '#pas-a-pas']) n(s).bouton('Menu', versMenu);
  const r = installeRetour({ jeu: () => jeu, ...nav, horloge: () => t });
  return { nav, n, jeu, toasts, retires, r, ouvre: (...l) => nav.touche(() => { for (const s of l) n(s).hidden = s === '#accueil'; if (!l.every(s => ['#aide-touches', '#plan', '#hors-ligne'].includes(s) && !n('#accueil').hidden)) n('#accueil').hidden = true; }), attend: ms => { t += ms; }, fin: () => Object.assign(globalThis, avant) };
}

test('ordre de fermeture : aide, plan, fiche, puis la visite, puis le menu ; au menu, la fenêtre « Hors ligne » d\'abord', () => {
  const p = page(); try {
    p.ouvre('#hud', '#fiche', '#plan', '#aide-touches');
    for (const s of ['#aide-touches', '#plan', '#fiche']) { assert.equal(p.n(s).hidden, false, s); p.nav.retour(); assert.equal(p.n(s).hidden, true, s); assert.equal(p.n('#hud').hidden, false); }
    p.nav.retour(); assert.equal(p.n('#accueil').hidden, false); assert.equal(p.nav.rang, 0);
    p.nav.touche(() => { p.n('#hors-ligne').hidden = false; }); assert.equal(p.nav.rang, RESERVE);
    p.nav.retour(); assert.equal(p.n('#hors-ligne').hidden, true); assert.equal(p.nav.rang, 0); assert.equal(p.nav.parti, false);
    p.nav.retour(); assert.equal(p.nav.parti, true); assert.deepEqual(p.toasts, []);
  } finally { p.fin(); }
});

test('aménager : l\'équipement choisi, puis le panneau, puis la visite', () => {
  const p = page(); try {
    p.ouvre('#amenager', '#am-sel'); p.nav.retour(); assert.equal(p.n('#am-sel').hidden, true); assert.equal(p.n('#amenager').hidden, false);
    p.nav.retour(); assert.equal(p.n('#amenager').hidden, true); assert.equal(p.n('#hud').hidden, false); p.nav.retour(); assert.equal(p.n('#accueil').hidden, false);
  } finally { p.fin(); }
});

test('partie qui serait perdue : le premier Retour le dit, le second (après une seconde) revient au menu', () => {
  const p = page(); try {
    p.jeu.mode = 'reperer'; p.jeu.partie = {}; p.ouvre('#hud');
    p.nav.retour(); assert.equal(p.toasts.length, 1); assert.match(p.toasts[0], /pas gardée\. Faites Retour encore une fois/); assert.equal(p.n('#hud').hidden, false);
    p.attend(300); p.nav.retour(); assert.equal(p.n('#hud').hidden, false, 'geste double'); assert.equal(p.toasts.length, 1);
    p.attend(1500); p.nav.retour(); assert.equal(p.n('#accueil').hidden, false); assert.equal(p.nav.rang, 0); assert.equal(p.nav.parti, false);
    assert.deepEqual(p.retires, p.toasts, 'parti : le message ne reste pas sur le menu');
    // ordonner : rien de déplacé, tout de suite ; une carte déplacée, on prévient ; tout à sa place, plus rien à perdre
    const l = [3, 1, 2].map(o => ({ id: 'e' + o, ordre: o })); p.attend(20000);
    p.jeu.mode = 'ordonner'; p.jeu.ordre = l; p.ouvre('#ordonner'); p.nav.retour(); assert.equal(p.n('#accueil').hidden, false);
    p.ouvre('#ordonner'); p.jeu.ordre = [l[1], l[0], l[2]]; p.nav.retour(); assert.equal(p.n('#ordonner').hidden, false); assert.match(p.toasts.at(-1), /ordre de vos étapes/);
    p.jeu.ordre = [l[1], l[2], l[0]]; p.nav.retour(); assert.equal(p.n('#accueil').hidden, false);
  } finally { p.fin(); }
});

test('carte graphique perdue au milieu d\'une partie : le message reste, le premier Retour quitte la page', () => {
  const p = page(true); try {
    p.ouvre('#hud'); assert.equal(p.nav.rang, RESERVE);
    p.n('#chargement').classe = ''; p.n('#chargement').hidden = false; p.nav.laisse();   // demarrage.js, perdu()
    assert.equal(p.nav.rang, 0, 'plus rien à fermer'); p.nav.retour(); assert.equal(p.nav.parti, true); assert.equal(p.n('#accueil').hidden, true, 'le menu ne revient pas');
  } finally { p.fin(); }
});

test('bilan du pilotage : Retour va au menu, jamais de la console au bilan en rond', () => {
  const p = page(); try { p.ouvre('#pil-bilan'); p.nav.retour(); assert.equal(p.n('#accueil').hidden, false); assert.equal(p.nav.rang, 0); } finally { p.fin(); }
});
