// console.js : console IP67 de la Cubex (télécommande de l'opérateur), d'après la photo du manuel F22 (P15125-MRI-F22).
// Même disposition que la vraie console : potentiomètres Hold Back et Pull-Down à gauche, écran couleur Danfoss au centre,
// clavier 8 boutons dessous, arrêt d'urgence et sélecteur TRAM / SET-UP / Drilling à droite, joysticks gauche et droit en
// bas de part et d'autre du clavier 12 boutons. Les décalques du clavier 12 ont deux bandes : rouge = mise en place (SET-UP),
// noire = forage (Drilling). La console se replie pour dégager la vue.
// (v71) Téléphone à l'horizontale : la console prend toute la hauteur sous une bande d'une ligne (consigne « Que faire ? »,
// signe à l'aide-foreur, repli) ; les décalques font partie de leur touche (cible plus haute pour le doigt) ; les messages
// brefs se posent au-dessus de la console au lieu de passer derrière elle.
import { FONCTIONS } from './pilotage.js';
import { TOURS } from './cycle.js';
import { LARGE, hautConsole, echelleConsole, visees } from './console-echelle.js';

const CSS = `
#console-ip67 { position: fixed; left: 50%; bottom: calc(4px + env(safe-area-inset-bottom)); z-index: 14; width: 820px; transform-origin: 50% 100%;
  transform: translateX(-50%) scale(var(--k, 1)); user-select: none; -webkit-user-select: none; touch-action: none; font: 12px/1.2 system-ui, sans-serif; }
#console-ip67 .boite { background: linear-gradient(#d9dadb, #c3c5c7); border: 3px solid #8b8e92; border-radius: 14px; padding: 10px 12px; box-shadow: 0 8px 30px #000b, inset 0 1px 0 #fff8;
  display: grid; grid-template-columns: 140px 1fr 140px; gap: 10px; color: #111; }
/* repliée, il ne reste que la languette : le cadre vide (820 points) prenait le toucher sur le bas de la manette */
#console-ip67.replie { width: max-content; } #console-ip67.replie .boite { display: none; }
/* (v71) la languette garde sa taille à l'écran quelle que soit l'échelle de la console (elle rapetissait avec elle :
   49 × 15 points sur un téléphone) */
#console-ip67 .languette { display: flex; justify-content: center; gap: 6px; margin-bottom: 4px; transform: scale(calc(1 / var(--k, 1))); transform-origin: 50% 100%; }
#console-ip67.compacte:not(.replie) .languette { display: none; }
#console-ip67 .languette button { padding: 5px 14px; font-size: 13px; background: #1c1f22e6; color: #f2f2f0; border: 1px solid #3a3f45; }
@media (pointer: coarse) { #console-ip67 .languette button { min-height: 40px; position: relative; } #console-ip67 .languette button::after { content: ""; position: absolute; inset: -4px 0 0; } }
.ip-col { display: flex; flex-direction: column; gap: 8px; align-items: center; }
.ip-pot { width: 132px; background: #2a2b2d; border-radius: 10px; padding: 4px 6px 6px; color: #fff; text-align: center; cursor: ns-resize; touch-action: none; }
.ip-pot b { display: block; font-size: 12px; letter-spacing: .02em; }
.ip-pot svg { width: 86px; height: 56px; display: block; margin: 0 auto; }
.ip-pot small { display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; }
.ip-ecran { background: #111; border-radius: 10px; padding: 6px 6px 4px; border: 2px solid #555; }
.ip-ecran .lcd { background: #0b1c2a; color: #d9f1ff; border-radius: 4px; height: 132px; padding: 5px 7px; font: 10.5px/1.3 ui-monospace, Menlo, Consolas, monospace; overflow: hidden; }
.lcd .t { display: flex; justify-content: space-between; color: #7fd1ff; border-bottom: 1px solid #23435a; margin-bottom: 3px; font-weight: 700; }
.lcd .l { display: flex; justify-content: space-between; gap: 6px; } .lcd .ok { color: #8ff0a4; } .lcd .no { color: #8796a3; } .lcd .al { color: #ffb347; } .lcd .rg { color: #ff7a6b; }
.lcd .barre { display: inline-block; width: 64px; height: 7px; background: #23435a; vertical-align: middle; } .lcd .barre i { display: block; height: 100%; background: #7fd1ff; }
.ip-ecran .touches { display: flex; gap: 5px; margin-top: 4px; } .ip-ecran .touches button { flex: 1; padding: 7px 0; font-size: 10.5px; background: #2a2b2d; color: #ddd; border-radius: 4px; border: 1px solid #000; }
.ip-ecran .touches button.on { color: #7fd1ff; border-color: #7fd1ff; }
.ip-clavier { background: #111; border-radius: 9px; padding: 5px; display: grid; gap: 3px; }
.ip-clavier .bt { width: 100%; height: 30px; border-radius: 15px / 12px; background: radial-gradient(#e9eaeb, #b9bcbf); border: 2px solid #000; padding: 0; position: relative; }
.ip-clavier .bt.on { background: radial-gradient(#fff3a6, #e0b923); }
.ip-clavier .bt:active, .ip-clavier .bt.presse { background: radial-gradient(#9ea2a6, #6c7074); }
.ip-clavier .bt.led::after { content: ""; position: absolute; right: 5px; top: 4px; width: 6px; height: 6px; border-radius: 50%; background: #3a3; box-shadow: 0 0 5px #6f6; }
.ip-leg { display: grid; font-size: 9px; font-weight: 700; text-align: center; line-height: 1.05; gap: 1px; }
.ip-leg span { padding: 2px 1px; border-radius: 2px; min-height: 20px; display: grid; place-items: center; }
.ip-leg .decalque, .ip-leg span[data-touche] { cursor: pointer; }
.ip-leg .r { background: #b8261b; color: #fff; } .ip-leg .n { background: #232323; color: #fff; } .ip-leg .g { background: #6b6e72; color: #fff; } .ip-leg .v { background: #2a8034; color: #fff; } .ip-leg .rr { background: #c0231a; color: #fff; }
.ip-leg span.eteint { opacity: .35; }
.ip-12 { display: grid; grid-template-columns: 22px 1fr 22px; gap: 4px; align-items: stretch; }
.ip-12 .fl { display: grid; place-items: center; font-size: 20px; font-weight: 900; color: #111; }
.ip-urg { display: flex; gap: 8px; align-items: center; background: #2a2b2d; border-radius: 10px; padding: 6px 8px; }
.ip-urg .estop { width: 58px; height: 58px; border-radius: 50%; padding: 0; background: radial-gradient(circle at 40% 35%, #ff5b4a, #b3120a 70%); border: 6px solid #e4b419; box-shadow: 0 3px 0 #000; color: #fff; font-size: 9px; font-weight: 800; }
.ip-urg .estop.enfonce { transform: scale(.9); box-shadow: inset 0 3px 8px #000; background: radial-gradient(circle at 50% 50%, #9c1009, #6b0a05); }
.ip-urg .feu { width: 34px; height: 54px; border-radius: 6px; padding: 0; background: #444; color: #fff; font-size: 9px; border: 1px solid #000; }
.ip-urg small { color: #fff; font-weight: 800; font-size: 10px; display: block; text-align: center; }
.ip-mode { display: grid; grid-template-columns: 1fr 34px; gap: 6px; align-items: center; }
.ip-mode .noms { display: grid; gap: 3px; } .ip-mode .noms button { padding: 8px 6px; font-size: 11px; font-weight: 800; background: #fff; color: #111; border: 1px solid #333; border-radius: 3px; text-align: left; }
.ip-mode .noms button[data-m="miseEnPlace"] { background: #b8261b; color: #fff; } .ip-mode .noms button[data-m="forage"] { background: #232323; color: #fff; }
.ip-mode .noms button.actif { outline: 3px solid #f2c230; outline-offset: 1px; }
.ip-mode .cle { width: 34px; height: 60px; background: #1b1b1b; border-radius: 6px; position: relative; }
.ip-mode .cle i { position: absolute; left: 13px; top: 6px; width: 8px; height: 48px; background: #c39a2a; border-radius: 4px; transform-origin: 50% 50%; transition: transform .2s; }
.ip-joy { width: 118px; text-align: center; }
.ip-joy .leg { display: flex; gap: 2px; justify-content: center; font-size: 9px; font-weight: 700; }
.ip-joy .leg span { padding: 2px 3px; border-radius: 2px; } .ip-joy .leg .b { background: #fff; color: #111; border: 1px solid #333; } .ip-joy .leg .r { background: #b8261b; color: #fff; } .ip-joy .leg .n { background: #232323; color: #fff; }
.ip-joy .leg span.eteint { opacity: .35; }
.ip-joy .socle { width: 104px; height: 104px; margin: 3px auto; border-radius: 50%; background: radial-gradient(#444 0 40%, #1a1a1a 41% 64%, #9a9da1 65%); position: relative; touch-action: none; cursor: grab; }
.ip-joy .socle .fente { position: absolute; left: 47px; top: 10px; width: 10px; height: 84px; border-radius: 5px; background: #0006; }
.ip-joy .socle i { position: absolute; left: 30px; top: 30px; width: 44px; height: 44px; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #555, #0d0d0d); box-shadow: 0 4px 6px #000a; }
.ip-cmd-aide { font-size: 11px; color: #222; text-align: center; }
/* téléphone à l'horizontale : la console prend presque tout l'écran. Pendant qu'on tient un joystick ou une touche, elle
   devient un voile : on voit la machine bouger derrière elle (l'écran de la console reste lisible, les joysticks aussi) */
#console-ip67 :is(.boite, .ip-ecran, .lcd, .ip-pot, .ip-urg, .ip-mode, .ip-leg, .ip-clavier, .fl, .touches, .leg) { transition: background-color .15s, opacity .15s; }
#console-ip67.tenue .boite { background: transparent; border-color: transparent; box-shadow: none; }
#console-ip67.tenue :is(.ip-pot, .ip-urg, .ip-mode, .ip-leg, .ip-clavier, .fl, .touches, .ip-joy .leg) { opacity: .22; } #console-ip67.tenue .lcd { opacity: .6; } #console-ip67.tenue .ip-ecran { background: transparent; border-color: transparent; }
/* commande que la consigne demande : cerclée de bleu (le jaune dit déjà le mode choisi) */
#console-ip67 .vise { box-shadow: 0 0 0 2px #111, 0 0 0 5px #19c8ff; position: relative; z-index: 1; }
#pilote-conseil.vise b::after { content: " · cerclé de bleu"; color: #19c8ff; text-transform: none; letter-spacing: 0; }
#pilote-hud { position: fixed; top: max(10px, env(safe-area-inset-top)); left: 12px; right: 12px; z-index: 10; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; pointer-events: none; }
#pilote-hud > * { pointer-events: auto; }
#pilote-hud button { padding: 8px 12px; }
#pilote-hud .vues button.actif { background: var(--jaune); color: #111; }
#pilote-conseil { position: fixed; left: 12px; top: calc(70px + env(safe-area-inset-top)); z-index: 10; width: min(330px, calc(100vw / var(--zoom) - 24px)); padding: 9px 12px; background: #111315e6; border: 1px solid var(--bord); border-left: 5px solid var(--jaune); border-radius: 10px; font-size: 13px; }
#pilote-conseil b { display: block; color: var(--jaune); font-size: 12px; text-transform: uppercase; letter-spacing: .05em; margin-bottom: 2px; }
#pilote-conseil button:disabled { opacity: .4; cursor: default; }
#pilote-conseil button { margin-top: 8px; padding: 7px 10px; font-size: 13px; width: 100%; }
#pilote-conseil .etat { margin-top: 6px; color: var(--doux); font-size: 12px; }
/* sous la barre des vues, plus haute au doigt : la consigne en couvrait le bas (12 points des boutons sur téléphone) */
@media (pointer: coarse) { #pilote-conseil { top: calc(76px + env(safe-area-inset-top)); } #pilote-conseil button { min-height: 44px; } }
body.grand-texte #pilote-conseil:not(.bande) { zoom: 1.15; }   /* « Texte : grand » : la consigne aussi (la bande du téléphone à l'horizontale garde sa hauteur) */
#pilote-conseil .repli2, #pilote-conseil .tourne { display: none; }
#pilote-conseil .tourne.vu { display: block; margin-top: 6px; color: var(--jaune); font-size: 12px; }
@media (max-width: 700px) { #pilote-conseil { font-size: 12px; } #pilote-hud .titre { display: none; } }
/* petit téléphone : « Menu » passait à la ligne, sous la consigne qui le couvrait (« Texte : grand », 360 de large) */
@media (max-width: 420px) { #pilote-hud { gap: 4px; flex-wrap: nowrap; } #pilote-hud .vues { padding: 4px; } #pilote-hud button { padding: 8px 7px; } }
@media (max-width: 340px) { #pilote-hud button { padding: 8px 4px; } }
/* (v71) téléphone à l'horizontale, console ouverte : la consigne tient dans une bande d'une ligne au-dessus de la console
   (elle recouvrait la console) ; un toucher la déplie en entier */
#pilote-conseil.bande { left: max(4px, env(safe-area-inset-left)); right: calc(80px + env(safe-area-inset-right)); top: max(4px, env(safe-area-inset-top)); width: auto;
  min-height: 40px; max-height: calc(100dvh - 12px); overflow: auto; padding: 2px 6px 2px 4px; border-left-width: 4px; z-index: 15;
  display: grid; grid-template-columns: auto 1fr auto; align-items: center; column-gap: 6px; font-size: 12px; line-height: 1.25; }
#pilote-conseil.bande b { display: none; }
#pilote-conseil.bande .repli2 { display: block; width: 40px; min-height: 36px; margin: 0; padding: 0; font-size: 15px; }
#pilote-conseil.bande .txt { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; }
#pilote-conseil.bande .signe { width: auto; min-height: 36px; margin: 0; padding: 6px 10px; font-size: 12.5px; white-space: nowrap; }
/* dans la bande, les deux boutons gardent 36 points à l'œil (la console n'y perd rien) mais se touchent sur toute sa hauteur */
#pilote-conseil.bande .repli2, #pilote-conseil.bande .signe { position: relative; }
#pilote-conseil.bande .repli2::after, #pilote-conseil.bande .signe::after { content: ""; position: absolute; inset: -4px 0; }
#pilote-conseil.bande .etat { display: none; grid-column: 2 / -1; margin: 2px 0 4px; }
#pilote-conseil.bande.ouverte .txt { display: block; -webkit-line-clamp: unset; padding: 4px 0; }
#pilote-conseil.bande.ouverte .etat { display: block; }
#pilote-hud.bande { left: auto; right: max(4px, env(safe-area-inset-right)); top: max(4px, env(safe-area-inset-top)); flex-wrap: nowrap; }
#pilote-hud.bande .vues, #pilote-hud.bande .titre, #pilote-hud.bande .espace { display: none; }
/* (v71) pilotage : le message bref passait derrière la console (même plan, console plus tard dans la page). Il se pose
   maintenant au-dessus d'elle, ou sur la bande de la consigne sur téléphone à l'horizontale (il la couvre deux ou trois
   secondes, pas l'écran de la console), sans prendre le toucher des touches */
body.pilote #toast { z-index: 16; pointer-events: none; bottom: calc(var(--console-h, 0px) + 14px + env(safe-area-inset-bottom)); }
body.pilote.pilote-bande #toast { top: max(4px, env(safe-area-inset-top)); bottom: auto; padding: 6px 12px; font-size: 13px; }
/* le numéro de version ne se pose pas sur les décalques de la console quand elle arrive jusqu'à lui */
body.pilote.console-large #version { display: none; }
`;

const el = (tag, attrs = {}, ...enfants) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
  for (const c of enfants) if (c) e.append(c);
  return e;
};
// capture du pointeur : la commande reste tenue si le doigt glisse hors d'elle. Un pointeur que le navigateur a déjà
// relâché fait échouer la capture : l'appui doit compter quand même.
const capte = (cible, e) => { try { cible.setPointerCapture(e.pointerId); } catch (_) { } };

// clavier 12 : libellés courts des décalques (bande rouge = SET-UP, bande noire = Drilling)
const COURTS = {
  forage: [['AIR ON', 'AIR OFF'], ['EAU ON', 'EAU OFF'], ['POMPE EAU ON', 'POMPE EAU OFF'], ['AVANCE RAPIDE ↓', 'AVANCE RAPIDE ↑'], ['CENTREUR ▸◂', 'CENTREUR ◂▸'], ['SLIPS ▸◂', 'SLIPS ◂▸']],
  miseEnPlace: [['STINGER HAUT ↑', 'STINGER HAUT ↓'], ['STINGER BAS ↑', 'STINGER BAS ↓'], ['GLISSIÈRE ←', 'GLISSIÈRE →'], ['MÂT ↑ RELEVER', 'MÂT ↓ COUCHER'], ['PIVOT ⟲', 'PIVOT ⟳'], ['EXTENSION ↑', 'EXTENSION ↓']],
};
// clavier 8 (F22, repère 5) : colonnes 1 à 3 non identifiées avec certitude sur la photo ; colonne 4 = marche / arrêt du groupe
const HUIT = [
  { haut: 'HI ?', bas: '1:30 ?', c: 'g', titre: 'Fonction à confirmer (décalque : vérin, « HI », goutte « 1:30 »)' },
  { haut: 'V-30', bas: 'PROD', c: 'g', titre: 'Fonction à confirmer (décalque : goutte « V-30 » / « PROD »)' },
  { haut: '▸◂ ?', bas: '◂▸ ?', c: 'g', titre: 'Fonction à confirmer (décalque rouge et noir : flèches vers l\'intérieur / l\'extérieur)' },
  { haut: '⏻ START', bas: '⭘ STOP', c: 'groupe', titre: 'Groupe hydraulique (moteur 115 HP) : marche / arrêt' },
];
const MODES = [['chenilles', 'TRAM'], ['miseEnPlace', 'SET-UP'], ['forage', 'Drilling']];

// marges de l'écran (encoche, barre de gestes) : env() ne se lit pas depuis le script, on le fait porter par une sonde
let sonde = null;
function margesEcran() {
  if (typeof document === 'undefined') return {};
  if (!sonde) {
    sonde = document.createElement('div');
    sonde.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(sonde);
  }
  const c = getComputedStyle(sonde), n = v => parseFloat(v) || 0;
  return { haut: n(c.paddingTop), droite: n(c.paddingRight), bas: n(c.paddingBottom), gauche: n(c.paddingLeft) };
}

export class ConsoleIP67 {
  constructor(pilote, { toast, onVue, onAide, onMenu }) {
    this.p = pilote; this.toast = toast; this.page = 'princ';
    document.head.append(el('style', { text: CSS }));
    this.construit();
    this.hud(onVue, onAide, onMenu);
    this.clavier();
    addEventListener('resize', () => this.echelle());
    this.echelle();
    this.masque(true);
  }

  // ---------- construction ----------
  construit() {
    const racine = el('div', { id: 'console-ip67' });
    const lang = el('div', { class: 'languette' });
    this.btnReplie = el('button', { class: 'sec', text: '▾ Console' });
    this.btnReplie.onclick = () => this.replie(!racine.classList.contains('replie'));
    lang.append(this.btnReplie);
    const boite = el('div', { class: 'boite' });
    // colonne gauche : potentiomètres, joystick gauche
    const g = el('div', { class: 'ip-col' });
    g.append(this.pot('Hold Back', 'holdBack'), this.pot('Pull - Down', 'pullDown'), this.joy('G'));
    // centre : écran, clavier 8, clavier 12
    const c = el('div', { class: 'ip-col' }); c.style.alignItems = 'stretch';
    const ecran = el('div', { class: 'ip-ecran' }); this.lcd = el('div', { class: 'lcd' });
    const touches = el('div', { class: 'touches' });
    this.touches = [['princ', 'Princ.'], ['train', 'Train'], ['alarmes', 'Alarmes'], ['aide', 'Touches']].map(([id, n]) => {
      const b = el('button', { text: n }); b.onclick = () => { this.page = id; this.majTouches(); this.ecran(true); }; touches.append(b); return [id, b];
    });
    // (v71) l'onglet « Touches » liste les raccourcis du clavier : sans objet sur un écran tactile (trois onglets plus larges)
    if (matchMedia('(pointer: coarse)').matches) this.touches.find(([id]) => id === 'aide')[1].hidden = true;
    ecran.append(this.lcd, touches);
    const centre = el('div'); centre.style.cssText = 'display:grid;grid-template-columns:1fr 196px;gap:8px;align-items:start';
    centre.append(ecran, this.huit());
    c.append(centre, this.douze());
    // colonne droite : extincteur et E-STOP, sélecteur de mode, joystick droit
    const d = el('div', { class: 'ip-col' });
    const urg = el('div', { class: 'ip-urg' });
    const feu = el('button', { class: 'feu', title: 'Interrupteur d\'extincteur (option, F23 rep. 10)', text: 'ON 🧯 OFF' });
    feu.onclick = () => this.toast('Interrupteur du système d\'extinction (option) : non simulé.', 2600);
    this.estop = el('button', { class: 'estop', title: 'Arrêt d\'urgence (Espace)', text: 'E-STOP' });
    this.estop.onclick = () => this.urgence();
    urg.append(feu, el('div', {}, this.estop, el('small', { text: 'E-STOP' })));
    const mode = el('div', { class: 'ip-mode' }); const noms = el('div', { class: 'noms' });
    this.btnModes = MODES.map(([m, n]) => { const b = el('button', { text: n }); b.dataset.m = m; b.onclick = () => this.mode(m); noms.append(b); return b; });
    this.cle = el('i'); const cle = el('div', { class: 'cle', title: 'Sélecteur MODE (touche M)' }, this.cle);
    cle.onclick = () => { const i = MODES.findIndex(x => x[0] === this.p.cmd.mode); this.mode(MODES[(i + 1) % 3][0]); };
    mode.append(noms, cle);
    d.append(urg, mode, this.joy('D'));
    boite.append(g, c, d);
    racine.append(lang, boite);
    document.body.append(racine);
    this.racine = racine;
    // rien de la console ne passe à la scène (regard, choix)
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) racine.addEventListener(t, e => e.stopPropagation(), { passive: true });
    this.mode(this.p.cmd.mode);
  }

  pot(nom, cle) {
    const boite = el('div', { class: 'ip-pot', title: `${nom} : glisser vers le haut ou le bas, ou molette` });
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 86 56');
    const arc = document.createElementNS(ns, 'path'); arc.setAttribute('d', 'M10 50 A33 33 0 1 1 76 50'); arc.setAttribute('fill', 'none'); arc.setAttribute('stroke', '#555'); arc.setAttribute('stroke-width', '7');
    const val = arc.cloneNode(); val.setAttribute('stroke', '#fff'); val.setAttribute('stroke-dasharray', '0 400');
    const bouton = document.createElementNS(ns, 'circle'); bouton.setAttribute('cx', 43); bouton.setAttribute('cy', 36); bouton.setAttribute('r', 17); bouton.setAttribute('fill', '#c9ccd0'); bouton.setAttribute('stroke', '#111'); bouton.setAttribute('stroke-width', 3);
    const aig = document.createElementNS(ns, 'line'); aig.setAttribute('stroke', '#111'); aig.setAttribute('stroke-width', 3); aig.setAttribute('stroke-linecap', 'round');
    svg.append(arc, val, bouton, aig);
    const pc = el('span', { text: '' });
    boite.append(el('b', { text: nom }), svg, el('small', {}, el('span', { text: '0%' }), pc, el('span', { text: '100%' })));
    const L = 175;
    const maj = () => {
      const v = this.p.cmd[cle]; val.setAttribute('stroke-dasharray', `${(v * L).toFixed(1)} 400`);
      const a = Math.PI * (1.2 - 1.4 * v) - Math.PI * 0.0, x = 43 + Math.cos(a) * 14, y = 36 - Math.sin(a) * 14;
      aig.setAttribute('x1', 43); aig.setAttribute('y1', 36); aig.setAttribute('x2', x.toFixed(1)); aig.setAttribute('y2', y.toFixed(1));
      pc.textContent = Math.round(v * 100) + ' %';
    };
    let y0 = null, v0 = 0;
    boite.addEventListener('pointerdown', e => { y0 = e.clientY; v0 = this.p.cmd[cle]; capte(boite, e); });
    boite.addEventListener('pointermove', e => { if (y0 === null) return; this.p.cmd[cle] = Math.min(1, Math.max(0, v0 + (y0 - e.clientY) / 120 / (this.k || 1))); maj(); });
    boite.addEventListener('pointerup', () => { y0 = null; }); boite.addEventListener('pointercancel', () => { y0 = null; });
    boite.addEventListener('wheel', e => { e.preventDefault(); this.p.cmd[cle] = Math.min(1, Math.max(0, this.p.cmd[cle] - Math.sign(e.deltaY) * 0.05)); maj(); }, { passive: false });
    this.majPots = [...(this.majPots || []), maj];
    maj();
    return boite;
  }

  // joystick : un seul axe utile (haut / bas), ressort au neutre
  joy(cote) {
    const box = el('div', { class: 'ip-joy' });
    const leg = (h) => el('div', { class: 'leg' }, el('span', { class: 'b', text: cote === 'G' ? `LH ${h}` : `RH ${h}` }),
      el('span', { class: 'r', text: cote === 'G' ? `AVANCE ${h}` : (h === '↑' ? 'ROT ↻' : 'ROT ↺') }),
      el('span', { class: 'n', text: cote === 'G' ? `AVANCE ${h}` : (h === '↑' ? 'ROT ↻' : 'ROT ↺') }));
    const haut = leg('↑'), bas = leg('↓');
    const socle = el('div', { class: 'socle', title: cote === 'G' ? 'Joystick gauche : TRAM = chenille gauche ; SET-UP et Drilling = avance (touches W / S)' : 'Joystick droit : TRAM = chenille droite ; SET-UP et Drilling = rotation (flèches ↑ / ↓)' }, el('div', { class: 'fente' }));
    const knob = el('i'); socle.append(knob);
    box.append(haut, socle, bas);
    const cle = cote === 'G' ? 'joyG' : 'joyD';
    let id = null;
    const pose = (y) => { this.p.cmd[cle] = y; this.souris[cle] = y; knob.style.transform = `translateY(${(-y * 34).toFixed(1)}px)`; };
    const lit = e => { const b = socle.getBoundingClientRect(); const y = -(e.clientY - (b.top + b.height / 2)) / (34 * (this.k || 1)); pose(Math.max(-1, Math.min(1, y))); };
    socle.addEventListener('pointerdown', e => { id = e.pointerId; capte(socle, e); lit(e); });
    socle.addEventListener('pointermove', e => { if (e.pointerId === id) lit(e); });
    const lache = e => { if (e.pointerId !== id) return; id = null; pose(0); };
    socle.addEventListener('pointerup', lache); socle.addEventListener('pointercancel', lache);
    this.souris = this.souris || { joyG: 0, joyD: 0 };
    this.knobs = { ...(this.knobs || {}), [cle]: knob };
    this.legJoy = [...(this.legJoy || []), haut, bas];
    return box;
  }

  huit() {
    const k = el('div'); k.style.cssText = 'display:grid;gap:3px';
    const legH = el('div', { class: 'ip-leg' }), legB = el('div', { class: 'ip-leg' }), cl = el('div', { class: 'ip-clavier' });
    for (const x of [legH, legB, cl]) x.style.gridTemplateColumns = 'repeat(4, 1fr)';
    const rangees = [[], []];
    // (v71) le décalque fait partie de sa touche : le toucher appuie sur la touche d'à côté (cible plus haute)
    HUIT.forEach((f, i) => {
      const h = el('span', { class: f.c === 'groupe' ? 'v' : 'g', text: f.haut, title: f.titre, 'data-touche': `8:${i}:0` });
      const b = el('span', { class: f.c === 'groupe' ? 'rr' : 'g', text: f.bas, title: f.titre, 'data-touche': `8:${i}:1` });
      h.onclick = () => this.huitAppuie(i, 0); b.onclick = () => this.huitAppuie(i, 1);
      legH.append(h); legB.append(b);
    });
    for (const r of [0, 1]) HUIT.forEach((f, i) => {
      const b = el('button', { class: 'bt', title: `${f.titre} (touche ${r ? 'Maj+' : ''}${[7, 8, 9, 0][i]})` });
      b.onclick = () => this.huitAppuie(i, r);
      rangees[r].push(b);
    });
    for (const r of rangees) for (const b of r) cl.append(b);
    this.bt8 = rangees;
    k.append(legH, cl, legB);
    return k;
  }
  huitAppuie(i, r) {
    if (i === 3) { if (r === 0) { if (this.p.demarre()) this.toast('Groupe hydraulique en marche.', 1800); } else { this.p.arrete(); this.toast('Groupe hydraulique arrêté.', 1800); } return; }
    this.toast(HUIT[i].titre + ' : pas encore simulée.', 2600);
  }

  douze() {
    const z = el('div', { class: 'ip-12' });
    const fl = t => el('div', { class: 'fl', text: t });
    const mid = el('div'); mid.style.cssText = 'display:grid;gap:3px';
    const leg = (r) => {
      const L = el('div', { class: 'ip-leg' }); L.style.gridTemplateColumns = 'repeat(6, 1fr)';
      const spans = [];
      for (let i = 0; i < 6; i++) {
        const fr = FONCTIONS.miseEnPlace[i], ff = FONCTIONS.forage[i];
        // (v71) le décalque fait partie de sa touche : le tenir tient la touche (cible deux fois plus haute pour le doigt)
        const cel = el('div', { class: 'decalque', 'data-touche': `12:${i}:${r}` }); cel.style.cssText = 'display:grid;gap:1px';
        cel.addEventListener('pointerdown', e => { capte(cel, e); this.presse12[r][i](true, 'decalque'); });
        for (const t of ['pointerup', 'pointercancel']) cel.addEventListener(t, () => this.presse12[r][i](false, 'decalque'));
        const sr = el('span', { class: 'r', text: COURTS.miseEnPlace[i][r], title: 'SET-UP : ' + (r ? fr.bas : fr.haut) });
        const sn = el('span', { class: 'n', text: COURTS.forage[i][r], title: 'Drilling : ' + (r ? ff.bas : ff.haut) });
        if (r === 0) cel.append(sr, sn); else cel.append(sn, sr);
        L.append(cel); spans.push({ sr, sn });
      }
      return { L, spans };
    };
    const h = leg(0), b = leg(1);
    const cl = el('div', { class: 'ip-clavier' }); cl.style.gridTemplateColumns = 'repeat(6, 1fr)';
    this.bt12 = [[], []]; this.presse12 = [[], []];
    for (const r of [0, 1]) for (let i = 0; i < 6; i++) {
      const bt = el('button', { class: 'bt', title: `Touche ${r ? 'Maj+' : ''}${i + 1}` });
      // la touche reste enfoncée tant qu'un doigt la tient, sur elle ou sur son décalque
      const presse = (on, src = 'souris') => { this.appuie12(i, r, on, src); bt.classList.toggle('presse', !!this.sources.get(`${i}:${r}`)?.size); };
      bt.addEventListener('pointerdown', e => { capte(bt, e); presse(true); });
      bt.addEventListener('pointerup', () => presse(false)); bt.addEventListener('pointercancel', () => presse(false));
      cl.append(bt); this.bt12[r].push(bt); this.presse12[r].push(presse);
    }
    mid.append(h.L, cl, b.L);
    this.leg12 = [h.spans, b.spans];
    z.append(el('div', { class: 'fl' }, fl('↑')), mid, el('div', { class: 'fl' }, fl('↑')));
    z.children[0].append(fl('↓')); z.children[2].append(fl('↓'));
    z.children[0].style.cssText = z.children[2].style.cssText = 'display:grid;align-content:space-between';
    return z;
  }
  // bouton i (colonne), r (0 : haut, 1 : bas) du clavier 12 ; la fonction dépend du mode
  appuie12(i, r, on, src) {
    const m = this.p.cmd.mode;
    const sources = this.sources || (this.sources = new Map());
    const cle = `${i}:${r}`;
    const s = sources.get(cle) || new Set(); on ? s.add(src) : s.delete(src); sources.set(cle, s);
    // ce qui est tenu : id:haut / id:bas selon le mode courant
    this.p.cmd.boutons.clear();
    for (const [k, set] of sources) {
      if (!set.size) continue;
      const [c, rr] = k.split(':').map(Number);
      if (m === 'chenilles') continue;
      const f = (m === 'forage' ? FONCTIONS.forage : FONCTIONS.miseEnPlace)[c];
      this.p.cmd.boutons.add(`${f.id}:${rr ? 'bas' : 'haut'}`);
    }
    if (on && m === 'chenilles') this.toast('Mode TRAM : le clavier 12 ne commande rien. Choisissez SET-UP ou Drilling.', 2400);
  }

  // ---------- HUD de la scène ----------
  hud(onVue, onAide, onMenu) {
    const h = el('div', { id: 'pilote-hud' });
    h.append(el('div', { class: 'pastille titre', text: 'Piloter la Cubex · console IP67' }));
    const vues = el('div', { class: 'pastille vues' }); vues.style.gap = '4px';
    this.btnVues = [['operateur', 'Opérateur'], ['table', 'Table'], ['libre', 'Libre']].map(([id, n]) => {
      const b = el('button', { class: 'sec', text: n }); b.onclick = () => { onVue(id); this.majVues(id); }; vues.append(b); return [id, b];
    });
    h.append(vues, el('div', { class: 'espace' }));
    const menu = el('button', { class: 'sec', text: 'Menu' }); menu.onclick = onMenu; h.append(menu);
    document.body.append(h);
    this.hudEl = h;
    const cs = el('div', { id: 'pilote-conseil' });
    this.conseilTxt = el('div', { class: 'txt' }); this.conseilEtat = el('div', { class: 'etat' });
    this.btnAide = el('button', { class: 'signe', text: 'Faire signe à l\'aide-foreur' });
    this.btnAide.onclick = onAide;
    // (v71) téléphone à l'horizontale : bouton de repli dans la bande, consigne dépliée d'un toucher ; téléphone à la
    // verticale : rappel de le tourner (la console y est trop petite pour le doigt)
    this.btnReplie2 = el('button', { class: 'sec repli2', text: '▾', title: 'Replier la console', 'aria-label': 'Replier la console' });
    this.btnReplie2.onclick = () => this.replie(true);
    this.conseilTxt.onclick = () => { if (cs.classList.contains('bande')) cs.classList.toggle('ouverte'); };
    this.conseilTourne = el('div', { class: 'tourne', text: '⟳ Tournez le téléphone à l\'horizontale : la console sera presque deux fois plus grande.' });
    cs.append(this.btnReplie2, el('b', { text: 'Que faire ?' }), this.conseilTxt, this.btnAide, this.conseilEtat, this.conseilTourne);
    document.body.append(cs);
    this.conseilEl = cs;
  }
  majVues(id) { for (const [k, b] of this.btnVues) b.classList.toggle('actif', k === id); }

  // ---------- clavier de l'ordinateur ----------
  clavier() {
    const T = new Set();
    const touche = (e, on) => {
      if (this.racine.hidden) return;
      if (e.target.closest?.('input,textarea')) return;
      const c = e.code;
      if (on && T.has(c)) return; on ? T.add(c) : T.delete(c);
      // rangée du bas si Maj était tenue À L'APPUI : Maj pressée ou lâchée entre-temps ne change pas la touche qu'on relâche
      // (4 tenu, Maj, puis 4 relâché laissait l'avance rapide enfoncée)
      const bas = this.majTenue(c) ? 1 : 0;
      const dig = /^Digit(\d)$/.exec(c);
      if (dig) {
        const n = +dig[1];
        if (n >= 1 && n <= 6) { this.appuie12(n - 1, bas, on, c); this.bt12[bas][n - 1].classList.toggle('presse', on); }
        else if (on) this.huitAppuie({ 7: 0, 8: 1, 9: 2, 0: 3 }[n], e.shiftKey ? 1 : 0);
        e.preventDefault(); return;
      }
      if (c === 'KeyM' && on) { const i = MODES.findIndex(x => x[0] === this.p.cmd.mode); this.mode(MODES[(i + 1) % 3][0]); }
      if (c === 'Space' && on) { this.urgence(); e.preventDefault(); }
      if (c === 'PageUp' && on) this.ajustePot('pullDown', 0.05); if (c === 'PageDown' && on) this.ajustePot('pullDown', -0.05);
      if (c === 'Home' && on) this.ajustePot('holdBack', 0.05); if (c === 'End' && on) this.ajustePot('holdBack', -0.05);
      if (c === 'KeyG' && on) this.btnAide.click();
      if (['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(c)) e.preventDefault();
      if (this.clavierJoy === false) { this.clav = null; return; }
      this.clav = { joyG: (T.has('KeyW') ? 1 : 0) - (T.has('KeyS') ? 1 : 0), joyD: (T.has('ArrowUp') ? 1 : 0) - (T.has('ArrowDown') ? 1 : 0) };
    };
    this.majEnfoncees = new Map();
    addEventListener('keydown', e => { if (/^Digit[1-6]$/.test(e.code) && !T.has(e.code)) this.majEnfoncees.set(e.code, e.shiftKey); touche(e, true); });
    addEventListener('keyup', e => { touche(e, false); this.majEnfoncees.delete(e.code); });
    const quitte = () => { T.clear(); this.clav = null; this.majEnfoncees.clear(); this.lacheJoysticks(); this.relache(); };
    this.oublieTouches = quitte;   // console masquée : une touche relâchée ensuite n'est plus vue (racine.hidden)
    addEventListener('blur', quitte);
    document.addEventListener('visibilitychange', () => { if (document.hidden) quitte(); });
  }
  majTenue(code) { return !!this.majEnfoncees.get(code); }
  ajustePot(cle, d) { this.p.cmd[cle] = Math.min(1, Math.max(0, this.p.cmd[cle] + d)); for (const f of this.majPots) f(); }

  // ---------- actions ----------
  mode(m) {
    this.p.cmd.mode = m;
    for (const b of this.btnModes) b.classList.toggle('actif', b.dataset.m === m);
    this.cle.style.transform = `rotate(${{ chenilles: -40, miseEnPlace: 0, forage: 40 }[m]}deg)`;
    for (const r of this.leg12 || []) for (const { sr, sn } of r) { sr.classList.toggle('eteint', m !== 'miseEnPlace'); sn.classList.toggle('eteint', m !== 'forage'); }
    for (const l of this.legJoy || []) [...l.children].forEach((s, i) => s.classList.toggle('eteint', ['chenilles', 'miseEnPlace', 'forage'][i] !== m));
    // un bouton tenu change de fonction avec le mode : on le relâche
    this.relache();
  }
  // (v71) plus rien de tenu : changement de mode, console masquée, fenêtre ou onglet quitté (un doigt ou une touche
  // qu'on ne voit jamais se relever ne doit pas laisser une fonction en marche)
  relache() {
    this.sources?.clear(); this.p.cmd.boutons.clear();
    for (const r of this.bt12 || []) for (const b of r) b.classList.remove('presse');
  }
  // joysticks au neutre, d'où qu'ils soient tenus (souris, doigt, clavier)
  lacheJoysticks() {
    for (const k of ['joyG', 'joyD']) { this.p.cmd[k] = 0; if (this.souris) this.souris[k] = 0; if (this.knobs?.[k]) this.knobs[k].style.transform = ''; }
  }
  urgence() {
    const e = !this.p.s.estop;
    this.p.urgence(e);
    this.estop.classList.toggle('enfonce', e);
    this.toast(e ? 'ARRÊT D\'URGENCE : groupe arrêté, air fermé. Touchez le bouton pour le tirer, puis redémarrez le groupe.' : 'Arrêt d\'urgence tiré. Redémarrez le groupe (bouton vert du clavier 8).', 3200);
  }

  echelle() {
    this.tactile = matchMedia('(pointer: coarse)').matches;
    const { k, compacte } = echelleConsole({ l: innerWidth, h: innerHeight, tactile: this.tactile, marges: margesEcran() });
    this.k = k; this.compacte = compacte; this.racine.style.setProperty('--k', k.toFixed(3));
    this.disposition();
  }
  replie(oui) { this.racine.classList.toggle('replie', !!oui); this.disposition(); }
  // (v71) disposition selon l'écran et le repli. « bande » : téléphone à l'horizontale, console ouverte.
  disposition() {
    const plie = this.racine.classList.contains('replie'), bande = this.compacte && !plie, corps = document.body;
    this.racine.classList.toggle('compacte', this.compacte);
    this.conseilEl.classList.toggle('bande', bande); this.hudEl.classList.toggle('bande', bande);
    if (!bande) this.conseilEl.classList.remove('ouverte');
    this.btnReplie.textContent = plie ? '▴ Console' : '▾ Console';
    this.btnAide.textContent = bande ? 'Signe à l\'aide' : 'Faire signe à l\'aide-foreur';
    this.conseilTourne.classList.toggle('vu', !this.compacte && this.k < 0.5 && innerHeight > innerWidth);
    // place du message bref (voir le style) : au-dessus de la console, ou sous la bande
    corps.classList.toggle('pilote-bande', bande && !this.racine.hidden);
    corps.classList.toggle('console-large', !plie && !this.racine.hidden && (innerWidth - LARGE * this.k) / 2 < 170);
    corps.style.setProperty('--console-h', Math.round(plie ? hautConsole(0, this.tactile) : hautConsole(this.k, this.tactile)) + 'px');
  }
  masque(oui) {
    this.racine.hidden = oui; this.hudEl.hidden = oui; this.conseilEl.hidden = oui;
    document.body.classList.toggle('pilote', !oui); this.disposition();
    if (!oui && matchMedia('(pointer: coarse)').matches && innerHeight > innerWidth) this.toast('Tournez le téléphone à l\'horizontale : la console sera plus grande.', 3600);
    if (oui) { this.lacheJoysticks(); this.relache(); this.oublieTouches?.(); }
  }

  // ---------- chaque image ----------
  maj(dt) {
    if (this.racine.hidden) return;
    const c = this.p.cmd;
    // la souris (ou le doigt) a priorité sur le clavier ; clavier : rampe douce
    for (const k of ['joyG', 'joyD']) {
      if (Math.abs(this.souris[k]) > 0.01) continue;
      const cible = this.clav ? this.clav[k] : 0;
      c[k] += Math.sign(cible - c[k]) * Math.min(Math.abs(cible - c[k]), dt * 2.2);
      this.knobs[k].style.transform = `translateY(${(-c[k] * 34).toFixed(1)}px)`;
    }
    this.racine.classList.toggle('tenue', !!this.compacte && (Math.abs(c.joyG) > 0.05 || Math.abs(c.joyD) > 0.05 || c.boutons.size > 0));
    const consigne = this.conseilTxt.textContent;
    if (consigne !== this._consigne || c.mode !== this._modeVu) { this._consigne = consigne; this._modeVu = c.mode; this.cercle(visees(consigne, c.mode)); }
    const s = this.p.s;
    this.bt8[0][3].classList.toggle('led', s.pompe);
    const bascules = ['air', 'eau', 'pompeEau'];
    bascules.forEach((id, i) => { this.bt12[0][i].classList.toggle('led', s[id]); });
    this.ecranT = (this.ecranT || 0) + dt;
    if (this.ecranT > 0.12) { this.ecranT = 0; this.ecran(); }
  }
  // entoure les commandes nommées par la consigne (visees), et elles seules
  cercle(L) {
    for (const e of this.racine.querySelectorAll('.vise')) e.classList.remove('vise');
    const [gH, gB, dH, dB] = this.legJoy;
    for (const x of L) {
      const [quoi, i, r] = x.split(':');
      const e = quoi === 'estop' ? this.estop : quoi === 'mode' ? this.btnModes.find(b => b.dataset.m === i) : quoi === 'joyG' ? (i > 0 ? gH : gB) : quoi === 'joyD' ? (i > 0 ? dH : dB) : (quoi === '8' ? this.bt8 : this.bt12)[r][i];
      e?.classList.add('vise');
    }
    this.conseilEl.classList.toggle('vise', L.length > 0);
  }
  majTouches() { for (const [id, b] of this.touches) b.classList.toggle('on', id === this.page); }

  ecran() {
    const p = this.p, s = p.s, c = p.cmd;
    const nm = { chenilles: 'TRAM', miseEnPlace: 'SET-UP', forage: 'DRILLING' }[c.mode];
    const ligne = (a, b, cl = '') => `<div class="l"><span>${a}</span><span class="${cl}">${b}</span></div>`;
    const barre = v => `<span class="barre"><i style="width:${Math.round(100 * Math.min(1, Math.max(0, v)))}%"></i></span>`;
    const f = (x, n = 2) => x.toFixed(n).replace('.', ',');
    const al = [...p.actives.values()].at(-1);
    let h = `<div class="t"><span>CUBEX 5200 · ${nm}</span><span class="${s.estop ? 'rg' : s.pompe ? 'ok' : 'no'}">${s.estop ? 'E-STOP' : s.pompe ? 'GROUPE ON' : 'GROUPE OFF'}</span></div>`;
    if (this.page === 'princ') {
      h += ligne('Rotation', `${f(s.w / (2 * Math.PI) * 60, 0)} tr/min · ${f(s.pRot, 0)} bar`);
      h += ligne('Avance', `${f(s.v, 2)} m/s · ${f(s.pAvance, 0)} bar`);
      h += ligne('Pull-down ' + barre(c.pullDown), `Hold back ${barre(c.holdBack)}`);
      h += ligne('Air · Eau · Pompe', `<span class="${s.air ? 'ok' : 'no'}">${s.air ? 'ON' : 'OFF'}</span> · <span class="${s.eau ? 'ok' : 'no'}">${s.eau ? 'ON' : 'OFF'}</span> · <span class="${s.pompeEau ? 'ok' : 'no'}">${s.pompeEau ? 'ON' : 'OFF'}</span>`);
      h += ligne('Slips · Centreur', `${s.tables < 0.05 ? (p.tenue >= 0 ? 'FERMÉS (coche)' : 'FERMÉS') : s.tables > 0.95 ? 'OUVERTS' : 'EN COURSE'} · ${s.centreur < 0.05 ? 'FERMÉ' : 'OUVERT'}`);
      h += ligne('Tête (course)', `${f(s.dx + 1.36, 2)} m · forage ${f(s.profondeur, 2)} m`);
      h += al ? `<div class="l al">⚠ ${al}</div>` : ligne('Mât', `${f(s.bascule * 180 / Math.PI, 0)}° couché · pivot ${f(s.pivot * 180 / Math.PI, 0)}°`);
    } else if (this.page === 'train') {
      const n = p.tiges.length;
      h += ligne('Tiges dans le trou', n ? String(n) : '0');
      h += ligne('Saver sub', p.saver.e > 0 ? `vissé ${f(p.saver.e, 1)} / ${TOURS} tours${p.saver.casse ? ' · CASSÉ' : ''}` : 'libre', p.saver.casse ? 'al' : '');
      for (let i = n - 2; i >= Math.max(0, n - 4); i--) h += ligne(`Joint ${i + 1}/${i + 2}`, p.joints[i].e > 0 ? `vissé ${f(p.joints[i].e, 1)} / ${TOURS}${p.joints[i].casse ? ' · cassé' : ''}` : 'dévissé', p.joints[i].e > 0 ? '' : 'ok');
      h += ligne('Prise des slips', p.tenue >= 0 ? `tige ${p.tenue + 1} (coche)` : '—');
      h += ligne('Rack', `${this.p.ch.rackTiges?.userData.prochain ?? 0} / ${this.p.ch.rackTiges?.userData.capacite ?? 0} places prises`);
    } else if (this.page === 'alarmes') {
      const L = p.alarmes.slice(0, 6);
      h += L.length ? L.map(a => `<div class="l ${a.grave ? 'rg' : 'al'}"><span>${a.texte}</span></div>`).join('') : '<div class="l no">Aucune alarme.</div>';
    } else {
      h += ligne('W / S', 'joystick gauche (avance, chenille G)');
      h += ligne('↑ / ↓', 'joystick droit (rotation, chenille D)');
      h += ligne('1 à 6 · Maj+1 à 6', 'clavier 12, haut · bas');
      h += ligne('7 à 0 · Maj', 'clavier 8 (0 : groupe ON, Maj+0 : OFF)');
      h += ligne('M · Espace', 'mode · arrêt d\'urgence');
      h += ligne('PgPréc / PgSuiv', 'Pull-down ; Début / Fin : Hold back');
      h += ligne('G', 'faire signe à l\'aide-foreur');
    }
    if (h !== this.lcdH) { this.lcdH = h; this.lcd.innerHTML = h; }
    this.majTouches();
  }
}
