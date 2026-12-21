// sons.js (v64) : son d'ambiance spatial (plan « expérience, réalisme et appareils », lot 4).
// Tous les sons sont synthétisés ici (Web Audio : bruits filtrés, oscillateurs) : aucun fichier à télécharger, rien à
// mettre en cache, marche hors ligne. Chaque son suit l'état réel de la simulation, jamais une minuterie :
//  - compresseur R-55 : moteur électrique + vis, plus grave et plus fort en charge, montée au démarrage étoile-triangle ;
//  - surcompresseur : pistons (battement grave) quand il tourne ;
//  - Cubex : groupe hydraulique quand la pompe tourne ; marteau ITH (martèlement ≈ 22 coups/s) pendant la foration ;
//  - ventilation : souffle continu de la gaine (elle tourne toujours, comme sous terre) ;
//  - boyau d'arrosage : jet quand l'eau est ouverte ; pas sur le gravier quand le visiteur marche.
// Chaque source est placée sur sa machine (HRTF) : le volume et la direction changent avec la distance et le regard.
// Le son démarre au premier geste (règle des navigateurs) ; interrupteur « Son » à l'accueil, gardé dans le navigateur.
import * as THREE from '../vendor/three.module.min.js';

const garde = (cle, v) => { try { if (v === undefined) return localStorage.getItem(cle); localStorage.setItem(cle, v); } catch (_) { return null; } };

export function installeSons({ ch, camera, ctl, eq, arro }) {
  let ac = null, maitre = null, actif = garde('cubex-son') !== 'non';
  const sources = {};
  const v3 = new THREE.Vector3(), av = new THREE.Vector3(), haut = new THREE.Vector3();

  function bruit(type, s = 3) {
    const n = Math.floor(ac.sampleRate * s), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    let br = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'brun') { br = (br + 0.02 * w) / 1.02; d[i] = br * 3.5; }
      else if (type === 'rose') { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
      else d[i] = w;
    }
    return b;
  }
  const lecteur = (buf, dest) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * buf.duration); s.connect(dest); return s; };
  const filtre = (type, f, Q = 0.7) => { const x = ac.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = Q; return x; };
  const gain = v => { const g = ac.createGain(); g.gain.value = v; return g; };
  function panneur(ref = 2.5) {
    const p = ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.3; p.maxDistance = 60;
    p.connect(maitre); return p;
  }

  function demarre() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); maitre = gain(actif ? 0.9 : 0); maitre.connect(ac.destination);
    const blanc = bruit('blanc'), brun = bruit('brun'), rose = bruit('rose');

    // compresseur R-55 : bourdon du moteur (50/100 Hz), sifflement de la vis, souffle
    {
      const p = panneur(3), g = gain(0); g.connect(p);
      const o1 = ac.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 49; const f1 = filtre('lowpass', 260); o1.connect(f1); const g1 = gain(0.25); f1.connect(g1); g1.connect(g); o1.start();
      const o2 = ac.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 296; const g2 = gain(0.05); o2.connect(g2); g2.connect(g); o2.start();
      const n = filtre('bandpass', 900, 0.6); lecteur(rose, n); const gn = gain(0.35); n.connect(gn); gn.connect(g);
      sources.r55 = { p, g, o1, o2, niveau: 0 };
    }
    // surcompresseur : pistons (battement grave ≈ 14 Hz) et souffle
    {
      const p = panneur(3), g = gain(0); g.connect(p);
      const corps = filtre('lowpass', 180); lecteur(brun, corps); const am = gain(0); corps.connect(am); am.connect(g);
      const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 14; const lg = gain(0.5); lfo.connect(lg); lg.connect(am.gain); am.gain.value = 0.55; lfo.start();
      const n = filtre('bandpass', 1400, 0.8); lecteur(rose, n); const gn = gain(0.15); n.connect(gn); gn.connect(g);
      sources.booster = { p, g, lfo, niveau: 0 };
    }
    // Cubex : groupe hydraulique (moteur + pompe qui gémit)
    {
      const p = panneur(3), g = gain(0); g.connect(p);
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 60; const f = filtre('lowpass', 400); o.connect(f); const go = gain(0.22); f.connect(go); go.connect(g); o.start();
      const w = ac.createOscillator(); w.type = 'sine'; w.frequency.value = 720; const gw = gain(0.03); w.connect(gw); gw.connect(g); w.start();
      sources.hydro = { p, g, o, w, niveau: 0 };
    }
    // marteau ITH au fond du trou : martèlement remonté par le train de tiges, échappement d'air au collet
    {
      const p = panneur(2.5), g = gain(0); g.connect(p);
      const coups = filtre('bandpass', 700, 1.2); lecteur(blanc, coups); const am = gain(0); coups.connect(am); am.connect(g);
      const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 22; const lg = gain(0.6); lfo.connect(lg); lg.connect(am.gain); am.gain.value = 0.6; lfo.start();
      const grave = filtre('lowpass', 120); lecteur(brun, grave); const gg = gain(0.9); grave.connect(gg); gg.connect(g);
      const air = filtre('highpass', 2500); lecteur(blanc, air); const ga = gain(0.12); air.connect(ga); ga.connect(g);
      sources.marteau = { p, g, niveau: 0 };
    }
    // ventilation : souffle de la gaine, au-dessus du visiteur
    {
      const p = panneur(4), g = gain(0.18); g.connect(p);
      const f = filtre('lowpass', 520); lecteur(rose, f); f.connect(g);
      sources.vent = { p, g };
    }
    // jet du boyau (près de la main) et pas sur le gravier (non spatialisés : c'est le visiteur)
    {
      const g = gain(0); g.connect(maitre);
      const f = filtre('bandpass', 2600, 0.5); lecteur(blanc, f); f.connect(g);
      const f2 = filtre('lowpass', 500); lecteur(rose, f2); const g2 = gain(0.4); f2.connect(g2); g2.connect(g);
      sources.eau = { g, niveau: 0 };
    }
    sources.pas = { buf: bruit('blanc', 0.25), t: 0, dernier: null };
  }

  function pas() {   // un pas sur le gravier : bruit court filtré, enveloppe rapide
    const s = ac.createBufferSource(); s.buffer = sources.pas.buf;
    const f = filtre('bandpass', 1800 + Math.random() * 900, 0.9), g = gain(0);
    s.connect(f); f.connect(g); g.connect(maitre);
    const t = ac.currentTime; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 + Math.random() * 0.06, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    s.start(t, Math.random() * 0.05); s.stop(t + 0.2);
  }

  const vers = (src, cible, dt, tau = 0.6) => { src.niveau += (cible - src.niveau) * Math.min(1, dt / tau); src.g.gain.setTargetAtTime(src.niveau, ac.currentTime, 0.05); };
  const place = (p, o, dy = 0.8) => {
    if (!o) return false;
    o.getWorldPosition(v3); v3.y += dy;
    if (p.positionX) { p.positionX.value = v3.x; p.positionY.value = v3.y; p.positionZ.value = v3.z; } else p.setPosition(v3.x, v3.y, v3.z);
    return true;
  };
  const visible = o => { for (let v = o; v; v = v.parent) if (!v.visible) return false; return !!o; };

  // le son part au premier geste (clic, toucher, touche)
  // son coupé : rien n'est créé, et ce qui l'était est suspendu (douze sources placées en 3D calculées pour rien : batterie)
  const reprend = () => { clearTimeout(pause); if (ac && ac.state !== 'running') ac.resume().catch(() => { }); };
  const geste = () => { if (!actif) return; demarre(); reprend(); };
  for (const t of ['pointerdown', 'keydown', 'touchend']) addEventListener(t, geste, { capture: true, passive: true });
  // onglet caché : le son se tait (la simulation, elle, continue)
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else if (actif) reprend(); });

  let pPrec = null, pause = 0;
  return {
    get actif() { return actif; },
    get etat() { return ac ? ac.state : 'pas démarré'; },
    niveaux: () => Object.fromEntries(Object.entries(sources).filter(([, v]) => 'niveau' in v).map(([k, v]) => [k, +v.niveau.toFixed(2)])),
    regle(on) { actif = on; garde('cubex-son', on ? 'oui' : 'non'); if (maitre) maitre.gain.setTargetAtTime(on ? 0.9 : 0, ac.currentTime, 0.1); if (on) geste(); else if (ac) { clearTimeout(pause); pause = setTimeout(() => ac.suspend(), 600); } },
    maj(dt) {
      if (!ac || ac.state !== 'running') return;
      // auditeur = caméra
      const L = ac.listener; camera.getWorldPosition(v3); camera.getWorldDirection(av); haut.set(0, 1, 0).applyQuaternion(camera.quaternion);
      if (L.positionX) { L.positionX.value = v3.x; L.positionY.value = v3.y; L.positionZ.value = v3.z; L.forwardX.value = av.x; L.forwardY.value = av.y; L.forwardZ.value = av.z; L.upX.value = haut.x; L.upY.value = haut.y; L.upZ.value = haut.z; }
      else { L.setPosition(v3.x, v3.y, v3.z); L.setOrientation(av.x, av.y, av.z, haut.x, haut.y, haut.z); }
      const cam = v3.clone();
      // compresseurs
      const E = eq?.etats || {};
      const r = E.r55, oR = ch.acteurs.r55?.objet;
      if (sources.r55) {
        const on = r && r.moteur !== 'arret' && visible(oR);
        const cible = !on ? 0 : r.moteur === 'demarrage' ? 0.35 : r.charge ? 0.85 : 0.55;
        vers(sources.r55, cible, dt, r?.moteur === 'demarrage' ? 1.2 : 0.5);
        sources.r55.o1.frequency.setTargetAtTime(r?.charge ? 46 : 50, ac.currentTime, 0.3);
        place(sources.r55.p, oR);
      }
      const b = E.surcompresseur || E.booster, oB = ch.acteurs.surcompresseur?.objet;
      if (sources.booster) {
        const on = b && b.moteur !== 'arret' && visible(oB);
        vers(sources.booster, !on ? 0 : b.charge ? 0.8 : 0.5, dt);
        sources.booster.lfo.frequency.setTargetAtTime(b?.charge ? 13 : 15, ac.currentTime, 0.3);
        place(sources.booster.p, oB);
      }
      // Cubex : groupe hydraulique et marteau (pilotage)
      const P = ch.pilote, oC = ch.acteurs.cubex?.objet;
      if (sources.hydro) {
        const hyd = !!(P?.prend && P.s.pompe && !P.s.estop);
        vers(sources.hydro, hyd ? 0.6 : 0, dt, 0.8);
        place(sources.hydro.p, oC, 1.0);
      }
      if (sources.marteau) {
        const fore = !!(P?.prend && P.fore);
        vers(sources.marteau, fore ? 0.9 : 0, dt, 0.25);
        const A = ch.animCubex?.axe?.(); if (A) { const p = sources.marteau.p; if (p.positionX) { p.positionX.value = A.x; p.positionY.value = (A.y ?? 0) + 0.3; p.positionZ.value = A.z; } }
      }
      // ventilation : au plafond, à la hauteur du visiteur le long de la galerie
      if (sources.vent) { const p = sources.vent.p; if (p.positionX) { p.positionX.value = cam.x; p.positionY.value = cam.y + 2.2; p.positionZ.value = -1.6; } }
      // jet d'eau
      if (sources.eau) vers(sources.eau, arro?.tenu && arro?.eau ? 0.45 : 0, dt, 0.15);
      // pas : selon la distance parcourue au sol
      if (pPrec && ctl.actif) {
        const d = Math.hypot(cam.x - pPrec.x, cam.z - pPrec.z);
        if (d < 1) { sources.pas.t += d; if (sources.pas.t > 0.72) { sources.pas.t = 0; pas(); } }
      }
      pPrec = cam;
    },
  };
}
