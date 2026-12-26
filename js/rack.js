// rack.js : rack à tiges contre la paroi, d'après la photo de la place de travail (2026-11-29), refait en v27 (2026-12-01)
// pour être physiquement cohérent : le rack tient debout tout seul et ne touche ni le roc ni le treillis.
// Cadre soudé en acier neuf, un peu sale (acier.js), en trois parties :
//  - base au sol : bac (tôle de fond + rebord avant) où reposent les pieds des tiges, deux longerons, traverse arrière ;
//  - dossier : deux rails inclinés comme les tiges, soutenus en haut par deux poteaux verticaux (triangle rail–poteau–longeron) ;
//    deux traverses horizontales soudées devant les rails : les tiges s'y appuient (haut et mi-hauteur) ;
//  - deux montants de bout, dans le plan des tiges, qui empêchent les tiges de glisser sur le côté.
// Rien devant les tiges : l'aide pose le pied d'une tige dans le bac puis la bascule contre les traverses (manoeuvre.js).
// Repère local : x le long de la paroi, u = distance à la paroi (vers la galerie), y vers le haut.
// L'origine du groupe est placée devant le treillis (voir scene.js) : tout le rack reste à u > 0.
import * as THREE from '../vendor/three.module.min.js';
import { acierNeuf } from './acier.js';

// tiges : scène GLB d'une tige (pied à y = 0, axe Y), clonée nb fois
// libres : emplacements vides au bout du rack (les tiges sorties du trou viennent s'y ranger, voir manoeuvre.js).
// groupe.userData.emplacement(i) rend la pose locale { position, rotation } de l'emplacement i.
// prenables : nombre de tiges, au bout du côté libre, que l'aide-foreur peut prendre une à une.
export function construitRack(tige, { nb = 12, libres = 0, prenables = 4, inclinaison = 17 } = {}) {
  const groupe = new THREE.Group(); groupe.name = 'Rack_Tiges';
  const acier = acierNeuf();
  const a = inclinaison * Math.PI / 180, sa = Math.sin(a), ca = Math.cos(a);
  const P = (x, u, y) => new THREE.Vector3(x, y, -u);       // repère local → groupe (la paroi est vers +z)

  // barre de section l (en x) × e entre deux points (tube carré, cornière ou fer plat)
  const barre = (p, q, l = 0.04, e = 0.04) => {
    const d = q.clone().sub(p), m = new THREE.Mesh(new THREE.BoxGeometry(l, d.length(), e), acier);
    m.position.copy(p).add(q).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.castShadow = m.receiveShadow = true; groupe.add(m); return m;
  };
  // barre horizontale le long de x, section (hauteur h, profondeur e), centrée en (u, y), inclinée de a comme les tiges
  const traverse = (x0, x1, u, y, h, e, incl = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, e), acier);
    m.position.copy(P((x0 + x1) / 2, u, y)); m.rotation.x = incl;
    m.castShadow = m.receiveShadow = true; groupe.add(m); return m;
  };

  const r = 0.0445, pas = 2 * r + 0.004;                    // tiges 3 1/2 po (Ø 89 mm), presque jointives
  const LT = 1.524;                                         // tige de 5 pi
  const demi = (nb + libres) * pas / 2, xc = demi + 0.035;  // montants de bout juste à l'extérieur des tiges
  const uPied = 0.6, yPied = 0.012;                         // pied des tiges posé sur la tôle du bac
  // point de l'axe d'une tige à la distance s de son pied, décalé de o perpendiculairement (o > 0 : côté paroi)
  const axe = (s, o = 0) => [uPied - s * sa - o * ca, yPied + s * ca - o * sa];

  // ---- dossier : traverses d'appui (tube carré 40 mm) juste derrière les tiges, rails et poteaux derrière elles ----
  const oT = r + 0.02, oR = r + 0.04 + 0.02;                // décalages : traverse au contact des tiges, rail derrière la traverse
  const sH = 1.22, sM = 0.55, sRail = 1.28;                 // traverses haute et mi-hauteur ; haut des rails
  const xr = demi * 0.62;                                   // rails et poteaux sous le paquet de tiges
  for (const s of [sH, sM]) { const [u, y] = axe(s, oT); traverse(-xc, xc, u, y, 0.04, 0.04, a); }
  const [uR0, yR0] = axe(0.05, oR), [uR1, yR1] = axe(sRail, oR);
  for (const sx of [-1, 1]) {
    barre(P(sx * xr, uR0, Math.max(0.03, yR0)), P(sx * xr, uR1, yR1), 0.04, 0.04);          // rail incliné
    barre(P(sx * xr, uR1, yR1 + 0.02), P(sx * xr, uR1, 0.0), 0.04, 0.04);                    // poteau vertical jusqu'au sol
    barre(P(sx * xr, uR1 - 0.02, 0.02), P(sx * xr, uPied + r + 0.04, 0.02), 0.04, 0.04);    // longeron au sol (cornière)
  }
  traverse(-xr - 0.02, xr + 0.02, uR1, 0.02, 0.04, 0.04);                                     // traverse arrière au sol
  traverse(-xr - 0.02, xr + 0.02, uR1, yR1 * 0.55, 0.04, 0.04);                               // entretoise entre les poteaux

  // ---- bac au sol : tôle de fond, rebord avant (fer plat debout) et rebord arrière bas ----
  traverse(-xc, xc, uPied, 0.006, 0.012, 2 * r + 0.1);                                        // fond
  traverse(-xc, xc, uPied + r + 0.04, 0.04, 0.07, 0.01);                                      // rebord avant
  traverse(-xc, xc, uPied - r - 0.04, 0.025, 0.04, 0.01);                                     // rebord arrière

  // ---- montants de bout : dans le plan des tiges, du bac jusqu'à la traverse haute ----
  for (const sx of [-1, 1]) {
    const [u0] = axe(0), [u1, y1] = axe(sH, oT * 0.5);
    barre(P(sx * xc, u0, 0.012), P(sx * xc, u1, y1 + 0.03), 0.035, 0.035);
  }

  // tiges appuyées : petites variations (rotation propre, inclinaison) pour un rangement naturel
  const alea = (i) => { const s = Math.sin(i * 91.7 + 3.1) * 43758.5; return s - Math.floor(s); };
  const pose = (i) => ({
    position: P(-demi + r + 0.002 + i * pas, uPied, yPied),
    rotation: new THREE.Euler(a + (alea(i) - 0.5) * 0.008, alea(i + 20) * Math.PI * 2, 0, 'XYZ'),   // tourne sur son axe, puis s'incline vers la paroi
  });
  for (let i = 0; i < nb; i++) {
    const t = tige.clone(), p = pose(i);
    t.position.copy(p.position); t.rotation.copy(p.rotation);
    // les dernières tiges restent à part de la fusion du décor (scene.js) : l'aide-foreur les prend au rack (ajout-tige.js)
    t.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (i >= nb - prenables) o.userData.anime = true; } });
    groupe.add(t);
  }
  groupe.userData.emplacement = pose;
  groupe.userData.prochain = nb;   // premier emplacement libre
  groupe.userData.capacite = nb + libres;
  return groupe;
}
