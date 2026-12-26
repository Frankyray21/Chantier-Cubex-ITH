// plan.js (v64) : plan du chantier vu de dessus (plan « expérience, réalisme et appareils », lot 4).
// Le plan montre la galerie et les postes de travail à leur place réelle (lue dans la scène à l'ouverture : un
// équipement déplacé en aménagement est montré où il est). Toucher un poste y amène le visiteur, tourné vers lui,
// à un endroit libre. Seul le visiteur se déplace : la scène et la simulation continuent, rien ne bouge d'autre.
import * as THREE from '../vendor/three.module.min.js';
import { ecarte } from './entretien.js';

const POSTES = [
  { nom: 'Foreuse Cubex', obj: ch => ch.acteurs.cubex?.objet, d: 3.2 },
  { nom: 'Console', obj: ch => ch.acteurs.console?.objet, d: 1.6 },
  { nom: 'Rack à tiges', obj: ch => ch.scene.getObjectByName('Rack_Tiges'), d: 2.2 },
  { nom: 'Boyau d\'arrosage', obj: ch => ch.scene.getObjectByName('Lance_Arrosage'), d: 1.5 },
  { nom: 'Chariot à marteau', obj: ch => ch.acteurs.chariot?.objet, d: 1.8 },
  { nom: 'Compresseur R-55', obj: ch => ch.acteurs.r55?.objet, d: 2.6 },
  // le R-55 est derrière lui, côté entrée : on le regarde de l'allée, côté foreuse
  { nom: 'Surcompresseur', obj: ch => ch.acteurs.surcompresseur?.objet, d: 2.6, vue: [-1, 0.6] },
  // au mur de droite, face à la galerie : on se place devant, à portée de main des cadenas
  { nom: 'Cadenassage 600 V', obj: ch => ch.acteurs.cadenassage?.objet, d: 2.0, vue: [-0.2, 1] },
  { nom: 'Barricade (entrée)', obj: ch => ch.acteurs.barricade?.objet, d: 2.4 },
];

export function installePlan({ ch, ctl, jeu }) {
  const fen = document.getElementById('plan'), svg = document.getElementById('plan-svg'), liste = document.getElementById('plan-liste');
  const B = ctl.bornes;                                   // x : long de la galerie, z : largeur
  // k : unités du plan par point d'écran. Sur téléphone, le plan est réduit de moitié : les numéros y faisaient 5 points de
  // haut. Pastilles, numéros et flèche gardent leur taille à l'écran, et la galerie est dessinée plus haute pour les loger.
  let H = 130, k = 1; const W = 700, mx = 10, my = 14;
  const X = x => mx + (x - B.xmin) / (B.xmax - B.xmin) * (W - 2 * mx);
  const Y = z => my + (z - (B.zmin - 0.3)) / (B.zmax - B.zmin + 0.6) * (H - 2 * my);
  const visible = o => { for (let v = o; v; v = v.parent) if (!v.visible) return false; return !!o?.parent; };
  const ns = 'http://www.w3.org/2000/svg';
  const el = (t, a, txt) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); if (txt) e.textContent = txt; return e; };
  const boite = new THREE.Box3(), c = new THREE.Vector3();

  // (v65) centre, demi-emprise au sol et hauteur à regarder. Un objet fusionné dans le décor (le rack à tiges) n'a plus
  // de maillage à lui : sa boîte est vide, on prend sa position. Le train de tiges sous le sol ne compte pas.
  function repere(o) {
    boite.setFromObject(o);
    const ok = !boite.isEmpty() && Number.isFinite(boite.min.x + boite.max.x + boite.min.z + boite.max.z + boite.min.y + boite.max.y);
    if (!ok) { o.getWorldPosition(c); return { x: c.x, z: c.z, demi: 0.6, h: 1.0 }; }
    boite.getCenter(c);
    return { x: c.x, z: c.z, demi: Math.hypot(boite.max.x - boite.min.x, boite.max.z - boite.min.z) / 2, h: Math.min(1.0, Math.max(0.3, (Math.max(0, boite.min.y) + boite.max.y) / 2)) };
  }
  const centre = o => { const r = repere(o); return [r.x, r.z]; };
  const aLui = (s, o) => { for (let v = s.repere; v; v = v.parent) if (v === o) return true; for (let v = o; v; v = v.parent) if (v === s.repere) return true; return false; };

  // (v65) point de vue sur un poste : un endroit libre d'où on le voit bien, tourné vers lui, le regard à sa hauteur.
  // On préfère le voir depuis le côté de l'entrée et du centre de la galerie, à une distance qui le montre en entier,
  // sans machine ni travailleur entre le visiteur et lui. (v64 : première place libre à distance fixe, parfois le nez
  // sur une carrosserie ou derrière un travailleur ; et le rack, fusionné dans le décor, envoyait au fond de la galerie.)
  function vaVers(o, dMin, vue) {
    const R = repere(o), d = Math.max(dMin, Math.min(R.demi + 1.3, 5.5));
    const gens = [ch.foreur, ch.aide].filter(g => g?.visible && g.parent && !aLui({ repere: g }, o)).map(g => g.getWorldPosition(new THREE.Vector3()));
    const obstacles = ch.obstacles?.() || ch.solides;
    const libre = (x, z) => x > B.xmin + 0.2 && x < B.xmax - 0.2 && z > B.zmin + 0.2 && z < B.zmax - 0.2
      && !obstacles.some(s => s.touche(x, z, 0.3)) && !gens.some(g => Math.hypot(g.x - x, g.z - z) < 0.9);
    // rien entre le visiteur et le poste (on s'arrête au bord de son emprise) ?
    const degage = (x, z) => {
      const L = Math.hypot(x - R.x, z - R.z), fin = Math.max(0.2, 1 - Math.min(R.demi * 0.9, L - 0.3) / L);
      for (let k = 1; k <= 10; k++) {
        const t = fin * k / 11, px = x + (R.x - x) * t, pz = z + (R.z - z) * t;
        if (ch.solides.some(s => !aLui(s, o) && s.touche(px, pz, 0.05)) || gens.some(g => Math.hypot(g.x - px, g.z - pz) < 0.8)) return false;
      }
      return true;
    };
    // direction d'où regarder : celle du poste s'il en a une, sinon côté entrée (+x) et vers le centre de la galerie
    const a0 = vue ? Math.atan2(vue[1], vue[0]) : Math.atan2(-R.z * 0.9, 1);
    let best = null;
    for (const dr of [0, 0.7, -0.5, 1.4, 2.1]) for (let k = 0; k < 16; k++) {
      const a = a0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI / 8, r = d + dr;
      const x = R.x + Math.cos(a) * r, z = R.z + Math.sin(a) * r;
      if (!libre(x, z)) continue;
      const note = Math.cos(a - a0) - 0.3 * Math.abs(dr) - (degage(x, z) ? 0 : 2);
      if (!best || note > best.note) best = { x, z, note };
    }
    if (!best) best = { x: Math.min(B.xmax - 0.3, Math.max(B.xmin + 0.3, R.x + d)), z: 0 };
    const dist = Math.hypot(best.x - R.x, best.z - R.z);
    ctl.place(best.x, best.z, Math.atan2(best.x - R.x, best.z - R.z), Math.max(-0.6, Math.min(0.12, Math.atan2(R.h - ctl.oeil, dist))));
  }

  function dessine() {
    svg.replaceChildren(); liste.replaceChildren();
    k = Math.max(1, W / (svg.clientWidth || W)); H = k > 1.2 ? 210 : 130;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.appendChild(el('rect', { x: X(B.xmin), y: Y(B.zmin - 0.25), width: X(B.xmax) - X(B.xmin), height: Y(B.zmax + 0.25) - Y(B.zmin - 0.25), rx: 10, class: 'pl-galerie' }));
    // visiteur
    const p = ctl.cam.position, f = new THREE.Vector3(-Math.sin(ctl.lacet), 0, -Math.cos(ctl.lacet));
    const vx = X(p.x), vy = Y(p.z);
    svg.appendChild(el('path', { d: `M${vx + f.x * 16 * k},${vy + f.z * 16 * k} L${vx - f.z * 6 * k},${vy + f.x * 6 * k} L${vx + f.z * 6 * k},${vy - f.x * 6 * k} Z`, class: 'pl-vous' }));
    const police = `font-size:${(12.2 * k).toFixed(1)}px`;
    svg.appendChild(el('text', { x: Math.max(18 * k, Math.min(W - 18 * k, vx)), y: vy + 22 * k > H - 3 ? vy - 12 * k : vy + 22 * k, class: 'pl-vous-txt', style: police }, 'Vous'));
    let i = 0;
    // (v71) autour de chaque pastille, une cible invisible plus large (sur téléphone la pastille ne fait que 7 à 15 points
    // à l'écran). Les cibles sont posées sous toutes les pastilles : entre deux postes voisins, la pastille visible gagne.
    const cibles = el('g', {}), pastilles = el('g', {});
    const L = POSTES.map(P => ({ P, o: P.obj(ch) })).filter(({ o }) => o && visible(o)).map(v => { const [x, z] = centre(v.o); const dans = (a, m) => Math.max(16, Math.min(m / k - 16, a / k)); return { ...v, x0: X(x), y0: Y(z), x: dans(X(x), W), y: dans(Y(z), H) }; });
    ecarte(L, W / k, H / k, 23);   // postes voisins : un numéro n'en cache pas un autre, un trait mène à la place exacte
    for (const { P, o, x0, y0, x, y } of L) {
      const cx = x * k, cy = y * k; i++;
      const aller = () => { fermer(); vaVers(o, P.d, P.vue); };
      if (Math.hypot(cx - x0, cy - y0) > 6 * k) svg.appendChild(el('path', { d: `M${x0},${y0} L${cx},${cy}`, class: 'pl-trait', 'stroke-width': 1.5 * k }));
      const cible = el('circle', { cx, cy, r: 17 * k, class: 'pl-cible' }); cible.onclick = aller; cibles.appendChild(cible);
      const g = el('g', { class: 'pl-poste', tabindex: 0, role: 'button', 'aria-label': P.nom });
      g.appendChild(el('circle', { cx, cy, r: 10.5 * k }));
      g.appendChild(el('text', { x: cx, y: cy + 4.3 * k, style: police }, String(i)));
      g.appendChild(el('title', {}, P.nom));
      g.onclick = aller; g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aller(); } };
      pastilles.appendChild(g);
      const b = document.createElement('button'); b.className = 'sec'; b.innerHTML = `<i>${i}</i>`; b.append(P.nom); b.onclick = aller; liste.appendChild(b);
    }
    svg.append(cibles, pastilles);
  }
  // (v65) seulement en visite libre et en repérage : au pilotage, M change le mode de la console (TRAM, SET-UP, Drilling)
  const permis = () => ctl.actif && (jeu.mode === 'visite' || jeu.mode === 'reperer');
  function ouvrir() { if (!permis()) return; ctl.libere?.(); fen.hidden = false; dessine(); }   // (affiché d'abord : sa largeur à l'écran donne k)
  addEventListener('resize', () => { if (!fen.hidden) dessine(); });   // téléphone tourné, plan ouvert
  function fermer() { fen.hidden = true; }
  document.getElementById('plan-fermer').onclick = fermer;
  fen.addEventListener('click', e => { if (e.target === fen) fermer(); });
  for (const b of document.querySelectorAll('.btn-plan')) b.onclick = ouvrir;
  addEventListener('keydown', e => {
    if (e.target.closest?.('input,textarea,select')) return;
    if (e.code === 'KeyM' && !e.repeat) { if (fen.hidden) ouvrir(); else fermer(); }
    else if (e.code === 'Escape' && !fen.hidden) fermer();
  });
  return { ouvrir, fermer, vaVers };
}
