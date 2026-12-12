// allege-travail.js (v70) : fil de calcul des formes allégées de la passe d'ombres. Lancé par allege.js, hors du fil
// d'affichage : le jeu reste fluide pendant le calcul. Un maillage à la fois.
//   reçoit  { id, position: Float32Array, index: Uint32Array | null, ecart }
//   répond  { id, index: Uint16Array | Uint32Array | null, triangles: { origine, forme }, composantes, renonces, ms,
//             reserve }     (reserve : vrai si la forme vient de la réserve du navigateur, sans calcul)
//        ou { id, erreur }
// Au démarrage, une fois meshoptimizer prêt : { pret: true, reserve } (reserve : la réserve du navigateur répond).
// Une forme calculée est gardée dans la réserve (allege-reserve.js) : aux lancements suivants elle est relue.
import { MeshoptSimplifier } from '../vendor/meshopt_simplifier.module.js';
import { ouvreReserve, formeGardee, perimeAvant } from './allege-reserve.js';

const reserve = ouvreReserve().catch(() => null);
const pret = Promise.all([MeshoptSimplifier.ready, reserve]).then(([, R]) => { self.postMessage({ pret: true, reserve: !!R }); });
let menage = 0, menageFait = false;

self.onmessage = async ev => {
  const { id, position, index, ecart } = ev.data;
  try {
    await pret;
    const t0 = performance.now(), R = await reserve;
    clearTimeout(menage);
    const r = await formeGardee(MeshoptSimplifier, R, position, index, ecart);
    self.postMessage({ id, ...r, ms: performance.now() - t0 }, r.index ? [r.index.buffer] : []);
    // une fois par lancement, quand le travail s'arrête : ce qui n'a plus servi depuis longtemps est retiré
    if (R && !menageFait) menage = setTimeout(() => { menageFait = true; R.menage(perimeAvant(Date.now())); }, 4000);
  } catch (e) {
    self.postMessage({ id, erreur: String((e && e.message) || e) });
  }
};
