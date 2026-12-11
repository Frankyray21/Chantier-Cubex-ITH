// plan.js (v64) : plan du chantier vu de dessus (plan « expérience, réalisme et appareils », lot 4).
// Le plan montre la galerie et les postes de travail à leur place réelle (lue dans la scène à l'ouverture : un
// équipement déplacé en aménagement est montré où il est). Toucher un poste y amène le visiteur, tourné vers lui,
// à un endroit libre. Seul le visiteur se déplace : la scène et la simulation continuent, rien ne bouge d'autre.
import * as THREE from '../vendor/three.module.min.js';

const POSTES = [
  { nom: 'Foreuse Cubex', obj: ch => ch.acteurs.cubex?.objet, d: 3.2 },
  { nom: 'Console', obj: ch => ch.acteurs.console?.objet, d: 1.6 },
  { nom: 'Rack à tiges', obj: ch => ch.scene.getObjectByName('Rack_Tiges'), d: 2.2 },
  { nom: 'Boyau d\'arrosage', obj: ch => ch.scene.getObjectByName('Lance_Arrosage'), d: 1.5 },
  { nom: 'Chariot à marteau', obj: ch => ch.acteurs.chariot?.objet, d: 1.8 },
  { nom: 'Compresseur R-55', obj: ch => ch.acteurs.r55?.objet, d: 2.6 },
  { nom: 'Surcompresseur', obj: ch => ch.acteurs.surcompresseur?.objet, d: 2.6 },
  { nom: 'Cadenassage 600 V', obj: ch => ch.acteurs.cadenassage?.objet, d: 1.6 },
  { nom: 'Barricade (entrée)', obj: ch => ch.acteurs.barricade?.objet, d: 2.4 },
];

export function installePlan({ ch, ctl, jeu }) {
  const fen = document.getElementById('plan'), svg = document.getElementById('plan-svg'), liste = document.getElementById('plan-liste');
  const B = ctl.bornes;                                   // x : long de la galerie, z : largeur
  const W = 700, H = 130, mx = 10, my = 14;
  const X = x => mx + (x - B.xmin) / (B.xmax - B.xmin) * (W - 2 * mx);
  const Y = z => my + (z - (B.zmin - 0.3)) / (B.zmax - B.zmin + 0.6) * (H - 2 * my);
  const visible = o => { for (let v = o; v; v = v.parent) if (!v.visible) return false; return !!o?.parent; };
  const ns = 'http://www.w3.org/2000/svg';
  const el = (t, a, txt) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); if (txt) e.textContent = txt; return e; };
  const boite = new THREE.Box3(), c = new THREE.Vector3();

  // endroit libre à d m de l'objet, du côté du centre de la galerie, tourné vers lui
  function vaVers(o, d) {
    boite.setFromObject(o); boite.getCenter(c);
    const libre = (x, z) => x > B.xmin && x < B.xmax && z > B.zmin && z < B.zmax && !ch.solides.some(s => s.touche(x, z, 0.25));
    let best = null;
    for (let k = 0; k < 24 && !best; k++) {
      const r = d + Math.floor(k / 8) * 0.6, a = (k % 8) / 8 * Math.PI * 2 + (c.z > 0 ? -Math.PI / 2 : Math.PI / 2);
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (libre(x, z)) best = [x, z];
    }
    if (!best) best = [Math.min(B.xmax, Math.max(B.xmin, c.x + d)), 0];
    const [x, z] = best, lacet = Math.atan2(x - c.x, z - c.z);
    ctl.place(x, z, lacet, -0.18);
  }

  function dessine() {
    svg.replaceChildren(); liste.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.appendChild(el('rect', { x: X(B.xmin), y: Y(B.zmin - 0.25), width: X(B.xmax) - X(B.xmin), height: Y(B.zmax + 0.25) - Y(B.zmin - 0.25), rx: 10, class: 'pl-galerie' }));
    // visiteur
    const p = ctl.cam.position, f = new THREE.Vector3(-Math.sin(ctl.lacet), 0, -Math.cos(ctl.lacet));
    const vx = X(p.x), vy = Y(p.z);
    svg.appendChild(el('path', { d: `M${vx + f.x * 16},${vy + f.z * 16} L${vx - f.z * 6},${vy + f.x * 6} L${vx + f.z * 6},${vy - f.x * 6} Z`, class: 'pl-vous' }));
    svg.appendChild(el('text', { x: vx, y: vy + 22, class: 'pl-vous-txt' }, 'Vous'));
    let i = 0;
    for (const P of POSTES) {
      const o = P.obj(ch); if (!o || !visible(o)) continue;
      boite.setFromObject(o); boite.getCenter(c); i++;
      const g = el('g', { class: 'pl-poste', tabindex: 0, role: 'button' });
      g.appendChild(el('circle', { cx: X(c.x), cy: Y(c.z), r: 9 }));
      g.appendChild(el('text', { x: X(c.x), y: Y(c.z) + 4 }, String(i)));
      g.appendChild(el('title', {}, P.nom));
      const aller = () => { fermer(); vaVers(o, P.d); };
      g.onclick = aller; g.onkeydown = e => { if (e.key === 'Enter') aller(); };
      svg.appendChild(g);
      const b = document.createElement('button'); b.className = 'sec'; b.innerHTML = `<i>${i}</i>`; b.append(P.nom); b.onclick = aller; liste.appendChild(b);
    }
  }
  function ouvrir() { if (!ctl.actif) return; ctl.libere?.(); dessine(); fen.hidden = false; }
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
