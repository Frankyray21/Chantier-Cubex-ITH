// collerette.js : identification du trou foré en descendant (PRO-OP-ITH-004, point 21 : « Les trous forés en descendant doivent
// être identifiés et un cône rouge doit être installé au collet »). Le chantier conforme avait le cône, sans l'identification
// (JC-A27). Une bande blanche posée sur le cône dit ce qu'il y a dessous ; elle s'en va avec lui (D16). Pas de numéro de trou :
// la procédure n'en donne pas.
import * as THREE from '../vendor/three.module.min.js';

const BAS = 0.15, HAUT = 0.29, JEU = 0;                           // la bande, entre ces hauteurs du cône (m) ; le profil ci-dessous passe 2 mm devant
const RAYON = y => 0.122 - (y - 0.02) * 0.225;                    // profil du cône rouge (SM_SEC_P04_Cone_Collet_1)

/** Bande « TROU DESCENDANT », écrite trois fois autour : elle se lit de tous les côtés. */
export function colleretteTrou() {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 384; const g = c.getContext('2d');
  g.fillStyle = '#f2f1ea'; g.fillRect(0, 0, 1536, 384); g.fillStyle = '#b3151b'; g.fillRect(0, 0, 1536, 26); g.fillRect(0, 358, 1536, 26);
  g.fillStyle = '#141414'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 3; i++) { g.font = '700 150px Arial, sans-serif'; g.fillText('TROU', 256 + 512 * i, 118, 470); g.font = '700 118px Arial, sans-serif'; g.fillText('DESCENDANT', 256 + 512 * i, 268, 470); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(RAYON(HAUT) + JEU, RAYON(BAS) + JEU, HAUT - BAS, 48, 1, true), new THREE.MeshStandardMaterial({ name: 'Collerette_Trou', map: t, roughness: 0.55 }));
  m.name = 'Collerette_Trou_Descendant'; m.position.y = (BAS + HAUT) / 2; m.rotation.y = -Math.PI / 4;   // un des trois textes fait face à l'allée (vers +x et -z)
  m.castShadow = false; m.receiveShadow = true;
  return m;
}
