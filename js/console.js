// console.js : console IP67 de la Cubex (télécommande de l'opérateur), d'après la photo du manuel F22 (P15125-MRI-F22).
// Même disposition que la vraie console : potentiomètres Hold Back et Pull-Down à gauche, écran couleur Danfoss au centre,
// clavier 8 boutons, arrêt d'urgence et sélecteur TRAM / SET-UP / Drilling à droite, joysticks gauche et droit en bas de
// part et d'autre du clavier 12 boutons. Les décalques du clavier 12 ont deux bandes : rouge = mise en place (SET-UP),
// noire = forage (Drilling). La console se replie pour dégager la vue.
// (v80) Elle ne rapetisse plus avec l'écran : textes et touches gardent leur taille (au doigt, 44 points et 12 points de texte
// au moins) et c'est la disposition qui change (formeConsole, js/console-echelle.js). Sur téléphone, chaque touche du clavier
// 12 porte la fonction du mode choisi, dans la couleur de sa bande ; l'écran et les potentiomètres s'ouvrent avec « Écran » ;
// les commandes non simulées (clavier 8, colonnes 1 à 3, interrupteur d'extincteur) n'y sont pas montrées.
import { FONCTIONS } from './pilotage.js';
import { TOURS } from './cycle.js';
import { LARGE_MAX, TOUCHES12, formeConsole, inclinaison, inscription, nommeTouches, sansClavier, visees } from './console-echelle.js';

const CSS = `
#console-ip67 { --t: 13px; --joy: 104px; --cote: 168px; position: fixed; z-index: 14; left: calc(50% + (env(safe-area-inset-left) - env(safe-area-inset-right)) / 2); bottom: calc(4px + env(safe-area-inset-bottom)); transform: translateX(-50%);
  width: min(${LARGE_MAX}px, calc(100vw - 8px - env(safe-area-inset-left) - env(safe-area-inset-right))); font: var(--t)/1.15 system-ui, "Segoe UI", Roboto, sans-serif; color: #111;
  user-select: none; -webkit-user-select: none; touch-action: none; }
#console-ip67 button { font: inherit; color: inherit; border: 0; padding: 0; margin: 0; border-radius: 4px; min-width: 0; touch-action: none; }
#console-ip67 button:focus-visible { outline: 3px solid #fff; outline-offset: 0; box-shadow: 0 0 0 5px #111; position: relative; z-index: 2; }
#console-ip67 .boite { display: grid; gap: 8px; padding: 10px 12px; background: linear-gradient(#d9dadb, #c3c5c7); border: 3px solid #8b8e92; border-radius: 14px; box-shadow: 0 8px 30px #000b, inset 0 1px 0 #fff8; }
.ip-pot.hb { grid-area: hb; } .ip-pot.pd { grid-area: pd; } .ip-ecran { grid-area: ec; } .ip-k8.autres { grid-area: ka; } .ip-k8.groupe { grid-area: kg; } .ip-urg { grid-area: ur; } .ip-mode { grid-area: mo; }
.ip-joy.gauche { grid-area: jg; } .ip-joy.droit { grid-area: jd; } .ip-k12 { grid-area: kk; } .ip-mini { grid-area: mi; } .ip-outils { grid-area: ou; }
.ip-mini, .ip-outils { display: none; } .ip-panneau, .ip-rang, .ip-milieu { display: contents; }   /* trois regroupements qui ne servent qu'au téléphone */
/* repliée, il ne reste que la languette : le cadre vide prenait le toucher sur le bas de la manette */
#console-ip67.replie { width: max-content; } #console-ip67.replie .boite { display: none; }
#console-ip67 .languette { display: flex; justify-content: center; margin-bottom: 4px; pointer-events: none; }
#console-ip67 .languette button { pointer-events: auto; padding: 5px 14px; font-weight: 650; border-radius: 10px; background: #1c1f22e6; color: #f2f2f0; border: 1px solid #3a3f45; }
/* ---- potentiomètres ---- */
.ip-pot { position: relative; min-width: 0; background: #2a2b2d; border-radius: 10px; padding: 5px 8px; color: #fff; text-align: center; cursor: ns-resize; touch-action: none; display: grid; align-content: center; justify-items: center; font-weight: 700; }
.ip-pot svg { width: 78px; height: 51px; display: block; } .ip-pot .v { display: inline-block; margin-left: .5em; white-space: nowrap; color: #7fd1ff; font-variant-numeric: tabular-nums; }
.ip-pot .mm { position: absolute; left: 10px; right: 10px; bottom: 5px; display: flex; justify-content: space-between; pointer-events: none; }
/* ---- écran Danfoss ---- */
.ip-ecran { min-width: 0; background: #111; border-radius: 10px; padding: 6px; border: 2px solid #555; display: grid; gap: 5px; container-type: inline-size; }
.ip-ecran .lcd { background: #0b1c2a; color: #d9f1ff; border-radius: 4px; padding: 5px 7px; font: var(--t)/1.25 ui-monospace, Menlo, Consolas, monospace; min-height: 10.8em; overflow: hidden; }
@container (max-width: 380px) { .ip-ecran .lcd { font-size: clamp(12px, 3.35cqw, var(--t)); } }
.lcd .t { display: flex; justify-content: space-between; gap: 6px; color: #7fd1ff; border-bottom: 1px solid #23435a; margin-bottom: 3px; font-weight: 700; }
.lcd .l { display: flex; justify-content: space-between; gap: 6px; } .lcd .l span:first-child:not(:only-child) { white-space: nowrap; } .lcd .l span:last-child:not(:only-child) { text-align: right; } .ip-ecran .ok { color: #8ff0a4; } .lcd .no { color: #93a3b0; } .lcd .al { color: #ffb347; } .lcd .une span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .lcd .rg { color: #ff8a7b; }
.lcd .barre { display: inline-block; width: 4.6em; height: 7px; background: #23435a; vertical-align: middle; } .lcd .barre i { display: block; height: 100%; background: #7fd1ff; }
.ip-ecran .touches { display: flex; gap: 5px; } #console-ip67 .touches button { flex: 1; min-height: 28px; padding: 0 6px; background: #2a2b2d; color: #ddd; border: 1px solid #000; font-weight: 600; }
#console-ip67 .touches button.on { color: #7fd1ff; border-color: #7fd1ff; }
/* ---- claviers : une touche = son décalque (ou ses deux bandes) et son bouton blanc, le tout sous le doigt ---- */
.ip-k12, .ip-k8 { min-width: 0; display: grid; }
.ip-k12 { grid-template-columns: 24px repeat(6, minmax(0, 1fr)) 24px; } .ip-k12 .ip-t.h { grid-row: 1; } .ip-k12 .ip-t.b { grid-row: 2; } .ip-k8.autres { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ip-k12 .fl { grid-row: 1 / 3; display: flex; flex-direction: column; justify-content: space-between; align-items: center; font-size: 24px; font-weight: 900; line-height: 1; color: #111; } .ip-k12 .fl.gauche { grid-column: 1; } .ip-k12 .fl.droite { grid-column: 8; }
#console-ip67 .ip-t { display: flex; flex-direction: column; background: none; font-weight: 700; text-align: center; cursor: pointer; border-radius: 0; }
.ip-t .dc { display: grid; place-content: center; min-height: 1.45em; margin: 0 1px 1px; padding: 1px 0; border-radius: 2px; color: #fff; line-height: 1.08; letter-spacing: -.02em; } .ip-t.b .dc { margin: 1px 1px 0; }
.ip-t .r, .ip-t .rr { background: #b8261b; } .ip-t .n { background: #232323; } .ip-t .gr { background: #55585c; } .ip-t .ve { background: #237a2d; }
.ip-t .ov { flex: 1; display: grid; place-items: center; min-height: 32px; padding: 4px 5px; background: #111; } .ip-t.h .ov { padding-bottom: 2px; } .ip-t.b .ov { padding-top: 2px; }
.ip-t.h.un .ov { border-top-left-radius: 9px; } .ip-t.h.de .ov { border-top-right-radius: 9px; } .ip-t.b.un .ov { border-bottom-left-radius: 9px; } .ip-t.b.de .ov { border-bottom-right-radius: 9px; }
.ip-t .ov i { position: relative; display: grid; place-items: center; font-style: normal; width: min(100%, 76px); height: 100%; min-height: 24px; max-height: 34px; border-radius: 15px / 12px; background: radial-gradient(#e9eaeb, #b9bcbf); color: #111; line-height: 1.05; }
.ip-t:active .ov i, .ip-t.presse .ov i { background: radial-gradient(#9ea2a6, #6c7074); }
.ip-t.led .ov i::after { content: ""; position: absolute; right: 7px; top: 5px; width: 8px; height: 8px; border-radius: 50%; background: #1fae3c; box-shadow: 0 0 0 1px #0a5, 0 0 6px #6f6; }
.ip-t .ov u { display: none; } .ip-t .eteint { opacity: .42; }
.ip-k12 .tram { display: none; }
/* ---- E-STOP, extincteur, sélecteur ---- */
.ip-urg { display: flex; gap: 10px; align-items: center; justify-content: center; background: #2a2b2d; border-radius: 10px; padding: 6px 8px; color: #fff; font-weight: 800; text-align: center; }
#console-ip67 .estop { flex: none; width: 62px; height: 62px; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #ff5b4a, #b3120a 70%); border: 6px solid #e4b419; box-shadow: 0 3px 0 #000; color: #fff; font-weight: 800; font-size: 12px; letter-spacing: -.03em; }
#console-ip67 .estop.enfonce { transform: scale(.9); box-shadow: inset 0 3px 8px #000; background: radial-gradient(circle at 50% 50%, #9c1009, #6b0a05); }
#console-ip67 .feu { min-width: 44px; min-height: 58px; border-radius: 6px; background: #444; color: #fff; border: 1px solid #000; line-height: 1.2; }
.ip-mode { display: grid; grid-template-columns: 1fr 34px; gap: 6px; align-items: stretch; } .ip-mode .noms { display: grid; gap: 4px; }
#console-ip67 .noms button { min-height: 28px; padding: 0 8px; font-weight: 800; background: #fff; color: #111; border: 1px solid #333; text-align: left; }
#console-ip67 .noms button[data-m="miseEnPlace"] { background: #b8261b; color: #fff; } #console-ip67 .noms button[data-m="forage"] { background: #232323; color: #fff; }
#console-ip67 .noms button.actif { outline: 3px solid #f2c230; outline-offset: 0; }
.ip-mode .cle { min-height: 60px; background: #1b1b1b; border-radius: 6px; position: relative; cursor: pointer; }
.ip-mode .cle i { position: absolute; left: 13px; top: calc(50% - 24px); width: 8px; height: 48px; background: #c39a2a; border-radius: 4px; transition: transform .2s; }
/* ---- joysticks ---- */
.ip-joy { min-width: 0; display: grid; gap: 3px; justify-items: center; align-content: center; font-weight: 700; }
.ip-joy .leg { display: flex; flex-wrap: wrap; gap: 3px; justify-content: center; } .ip-joy .leg span { padding: 2px 5px; border-radius: 3px; white-space: nowrap; }
.ip-joy .leg .b { background: #fff; color: #111; box-shadow: inset 0 0 0 1px #333; } .ip-joy .leg .rn { background: linear-gradient(90deg, #b8261b 50%, #232323 50%); color: #fff; } .ip-joy .leg .eteint { opacity: .42; }
.ip-joy .leg.mep .rn { background: #b8261b; } .ip-joy .leg.for .rn { background: #232323; }
.ip-joy .socle { width: var(--joy); height: var(--joy); border-radius: 50%; background: radial-gradient(#444 0 40%, #1a1a1a 41% 64%, #9a9da1 65%); position: relative; touch-action: none; cursor: grab; box-shadow: 0 2px 6px #0008; }
.ip-joy .socle .fente { position: absolute; left: 45%; top: 10%; width: 10%; height: 80%; border-radius: 5px; background: #0006; }
.ip-joy .socle i { position: absolute; left: 28%; top: 28%; width: 44%; height: 44%; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #555, #0d0d0d); box-shadow: 0 4px 6px #000a; }
/* ---- commande que la consigne demande : cerclée de bleu (le jaune dit déjà le mode choisi) ---- */
#console-ip67 .vise { box-shadow: 0 0 0 2px #111, 0 0 0 5px #19c8ff; position: relative; z-index: 1; }
/* ======== large : ordinateur, tablette à l'horizontale ======== */
#console-ip67[data-forme=large] .boite { grid-template: "hb ec ka kg ur ur" 1fr "pd ec ka kg mo mo" 1fr "jg kk kk kk jd jd" auto / var(--cote) minmax(0, 1fr) minmax(138px, 174px) 62px 66px calc(var(--cote) - 74px); }
#console-ip67[data-forme=large].dense .boite { grid-template: "hb ec ka kg ur mo" 1fr "pd ec ka kg ur mo" 1fr "jg kk kk kk jd jd" auto / var(--cote) minmax(0, 1fr) minmax(138px, 174px) 62px 66px calc(var(--cote) - 74px); }
#console-ip67 .ip-k8.groupe { margin-left: -8px; }
#console-ip67[data-forme=large] .ip-k12 .dc { letter-spacing: -.045em; }
/* une inscription sur deux lignes ne décale plus les boutons de sa colonne : bandes et boutons sont alignés d'une colonne à l'autre */
@supports (grid-template-rows: subgrid) {
  #console-ip67[data-forme=large] .ip-k12 { grid-template-rows: auto auto minmax(0, 1fr) minmax(0, 1fr) auto auto; } #console-ip67[data-forme=large] .ip-k12 .fl { grid-row: 1 / 7; }
  #console-ip67[data-forme=large] .ip-k12 .ip-t { display: grid; grid-template-rows: subgrid; grid-row: 1 / span 3; } #console-ip67[data-forme=large] .ip-k12 .ip-t.b { grid-row: 4 / span 3; }
  #console-ip67[data-forme=large] .ip-k12 .n { grid-row: 2; } #console-ip67[data-forme=large] .ip-k12 :is(.h .r, .b .ov) { grid-row: 1; } #console-ip67[data-forme=large] .ip-k12 :is(.h .ov, .b .r) { grid-row: 3; }
}
#console-ip67.dense .ip-ecran { grid-template-columns: minmax(0, 1fr) auto; } #console-ip67.dense .lcd { letter-spacing: -.035em; } #console-ip67.dense .touches { flex-direction: column; }
#console-ip67.dense .ip-urg { flex-direction: column; padding: 6px 2px; } #console-ip67.dense .ip-mode { grid-template-columns: 1fr; } #console-ip67.dense .cle { display: none; }
#console-ip67.dense .ip-pot { padding: 3px 8px; } #console-ip67.dense .ip-pot svg { width: 66px; height: 43px; } #console-ip67.dense .boite { gap: 6px 8px; padding: 7px 10px; }
/* fenêtre basse (ordinateur portable) : la bande et le décalque du mode éteint s'effacent, la scène reprend leur place */
#console-ip67.basse :is(.ip-k12:not(.sans) .dc, .leg span).eteint { display: none; }
/* ======== haute : tablette tenue droite, écran et claviers l'un sous l'autre comme sur la vraie console ======== */
#console-ip67[data-forme=haute] .boite { grid-template: "hb ec ec ur" 1fr "pd ec ec mo" auto "jg ka kg jd" auto "jg kk kk jd" auto / var(--cote) minmax(0, 3fr) minmax(0, 1fr) var(--cote); }
#console-ip67[data-forme=haute] .ip-joy { align-content: end; } #console-ip67[data-forme=haute] .ip-urg { gap: 6px; padding: 6px 4px; } #console-ip67[data-forme=haute] .ip-k12 { grid-template-columns: 19px repeat(6, minmax(0, 1fr)) 19px; } #console-ip67[data-forme=haute] .ip-t { container-type: inline-size; } #console-ip67[data-forme=haute] .ip-t .dc { min-height: 2.4em; font-size: clamp(14px, 20cqw, var(--t)); letter-spacing: -.04em; } #console-ip67[data-forme=haute] .ip-k8 .dc { min-height: 1.45em; }
/* ---- au doigt : rien sous 44 points ---- */
#console-ip67.tactile :is(.noms button, .touches button, .languette button) { min-height: 44px; } #console-ip67.tactile .touches button { min-width: 48px; }
#console-ip67.tactile .ip-t { min-height: 60px; }
/* ======== téléphone : une touche par fonction, celle du mode choisi, dans la couleur de sa bande ======== */
#console-ip67.tel :is(.cle, .feu, .fl, .ip-k8.autres, .ip-panneau), #console-ip67.tel:not(.replie) .languette { display: none; }
#console-ip67.tel .boite { position: relative; gap: 5px; padding: 5px; border-width: 2px; }
#console-ip67.tel .ip-mini { display: flex; flex-wrap: wrap; gap: 0 8px; overflow: hidden; background: #0b1c2a; color: #d9f1ff; border-radius: 5px; padding: 2px 7px; font: 600 12px/16px system-ui, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; cursor: pointer; }
.ip-mini span { white-space: nowrap; } .ip-mini .ok { color: #8ff0a4; } .ip-mini .no { color: #93a3b0; } .ip-mini .al { color: #ffb347; }
#console-ip67.tel .ip-outils { display: flex; gap: 4px; } #console-ip67.tel .ip-outils button { flex: 1; min-width: 44px; min-height: 44px; background: #1c1f22; color: #f2f2f0; border: 1px solid #5a6067; font-weight: 650; }
#console-ip67.tel .ip-outils button[aria-expanded=true] { background: #0b1c2a; border-color: #7fd1ff; color: #7fd1ff; }
#console-ip67.tel .ip-mode { grid-template-columns: 1fr; } #console-ip67.tel .noms button { min-height: 44px; }
#console-ip67.tel .ip-urg { padding: 0; background: none; } #console-ip67.tel .estop { width: 60px; height: 60px; border-width: 5px; }
#console-ip67.tel .ip-k12 { position: relative; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 3px; } #console-ip67.tel .ip-k8.groupe { margin: 0; gap: 3px; }
#console-ip67.tel .ip-t { min-height: 52px; background: #111; border-radius: 7px; overflow: hidden; container-type: inline-size; }
#console-ip67.tel .ip-t .dc { margin: 0; border-radius: 0; min-height: 2.3em; font-size: clamp(12px, 22cqw, var(--t)); letter-spacing: -.025em; } #console-ip67.tel .ip-k8 .dc { min-height: 1.5em; }
#console-ip67.tel .ip-t :is(.dc.eteint, .dc em, u.eteint) { display: none; }
#console-ip67.tel .ip-t .ov { min-height: 25px; padding: 2px 3px 3px; } #console-ip67.tel .ip-t .ov i { width: 100%; max-height: 44px; min-height: 21px; border-radius: 11px; }
#console-ip67.tel .ip-t .ov u { display: flex; gap: 4px; align-items: center; text-decoration: none; font-size: clamp(12px, 17.5cqw, var(--t)); } .ip-t .ov u b { font-size: 1.2em; line-height: .8; }
@container (max-width: 68px) { #console-ip67.tel .ov u b + span { display: none; } }
@container (max-width: 56px) { #console-ip67.tel .ip-t :is(.dc, .ov u) { letter-spacing: -.05em; } }
#console-ip67.tel .ip-t.led .ov i { background: radial-gradient(#d9f7df, #9fdcae); } #console-ip67.tel .ip-t.led .ov i::after { display: none; }
#console-ip67.tel .ip-k12.sans .ip-t { visibility: hidden; } #console-ip67.tel .ip-k12.sans .tram { display: grid; place-content: center; position: absolute; inset: 0; padding: 6px 12px; text-align: center; background: #1c1f22e6; color: #f2f2f0; border-radius: 8px; font-size: max(13px, var(--t)); line-height: 1.35; }
#console-ip67.tel .ip-joy .leg .eteint { display: none; } #console-ip67.tel .ip-joy .leg span { font-size: 12px; letter-spacing: -.02em; }
#console-ip67.tel .ip-ecran { padding: 4px; } #console-ip67[data-forme=paysage] .ip-ecran { grid-template-columns: minmax(0, 1fr) auto; } #console-ip67[data-forme=paysage] .touches { flex-direction: column; } #console-ip67[data-forme=paysage] .lcd .barre { width: 3.6em; } #console-ip67[data-forme=paysage] .touches button { padding: 0 4px; } #console-ip67.tel .ip-pot { padding: 3px 6px; } #console-ip67.tel .ip-pot svg { width: 66px; height: 43px; }
/* ---- téléphone tenu droit ---- */
#console-ip67[data-forme=portrait] .boite { grid-template: "rg rg rg" auto "mi mi mi" auto "kk kk kk" auto "jg kg jd" auto / var(--cote) minmax(0, 1fr) var(--cote); }
#console-ip67[data-forme=portrait] .ip-rang { grid-area: rg; display: flex; gap: 5px; align-items: center; } #console-ip67[data-forme=portrait] .ip-mode { flex: 1; } #console-ip67[data-forme=portrait] .noms { grid-template-columns: repeat(3, 1fr); } #console-ip67[data-forme=portrait] .noms button { padding: 0 1px; text-align: center; white-space: nowrap; letter-spacing: -.03em; }
#console-ip67[data-forme=portrait] .ip-mini { height: 36px; } #console-ip67[data-forme=portrait] .ip-t { min-height: 58px; }
#console-ip67[data-forme=portrait].ouvert .ip-panneau { display: grid; position: absolute; left: 0; right: 0; bottom: calc(100% + 6px); grid-template: "hb pd" auto "ec ec" auto / 1fr 1fr; gap: 5px; padding: 5px; background: #3a3d41; border-radius: 12px; box-shadow: 0 4px 20px #000b; }
/* ---- téléphone à l'horizontale : deux moitiés, une sous chaque pouce, le clavier 12 entre elles ; le reste est à la scène ---- */
#console-ip67[data-forme=paysage]:not(.replie) { left: calc(4px + env(safe-area-inset-left)); right: calc(4px + env(safe-area-inset-right)); top: calc(4px + env(safe-area-inset-top)); width: auto; transform: none; pointer-events: none; }
#console-ip67[data-forme=paysage] .boite { height: 100%; padding: 0; border: 0; background: none; box-shadow: none; gap: 4px;
  grid-template: "mo ou kk .  ." 44px "mo ou kk ur kg" 92px "jg jg kk jd jd" minmax(0, 1fr) / calc(var(--cote) - 48px) 44px minmax(0, 1fr) 60px calc(var(--cote) - 64px); }
#console-ip67[data-forme=paysage] :is(.ip-mode, .ip-outils, .ip-urg, .ip-k8, .ip-mini, .ip-k12, .socle) { pointer-events: auto; } #console-ip67[data-forme=paysage] .ip-joy { align-self: end; }
#console-ip67[data-forme=paysage] .ip-milieu { grid-area: kk; align-self: end; display: flex; flex-direction: column; gap: 4px; margin: 0 2px; container-type: inline-size; } #console-ip67[data-forme=paysage] .ip-mini { height: 20px; }
/* deux lignes d'avance quand une seule ne suffit pas (l'eau et la pompe passaient sous le bord) : la hauteur ne change pas avec l'état, les touches ne bougent pas */
@container (max-width: 572px) { #console-ip67[data-forme=paysage] .ip-mini { height: 36px; } }
@media (max-width: 345px) { #console-ip67.tel .ip-mini { gap: 0 6px; letter-spacing: -.025em; } }
#console-ip67[data-forme=paysage] .ip-k8 .ip-t { min-height: 44px; } #console-ip67[data-forme=paysage] .ip-k8 .ov u { font-size: 12px; letter-spacing: -.04em; }
#console-ip67[data-forme=paysage] .ip-outils { flex-direction: column; } #console-ip67[data-forme=paysage] :is(.noms, .ip-outils) button:not(.vise) { box-shadow: 0 1px 4px #0009; } #console-ip67[data-forme=paysage] .noms button { padding: 0 5px; white-space: nowrap; }
#console-ip67[data-forme=paysage] .ip-k12.sans .ip-t { display: none; } #console-ip67[data-forme=paysage] .ip-k12.sans .tram { position: static; grid-column: 1 / -1; padding: 4px 10px; font-size: var(--t); }
#console-ip67[data-forme=paysage] .leg span { box-shadow: 0 0 0 1px #0008; }
#console-ip67[data-forme=paysage].ouvert .ip-panneau { display: grid; position: absolute; z-index: 3; left: calc(var(--cote) + 6px); right: calc(var(--cote) + 6px); top: 0; grid-template: "hb ec" 1fr "pd ec" 1fr / 104px minmax(0, 1fr); gap: 5px; padding: 5px; background: #3a3d41; border-radius: 12px; box-shadow: 0 4px 20px #000b; }
/* ======== barre des vues et consigne « Que faire ? » ======== */
#pilote-conseil.vise b::after { content: " · cerclé de bleu"; color: #19c8ff; text-transform: none; letter-spacing: 0; } #console-ip67.replie ~ #pilote-conseil.vise b::after { content: none; }
#pilote-hud { position: fixed; top: max(10px, env(safe-area-inset-top)); left: 12px; right: 12px; z-index: 10; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; pointer-events: none; }
#pilote-hud > * { pointer-events: auto; }
#pilote-hud button { padding: 8px 12px; }
#pilote-hud .vues button.actif { background: var(--jaune); color: #111; } #pilote-hud .vue1 { display: none; }
#pilote-conseil { position: fixed; left: 12px; top: calc(70px + env(safe-area-inset-top)); z-index: 10; width: min(330px, calc(100vw / var(--zoom) - 24px)); padding: 9px 12px; background: #111315e6; border: 1px solid var(--bord); border-left: 5px solid var(--jaune); border-radius: 10px; font-size: 14px; line-height: 1.3; }
#pilote-conseil b { display: block; color: var(--jaune); font-size: 12px; text-transform: uppercase; letter-spacing: .05em; margin-bottom: 2px; }
#pilote-conseil button:disabled { opacity: .4; cursor: default; }
#pilote-conseil button { margin-top: 8px; padding: 7px 10px; font-size: 14px; width: 100%; }
#pilote-conseil .etat { margin-top: 5px; color: var(--doux); font-size: 12.5px; } #pilote-conseil .etat:empty { display: none; }
/* sous la barre des vues, plus haute au doigt : la consigne en couvrait le bas (12 points des boutons sur téléphone) */
@media (pointer: coarse) { #pilote-conseil { top: calc(76px + env(safe-area-inset-top)); } #pilote-conseil button { min-height: 44px; } }
body.grand-texte #pilote-conseil:not(.bande) { zoom: 1.15; }   /* « Texte : grand » : la consigne aussi (celle du téléphone à l'horizontale grossit son texte, sa place est comptée) */
@media (max-width: 700px) { #pilote-hud .titre { display: none; } }
/* petit téléphone : « Menu » passait à la ligne, sous la consigne qui le couvrait (« Texte : grand », 360 de large) */
@media (max-width: 420px) { #pilote-hud { gap: 4px; flex-wrap: nowrap; } #pilote-hud .vues { padding: 4px; } #pilote-hud button { padding: 8px 7px; } }
@media (max-width: 340px) { #pilote-hud button { padding: 8px 4px; } }
/* téléphone : la place va à la scène. Le signe à l'aide-foreur ne se montre que lorsqu'on peut le faire. */
body.pilote-tel #pilote-conseil { font-size: 13px; } body.pilote-tel #pilote-conseil .signe:disabled { display: none; }
/* téléphone à l'horizontale, console ouverte : la consigne tient entre les deux moitiés, en haut ; un toucher la déplie */
#pilote-conseil.bande { left: calc(10px + var(--console-cote) + env(safe-area-inset-left)); right: calc(10px + var(--console-cote) + env(safe-area-inset-right)); top: max(4px, env(safe-area-inset-top)); width: auto;
  max-height: calc(100dvh - 12px); overflow: auto; padding: 4px 6px 4px 8px; border-left-width: 4px; z-index: 13; display: flex; gap: 0 8px; align-items: center; flex-wrap: wrap; line-height: 1.25; cursor: pointer; }
#pilote-conseil.bande b, #pilote-conseil.bande .etat { display: none; }
#pilote-conseil.bande .txt { flex: 1 1 160px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
#pilote-conseil.bande .signe { width: auto; margin: 0; padding: 6px 12px; white-space: nowrap; }
#pilote-conseil.bande.ouverte .txt { display: block; } #pilote-conseil.bande.ouverte .etat { display: block; flex: 1 1 100%; } #pilote-conseil.bande.ouverte .etat:empty { display: none; }
body.grand-texte #pilote-conseil.bande { font-size: 14.5px; }
#pilote-hud.bande { left: auto; right: calc(4px + env(safe-area-inset-right)); top: calc(4px + env(safe-area-inset-top)); width: var(--console-cote); flex-wrap: nowrap; gap: 4px; zoom: 1 !important; z-index: 15; }
#pilote-hud.bande .vues, #pilote-hud.bande .titre, #pilote-hud.bande .espace { display: none; } #pilote-hud.bande button { flex: 1; min-width: 0; min-height: 44px; padding: 0 2px; font-size: 13px; line-height: 1.15; } #pilote-hud.bande .vue1 { display: block; flex-grow: 1.3; } #pilote-hud .vue1 small { display: block; font-size: 12px; font-weight: 600; letter-spacing: -.035em; color: var(--jaune); }
/* pilotage : le message bref se pose au-dessus de la console, sans prendre le toucher des touches et sans couvrir la table de la
   foreuse : sur téléphone, il prend la place de la consigne le temps d'être lu ; écran large et bas (pilote-serre), en haut à droite */
body.pilote #toast { z-index: 16; pointer-events: none; bottom: calc((var(--console-h, 0px) + 14px + env(safe-area-inset-bottom)) / var(--zoom)); }
body.pilote.pilote-tel #toast { top: calc(76px + env(safe-area-inset-top)); bottom: auto; }
body.pilote.pilote-tel #toast:not([hidden]) ~ #pilote-conseil { visibility: hidden; }
body.pilote.pilote-bande #toast { left: calc((10px + var(--console-cote) + env(safe-area-inset-left)) / var(--zoom)); right: calc((10px + var(--console-cote) + env(safe-area-inset-right)) / var(--zoom)); top: max(4px, env(safe-area-inset-top)); width: auto; max-width: none; padding: 6px 12px; font-size: 13px; }
body.pilote.pilote-serre #toast { left: auto; right: calc(12px + env(safe-area-inset-right)); top: calc(76px + env(safe-area-inset-top)); bottom: auto; max-width: min(560px, calc(100vw / var(--zoom) - 366px)); }
/* le numéro de version ne se pose pas sur la console quand elle arrive jusqu'à lui */
body.pilote.console-large #version { display: none; }
`;

const el = (tag, attrs = {}, ...enfants) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
  for (const c of enfants) if (c) e.append(c);
  return e;
};
// espaces insécables du français : un guillemet ou un deux-points ne reste pas seul en bout de ligne (« ⏎ START »)
const fr = t => String(t).replace(/ ([:»])/g, '\u00a0$1').replace(/ ([;!?])/g, '\u202f$1').replace(/« /g, '«\u00a0');
// capture du pointeur : la commande reste tenue si le doigt glisse hors d'elle. Un pointeur que le navigateur a déjà
// relâché fait échouer la capture : l'appui doit compter quand même.
const capte = (cible, e) => { try { cible.setPointerCapture(e.pointerId); } catch (_) { } };
// fin d'un appui, d'où qu'elle vienne (doigt levé, geste du système, commande retirée de l'écran sous le doigt)
const FINS = ['pointerup', 'pointercancel', 'lostpointercapture'];

// clavier 8 (F22, repère 5) : colonnes 1 à 3 non identifiées avec certitude sur la photo ; colonne 4 = marche / arrêt du groupe
const HUIT = [
  { haut: 'HI ?', bas: '1:30 ?', c: 'gr', titre: 'Fonction à confirmer (décalque : vérin, « HI », goutte « 1:30 »)' },
  { haut: 'V-30', bas: 'PROD', c: 'gr', titre: 'Fonction à confirmer (décalque : goutte « V-30 » / « PROD »)' },
  { haut: '▸◂ ?', bas: '◂▸ ?', c: 'gr', titre: 'Fonction à confirmer (décalque rouge et noir : flèches vers l\'intérieur / l\'extérieur)' },
  { haut: 'START', bas: 'STOP', c: 'groupe', titre: 'Groupe hydraulique (moteur 115 HP) : marche / arrêt' },
];
const MODES = [['chenilles', 'TRAM'], ['miseEnPlace', 'SET-UP'], ['forage', 'Drilling']];
// décalques des joysticks (F22) : blanc = chenille (TRAM), rouge et noir = même fonction en mise en place et en forage
const JOYS = { G: { '↑': ['Chenille gauche ↑', 'Avance ↑'], '↓': ['Chenille gauche ↓', 'Avance ↓'] }, D: { '↑': ['Chenille droite ↑', 'Rotation avant'], '↓': ['Chenille droite ↓', 'Rotation inverse'] } };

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
    this.p = pilote; this.toast = toast; this.page = 'princ'; this.sources = new Map(); this.brut = '';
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
    const racine = this.racine = el('div', { id: 'console-ip67' });
    this.btnReplie = el('button', { class: 'sec', text: '▾ Console' });
    this.btnReplie.onclick = () => this.replie(!racine.classList.contains('replie'));
    // écran Danfoss et potentiomètres : à leur place sur la console, ou dans un panneau ouvert par « Écran » sur téléphone
    const ecran = el('div', { class: 'ip-ecran' }), touches = el('div', { class: 'touches' }); this.lcd = el('div', { class: 'lcd' });
    this.touches = [['princ', 'Princ.'], ['train', 'Train'], ['alarmes', 'Alarmes'], ['aide', 'Touches']].map(([id, n]) => {
      const b = el('button', { text: n }); b.onclick = () => { this.page = id; this.majTouches(); this.ecran(); }; touches.append(b); return [id, b];
    });
    ecran.append(this.lcd, touches);
    const panneau = el('div', { class: 'ip-panneau' }, this.pot('Hold Back', 'holdBack', 'hb'), this.pot('Pull-Down', 'pullDown', 'pd'), ecran);
    // sélecteur, outils du téléphone (écran, repli), extincteur et arrêt d'urgence
    const noms = el('div', { class: 'noms' });
    this.btnModes = MODES.map(([m, n]) => { const b = el('button', { text: n }); b.dataset.m = m; b.onclick = () => this.mode(m); noms.append(b); return b; });
    this.cle = el('i'); const cle = el('div', { class: 'cle', title: 'Sélecteur MODE (touche M)' }, this.cle);
    cle.onclick = () => { const i = MODES.findIndex(x => x[0] === this.p.cmd.mode); this.mode(MODES[(i + 1) % 3][0]); };
    this.btnEcran = el('button', { text: 'Écran', 'aria-expanded': 'false', title: 'Écran de la console, Hold Back et Pull-Down' }); this.btnEcran.onclick = () => this.ouvreEcran();
    const plie = el('button', { text: '▾', title: 'Replier la console', 'aria-label': 'Replier la console' }); plie.onclick = () => this.replie(true);
    const feu = el('button', { class: 'feu', title: 'Interrupteur d\'extincteur (option, F23 rep. 10)', text: 'ON 🧯 OFF' });
    feu.onclick = () => this.toast('Interrupteur du système d\'extinction (option) : non simulé.', 2600);
    this.estop = el('button', { class: 'estop', title: 'Arrêt d\'urgence (Espace)', text: 'E-STOP' });
    this.estop.onclick = () => this.urgence();
    const rang = el('div', { class: 'ip-rang' }, el('div', { class: 'ip-mode' }, noms, cle), el('div', { class: 'ip-outils' }, this.btnEcran, plie), el('div', { class: 'ip-urg' }, feu, this.estop));
    this.mini = el('div', { class: 'ip-mini', title: 'Écran de la console' }); this.mini.onclick = () => this.ouvreEcran();
    racine.append(el('div', { class: 'languette' }, this.btnReplie), el('div', { class: 'boite' }, panneau, ...this.huit(), rang, this.joy('G'), el('div', { class: 'ip-milieu' }, this.mini, this.douze()), this.joy('D')));
    document.body.append(racine);
    // rien de la console ne passe à la scène (regard, choix) ; un appui long n'ouvre pas de menu sous le doigt
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) racine.addEventListener(t, e => e.stopPropagation(), { passive: true });
    racine.addEventListener('contextmenu', e => e.preventDefault());
    this.mode(this.p.cmd.mode);
  }

  pot(nom, cle, classe) {
    const boite = el('div', { class: 'ip-pot ' + classe, title: `${nom} : glisser vers le haut ou le bas, ou molette` });
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 86 56');
    const arc = document.createElementNS(ns, 'path'); arc.setAttribute('d', 'M10 50 A33 33 0 1 1 76 50'); arc.setAttribute('fill', 'none'); arc.setAttribute('stroke', '#555'); arc.setAttribute('stroke-width', '7');
    const val = arc.cloneNode(); val.setAttribute('stroke', '#fff'); val.setAttribute('stroke-dasharray', '0 400');
    const bouton = document.createElementNS(ns, 'circle'); bouton.setAttribute('cx', 43); bouton.setAttribute('cy', 36); bouton.setAttribute('r', 17); bouton.setAttribute('fill', '#c9ccd0'); bouton.setAttribute('stroke', '#111'); bouton.setAttribute('stroke-width', 3);
    const aig = document.createElementNS(ns, 'line'); aig.setAttribute('stroke', '#111'); aig.setAttribute('stroke-width', 3); aig.setAttribute('stroke-linecap', 'round');
    svg.append(arc, val, bouton, aig);
    const pc = el('span', { class: 'v' });
    boite.append(el('div', {}, el('span', { text: nom }), pc), svg);
    const L = 175;
    const maj = () => {
      const v = this.p.cmd[cle]; val.setAttribute('stroke-dasharray', `${(v * L).toFixed(1)} 400`);
      const a = Math.PI * (1.2 - 1.4 * v), x = 43 + Math.cos(a) * 14, y = 36 - Math.sin(a) * 14;
      aig.setAttribute('x1', 43); aig.setAttribute('y1', 36); aig.setAttribute('x2', x.toFixed(1)); aig.setAttribute('y2', y.toFixed(1));
      pc.textContent = Math.round(v * 100) + ' %';
    };
    let y0 = null, v0 = 0;
    boite.addEventListener('pointerdown', e => { y0 = e.clientY; v0 = this.p.cmd[cle]; capte(boite, e); });
    boite.addEventListener('pointermove', e => { if (y0 === null) return; this.p.cmd[cle] = Math.min(1, Math.max(0, v0 + (y0 - e.clientY) / 120)); maj(); });
    for (const t of FINS) boite.addEventListener(t, () => { y0 = null; });
    boite.addEventListener('wheel', e => { e.preventDefault(); this.p.cmd[cle] = Math.min(1, Math.max(0, this.p.cmd[cle] - Math.sign(e.deltaY) * 0.05)); maj(); }, { passive: false });
    this.majPots = [...(this.majPots || []), maj];
    maj();
    return boite;
  }

  // joystick : un seul axe utile (haut / bas), ressort au neutre. Course : un tiers du socle, dans les deux sens.
  joy(cote) {
    const leg = h => el('div', { class: 'leg' }, el('span', { class: 'b', text: JOYS[cote][h][0] }), el('span', { class: 'rn', text: JOYS[cote][h][1] }));
    const haut = leg('↑'), bas = leg('↓');
    const socle = el('div', { class: 'socle', title: cote === 'G' ? 'Joystick gauche : TRAM = chenille gauche ; SET-UP et Drilling = avance (touches W / S)' : 'Joystick droit : TRAM = chenille droite ; SET-UP et Drilling = rotation (flèches ↑ / ↓)' }, el('div', { class: 'fente' }));
    const knob = el('i'); socle.append(knob);
    const cle = cote === 'G' ? 'joyG' : 'joyD';
    let id = null;
    const pose = y => { this.p.cmd[cle] = y; this.souris[cle] = y; this.poseKnob(cle, y); };
    const lit = e => { const b = socle.getBoundingClientRect(), y = -(e.clientY - (b.top + b.height / 2)) / (0.33 * b.height); pose(Math.max(-1, Math.min(1, y))); };
    socle.addEventListener('pointerdown', e => { id = e.pointerId; capte(socle, e); lit(e); });
    socle.addEventListener('pointermove', e => { if (e.pointerId === id) lit(e); });
    for (const t of FINS) socle.addEventListener(t, e => { if (e.pointerId !== id) return; id = null; pose(0); });
    this.souris = this.souris || { joyG: 0, joyD: 0 };
    this.knobs = { ...(this.knobs || {}), [cle]: knob };
    this.legJoy = [...(this.legJoy || []), haut, bas];
    return el('div', { class: `ip-joy ${cote === 'G' ? 'gauche' : 'droit'}` }, haut, socle, bas);
  }
  poseKnob(cle, y) { this.knobs[cle].style.transform = `translateY(${(-y * 75).toFixed(1)}%)`; }   // 0,33 / 0,44 : course du socle, taille du pommeau

  // clavier 8 : colonnes 1 à 3 à part de la colonne 4 (groupe hydraulique), seule simulée et seule montrée sur téléphone
  huit() {
    this.bt8 = [[], []];
    const a = el('div', { class: 'ip-k8 autres' }), g = el('div', { class: 'ip-k8 groupe' });
    for (const r of [0, 1]) HUIT.forEach((f, i) => {
      const grp = f.c === 'groupe', b = el('button', { class: `ip-t ${r ? 'b' : 'h'}${i === 0 ? ' un' : ''}${grp ? ' de' : ''}`, title: `${f.titre} (touche ${r ? 'Maj+' : ''}${[7, 8, 9, 0][i]})`, 'data-touche': `8:${i}:${r}` });
      const dc = el('span', { class: 'dc ' + (grp ? (r ? 'rr' : 've') : 'gr'), text: r ? f.bas : f.haut }), ov = el('span', { class: 'ov' }, el('i', {}, el('u', {}, el('span', { text: grp ? (r ? 'arrêt' : 'marche') : '' }))));
      b.append(...(r ? [ov, dc] : [dc, ov]));
      b.onclick = () => this.huitAppuie(i, r);
      this.bt8[r].push(b); (grp ? g : a).append(b);
    });
    return [a, g];
  }
  huitAppuie(i, r) {
    if (i === 3) { if (r === 0) { if (this.p.demarre()) this.toast('Groupe hydraulique en marche.', 1800); } else { this.p.arrete(); this.toast('Groupe hydraulique arrêté.', 1800); } return; }
    this.toast(HUIT[i].titre + ' : pas encore simulée.', 2600);
  }

  // clavier 12 : le décalque et le bouton blanc sont une seule touche. Rangée du haut : bande rouge, bande noire, bouton ;
  // rangée du bas en miroir. Sur grand écran le décalque dit tout (« Slips fermer ») ; sur téléphone il dit la fonction et
  // le bouton blanc, l'action.
  douze() {
    const z = this.k12 = el('div', { class: 'ip-k12' }), fl = c => el('div', { class: 'fl ' + c }, el('span', { text: '↑' }), el('span', { text: '↓' }));
    z.append(fl('gauche'));
    this.bt12 = [[], []]; this.bandes = { miseEnPlace: [], forage: [] };
    for (const r of [0, 1]) for (let i = 0; i < 6; i++) {
      const dit = m => (r ? FONCTIONS[m][i].bas : FONCTIONS[m][i].haut);
      const b = el('button', { class: `ip-t ${r ? 'b' : 'h'}${i === 0 ? ' un' : i === 5 ? ' de' : ''}`, title: `SET-UP : ${dit('miseEnPlace')} · Drilling : ${dit('forage')} (touche ${r ? 'Maj+' : ''}${i + 1})`, 'data-touche': `12:${i}:${r}` });
      const bande = (m, c) => { const f = TOUCHES12[m][i][0], x = el('span', { class: 'dc ' + c }, el('span', { text: f }, el('em', { text: inscription(m, i, r).slice(f.length) }))); this.bandes[m].push(x); return x; };
      const action = m => { const [, fleche = '', mot = ''] = /^([↑↓←→⟲⟳]?) ?(.*)$/.exec(TOUCHES12[m][i][1 + r]), u = el('u', {}, fleche && el('b', { text: fleche }), mot && el('span', { text: mot })); this.bandes[m].push(u); return u; };
      const ov = el('span', { class: 'ov' }, el('i', {}, action('miseEnPlace'), action('forage')));
      b.append(...(r ? [ov, bande('forage', 'n'), bande('miseEnPlace', 'r')] : [bande('miseEnPlace', 'r'), bande('forage', 'n'), ov]));
      // la touche reste enfoncée tant qu'un doigt la tient (plusieurs doigts ou le clavier peuvent la tenir ensemble)
      const presse = (on, src) => { this.appuie12(i, r, on, src); b.classList.toggle('presse', !!this.sources.get(`${i}:${r}`)?.size); };
      b.addEventListener('pointerdown', e => { capte(b, e); presse(true, 'p' + e.pointerId); });
      for (const t of FINS) b.addEventListener(t, e => presse(false, 'p' + e.pointerId));
      this.bt12[r].push(b); z.append(b);
    }
    z.append(fl('droite'), el('div', { class: 'tram', text: 'TRAM : seuls les joysticks commandent (les chenilles). Pour ce clavier, choisissez SET-UP ou Drilling.' }));
    return z;
  }
  // bouton i (colonne), r (0 : haut, 1 : bas) du clavier 12 ; la fonction dépend du mode
  appuie12(i, r, on, src) {
    const m = this.p.cmd.mode, cle = `${i}:${r}`, s = this.sources.get(cle) || new Set();
    if (!on && !s.has(src)) return;   // déjà relâchée (changement de mode, repli) : rien à refaire
    on ? s.add(src) : s.delete(src); this.sources.set(cle, s);
    // ce qui est tenu : id:haut / id:bas selon le mode courant
    this.p.cmd.boutons.clear();
    if (m !== 'chenilles') for (const [k, set] of this.sources) if (set.size) {
      const [c, rr] = k.split(':').map(Number);
      this.p.cmd.boutons.add(`${FONCTIONS[m][c].id}:${rr ? 'bas' : 'haut'}`);
    }
    if (on && m === 'chenilles') this.toast('Mode TRAM : le clavier 12 ne commande rien. Choisissez SET-UP ou Drilling.', 2400);
  }

  // ---------- HUD de la scène ----------
  hud(onVue, onAide, onMenu) {
    const VUES = [['operateur', 'Opérateur'], ['table', 'Table'], ['libre', 'Libre']], va = id => { onVue(id); this.majVues(id); };
    const h = this.hudEl = el('div', { id: 'pilote-hud' });
    h.append(el('div', { class: 'pastille titre', text: 'Piloter la Cubex · console IP67' }));
    const vues = el('div', { class: 'pastille vues' }); vues.style.gap = '4px';
    this.btnVues = VUES.map(([id, n]) => { const b = el('button', { class: 'sec', text: n }); b.onclick = () => va(id); vues.append(b); return [id, b]; });
    // téléphone à l'horizontale : un seul bouton, qui passe à la vue suivante
    this.btnVue1 = el('button', { class: 'sec vue1', title: 'Changer de vue' }, el('span', { text: 'Vue' }), el('small'));
    this.btnVue1.onclick = () => va(VUES[(VUES.findIndex(([id]) => id === this.vue) + 1) % 3][0]);
    const menu = el('button', { class: 'sec', text: 'Menu' }); menu.onclick = onMenu;
    h.append(vues, el('div', { class: 'espace' }), this.btnVue1, menu);
    const cs = this.conseilEl = el('div', { id: 'pilote-conseil' });
    this.conseilTxt = el('div', { class: 'txt' }); this.conseilEtat = el('div', { class: 'etat' });
    this.btnAide = el('button', { class: 'signe', text: 'Faire signe à l\'aide-foreur' });
    this.btnAide.onclick = onAide;
    cs.onclick = e => { if (cs.classList.contains('bande') && !this.btnAide.contains(e.target)) cs.classList.toggle('ouverte'); };
    cs.append(el('b', { text: 'Que faire ?' }), this.conseilTxt, this.btnAide, this.conseilEtat);
    document.body.append(h, cs);
  }
  majVues(id) {
    // vue libre au doigt : la manette de marche est sous la console, qui se replie (sa languette la rouvre) et revient avec les autres vues
    if (this.tactile && id !== this.vue && (id === 'libre' || this.vue === 'libre')) this.replie(id === 'libre');
    this.vue = id;
    for (const [k, b] of this.btnVues) { b.classList.toggle('actif', k === id); if (k === id) this.btnVue1.lastChild.textContent = b.textContent; }
  }
  /** Consigne « Que faire ? » (a : ce qu'il faut faire ; b : pourquoi, ou ce qui suit) telle qu'on la lira ; ses commandes sont cerclées. */
  consigne(a, b) { this.brut = a; return [this.nomme(a), this.nomme(b, a)]; }
  /** Texte du jeu tel qu'on le lit devant cette console : touches par leur inscription, sans clavier sur un écran tactile. */
  nomme(t, de = t) { return fr(nommeTouches(this.tactile ? sansClavier(t) : t, de)); }

  // ---------- clavier de l'ordinateur ----------
  clavier() {
    const T = new Set();
    const touche = (e, on) => {
      if (this.racine.hidden) return;
      if (e.target.closest?.('input,textarea')) return;
      const c = e.code;
      if (on && (T.has(c) || this.occupee?.())) return; on ? T.add(c) : T.delete(c);   // fenêtre ouverte par-dessus (aide, bilan) : la touche est pour elle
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
    for (const b of this.btnModes) { b.classList.toggle('actif', b.dataset.m === m); b.setAttribute('aria-pressed', b.dataset.m === m); }
    this.cle.style.transform = `rotate(${{ chenilles: -40, miseEnPlace: 0, forage: 40 }[m]}deg)`;
    for (const [k, L] of Object.entries(this.bandes)) for (const x of L) x.classList.toggle('eteint', k !== m);
    this.k12.classList.toggle('sans', m === 'chenilles');
    for (const l of this.legJoy) {
      l.classList.toggle('mep', m === 'miseEnPlace'); l.classList.toggle('for', m === 'forage');
      l.children[0].classList.toggle('eteint', m !== 'chenilles'); l.children[1].classList.toggle('eteint', m === 'chenilles');
    }
    // un bouton tenu change de fonction avec le mode : on le relâche
    this.relache();
    if (this.hudEl) this.disposition();   // en TRAM, le clavier 12 laisse sa place à la scène (téléphone à l'horizontale)
  }
  // (v71) plus rien de tenu : changement de mode, console masquée, fenêtre ou onglet quitté (un doigt ou une touche
  // qu'on ne voit jamais se relever ne doit pas laisser une fonction en marche)
  relache() {
    this.sources.clear(); this.p.cmd.boutons.clear();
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
    // enfoncé : la machine le dit déjà (pilotage.js), et fait chercher la cause ; ce message-ci la cachait et disait de redémarrer
    if (!e) this.toast('Arrêt d\'urgence tiré. Le danger réglé, redémarrez le groupe (touche verte « START »).', 3200);
  }

  // ---------- disposition selon l'écran (js/console-echelle.js), le repli et le panneau « Écran » ----------
  echelle() {
    this.tactile = matchMedia('(pointer: coarse)').matches;
    const f = this.forme = formeConsole({ l: innerWidth, h: innerHeight, tactile: this.tactile, grand: document.body.classList.contains('grand-texte'), marges: margesEcran() }), R = this.racine;
    this.tel = f.forme === 'paysage' || f.forme === 'portrait';
    R.dataset.forme = f.forme;
    for (const [c, oui] of [['tel', this.tel], ['dense', f.dense && !this.tel], ['basse', !!f.basse], ['tactile', this.tactile]]) R.classList.toggle(c, oui);
    for (const [v, x] of [['--t', f.texte], ['--joy', f.joy], ['--cote', f.cote]]) R.style.setProperty(v, x.toFixed(1) + 'px');
    document.body.style.setProperty('--console-cote', f.cote + 'px');
    // onglet « Touches » : les raccourcis du clavier ; sur téléphone, ce que la vraie console a de plus ; sur tablette, rien
    const aide = this.touches.find(([id]) => id === 'aide')[1]; aide.hidden = this.tactile && !this.tel; aide.textContent = this.tel ? 'Console' : 'Touches';
    if (aide.hidden && this.page === 'aide') this.page = 'princ';
    this.disposition();
    // téléphone tourné : la scène libre n'est plus la même, la vue se refait (au retour de la console s'il l'a été pendant un bilan)
    if (this.racine.hidden || this.formeVue === f.forme) return;
    const refaire = !!this.formeVue; this.formeVue = f.forme; if (refaire) this.surForme?.();
  }
  replie(oui) {
    this.racine.classList.toggle('replie', !!oui);
    if (oui) { this.lacheJoysticks(); this.relache(); }   // la commande disparaît sous le doigt : elle est relâchée
    this.disposition();
  }
  ouvreEcran(oui = !this.racine.classList.contains('ouvert')) { this.racine.classList.toggle('ouvert', oui); this.btnEcran.setAttribute('aria-expanded', oui); if (oui) this.ecran(); }
  disposition() {
    const R = this.racine, plie = R.classList.contains('replie'), bande = this.forme.forme === 'paysage' && !plie, corps = document.body;
    this.conseilEl.classList.toggle('bande', bande); this.hudEl.classList.toggle('bande', bande);
    if (!bande) this.conseilEl.classList.remove('ouverte');
    this.btnReplie.textContent = plie ? '▴ Console' : '▾ Console';
    this.btnAide.textContent = bande ? 'Signe à l\'aide' : 'Faire signe à l\'aide-foreur';
    corps.classList.toggle('pilote-tel', this.tel); corps.classList.toggle('pilote-bande', bande && !R.hidden);
    // place prise en bas : par la console, ou par le clavier 12 entre les deux moitiés
    const b = R.getBoundingClientRect(), haut = bande ? this.mini.getBoundingClientRect().top : b.top;
    this.bas = R.hidden ? 0 : Math.max(0, innerHeight - haut);
    R.style.setProperty('--bas', Math.round(this.bas) + 'px'); corps.style.setProperty('--console-h', Math.round(this.bas) + 'px');
    corps.classList.toggle('console-large', !plie && !R.hidden && innerWidth - b.right < 170);
    corps.classList.toggle('pilote-serre', !this.tel && innerHeight - this.bas - 100 < this.placeTable() * innerHeight);   // moins de 100 points sous la table : le message la couvrirait
  }
  /**
   * Hauteur à laquelle montrer la coche à la table, en part de l'écran (0 : en haut) : aux trois quarts de ce que la console
   * et la consigne laissent libre (un peu plus bas sur un écran large, où il reste peu de hauteur), pour voir les slips
   * au-dessous d'elle et la tête au-dessus.
   */
  placeTable() {
    const plie = this.racine.classList.contains('replie'), haut = plie ? 0 : { paysage: 48, portrait: 200 }[this.forme.forme] ?? 0, bas = innerHeight - (plie ? 0 : this.bas);
    return Math.min(haut + (this.forme.forme === 'large' ? 0.85 : 0.75) * (bas - haut), bas - 40) / innerHeight;   // petit téléphone : 40 points au moins sous la coche
  }
  masque(oui) {
    this.racine.hidden = oui; this.hudEl.hidden = oui; this.conseilEl.hidden = oui;
    document.body.classList.toggle('pilote', !oui); this.ouvreEcran(false); this.echelle();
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
      this.poseKnob(k, c[k]);
    }
    if (this.brut !== this._consigne || c.mode !== this._modeVu) { this._consigne = this.brut; this._modeVu = c.mode; this.cercle(visees(this.brut, c.mode)); }
    const s = this.p.s;
    this.bt8[0][3].classList.toggle('led', s.pompe);
    ['air', 'eau', 'pompeEau'].forEach((id, i) => { this.bt12[0][i].classList.toggle('led', s[id] && (!this.tel || c.mode === 'forage')); });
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
    const trMin = f(Math.abs(s.w) < 0.05 ? 0 : s.w / (2 * Math.PI) * 60, 0), slips = s.tables < 0.05 ? (p.tenue >= 0 ? 'FERMÉS (coche)' : 'FERMÉS') : s.tables > 0.95 ? 'OUVERTS' : 'EN COURSE';
    if (this.tel) {
      // téléphone : l'essentiel de l'écran sur une ou deux lignes ; ce qui ne tient pas passe sous le bord, jamais coupé
      const oui = (n, v) => `<span class="${v ? 'ok' : 'no'}">${n} ${v ? 'ON' : 'OFF'}</span>`;
      const m = `${al ? '<span class="al">⚠ Alarme</span>' : ''}<span>${trMin} tr/min</span><span>${f(s.v, 2)} m/s</span><span>Tête ${f(s.dx + 1.36, 2)} m</span><span>Slips ${slips.toLowerCase().replace(' (coche)', '')}</span>${oui('Air', s.air)}${oui('Eau', s.eau)}${oui('Pompe', s.pompeEau)}`;
      if (m !== this.miniH) { this.miniH = m; this.mini.innerHTML = m; }
      if (!this.racine.classList.contains('ouvert')) return;
    }
    let h = `<div class="t"><span>CUBEX 5200 · ${nm}</span><span class="${s.estop ? 'rg' : s.pompe ? 'ok' : 'no'}">${s.estop ? 'E-STOP' : s.pompe ? 'GROUPE ON' : 'GROUPE OFF'}</span></div>`;
    if (this.page === 'princ') {
      h += ligne('Rotation', `${trMin} tr/min · ${f(s.pRot, 0)} bar`);
      h += ligne('Avance', `${f(s.v, 2)} m/s · ${f(s.pAvance, 0)} bar`);
      h += ligne('Pull-down ' + barre(c.pullDown), `Hold back ${barre(c.holdBack)}`);
      h += ligne('Air · Eau · Pompe', `<span class="${s.air ? 'ok' : 'no'}">${s.air ? 'ON' : 'OFF'}</span> · <span class="${s.eau ? 'ok' : 'no'}">${s.eau ? 'ON' : 'OFF'}</span> · <span class="${s.pompeEau ? 'ok' : 'no'}">${s.pompeEau ? 'ON' : 'OFF'}</span>`);
      const centreur = s.centreur < 0.05 ? 'FERMÉ' : 'OUVERT';
      h += this.forme.forme === 'paysage' ? ligne('Slips', slips) + ligne('Centreur', centreur) : ligne('Slips · Centreur', `${slips} · ${centreur}`);
      h += ligne('Tête (course)', `${f(s.dx + 1.36, 2)} m · forage ${f(s.profondeur, 2)} m`);
      // l'alarme par son titre, sur une ligne (le texte entier est dans le message et sous « Alarmes ») : l'écran s'allongeait et la console montait sous les doigts
      h += al ? `<div class="l al une"><span>⚠ ${this.nomme(al.split(' : ')[0])}</span></div>` : ligne('Mât', `${inclinaison(s.bascule)} · pivot ${f(s.pivot * 180 / Math.PI, 0)}°`);
    } else if (this.page === 'train') {
      const n = p.tiges.length;
      h += ligne('Tiges dans le trou', n ? String(n) : '0');
      h += ligne('Saver sub', p.saver.e > 0 ? `vissé ${f(p.saver.e, 1)} / ${TOURS} tours${p.saver.casse ? ' · CASSÉ' : ''}` : 'libre', p.saver.casse ? 'al' : '');
      for (let i = n - 2; i >= Math.max(0, n - 4); i--) h += ligne(`Joint ${i + 1}/${i + 2}`, p.joints[i].e > 0 ? `vissé ${f(p.joints[i].e, 1)} / ${TOURS}${p.joints[i].casse ? ' · cassé' : ''}` : 'dévissé', p.joints[i].e > 0 ? '' : 'ok');
      h += ligne('Prise des slips', p.tenue >= 0 ? `tige ${p.tenue + 1} (coche)` : '—');
      h += ligne('Rack', `${this.p.ch.rackTiges?.userData.prochain ?? 0} / ${this.p.ch.rackTiges?.userData.capacite ?? 0} places prises`);
    } else if (this.page === 'alarmes') {
      const L = p.alarmes.slice(0, 6);
      h += L.length ? L.map(a => `<div class="l ${a.grave ? 'rg' : 'al'}"><span>${this.nomme(a.texte)}</span></div>`).join('') : '<div class="l no">Aucune alarme.</div>';
    } else if (this.tel) {
      h += '<div class="l"><span>Sur la vraie console, il y a aussi :</span></div><div class="l"><span>· trois autres colonnes au clavier 8 (fonctions à confirmer) ;</span></div><div class="l"><span>· un interrupteur d\'extincteur ON / OFF (option).</span></div><div class="l no"><span>Ils ne sont pas simulés ici.</span></div>';
    } else {
      h += ligne('W / S', 'joystick gauche (avance, chenille G)');
      h += ligne('↑ / ↓', 'joystick droit (rotation, chenille D)');
      h += ligne('1 à 6 · Maj+1 à 6', 'clavier 12, haut · bas');
      h += ligne('7 à 0 · Maj', 'clavier 8 (0 : START, Maj+0 : STOP)');
      h += ligne('M · Espace', 'mode · arrêt d\'urgence');
      h += ligne('PgPréc / PgSuiv', 'Pull-down ; Début / Fin : Hold back');
      h += ligne('G', 'faire signe à l\'aide-foreur');
    }
    if (h !== this.lcdH) { this.lcdH = h; this.lcd.innerHTML = h; }
    this.majTouches();
  }
}
