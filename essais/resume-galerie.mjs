// resume-galerie.mjs : résumé d'une galerie construite (objets three), pour les essais : tout ce qui se voit ou se
// mesure (tableaux des géométries, places et teintes des boulons, noms, réglages), sans les identifiants tirés au
// hasard ni les noms de classes abrégés de three. Sert à vérifier que la galerie reste la même, octet pour octet.
import { createHash } from 'node:crypto';

export const sha = a => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
/** Toile et contexte 2D factices : les textures dessinées ne comptent pas dans le résumé. */
export function fauxDocument() {
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ctx), set: (o, k, v) => { o[k] = v; return true; } });
  globalThis.document ||= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}
const attribut = a => [a.isBufferAttribute === true, a.isInstancedBufferAttribute === true, a.isInterleavedBufferAttribute === true, a.array.constructor.name, a.itemSize, a.normalized, a.count, a.version, a.usage, a.name, sha(a.array)].join(' ');
const geo = G => ({
  attributs: Object.keys(G.attributes).map(n => n + ' ' + attribut(G.attributes[n])), index: G.index ? attribut(G.index) : null,
  groupes: G.groups.length, plage: [G.drawRange.start, String(G.drawRange.count)], userData: JSON.stringify(G.userData),
  boite: G.boundingBox ? [...G.boundingBox.min.toArray(), ...G.boundingBox.max.toArray()] : null,
  sphere: G.boundingSphere ? [...G.boundingSphere.center.toArray(), G.boundingSphere.radius] : null,
  morph: Object.keys(G.morphAttributes).length, nom: G.name, type: G.type,
});
const objet = m => ({ nom: m.name, type: m.type, ombres: [m.castShadow, m.receiveShadow], visible: m.visible, tri: m.frustumCulled, ordre: m.renderOrder,
  materiau: [m.material.name, m.material.type], userData: JSON.stringify(m.userData), matrice: m.matrix.elements.join(','), enfants: m.children.length, geo: geo(m.geometry) });
const instances = m => ({ ...objet(m), n: m.count, matrices: attribut(m.instanceMatrix), couleurs: m.instanceColor ? attribut(m.instanceColor) : null,
  sphere: m.boundingSphere ? [...m.boundingSphere.center.toArray(), m.boundingSphere.radius] : null, boite: m.boundingBox ? 1 : null });
/** g : ce que rendent construitGalerie et monteGalerie. */
export function resumeGalerie(g) {
  return { nbBoulons: g.nbBoulons, groupe: [g.groupe.name, g.groupe.type, g.groupe.children.map(c => c.name)],
    memes: [g.groupe.children[0] === g.roc, g.groupe.children[1] === g.treillis, g.groupe.children[2] === g.plaques, g.groupe.children[3] === g.ecrous],
    cles: Object.keys(g), roc: objet(g.roc), treillis: objet(g.treillis), plaques: instances(g.plaques), ecrous: instances(g.ecrous) };
}
export const empreinteGalerie = g => createHash('sha256').update(JSON.stringify(resumeGalerie(g))).digest('hex').slice(0, 16);
/** Cas d'essai : pas du maillage, forage, boîtes (min, max) des objets accrochés aux parois. */
export const CAS = {
  nu: { pas: 0.14 },
  ancres: { pas: 0.14, forage: { x: 6.8548 }, ancres: [[[3, 0.4, -2.9], [5.5, 1.9, -2.5]], [[10, 1.2, 2.45], [10.6, 2.2, 2.8]], [[20, 0.3, -2.8], [26, 0.9, -2.4]], [[1, 2, 2.5], [1.4, 3.3, 2.75]]] },
  tablette: { pas: 0.09, forage: { x: 6.8548 }, ancres: [[[3, 0.4, -2.9], [5.5, 1.9, -2.5]], [[10, 1.2, 2.45], [10.6, 2.2, 2.8]]] },
  ordinateur: { pas: 0.07, forage: { x: 6.8548 }, ancres: [[[12, 0.5, -2.8], [13, 1.5, -2.5]]] },
};
