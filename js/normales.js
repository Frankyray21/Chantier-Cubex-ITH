// normales.js (v71) : normales nulles réparées, sans toucher aux triangles.
// La Cubex (code de pieces-3d, assemblage F04) contient des triangles aplatis : deux sommets confondus, ou trois
// sommets alignés. Leur normale est nulle. Un triangle sans aire ne devrait rien dessiner, mais une carte graphique en
// remplit parfois un point quand la machine ou le regard bougent ; le shader normalise alors un vecteur nul, ce qui
// donne une valeur non numérique. Avec les effets d'image (ordinateur), le halo étale cette valeur sur toute l'image :
// un carré ou une image noire, le temps d'une image (vu dans pieces-3d avec ce même modèle, corrigé là-bas en v883).
// Ici on ne retire PAS ces triangles : l'occlusion cuite (ao_cubex.js), l'usure et les formes d'ombre (allege.js)
// suivent les sommets un à un. On leur donne seulement une normale :
//  - celle de la face, si le triangle a une aire (une normale nulle sur un vrai triangle : pas vu, mais possible) ;
//  - sinon celle du sommet valide qui précède dans le tableau (le triangle voisin, dans l'ordre de fabrication).
// L'image ne change pas : ces triangles n'ont pas d'aire. La garde des effets d'image (effets.js, GardeNombres) couvre
// le reste : normales récrites à chaque image (boyaux simulés, jet d'eau), os des travailleurs, matériaux à facettes.

/** Hauteur d'un triangle (m) sous laquelle sa face n'a pas de direction fiable : 0,1 micron, comme dans pieces-3d. */
export const HAUTEUR_MIN = 1e-7;

const CHANGEANT = 35048;   // THREE.DynamicDrawUsage
const vus = new WeakSet();   // tableaux de normales déjà contrôlés (géométrie partagée, copie ajoutée en cours de jeu)

/** Sommets dont la normale est nulle ou non numérique (indices, dans l'ordre). */
function nuls(a) {
  const n = a.count, liste = [];
  if (!a.isInterleavedBufferAttribute && a.itemSize === 3 && a.array instanceof Float32Array) {
    const t = a.array;   // cas courant, lu directement : plusieurs millions de sommets au chargement
    for (let i = 0, o = 0; i < n; i++, o += 3) { const x = t[o], y = t[o + 1], z = t[o + 2]; if (!(x * x + y * y + z * z > 1e-12)) liste.push(i); }
  } else {
    // tableaux compactés (entiers normalisés) ou entrelacés de certains GLB : lus par three
    for (let i = 0; i < n; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); if (!(x * x + y * y + z * z > 1e-12)) liste.push(i); }
  }
  return liste;
}

/**
 * Répare les normales nulles d'une géométrie. Ne change ni le nombre de sommets, ni les positions, ni les triangles.
 * Rend le nombre de sommets réparés (0 : la géométrie n'est pas touchée, rien n'est renvoyé à la carte graphique).
 */
export function repareGeometrie(g) {
  const N = g?.attributes?.normal, P = g?.attributes?.position;
  if (!N || !P || vus.has(N)) return 0;
  vus.add(N);
  // normales récrites à chaque image (boyaux simulés, jet d'eau : DynamicDrawUsage) : ce contrôle n'y changerait rien
  if ((N.isInterleavedBufferAttribute ? N.data.usage : N.usage) === CHANGEANT) return 0;
  const liste = nuls(N);
  if (!liste.length) return 0;
  const nul = new Uint8Array(N.count); for (const i of liste) nul[i] = 1;
  // 1) vrais triangles : la normale de la face (un sommet partagé prend celle du premier vrai triangle qui le porte)
  const idx = g.index, nTri = Math.floor((idx ? idx.count : P.count) / 3);
  const som = k => (idx ? idx.getX(k) : k);
  for (let t = 0; t < nTri; t++) {
    const a = som(t * 3), b = som(t * 3 + 1), c = som(t * 3 + 2);
    if (!(nul[a] === 1 || nul[b] === 1 || nul[c] === 1)) continue;
    const ax = P.getX(a), ay = P.getY(a), az = P.getZ(a);
    const ux = P.getX(b) - ax, uy = P.getY(b) - ay, uz = P.getZ(b) - az;
    const vx = P.getX(c) - ax, vy = P.getY(c) - ay, vz = P.getZ(c) - az;
    const wx = vx - ux, wy = vy - uy, wz = vz - uz;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const aire2 = Math.hypot(nx, ny, nz), cote = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(wx, wy, wz));
    if (!(cote > 0) || !(aire2 / cote >= HAUTEUR_MIN)) continue;   // aplati : pas de direction fiable
    for (const s of [a, b, c]) if (nul[s] === 1) { N.setXYZ(s, nx / aire2, ny / aire2, nz / aire2); nul[s] = 2; }
  }
  // 2) triangles aplatis : la normale valide qui précède dans le tableau, à défaut la première qui suit, à défaut +Y
  let dernier = -1;
  let premier = -1; for (let i = 0; i < N.count; i++) if (nul[i] !== 1) { premier = i; break; }
  for (let i = 0; i < N.count; i++) {
    if (nul[i] !== 1) { dernier = i; continue; }
    const src = dernier >= 0 ? dernier : premier;
    if (src >= 0) N.setXYZ(i, N.getX(src), N.getY(src), N.getZ(src)); else N.setXYZ(i, 0, 1, 0);
  }
  if (N.isInterleavedBufferAttribute) N.data.needsUpdate = true; else N.needsUpdate = true;
  return liste.length;
}

/**
 * Répare les normales nulles de tous les maillages sous `racine` (chaque tableau de normales une seule fois).
 * Rend { sommets, maillages, noms, ms } : sommets réparés, maillages touchés, leurs noms (les 12 premiers), durée.
 */
export function repareNormales(racine) {
  const bilan = { sommets: 0, maillages: 0, noms: [], ms: 0 }, t0 = performance.now();
  racine.traverse(o => {
    if (!o.geometry || !(o.isMesh || o.isInstancedMesh || o.isSkinnedMesh)) return;
    const n = repareGeometrie(o.geometry);
    if (n) { bilan.sommets += n; bilan.maillages++; if (bilan.noms.length < 12) bilan.noms.push(o.name || o.geometry.name || '(sans nom)'); }
  });
  bilan.ms = Math.round(performance.now() - t0);
  return bilan;
}
