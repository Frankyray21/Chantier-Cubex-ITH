// Essais de la mesure à l'écran (js/mesure.js) : node --test essais/mesure.test.mjs
// Le texte affiché, le nom court de la puce graphique, la place à l'écran, et le compte des images avec un faux moteur
// de rendu : fenêtre d'une demi-seconde, moyenne des appels de dessin, reprise après une pause, compteurs de three
// rendus quand on coupe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { texteMesure, nomCourt, placeMesure, installeMesure } from '../js/mesure.js';

test('nom court de la puce graphique', () => {
  const cas = [
    ['Mali-G72 MP3', 'Mali-G72 MP3'],
    ['ANGLE (ARM, Mali-G72 MP3, OpenGL ES 3.2)', 'Mali-G72 MP3'],
    ['ANGLE (ARM, Mali-G78, OpenGL ES 3.2 v1.r38p1-01eac0.c1a71ccca2acf211eb87c5db5322f569)', 'Mali-G78'],
    ['ANGLE (ARM, Mali-G57 MC2, OpenGL ES 3.2)', 'Mali-G57 MC2'],
    ['Adreno (TM) 650', 'Adreno (TM) 650'],
    ['ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2 V@0676.42)', 'Adreno (TM) 740'],
    ['ANGLE (Samsung Xclipse 920) on Vulkan 1.1.179', 'Xclipse 920'],
    ['ANGLE (Samsung Electronics Co., Ltd., Vulkan 1.3.231 (Samsung Xclipse 940 (0x000F0000)), Samsung-22.0.0)', 'Xclipse 940'],
    ['PowerVR Rogue GE8320', 'PowerVR Rogue GE8320'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002520) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'GeForce RTX 3060 Laptop GPU'],
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Intel(R) UHD Graphics 620'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Radeon(TM) Graphics'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'SwiftShader'],
    ['ANGLE (Fabricant, Puce inconnue 9000, pilote 1.2)', 'Puce inconnue 9000'],
    ['Puce toute simple', 'Puce toute simple'],
    [null, ''],
  ];
  for (const [nom, court] of cas) assert.equal(nomCourt(nom), court, String(nom));
  assert.ok(nomCourt('x'.repeat(100)).length <= 40);
});

test('texte : quatre lignes courtes, virgule décimale, plafond dit seulement quand il est atteint', () => {
  const e = { ips: 29.6, pire: 61.2, plafond: 30, ratio: 0.85, ecran: 2.625, appels: 353.6, triangles: 1.87e6, qualite: 'mobile', effets: false, defaits: 0, l: 1280, h: 800, puce: 'Mali-G72 MP3' };
  assert.deepEqual(texteMesure(e).split('\n'), ['30 images/s (plafond 30) · pire 61 ms', 'netteté 0,85× sur 2,63× · qualité tablette',
    '354 appels · 1,87 M triangles', '1280 × 800 px · Mali-G72 MP3']);
  const lent = texteMesure({ ...e, ips: 17.2, effets: true, defaits: 3, puce: 'GeForce RTX 3060 Laptop GPU', qualite: 'max', plafond: 0, l: 2560, h: 1440 }).split('\n');
  assert.deepEqual(lent, ['17 images/s · pire 61 ms', 'netteté 0,85× sur 2,63× · qualité maximale', '354 appels · 1,87 M triangles · effets',
    '2560 × 1440 px', 'GeForce RTX 3060 Laptop GPU', 'regroupements défaits : 3']);
  assert.equal(texteMesure({ ...e, puce: '' }).split('\n')[3], '1280 × 800 px');
  for (const l of [...texteMesure(e).split('\n'), ...lent, ...texteMesure({ ...e, ips: 9.9, pire: 1234, plafond: 30, appels: 1234, triangles: 12.34e6, effets: true, qualite: 'legere' }).split('\n')])
    assert.ok(l.length <= 42, `ligne trop longue pour un téléphone : ${l}`);
  assert.doesNotThrow(() => texteMesure({ ...e, ips: 0 }));
  // (v77) ligne des calculs du lancement : la dernière, seulement quand elle est donnée, coupée à la largeur
  assert.equal(texteMesure({ ...e, calculs: '' }), texteMesure(e));
  assert.deepEqual(texteMesure({ ...e, calculs: 'calculs du lancement : 4 relus' }).split('\n').slice(3), ['1280 × 800 px · Mali-G72 MP3', 'calculs du lancement : 4 relus']);
  assert.deepEqual(texteMesure({ ...e, defaits: 2, calculs: 'c'.repeat(60) }).split('\n').slice(4), ['regroupements défaits : 2', 'c'.repeat(42)]);
});

test('place : sous la barre du haut, à côté d\'une consigne s\'il y a la place, sinon dessous', () => {
  const r = (left, top, right, bottom) => ({ left, top, right, bottom });
  assert.deepEqual(placeMesure({ w: 280, h: 72, largeur: 1280 }), { x: 10, y: 56 });                                   // rien d'affiché
  assert.deepEqual(placeMesure({ barres: [r(12, 10, 1268, 50)], w: 280, h: 72, largeur: 1280 }), { x: 10, y: 56 });     // une rangée
  assert.deepEqual(placeMesure({ barres: [r(12, 10, 308, 98)], w: 280, h: 72, largeur: 320 }), { x: 10, y: 104 });      // deux rangées (téléphone)
  // pilotage sur tablette : la consigne est à gauche, la mesure se pose à sa droite
  assert.deepEqual(placeMesure({ barres: [r(12, 10, 1126, 50)], cartes: [r(12, 58, 342, 210)], w: 280, h: 72, largeur: 1138 }), { x: 350, y: 56 });
  // pilotage sur téléphone debout : pas de place à droite, elle se pose dessous
  assert.deepEqual(placeMesure({ barres: [r(12, 10, 308, 50)], cartes: [r(12, 52, 308, 190)], w: 280, h: 72, largeur: 320 }), { x: 10, y: 196 });
  // une carte plus bas ou plus à droite ne la déplace pas
  assert.deepEqual(placeMesure({ barres: [r(12, 10, 1126, 50)], cartes: [r(12, 300, 342, 400), r(600, 58, 900, 200)], w: 280, h: 72, largeur: 1138 }), { x: 10, y: 56 });
});

function monte({ search = '', garde = null, plafond = 60 } = {}) {
  const el = { hidden: true, textContent: '' }, ecoute = {};
  const sel = { checked: false, addEventListener: (n, f) => { ecoute[n] = f; } };
  const stock = new Map(garde ? [['cubex-mesure', garde]] : []);
  const pose = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  pose('document', { querySelector: s => (s === '#mesure' ? el : s === '#chk-mesure' ? sel : null), documentElement: { clientWidth: 1000 } });
  pose('localStorage', { getItem: k => (stock.has(k) ? stock.get(k) : null), setItem: (k, v) => stock.set(k, String(v)) });
  pose('location', { search });
  pose('window', { devicePixelRatio: 2 });
  const info = { autoReset: true, render: { calls: 0, triangles: 0 }, reset() { this.render.calls = 0; this.render.triangles = 0; } };
  const renderer = { info, getPixelRatio: () => 1.25, domElement: { width: 1000, height: 600 },
    getContext: () => ({ RENDERER: 7937, getExtension: () => null, getParameter: () => 'ANGLE (ARM, Mali-G72 MP3, OpenGL ES 3.2)' }) };
  const m = installeMesure({ renderer, plafond, etat: () => ({ qualite: 'mobile', effets: false, defaits: 0 }) });
  // une image : three ne remet les compteurs à zéro que si autoReset (comme le vrai), puis dessine
  const image = (t, appels = 300, triangles = 2e6) => { m.debut(); if (info.autoReset) info.reset(); info.render.calls += appels; info.render.triangles += triangles; m.image(t); };
  return { el, sel, stock, info, m, ecoute, image };
}

test('coupée au départ : rien ne change pour le jeu', () => {
  const { el, info, m, image } = monte();
  assert.equal(m.actif, false); assert.equal(el.hidden, true); assert.equal(info.autoReset, true);
  for (let t = 0; t < 2000; t += 100) image(t);
  assert.equal(el.textContent, ''); assert.equal(info.render.calls, 300);
});

test('choisie dans l\'accueil : moyenne sur une demi-seconde, toutes les passes comptées, choix retenu', () => {
  const { el, sel, stock, info, m, ecoute, image } = monte();
  sel.checked = true; ecoute.change();
  assert.equal(m.actif, true); assert.equal(el.hidden, false); assert.equal(info.autoReset, false); assert.equal(stock.get('cubex-mesure'), 'oui');
  image(0); image(100, 300); image(200, 500); image(300, 300); image(400, 300);
  assert.equal(el.textContent, 'mesure…');                       // pas encore une demi-seconde
  image(500, 300);
  assert.deepEqual(el.textContent.split('\n'), ['10 images/s · pire 100 ms', 'netteté 1,25× sur 2,00× · qualité tablette', '340 appels · 2,00 M triangles', '1000 × 600 px · Mali-G72 MP3']);
  // une image longue dans la fenêtre suivante : elle se voit dans « pire »
  image(550); image(600); image(900); image(950); image(1000);
  assert.match(el.textContent.split('\n')[0], /^10 images\/s · pire 300 ms$/);
  // retour après une longue pause (onglet caché) : pas de chiffre absurde, la fenêtre repart
  const avant = el.textContent;
  image(60000); assert.equal(el.textContent, avant);
  for (let t = 60050; t <= 60550; t += 50) image(t);
  assert.equal(el.textContent.split('\n')[0], '20 images/s · pire 50 ms');
  // coupée : three reprend ses compteurs
  sel.checked = false; ecoute.change();
  assert.equal(m.actif, false); assert.equal(el.hidden, true); assert.equal(info.autoReset, true); assert.equal(stock.get('cubex-mesure'), 'non');
});

test('appareil très lent : la mesure s\'affiche quand même', () => {
  const { el, m, image } = monte();
  m.regle(true);
  for (let t = 0; t <= 9000; t += 3000) image(t);
  assert.equal(el.textContent.split('\n')[0], '0,3 images/s · pire 3000 ms');
});

test('adresse et choix retenu : ?mesure=1 affiche sans retenir, ?mesure=0 coupe, le choix retenu revient', () => {
  let x = monte({ search: '?capture&mesure=1' });
  assert.equal(x.m.actif, true); assert.equal(x.sel.checked, true); assert.equal(x.stock.has('cubex-mesure'), false);
  x = monte({ search: '?mesure=0', garde: 'oui' });
  assert.equal(x.m.actif, false); assert.equal(x.stock.get('cubex-mesure'), 'oui');
  x = monte({ garde: 'oui' });
  assert.equal(x.m.actif, true); assert.equal(x.el.hidden, false); assert.equal(x.info.autoReset, false);
  x = monte({ garde: 'non' });
  assert.equal(x.m.actif, false);
});

test('plafond de cadence : dit sur téléphone quand il est atteint', () => {
  const { el, m, image } = monte({ plafond: 30 });
  m.regle(true);
  for (let t = 0; t <= 533.4; t += 33.34) image(t);
  assert.equal(el.textContent.split('\n')[0], '30 images/s (plafond 30) · pire 33 ms');
});
