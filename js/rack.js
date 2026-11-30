// rack.js : rack à tiges appuyé contre la paroi, d'après la photo de la place de travail (2026-11-29).
// Cadre soudé en acier rouillé : base posée au sol (deux longerons, bac avant où reposent les pieds des tiges),
// deux rails arrière inclinés appuyés à la paroi, deux montants latéraux, barre de retenue devant les tiges
// à mi-hauteur et deux pattes avant qui descendent de la barre jusqu'au sol (triangle de stabilité).
// Repère local : x le long de la paroi, u = distance à la paroi (vers la galerie), y vers le haut, origine au pied de la paroi.
import * as THREE from '../vendor/three.module.min.js';

// texture d'acier rouillé (bruit de valeur, taches orangées, coulures plus sombres)
function texRouille() {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n);
  const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const v = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const a = h(xi % 64, yi % 64), b = h((xi + 1) % 64, yi % 64), cc = h(xi % 64, (yi + 1) % 64), d = h((xi + 1) % 64, (yi + 1) % 64);
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf); return a + (b - a) * sx + (cc - a) * sy + (a - b - cc + d) * sx * sy; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let f = 0, amp = 0.5, fr = 4 / n * 8;
    for (let o = 0; o < 4; o++) { f += amp * v(x * fr, y * fr); amp *= 0.5; fr *= 2; }
    const tache = Math.max(0, v(x * 0.06 + 9, y * 0.06) - 0.55) * 2.2;          // plaques de rouille vive
    const coulure = Math.max(0, v(x * 0.25, y * 0.02 + 3) - 0.6) * 1.5;         // coulures verticales sombres
    const i = (y * n + x) * 4;
    img.data[i] = 70 + 50 * f + 70 * tache - 30 * coulure;
    img.data[i + 1] = 46 + 30 * f + 28 * tache - 22 * coulure;
    img.data[i + 2] = 34 + 18 * f + 6 * tache - 14 * coulure;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// tiges : scène GLB d'une tige (pied à y = 0, axe Y), clonée nb fois
// libres : emplacements vides au bout du rack (les tiges sorties du trou viennent s'y ranger, voir manoeuvre.js).
// groupe.userData.emplacement(i) rend la pose locale { position, rotation } de l'emplacement i.
export function construitRack(tige, { nb = 12, libres = 0, inclinaison = 19 } = {}) {
  const groupe = new THREE.Group(); groupe.name = 'Rack_Tiges';
  const tex = texRouille(); tex.repeat.set(1, 3);
  const acier = new THREE.MeshStandardMaterial({ map: tex, color: 0x8f8072, roughness: 0.86, metalness: 0.35 });
  const a = inclinaison * Math.PI / 180, sa = Math.sin(a), ca = Math.cos(a);
  const P = (x, u, y) => new THREE.Vector3(x, y, -u);       // repère local → groupe (la paroi est vers +z)

  // barre de section l×e entre deux points (tube carré, cornière ou fer plat)
  const barre = (p, q, l = 0.04, e = 0.04, rouleau = 0) => {
    const d = q.clone().sub(p), m = new THREE.Mesh(new THREE.BoxGeometry(l, d.length(), e), acier);
    m.position.copy(p).add(q).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    if (rouleau) m.rotateY(rouleau);
    m.castShadow = m.receiveShadow = true; groupe.add(m); return m;
  };

  const r = 0.0445, pas = 2 * r + 0.004;                    // tiges 3 1/2 po (Ø 89 mm), presque jointives
  const demi = (nb + libres) * pas / 2, xc = demi + 0.03;              // montants juste à l'extérieur des tiges
  const uPied = 0.64, yPied = 0.022;                        // pied des tiges dans le bac avant
  const dir = (s) => [uPied - s * sa, yPied + s * ca];       // point le long de l'axe d'une tige (s = longueur)
  const off = (o) => [-o * ca, -o * sa];                     // décalage perpendiculaire (o > 0 : côté paroi)

  // base au sol : deux longerons (cornières) de la paroi jusqu'aux pattes avant, traverses arrière et avant
  const uAvant = 0.96;
  for (const s of [-1, 1]) barre(P(s * xc, 0.04, 0.02), P(s * xc, uAvant + 0.02, 0.02), 0.045, 0.04, 0);
  barre(P(-xc, uPied + r + 0.02, 0.035), P(xc, uPied + r + 0.02, 0.035), 0.06, 0.012, 0);   // butée avant des pieds (fer plat debout)
  barre(P(-xc, uPied - 0.03, 0.006), P(xc, uPied - 0.03, 0.006), 0.012, 0.16, 0);            // fond du bac (tôle)
  barre(P(-xc, 0.12, 0.02), P(xc, 0.12, 0.02), 0.04, 0.04, 0);                                // traverse arrière

  // rails arrière inclinés sous les tiges (côté paroi), appuyés à la paroi en haut
  const L = 1.6, oRail = r + 0.02;
  for (const s of [-0.62, 0.62]) {
    const [u0, y0] = dir(0), [u1, y1] = dir(L - 0.05), [du, dy] = off(oRail);
    barre(P(s * demi, u0 + du, Math.max(0.02, y0 + dy)), P(s * demi, u1 + du, y1 + dy), 0.04, 0.04, 0);
  }
  // montants latéraux (tube carré) parallèles aux tiges, de la base jusqu'au-dessus de la barre de retenue
  const sBarre = 0.92;
  for (const s of [-1, 1]) { const [u0, y0] = dir(0), [u1, y1] = dir(sBarre + 0.12); barre(P(s * xc, u0, 0.03), P(s * xc, u1, y1), 0.035, 0.035, 0); }
  // barre de retenue devant les tiges (fer plat), dépassant un peu à droite comme sur la photo
  const [ub, yb] = dir(sBarre), [dfu, dfy] = off(-(r + 0.012));
  const pb = (x) => P(x, ub + dfu, yb + dfy);
  const fer = new THREE.Mesh(new THREE.BoxGeometry(2 * xc + 0.16, 0.05, 0.012), acier);
  fer.position.copy(pb(0.06)); fer.rotation.x = a; fer.castShadow = fer.receiveShadow = true; groupe.add(fer);
  // pattes avant : de chaque bout de la barre jusqu'au bout des longerons, au sol
  for (const s of [-1, 1]) barre(P(s * (xc + 0.02), ub + dfu, yb + dfy), P(s * (xc + 0.02), uAvant, 0.03), 0.03, 0.03, 0);

  // tiges appuyées : petites variations (rotation propre, écart, inclinaison) pour un rangement naturel
  const alea = (i) => { const s = Math.sin(i * 91.7 + 3.1) * 43758.5; return s - Math.floor(s); };
  for (let i = 0; i < nb; i++) {
    const t = tige.clone();
    const x = -demi + r + 0.002 + i * pas, da = (alea(i) - 0.5) * 0.02;
    t.position.copy(P(x, uPied, yPied));
    t.rotation.set(a + da, alea(i + 20) * Math.PI * 2, 0, 'XYZ');   // tourne sur son axe, puis s'incline vers la paroi
    t.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    groupe.add(t);
  }
  groupe.userData.emplacement = (i) => ({
    position: P(-demi + r + 0.002 + i * pas, uPied, yPied),
    rotation: new THREE.Euler(a + (alea(i) - 0.5) * 0.02, alea(i + 20) * Math.PI * 2, 0, 'XYZ'),
  });
  groupe.userData.prochain = nb;   // premier emplacement libre
  groupe.userData.capacite = nb + libres;
  return groupe;
}
