// piloter.js : mode « Piloter la Cubex » (v43). Relie la machine (pilotage.js), la console IP67 (console.js), les vues de
// la caméra et le conseil « Que faire ? » qui guide la remontée d'une tige pas à pas (PRO-OP-ITH-004 ; cycle validé par
// François le 2026-11-29 : la machine casse le joint, l'aide finit de dévisser à la main et range la tige au rack).
import * as THREE from '../vendor/three.module.min.js';
import { ConsoleIP67 } from './console.js';
import { sansClavier, visee } from './console-echelle.js';
import { L_TIGE, PAS, TOURS, X_JOINT } from './cycle.js';
import { boite, CATALOGUE } from './amenagement.js';
import { Voie, empriseSol, coinsSol } from './solides.js';
import { commenceAjout, conseilAjout, MESSAGES_AJOUT } from './ajout-tige.js';

const X_TABLE = X_JOINT;   // haut de la tige prise par les slips (cycle.js)
const f2 = x => Math.abs(x).toFixed(2).replace('.', ',');

export function installePilotage(ch, ctl, jeu, am, { camera, majOmbres, toast: messageBref, onMenu, onMarteau, onRepart }) {
  const p = ch.pilote; if (!p) return null;
  const toast = (t, ms) => messageBref(con.nomme(t), ms);   // les touches y portent le nom écrit sur la console, comme dans la consigne
  const eCubex = am.liste?.find(e => e.id === 'cubex');
  p.racine = eCubex?.racine;
  let tOmbre = 0;
  // la foreuse reste dans la galerie (mêmes bornes que l'aménagement) : elle traversait la paroi
  p.borne = () => {
    if (!eCubex) return;
    const c = am.borne(boite(eCubex.racine));
    if (c.lengthSq() > 1e-8) { eCubex.racine.position.add(c); p.alarme('paroi', 'Paroi de la galerie : la foreuse ne va pas plus loin de ce côté.'); } else p.efface('paroi');
  };
  // Ce qu'elle peut rencontrer en roulant : elle traversait les compresseurs et l'aide-foreur. Emprises au sol relevées quand
  // les chenilles partent : la foreuse d'un côté (châssis, mât couché, console et foreur), tout ce qui est posé de l'autre.
  let suiveur = null;
  p.releveVoie = () => {
    if (!eCubex) return null;
    const R = eCubex.racine, foreur = am.liste.find(e => e.type === 'foreur'), F = foreur?.racine, P = ch.prisesConsole?.();
    // le foreur aux commandes avance avec sa console ; éloigné d'elle (aménagement), il reste où il est, comme l'aide
    suiveur = F?.visible && P && P.g.clone().add(P.d).multiplyScalar(0.5).setY(0).distanceTo(F.position.clone().setY(0)) <= 1 ? foreur : null;
    const HAUT = 1.8;   // le mât couché sur le toit passe au-dessus de ce qui est plus bas, jamais au-dessus de quelqu'un
    const console_ = o => { for (let x = o; x; x = x.parent) if (x === ch.console) return true; return false; };
    const parties = [], ajoute = (E, bas = 0) => { if (E) parties.push({ ...E, bas }); };
    for (const o of R.children) if (!console_(o)) {
      ajoute(empriseSol(o, R, bas => bas < HAUT));
      ajoute(empriseSol(o, R, bas => bas >= HAUT), HAUT);
    }
    const carre = (o, r) => { const p = o.position.clone(); return { x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r }; };
    const M = R.matrixWorld.clone().invert(), local = E => { const c = coinsSol(E, M), X = c.map(p => p.x), Z = c.map(p => p.z); return { x0: Math.min(...X), x1: Math.max(...X), z0: Math.min(...Z), z1: Math.max(...Z) }; };
    ajoute(ch.console && empriseSol(ch.console, R));
    if (suiveur) ajoute(local(carre(F, 0.3)));
    const ICI = new THREE.Matrix4(), nom = t => CATALOGUE.find(x => x.id === t)?.nom || 'Équipement', L = [];
    for (const e of am.liste) {
      if (e === eCubex || e === suiveur || !e.racine.visible || !e.racine.parent) continue;
      if (e.travailleur) { L.push({ nom: nom(e.type), haut: 2, coins: coinsSol(carre(e.racine, 0.35), ICI), texte: `${e.type === 'aide' ? 'L\'aide-foreur est' : 'Le foreur est'} sur le passage : la foreuse s'arrête. Personne ne reste devant une foreuse qui roule.` }); continue; }
      const E = empriseSol(e.racine); if (!E) continue;
      L.push({ nom: nom(e.type), haut: E.haut, coins: coinsSol(E, e.racine.matrixWorld), texte: `${nom(e.type)} sur le passage : la foreuse s'arrête. Reculez, ou déplacez l'équipement (Menu, « Aménager la place de travail »).` });
    }
    // obstacles fixes : tas de roche, conteneur, palette de barils, coffre
    const poses = new Set(am.liste.map(e => e.solide));
    for (const s of ch.solides) if (s.actif && !poses.has(s)) {
      const a = Object.values(ch.acteurs).find(a => a.objet === s.repere), n = a?.nom || (/roche/.test(s.repere.userData.fichier || '') ? 'Tas de roche' : 'Un obstacle');
      L.push({ nom: n, haut: s.local.max.y, coins: s.coins(), texte: `${n} sur le passage : la foreuse s'arrête. Reculez ou contournez.` });
    }
    // le visiteur à pied (vue libre)
    if (vue === 'libre') L.push({ nom: 'Vous', haut: 2, coins: coinsSol(carre(camera, 0.35), ICI), texte: 'Vous êtes sur le passage : la foreuse s\'arrête. Éloignez-vous avant de la déplacer.' });
    return new Voie(R, parties, L);
  };
  const _q = new THREE.Quaternion(), _e = new THREE.Euler();
  p.onDeplace = (fin, D) => {
    if (!eCubex) return;
    if (D) {
      _q.setFromRotationMatrix(D);
      if (suiveur) { suiveur.racine.position.applyMatrix4(D); suiveur.racine.quaternion.premultiply(_q); }
      // la vue de l'opérateur et la vue de la table suivent la foreuse (elle sortait de l'écran)
      if (vue !== 'libre') { const c = camera.position.applyMatrix4(D); c.z = Math.max(-2.3, Math.min(2.3, c.z)); ctl.lacet += _e.setFromQuaternion(_q, 'YXZ').y; ctl.maj(0); }
    }
    am.majBoyaux(eCubex);
    if (fin) { am.fin(eCubex); if (suiveur) { ch.placeForeur(); am.fin(suiveur); suiveur = null; } }
  };
  p.onAlarme = (texte, grave) => { if (grave || vue !== 'libre') toast((grave ? '⚠ ' : '') + texte, grave ? 4200 : 3000); };
  const messages = {
    jointCasse: `Joint tige sur tige cassé : la tête le dévisse (${TOURS} tours).`,
    jointLibre: 'Joint libre : la tige du haut pend au saver sub.',
    saverCasse: 'Joint du saver sub cassé. Relâchez la rotation : l\'aide finira à la main.',
    saverEngage: 'La boîte du saver sub coiffe la broche de la tige : elle commence à se visser.',
    rangee: 'Tige rangée au rack. La tige du dessous reste prise dans les slips.',
    air: 'Air ouvert. Ici, l\'air haute pression est fourni. Le R-55 et le surcompresseur se démarrent dans « Simuler les équipements ».',
  };
  // joint cassé avec l'air ou l'eau ouverts : l'alarme le dit déjà, et dit de lâcher la rotation (le message, de la garder)
  p.onEvenement = e => { const m = (p.ajout ? MESSAGES_AJOUT : messages)[e]; if (m && !(/Casse$/.test(e) && p.ouverts().length)) toast(m, 2600); };

  let vue = 'operateur';
  p.visiteur = () => (vue === 'libre' ? camera.position : null);   // à pied : la règle du 1,5 m vaut aussi pour le joueur
  const perdu = () => !!p.avant && p.echappe();   // train tombé dans le trou : le bouton jaune ramène juste avant l'erreur
  const con = new ConsoleIP67(p, {
    toast,
    onVue: v => place(v),
    onAide: () => {
      if (perdu()) { if (p.reprendAvant()) { majOmbres(); toast('Retour juste avant l\'erreur : le train est repris par les slips.', 3600); } return; }
      const r = p.envoieAide(); toast(r ? 'Pas encore : ' + r : `L'aide-foreur ${p.ajout ? 'va chercher une tige au rack' : 's\'approche de la tige'}. Ne touchez plus aux commandes.`, r ? 4200 : 3200);
    },
    onMenu: () => { if (aDire()) montreBilan(); else onMenu(); },
  });

  // ---------- but de la partie et bilan ----------
  // Le but reste écrit sous la consigne ; le bilan s'ouvre quand il est atteint, puis avec « Menu » s'il y a du nouveau.
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt) e.textContent = txt; return e; };
  const fr = t => t.replace(/ ([:»])/g, '\u00a0$1').replace(/ ([;!?])/g, '\u202f$1').replace(/« /g, '«\u00a0');   // espaces insécables du français
  const ligneBut = el('div', 'etat'), fautes = n => n ? `${n} faute${n > 1 ? 's' : ''}` : 'aucune faute';
  con.conseilEl.append(ligneBut);
  const quoi = a => a.ajout ? 'ajouter une tige et reforer' : a.mat ? 'relever le mât et poser son pied au sol' : a.sur > 1 ? `sortir ${a.sur} tiges` : 'sortir une tige';
  const cleBilan = () => p.partie ? JSON.stringify([p.partie.gestes, [...p.partie.fautes.values()]]) : '';
  let dit = '', fini = false, repos = 0;   // dernier bilan montré ; but déjà annoncé ; temps au neutre depuis qu'il est atteint
  const aDire = () => { const b = p.bilan(); return !!b && (b.gestes.length > 0 || b.fautes > 0) && cleBilan() !== dit; };
  const fenetre = el('div'), carte = el('div', 'panneau'), contenu = el('div'), bas = el('div', 'bas'), pied = el('div', 'pied');
  fenetre.id = 'pil-bilan'; fenetre.hidden = true; carte.tabIndex = -1;
  carte.setAttribute('role', 'dialog'); carte.setAttribute('aria-modal', 'true'); carte.setAttribute('aria-label', 'Bilan du pilotage');
  // mât levé, trou vide : la suite, au lieu d'une impasse (le marteau geste par geste, ou un train déjà dans le trou).
  // Tous les boutons restent au bas de la fenêtre, le texte défile derrière eux : sur téléphone, ils étaient sous le bord
  const btnMarteau = el('button', '', 'Suite : visser le marteau'), btnSuite = el('button', 'sec', 'Suite : ajouter une tige'), suite = el('div', 'pied suite');
  const btnMenu = el('button', 'sec', 'Menu'), btnRefait = el('button', 'sec', 'Recommencer'), btnReprend = el('button', '', 'Reprendre la console');
  suite.append(btnMarteau, btnSuite); pied.append(btnMenu, btnRefait, btnReprend); bas.append(suite, pied); carte.append(contenu, bas); fenetre.append(carte);
  document.head.append(el('style', '', `#pil-bilan { position: fixed; inset: 0; z-index: 15; display: grid; place-items: center; padding: 16px; background: #000a; }
#pil-bilan .panneau { width: min(640px, 100%); max-height: calc(100dvh / var(--zoom) - 32px); overflow: auto; padding: 0 18px; }
#pil-bilan .bas { position: sticky; bottom: 0; display: grid; gap: 10px; margin: 14px -18px 0; padding: 10px 18px 14px; background: var(--panneau); border-top: 1px solid var(--bord); }
@media (max-width: 600px) { #pil-bilan .pied button { flex: 1 1 auto; } }
#pil-bilan h2 { margin: 18px 0 10px; font-size: 21px; } #pil-bilan h3 { font-size: 13px; letter-spacing: .06em; text-transform: uppercase; color: var(--jaune); margin: 16px 0 6px; }
#pil-bilan ul { margin: 0; padding-left: 18px; } #pil-bilan li { margin: 6px 0; } #pil-bilan li p { margin: 2px 0 0; color: var(--doux); } #pil-bilan .pied { margin: 0; }
@media (max-height: 480px) { #pil-bilan { padding: 8px; } #pil-bilan .panneau { max-height: calc(100dvh / var(--zoom) - 16px); } #pil-bilan h2 { margin: 10px 0 8px; font-size: 18px; } #pil-bilan .bas { gap: 8px; padding-block: 8px 10px; } }   /* téléphone couché : le résultat se lit au-dessus des boutons */
body:has(#pil-bilan:not([hidden])) :is(#version, #lien-unreal) { display: none; }
body:has(#pil-bilan:not([hidden])) #toast { z-index: 16; pointer-events: none; }`));
  document.body.append(fenetre);
  function montreBilan() {
    const b = p.bilan(); dit = cleBilan(); if (b.atteint) fini = true;
    const S = `<div class="score"><b>${b.fait} / ${b.sur}</b> ${b.mat || b.ajout ? 'étapes du but' : b.sur > 1 ? 'tiges sorties' : 'tige sortie'}<br><span>But : ${quoi(b)} sans faute · ${fautes(b.fautes)} · ${b.minutes} min</span></div>`;
    contenu.innerHTML = fr(`<h2>Bilan du pilotage</h2>${b.sur ? S : ''}
      <p>${!b.atteint ? 'Le but n\'est pas encore atteint : reprenez la console pour continuer.' : b.fautes ? 'But atteint, mais avec des fautes. Voici quoi refaire autrement.' : 'Réussi : but atteint sans aucune faute.'}</p>
      ${b.gestes.length ? `<h3>Gestes réussis</h3><ul>${b.gestes.map(g => `<li>${g}</li>`).join('')}</ul>` : ''}
      ${b.liste.length ? `<h3>Fautes et bon geste</h3><ul>${b.liste.map(f => `<li><b>${f.titre}</b>${f.n > 1 ? ` · ${f.n} fois` : ''}<p>${f.geste}${f.regle ? ` (${f.regle})` : ''}</p></li>`).join('')}</ul>` : ''}
      ${b.regles.length ? `<h3>Procédures à revoir</h3><p>${b.regles.join(' ; ')}</p>` : ''}
      <p class="aide">« Recommencer » recharge le chantier : l'exercice repart du début, avec un chantier neuf.</p>`);
    btnSuite.hidden = !(b.mat && b.atteint); suite.hidden = btnMarteau.hidden = btnSuite.hidden; btnReprend.className = btnSuite.hidden ? '' : 'sec';
    con.masque(true); ctl.actif = false; fenetre.hidden = false; carte.scrollTop = 0; carte.focus({ preventScroll: true });
  }
  const fermeBilan = () => { fenetre.hidden = true; };
  btnReprend.onclick = () => { fermeBilan(); con.masque(false); con.majVues(vue); ctl.actif = true; };
  btnMenu.onclick = () => { fermeBilan(); onMenu(); };
  btnMarteau.onclick = () => { fermeBilan(); onMarteau(); };
  // même chemin que « Piloter » après un cycle de tiges (main.js) : le chantier se recharge et rouvre la console, sauf si la
  // page ne rouvrirait pas (pas de réseau, jeu gardé en partie) : la partie reste alors en cours, et un message le dit
  btnRefait.onclick = () => onRepart(p.ajout ? 'btn-piloter-ajout' : p.partie.mat ? 'btn-piloter-transport' : 'btn-piloter-forage', btnRefait.textContent);
  btnSuite.onclick = () => onRepart('btn-piloter-ajout', btnSuite.textContent);
  // au clavier : Échap reprend la console, Tab reste dans la fenêtre
  addEventListener('keydown', e => {
    if (fenetre.hidden || e.key !== 'Escape' && e.key !== 'Tab') return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); btnReprend.click(); return; }
    const l = [btnMarteau, btnSuite, btnMenu, btnRefait, btnReprend].filter(b => !b.hidden), i = l.indexOf(document.activeElement), z = l.length - 1;
    if (i < 0 || (e.shiftKey ? i === 0 : i === z)) { e.preventDefault(); l[e.shiftKey ? z : 0].focus(); }
  }, true);

  // ---------- vues ----------
  window.__pointTable = () => pointTable();
  const surAxe = x => { p.mat14.updateWorldMatrix(true, false); return new THREE.Vector3(x, 0.59, 0).applyMatrix4(p.mat14.matrixWorld); };   // point de l'axe du trou (x le long du mât)
  const pointTable = () => surAxe(X_TABLE + 0.3);
  // la coche à la table, que l'opérateur regarde arriver aux slips, se montre dans ce que la console laisse libre (con.placeTable)
  const regarde = (pos, cible) => {
    ctl.place(pos.x, pos.z, 0); ctl.maj(0);   // l'œil est au-dessus du sol tel qu'il est là (js/controles.js) : on vise de sa vraie hauteur
    const v = visee(camera.position, cible, surAxe(X_TABLE), con.placeTable(), camera.fov);
    ctl.lacet = v.lacet; ctl.tangage = v.tangage;
  };
  con.surForme = () => { if (vue !== 'libre') place(vue); };
  function place(v) {
    vue = v; con.majVues(v);
    const tactile = matchMedia('(pointer: coarse)').matches, manette = document.getElementById('manette');
    if (manette) manette.hidden = !(tactile && v === 'libre');   // la manette de marche gênerait la console
    ctl.marche = v === 'libre'; con.clavierJoy = v !== 'libre';   // vue libre : W / S et les flèches font marcher
    const T = pointTable();
    if (v === 'operateur') {
      // derrière le foreur, un peu de côté et plus haut : il voit le mât et la table par-dessus son épaule
      const F = ch.foreur.getWorldPosition(new THREE.Vector3()), d = T.clone().sub(F).setY(0).normalize(), cote = new THREE.Vector3(-d.z, 0, d.x);
      if (cote.z * F.z > 0) cote.negate();   // du côté de la machine, jamais dans la paroi
      const pos = F.clone().addScaledVector(d, -0.7).addScaledVector(cote, 0.6); pos.y = 2.0;
      pos.z = Math.max(-2.3, Math.min(2.3, pos.z));
      ctl.oeil = 2.0; regarde(pos, T);
    } else if (v === 'table') {
      // à 2,2 m de l'axe du trou, côté opérateur (hors de la zone de 1,5 m du mât), à hauteur d'homme
      const F = ch.foreur.getWorldPosition(new THREE.Vector3()), d = F.clone().sub(T).setY(0).normalize();
      const pos = T.clone().addScaledVector(d, 2.2); pos.y = 1.9;
      pos.z = Math.max(-2.3, Math.min(2.3, pos.z));
      ctl.oeil = 1.9; regarde(pos, T);
    } else ctl.oeil = 1.65;
    ctl.maj(0);
  }

  // ---------- « Que faire ? » ----------
  function conseil() {
    const s = p.s, n = p.tiges.length, top = n - 1;
    // le pilotage ne lit pas les compresseurs du chantier : le dire, au lieu de laisser croire qu'on fore sans eux
    const AIR = 'Ici, l\'air haute pression est fourni. Le R-55 et le surcompresseur se démarrent dans « Simuler les équipements ».';
    if (p.aideM) { const e = p.etapeAide(); return [`L'aide-foreur travaille à la tige : ne touchez à aucune commande.`, e ? `${e.titre} — ${e.texte}` : '']; }
    if (s.estop) return ['Arrêt d\'urgence enfoncé. Trouvez d\'abord la cause. Le danger réglé, touchez le bouton rouge (ou Espace) pour le tirer, puis redémarrez le groupe.', ''];
    if (!s.pompe && p.actives.has('eau')) return ['La foreuse s\'est arrêtée toute seule : il n\'y a pas d\'eau. Ouvrez l\'eau (clavier 12, colonne 2 en haut, touche 2), puis redémarrez le groupe.', 'Pourquoi : sans eau, forer fait de la poussière de silice.'];
    if (!s.pompe) return ['Démarrez le groupe hydraulique : bouton vert du clavier 8 (touche 0), joysticks au neutre.', ''];
    if (s.transport || !n) {
      if (s.bascule > 0.02 && !p.matCouche()) return ['Mât à moitié relevé. Mode SET-UP : relevez le mât au complet pour forer (clavier 12, colonne 4 en haut, touche 4).', 'Pour déplacer la foreuse : couchez-le d\'abord sur le toit (colonne 4 en bas, Maj+4), puis mode TRAM.'];
      // la foreuse roule câble branché (elle est électrique) : PRO-OP-ITH-004, point 5 (étape E07 et fiche D03)
      if (s.bascule > 0.02) return ['Mât couché. Mode SET-UP : relevez le mât (clavier 12, colonne 4 en haut, touche 4).', 'Pour déplacer la foreuse : mode TRAM, joysticks = chenilles. N\'abîmez pas le câble 600 V : on le déplace au crochet de plastique, jamais avec les mains.'];
      // stinger bas sorti trop tôt : il touche le sol avant le pied du mât, et l'extension refuse de descendre
      if (s.extension < 1.19 && s.stingBas > 0.01 && p.jeuSol() - s.stingBas < 0.005) return ['Mât debout. Mode SET-UP : rentrez le stinger bas (clavier 12, colonne 2 en haut, touche 2).', 'Il touche le sol avant le pied du mât. Ensuite, descendez l\'extension.'];
      if (s.extension < 1.19) return ['Mât debout. Mode SET-UP : descendez l\'extension pour poser le pied au sol (colonne 6 en bas, Maj+6).', ''];
      return ['Mât prêt à forer (trou vide). Pivot (colonne 5) et glissière (colonne 3) règlent l\'angle et la place du trou ; stingers (colonnes 1 et 2) appuient le mât au toit et au sol.',
        'Suite : le marteau et la bit, puis les tiges. Dans le menu : « Changer le marteau », puis « Ajouter une tige » (train déjà dans le trou).'];
    }
    if (p.echappe()) return [(p.perdu() ? 'Train perdu : il est tombé dans le trou, hors de portée de la tête. ' : 'Train échappé dans le trou : sa coche n\'est plus à la table. ')
      + (p.avant ? '« Reprendre avant l\'erreur » (bouton jaune) le remet dans les slips.' : 'Rechargez la page pour recommencer l\'exercice.'),
      'Pourquoi : les slips se sont ouverts sans que le train pende à la tête. Sur un vrai chantier, tout s\'arrête ici et on avise le superviseur.'];
    if (p.ajout) return conseilAjout(p);
    const rack = ch.rackTiges?.userData;
    if (rack && rack.prochain >= rack.capacite) return ['Le rack est plein : la remontée s\'arrête ici.', 'Les tiges sorties sont au rack ; la suite du train reste dans le trou, prise par les slips.'];
    if (top < 1) return ['Dernière tige du trou.', ''];
    const mode = p.cmd.mode !== 'forage' ? ' Passez d\'abord en mode Drilling (touche M).' : '';
    const G = p.grappes(), gT = p.saver.e > 0 ? G.at(-1) : null, ten = p.tenue;
    const resteDans = gT && ten >= 0 && gT[0] === ten + 1 && Math.abs(p.tiges[gT[0]].x - (p.haut(ten) + TOURS * PAS)) < 0.004;
    // train pris par les slips : un joint s'ouvre, puis l'aide y met les mains. L'air et l'eau se ferment avant.
    const O = ten >= 0 ? p.ouverts() : [], POURQUOI = 'Un joint va s\'ouvrir, et l\'aide-foreur manipule les tiges à la main.';
    if (O[0] === 'air') return ['Fermez l\'air du marteau avant de travailler au joint : clavier 12, colonne 1 en bas (Maj+1).' + mode, POURQUOI];
    if (O[0] === 'eau') return ['Fermez l\'eau avant de travailler au joint : clavier 12, colonne 2 en bas (Maj+2).' + mode, POURQUOI];
    if (O[0] === 'pompeEau') return ['Arrêtez la pompe à eau avant de travailler au joint : clavier 12, colonne 3 en bas (Maj+3).' + mode, POURQUOI];
    // les slips frappent une tige qui tourne : la consigne attend qu'elle s'arrête avant de demander de les fermer
    if (gT && gT.length >= 2 && ten < 0 && Math.abs(s.w) > 0.3 && [top, gT.at(-2)].some(k => Math.abs(X_TABLE - p.haut(k)) <= 0.035))
      return ['Coche à la table, mais la tige tourne. Mettez la rotation au neutre : lâchez le joystick de rotation.', 'Les slips se ferment seulement sur une tige arrêtée.'];
    // (v44) ordre validé par François : la machine casse d'abord le saver sub, la tige du haut prise dans la table
    if (gT && gT.length >= 2 && ten < 0 && !p.saver.casse && Math.abs(X_TABLE - p.haut(top)) <= 0.035)
      return ['Coche de la tige du haut à la table : fermez les slips (clavier 12, colonne 6 en haut, touche 6).' + mode, 'On casse d\'abord le joint du saver sub, la tige retenue par sa coche.'];
    if (gT && ten === top && gT.includes(top)) {
      if (!p.saver.casse && !p.saver.serre) return ['Continuez la rotation avant : le saver sub se visse.', `${p.saver.e.toFixed(1).replace('.', ',')} tours sur ${TOURS}.`];
      if (!p.saver.casse && p.saver.e < TOURS - 0.01) return ['Le joint du saver sub n\'est pas encore cassé. Gardez la rotation inverse (joystick droit vers le bas, ↓) jusqu\'à ce qu\'il casse, puis relâchez.', 'La machine casse seulement ce joint ; l\'aide le dévissera à la main.'];
      if (!p.saver.casse) return ['Slips fermés sur la coche. Rotation inverse (joystick droit vers le bas, ↓) jusqu\'à ce que le joint du saver sub casse, puis relâchez.', 'La machine casse seulement ce joint ; l\'aide le dévissera à la main.'];
      return ['Joint du saver sub cassé. Ouvrez les slips (colonne 6 en bas, Maj+6) : le train pend à la tête.', 'Ensuite, montez le train d\'une longueur de tige (5 pi) jusqu\'à la coche suivante.'];
    }
    if (gT && gT.length >= 2 && ten < 0) {
      const k = gT[gT.length - 2], d = X_TABLE - p.haut(k);
      if (Math.abs(d) <= 0.035) return ['Coche à la table : fermez les slips (clavier 12, colonne 6 en haut, touche 6).' + mode, 'Les slips prennent la tige du dessous par ses méplats.'];
      return [`${d > 0 ? 'Montez' : 'Descendez'} le train de ${f2(d)} m : joystick gauche ${d > 0 ? 'vers le haut (W)' : 'vers le bas (S)'}, jusqu'à ce que le joint arrive à la table.` + mode, 'Rotation arrêtée, slips ouverts. Personne à moins de 1,5 m du mât.'];
    }
    if (gT && ten >= 0 && ten < top && gT.includes(ten) && gT.length >= 2) return ['Rotation inverse : joystick droit vers le bas (↓). La tête dévisse le joint tige sur tige, l\'avance suit le filet.', `Joint : ${(p.joints[ten].e).toFixed(1).replace('.', ',')} tours vissés sur ${TOURS}.`];
    if (gT && ten >= 0 && gT.length === 1 && gT[0] === ten + 1) {
      const t = p.tiges[gT[0]], appui = p.haut(ten) + TOURS * PAS, haut = t.x - appui;
      if (!p.saver.casse) {
        if (!resteDans) return [`Joint libre. Descendez doucement la tige (joystick gauche vers le bas) : elle se repose sur la tige du dessous et sa coche entre dans la table.`, `Encore ${f2(haut)} m.`];
        if (!p.saver.serre) return ['Continuez la rotation avant : le saver sub se visse.', `${p.saver.e.toFixed(1).replace('.', ',')} tours sur ${TOURS}.`];
        // le geste d'avant est le même : sans cette consigne, la personne gardait la rotation et la tige tournait sans fin
        if (p.libre) return ['Joint tige sur tige dévissé. Mettez la rotation au neutre : lâchez le joystick de rotation.', 'Ensuite, une autre rotation inverse cassera le joint du saver sub.'];
        return ['Tige posée dans la table. Rotation inverse (joystick droit vers le bas, ↓) jusqu\'à ce que le joint du saver sub casse, puis relâchez.', 'La machine casse seulement le joint ; l\'aide finit de dévisser à la main.'];
      }
      if (haut < 0.08) return [`Joint du saver cassé. Relevez la tête d'environ ${f2(0.1 - haut)} m (joystick gauche vers le haut) : la coche sort de la table.`, ''];
      if (Math.abs(s.w) > 0.02 || Math.abs(s.v) > 0.002) return ['Mettez rotation et avance au neutre (point 22) : lâchez les joysticks.', ''];
      const non = p.placeAuRack(); if (non) return [non[0], `${non[1]} La foreuse garde son état.`];
      return ['Tige dégagée, foreuse au neutre. Faites signe à l\'aide-foreur (bouton jaune de cette consigne, ou touche G).', 'Il dévisse la tige à la main sous la tête et la porte au rack.'];
    }
    if (!gT && ten === top) {
      const ecart = p.bout() - (p.haut(top) + TOURS * PAS);
      if (ecart > 0.003) return [`Descendez la tête sur la tige prise dans les slips : joystick gauche vers le bas (S), ou avance rapide (colonne 4 en haut, touche 4). Encore ${f2(ecart)} m.` + mode, ''];
      return ['Boîte du saver sub posée sur la broche de la tige. Rotation avant lente (joystick droit vers le haut, ↑) : elle se visse (' + TOURS + ' tours).', ''];
    }
    // rotation inverse gardée jusqu'au bout : le saver sub est dévissé au complet, la tige du haut est dans la table, seule
    if (!gT && ten >= 0 && ten === top - 1) {
      const ecart = p.bout() - (p.haut(top) + TOURS * PAS), SEULE = 'La rotation inverse a duré trop longtemps : la tige du haut ne tient plus à la tête.';
      if (ecart > 0.003) return [`Saver sub dévissé au complet. Redescendez la tête sur la tige : joystick gauche vers le bas (S). Encore ${f2(ecart)} m.` + mode, SEULE];
      return ['Tête posée sur la tige. Rotation avant (joystick droit vers le haut, ↑) : le saver sub se revisse (' + TOURS + ' tours).' + mode, SEULE];
    }
    if (gT && ten === top && gT.length === 1) {
      if (p.saver.e < TOURS - 0.05) return ['Continuez la rotation avant : le saver sub se visse.', `${p.saver.e.toFixed(1).replace('.', ',')} tours sur ${TOURS}.`];
      return ['Saver sub vissé. Ouvrez les slips (colonne 6 en bas, Maj+6) : le train pend à la tête.', 'Ensuite, montez le train d\'une longueur de tige (5 pi).'];
    }
    if (gT && ten < 0) return ['Train suspendu à la tête. Montez-le jusqu\'à la coche suivante, ou forez : air ON, eau ON, rotation avant, avance vers le bas.', AIR];
    if (!gT && ten < 0) return ['Rien ne retient le train : fermez les slips sur sa coche (clavier 12, colonne 6 en haut, touche 6), puis vissez le saver sub.' + mode, ''];
    return ['Pilotez la foreuse depuis la console.', ''];
  }

  // ---------- chaque image ----------
  let tConseil = 0, cleConseil = '';
  function maj(dt, actif) {
    if (!actif) return;
    con.maj(dt);
    if (p.bouge() && (tOmbre += dt) > 0.3) { tOmbre = 0; majOmbres(); }
    if ((tConseil += dt) > 0.2) {
      tConseil = 0;
      const [a, b] = con.consigne(...conseil()), k = a + '|' + b;
      // (v71) écran tactile : la consigne sans ses rappels de clavier
      if (k !== cleConseil) { cleConseil = k; con.conseilTxt.textContent = con.tactile ? sansClavier(a) : a; con.conseilEtat.textContent = b; }
      const P = perdu(), bt = con.btnAide, R = 'Reprendre avant l\'erreur';
      if (P && bt.textContent !== R) bt.textContent = R; else if (!P && bt.textContent === R) con.disposition();   // il redevient « Faire signe »
      bt.disabled = !P && !!p.aidePeut();
      const A = p.avancement(), t = fr(!A?.sur ? '' : A.atteint ? `But atteint : ${quoi(A)} · ${fautes(A.fautes)}.` : `But : ${quoi(A)} sans faute · ${A.fait} sur ${A.sur} · ${fautes(A.fautes)}.`);
      if (ligneBut.textContent !== t) ligneBut.textContent = t;
      // but atteint : le bilan attend que les commandes soient relâchées
      repos = A?.atteint && !fini && !p.bouge() ? repos + 0.2 : 0;
      if (repos > 0.7) montreBilan();
    }
  }

  return {
    // ajout : la partie « Ajouter une tige » (ajout-tige.js), même départ que la remontée, course finie
    ouvre(transport, ajout) {
      if (!p.prend) {
        const ok = ch.prendConsole?.(transport);
        if (!ok) { toast('Une manœuvre est en cours : attendez qu\'elle finisse.', 3200); return false; }
        if (ajout) commenceAjout(p);
      }
      con.masque(false); place('operateur');
      return true;
    },
    ferme() { fermeBilan(); con.masque(true); ctl.marche = true; ctl.oeil = 1.65; const m = document.getElementById('manette'); if (m) m.hidden = !matchMedia('(pointer: coarse)').matches; },
    maj,
    get vue() { return vue; },
    console: con,
  };
}
