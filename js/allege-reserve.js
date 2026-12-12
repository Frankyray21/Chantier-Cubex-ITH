// allege-reserve.js (v70) : les formes allégées déjà calculées sont gardées dans le navigateur.
//
// Calculer les formes d'ombre occupe un cœur une dizaine de secondes sur un ordinateur, plusieurs fois plus sur un
// téléphone. Elles ne dépendent que du maillage : une fois calculées, elles sont gardées (IndexedDB) et relues aux
// lancements suivants. La clé est une empreinte des sommets, des triangles, de l'écart permis et de la révision du
// calcul : un maillage qui change (nouvelle version du jeu) ou un calcul qui change donnent une autre clé, et la forme
// est recalculée. Ce qui n'a plus servi depuis PEREMPTION jours est retiré.
// Sans IndexedDB (navigation privée, vieux navigateur, espace plein), tout marche comme sans réserve : on calcule.
//
// Module sans DOM : il sert au fil de calcul (allege-travail.js) et aux essais (essais/allege-reserve.test.mjs).
import { formeAllegee, SIGNATURE, GAIN } from './allege-calcul.js';

/** Une forme qui n'a servi à aucun lancement depuis ce nombre de jours est retirée de la réserve. */
export const PEREMPTION = 45;
/** La date de dernier usage d'une forme n'est récrite que si elle a plus de ce nombre de jours. */
export const RAFRAICHI = 7;
const JOUR = 86400000;

const rotl = (x, r) => (x << r) | (x >>> (32 - r));
const fmix = h => { h ^= h >>> 16; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; return h >>> 0; };

/**
 * Empreinte d'un maillage et de l'écart permis : la clé de sa forme dans la réserve.
 *   position : Float32Array ; index : Uint32Array, Uint16Array ou null ; ecart : nombre
 * Deux hachages de 32 bits sans lien entre eux (MurmurHash3 et un tour de xxHash32) sur les mots de 32 bits des
 * sommets puis des triangles, plus les deux tailles : deux maillages différents n'ont la même clé qu'une fois sur 2^64.
 */
export function empreinte(position, index, ecart) {
  let a = 0x2F0B4A1D, b = 0x7A9C3E55, n = 0;
  const mots = u => {
    for (let i = 0; i < u.length; i++) {
      const k = u[i];
      let k1 = Math.imul(k, 0xCC9E2D51); k1 = rotl(k1, 15); k1 = Math.imul(k1, 0x1B873593);
      a ^= k1; a = rotl(a, 13); a = (Math.imul(a, 5) + 0xE6546B64) | 0;
      b = (b + Math.imul(k, 0x85EBCA77)) | 0; b = rotl(b, 13); b = Math.imul(b, 0x9E3779B1);
    }
    n += u.length;
  };
  mots(new Uint32Array(position.buffer, position.byteOffset, position.length));
  mots(Uint32Array.of(0xFFFFFFFF, index ? index.length : 0xFFFFFFFF));     // séparation entre sommets et triangles
  if (index) mots(index.BYTES_PER_ELEMENT === 4 ? new Uint32Array(index.buffer, index.byteOffset, index.length) : Uint32Array.from(index));
  return `${SIGNATURE}|${ecart}|${position.length / 3}|${index ? index.length / 3 : -1}|${fmix(a ^ n).toString(16)}|${fmix(b ^ n).toString(16)}`;
}

/**
 * Une fiche relue de la réserve est-elle utilisable pour un maillage de nSommets sommets et triOrigine triangles ?
 * (une fiche abîmée ne doit jamais donner une liste de triangles qui sort des sommets)
 *   fiche : { index: Uint16Array | Uint32Array | null, origine, forme, composantes, renonces, vu }
 */
export function valide(fiche, nSommets, triOrigine) {
  if (!fiche || typeof fiche !== 'object' || fiche.origine !== triOrigine || !(fiche.vu > 0)) return false;
  const I = fiche.index;
  if (I === null) return true;                                         // « rien à gagner » : retenu aussi
  if (!(I instanceof (nSommets > 65535 ? Uint32Array : Uint16Array)) || !I.length || I.length % 3) return false;
  if (I.length / 3 !== fiche.forme || !(fiche.forme <= triOrigine * GAIN)) return false;
  for (let i = 0; i < I.length; i++) if (!(I[i] < nSommets)) return false;
  return true;
}

/**
 * Ouvre la réserve. Promesse de { lit(cle), ecrit(cle, fiche), menage(avant) }, ou de null si le navigateur n'en
 * offre pas (ou ne répond pas dans le délai). Aucune de ces fonctions ne lève d'erreur :
 *   lit     → promesse de la fiche, ou undefined ;
 *   ecrit   → rien (une écriture refusée, espace plein par exemple, est sans conséquence) ;
 *   menage  → promesse du nombre de fiches retirées (dernier usage avant la date « avant », en millisecondes).
 */
export function ouvreReserve({ idb = globalThis.indexedDB, plage = globalThis.IDBKeyRange, nom = 'cubex-ombres', delai = 4000 } = {}) {
  return new Promise(tient => {
    let fini = false, garde = 0;
    const rend = v => { if (!fini) { fini = true; clearTimeout(garde); tient(v); } };
    if (!idb) { rend(null); return; }
    let dem;
    try { dem = idb.open(nom, 1); } catch (_) { rend(null); return; }
    garde = setTimeout(() => rend(null), delai);
    dem.onupgradeneeded = () => { try { dem.result.createObjectStore('formes').createIndex('vu', 'vu'); } catch (_) { } };
    dem.onerror = ev => { ev?.preventDefault?.(); rend(null); };
    dem.onblocked = () => rend(null);
    dem.onsuccess = () => {
      const bd = dem.result;
      if (fini) { try { bd.close(); } catch (_) { } return; }           // réponse arrivée après le délai : on s'en passe
      bd.onversionchange = () => { try { bd.close(); } catch (_) { } };
      const magasin = mode => bd.transaction('formes', mode).objectStore('formes');
      rend({
        lit: cle => new Promise(r => {
          try { const q = magasin('readonly').get(cle); q.onsuccess = () => r(q.result); q.onerror = ev => { ev?.preventDefault?.(); r(undefined); }; }
          catch (_) { r(undefined); }
        }),
        ecrit: (cle, fiche) => {
          try { const q = magasin('readwrite').put(fiche, cle); q.onerror = ev => { ev?.preventDefault?.(); }; } catch (_) { }
        },
        menage: avant => new Promise(r => {
          let n = 0;
          try {
            const m = magasin('readwrite'), q = m.index('vu').openKeyCursor(plage.upperBound(avant, true));
            q.onsuccess = () => { const c = q.result; if (c) { m.delete(c.primaryKey); n++; c.continue(); } else r(n); };
            q.onerror = ev => { ev?.preventDefault?.(); r(n); };
          } catch (_) { r(n); }
        }),
      });
    };
  });
}

/** Dates d'une fiche : faut-il récrire son dernier usage ? à partir de quand est-elle périmée ? */
export const aRafraichir = (fiche, maintenant) => maintenant - fiche.vu > RAFRAICHI * JOUR;
export const perimeAvant = maintenant => maintenant - PEREMPTION * JOUR;

/**
 * Forme allégée d'un maillage : relue de la réserve si elle y est (et si elle est saine), calculée puis gardée sinon.
 *   S : MeshoptSimplifier prêt ; R : réserve ouverte (ouvreReserve) ou null ; position, index, ecart : voir formeAllegee
 * Renvoie { index, triangles: { origine, forme }, composantes, renonces, reserve } (reserve : vrai si rien n'a été
 * calculé). La fiche est écrite avant le retour : le tableau rendu peut ensuite être cédé à un autre fil.
 */
export async function formeGardee(S, R, position, index, ecart, maintenant = Date.now()) {
  const n = position.length / 3, tri = (index ? index.length : n) / 3;
  let cle = null, fiche;
  if (R) { cle = empreinte(position, index, ecart); fiche = await R.lit(cle); }
  if (fiche && valide(fiche, n, tri)) {
    if (aRafraichir(fiche, maintenant)) R.ecrit(cle, { ...fiche, vu: maintenant });
    return { index: fiche.index, triangles: { origine: fiche.origine, forme: fiche.forme }, composantes: fiche.composantes, renonces: fiche.renonces, reserve: true };
  }
  const r = formeAllegee(S, { position, index }, ecart);
  if (R) R.ecrit(cle, { index: r.index, origine: r.triangles.origine, forme: r.triangles.forme, composantes: r.composantes, renonces: r.renonces, vu: maintenant });
  return { index: r.index, triangles: r.triangles, composantes: r.composantes, renonces: r.renonces, reserve: false };
}
