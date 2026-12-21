// piloter.js : mode « Piloter la Cubex » (v43). Relie la machine (pilotage.js), la console IP67 (console.js), les vues de
// la caméra et le conseil « Que faire ? » qui guide la remontée d'une tige pas à pas (PRO-OP-ITH-004 ; cycle validé par
// François le 2026-11-29 : la machine casse le joint, l'aide finit de dévisser à la main et range la tige au rack).
import * as THREE from '../vendor/three.module.min.js';
import { ConsoleIP67 } from './console.js';
import { sansClavier } from './console-echelle.js';
import { L_TIGE, PAS, TOURS, X_JOINT } from './cycle.js';
import { boite } from './amenagement.js';

const X_TABLE = X_JOINT;   // haut de la tige prise par les slips (cycle.js)
const f2 = x => Math.abs(x).toFixed(2).replace('.', ',');

export function installePilotage(ch, ctl, jeu, am, { camera, majOmbres, toast, onMenu }) {
  const p = ch.pilote; if (!p) return null;
  const eCubex = am.liste?.find(e => e.id === 'cubex');
  p.racine = eCubex?.racine;
  let tOmbre = 0;
  p.onDeplace = fin => {
    if (!eCubex) return;
    // la foreuse reste dans la galerie (mêmes bornes que l'aménagement) : elle traversait la paroi
    const c = am.borne(boite(eCubex.racine));
    if (c.lengthSq() > 1e-8) { eCubex.racine.position.add(c); p.alarme('paroi', 'Paroi de la galerie : la foreuse ne va pas plus loin de ce côté.'); } else p.efface('paroi');
    am.majBoyaux(eCubex); if (fin) am.fin(eCubex);
  };
  p.onAlarme = (texte, grave) => { if (grave || vue !== 'libre') toast((grave ? '⚠ ' : '') + texte, grave ? 4200 : 3000); };
  const messages = {
    jointCasse: `Joint tige sur tige cassé : la tête le dévisse (${TOURS} tours).`,
    jointLibre: 'Joint libre : la tige du haut pend au saver sub.',
    saverCasse: 'Joint du saver sub cassé. Relâchez la rotation : l\'aide finira à la main.',
    saverEngage: 'Le saver sub s\'engage dans la boîte de la tige.',
    rangee: 'Tige rangée au rack. La tige du dessous reste prise dans les slips.',
  };
  p.onEvenement = e => { if (messages[e]) toast(messages[e], 2600); };

  let vue = 'operateur';
  const con = new ConsoleIP67(p, {
    toast,
    onVue: v => place(v),
    onAide: () => { const r = p.envoieAide(); toast(r ? 'Pas encore : ' + r : 'L\'aide-foreur s\'approche de la tige. Ne touchez plus aux commandes.', r ? 4200 : 3200); },
    onMenu,
  });

  // ---------- vues ----------
  window.__pointTable = () => pointTable();
  const pointTable = () => { p.mat14.updateWorldMatrix(true, false); return new THREE.Vector3(X_TABLE + 0.3, 0.59, 0).applyMatrix4(p.mat14.matrixWorld); };
  const regarde = (pos, cible) => {
    const d = cible.clone().sub(pos);
    ctl.place(pos.x, pos.z, Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)));
  };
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
      // visée un peu sous la table : la table et le bas du mât restent au-dessus de la console
      ctl.oeil = 2.0; regarde(pos, T.clone().add(new THREE.Vector3(0, -0.9, 0)));
    } else if (v === 'table') {
      // à 2,2 m de l'axe du trou, côté opérateur (hors de la zone de 1,5 m du mât), à hauteur d'homme
      const F = ch.foreur.getWorldPosition(new THREE.Vector3()), d = F.clone().sub(T).setY(0).normalize();
      const pos = T.clone().addScaledVector(d, 2.2); pos.y = 1.9;
      pos.z = Math.max(-2.3, Math.min(2.3, pos.z));
      ctl.oeil = 1.9; regarde(pos, T.clone().add(new THREE.Vector3(0, -0.75, 0)));
    } else ctl.oeil = 1.65;
    ctl.maj(0);
  }

  // ---------- « Que faire ? » ----------
  function conseil() {
    const s = p.s, n = p.tiges.length, top = n - 1;
    if (p.aideM) { const e = p.etapeAide(); return [`L'aide-foreur travaille à la tige : ne touchez à aucune commande.`, e ? `${e.titre} — ${e.texte}` : '']; }
    if (s.estop) return ['Arrêt d\'urgence enfoncé. Touchez le bouton rouge (ou Espace) pour le tirer, puis redémarrez le groupe.', ''];
    if (!s.pompe) return ['Démarrez le groupe hydraulique : bouton vert du clavier 8 (touche 0), joysticks au neutre.', ''];
    if (s.transport || !n) {
      if (s.bascule > 0.02) return ['Mât couché. Mode SET-UP : relevez le mât (clavier 12, colonne 4 en haut, touche 4).', 'Pour déplacer la foreuse : mode TRAM, mât couché, joysticks = chenilles.'];
      if (s.extension < 1.19) return ['Mât debout. Mode SET-UP : descendez l\'extension pour poser le pied au sol (colonne 6 en bas, Maj+6).', ''];
      return ['Mât prêt à forer (trou vide). Pivot (colonne 5) et glissière (colonne 3) règlent l\'angle et la place du trou ; stingers (colonnes 1 et 2) appuient le mât au toit et au sol.', ''];
    }
    const rack = ch.rackTiges?.userData;
    if (rack && rack.prochain >= rack.capacite) return ['Le rack est plein : la remontée s\'arrête ici.', 'Les tiges sorties sont au rack ; la suite du train reste dans le trou, prise par les slips.'];
    if (top < 1) return ['Dernière tige du trou.', ''];
    const mode = p.cmd.mode !== 'forage' ? ' Passez d\'abord en mode Drilling (touche M).' : '';
    const G = p.grappes(), gT = p.saver.e > 0 ? G.at(-1) : null, ten = p.tenue;
    const resteDans = gT && ten >= 0 && gT[0] === ten + 1 && Math.abs(p.tiges[gT[0]].x - (p.haut(ten) + TOURS * PAS)) < 0.004;
    // (v44) ordre validé par François : la machine casse d'abord le saver sub, la tige du haut prise dans la table
    if (gT && gT.length >= 2 && ten < 0 && !p.saver.casse && Math.abs(X_TABLE - p.haut(top)) <= 0.035)
      return ['Coche de la tige du haut à la table : fermez les slips (clavier 12, colonne 6 en haut, touche 6).' + mode, 'On casse d\'abord le joint du saver sub, la tige retenue par sa coche.'];
    if (gT && ten === top && gT.includes(top)) {
      if (!p.saver.casse && p.saver.e < TOURS - 0.05) return ['Continuez la rotation avant : le saver sub se visse.', `${p.saver.e.toFixed(1).replace('.', ',')} tours sur ${TOURS}.`];
      if (!p.saver.casse) return ['Slips fermés sur la coche. Un coup bref de rotation inverse (joystick droit vers le bas, ↓) casse le joint du saver sub, puis relâchez.', 'La machine casse seulement ce joint ; l\'aide le dévissera à la main.'];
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
        return ['Tige posée dans la table. Un coup bref de rotation inverse (↓) casse le joint du saver sub, puis relâchez.', 'La machine casse seulement le joint ; l\'aide finit de dévisser à la main.'];
      }
      if (haut < 0.08) return [`Joint du saver cassé. Relevez la tête d'environ ${f2(0.1 - haut)} m (joystick gauche vers le haut) : la coche sort de la table.`, ''];
      if (Math.abs(s.w) > 0.02 || Math.abs(s.v) > 0.002) return ['Mettez rotation et avance au neutre (point 22) : lâchez les joysticks.', ''];
      return ['Tige dégagée, foreuse au neutre. Faites signe à l\'aide-foreur (bouton jaune de cette consigne, ou touche G).', 'Il dévisse la tige à la main sous la tête et la porte au rack.'];
    }
    if (!gT && ten === top) {
      const ecart = p.bout() - (p.haut(top) + TOURS * PAS);
      if (ecart > 0.003) return [`Descendez la tête sur la tige prise dans les slips : joystick gauche vers le bas (S), ou avance rapide (colonne 4 en haut, touche 4). Encore ${f2(ecart)} m.` + mode, ''];
      return ['Saver sub posé sur la boîte. Rotation avant lente (joystick droit vers le haut, ↑) : il se visse (' + TOURS + ' tours).', ''];
    }
    if (gT && ten === top && gT.length === 1) {
      if (p.saver.e < TOURS - 0.05) return ['Continuez la rotation avant : le saver sub se visse.', `${p.saver.e.toFixed(1).replace('.', ',')} tours sur ${TOURS}.`];
      return ['Saver sub vissé. Ouvrez les slips (colonne 6 en bas, Maj+6) : le train pend à la tête.', 'Ensuite, montez le train d\'une longueur de tige (5 pi).'];
    }
    if (gT && ten < 0) return ['Train suspendu à la tête. Montez-le jusqu\'à la coche suivante, ou forez : air ON, eau ON, rotation avant, avance vers le bas.', ''];
    if (!gT && ten < 0) return ['Attention : rien ne retient le train. Descendez la tête et vissez le saver sub sur la tige du haut.', ''];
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
      const [a, b] = conseil(), k = a + '|' + b;
      // (v71) écran tactile : la consigne sans ses rappels de clavier
      if (k !== cleConseil) { cleConseil = k; con.conseilTxt.textContent = con.tactile ? sansClavier(a) : a; con.conseilEtat.textContent = b; }
      con.btnAide.disabled = !!p.aidePeut();
    }
  }

  return {
    ouvre(transport) {
      if (!p.prend) {
        const ok = ch.prendConsole?.(transport);
        if (!ok) { toast('Une manœuvre est en cours : attendez qu\'elle finisse.', 3200); return false; }
      }
      con.masque(false); place('operateur');
      return true;
    },
    ferme() { con.masque(true); ctl.marche = true; ctl.oeil = 1.65; const m = document.getElementById('manette'); if (m) m.hidden = !matchMedia('(pointer: coarse)').matches; },
    maj,
    get vue() { return vue; },
    console: con,
  };
}
