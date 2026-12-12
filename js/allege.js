// allege.js (v70) : formes allégées dans la passe d'ombres.
//
// Recalculer les ombres, c'est redessiner dans la carte de chaque projecteur tous les objets qui portent ombre : 3,7
// millions de triangles sur tablette, 7 sur ordinateur, et cela 4 fois par seconde pendant une manœuvre. Or une carte
// d'ombre ne voit pas les détails : un texel y couvre 1 à 3 cm. Ici, chaque maillage rigide qui porte ombre reçoit,
// calculée en arrière-plan (allege-travail.js, allege-calcul.js), une forme allégée qui ne s'écarte pas de plus de
// ECART de la sienne, garde le sens de ses faces et son volume. Cette forme ne sert QUE dans la passe d'ombres :
//   - la vue est dessinée comme avant, avec le maillage d'origine (ses normales, son occlusion cuite et son usure sont
//     notées triangle par triangle : une forme allégée y changerait l'aspect de la foreuse) ;
//   - le pointage, le dénivelé du sol, les obstacles de l'eau, l'aménagement ne voient jamais la forme allégée : elle
//     n'est posée sur le maillage que le temps de l'appel de three qui dessine les cartes d'ombre, puis retirée.
// Rien n'est recopié : la forme est une autre liste de triangles sur les mêmes sommets (même tampon graphique).
//
// Ce qui n'est pas allégé : les maillages à os (travailleurs : un triangle qui enjamberait une articulation couperait
// le coude plié), ceux dont l'ombre dépend d'une texture (découpe par alphaTest) ou d'un matériau d'ombre à part, ceux
// de moins de TRIANGLES_MIN triangles (boulons), et ceux dont les sommets bougent : les boyaux simulés, dont les sommets
// sont déclarés changeants (DynamicDrawUsage), ne sont jamais calculés ; pour tout autre maillage, dès qu'un sommet
// change, la forme est abandonnée pour de bon et le maillage est redessiné en entier. Un maillage instancié (patins
// de chenille) est allégé comme les autres : sa géométrie change, pas ses copies.
//
// Le calcul n'est fait qu'une fois par appareil : les formes sont gardées dans le navigateur (allege-reserve.js) et
// relues aux lancements suivants. Si le fil de calcul ne démarre pas (navigateur ancien), rien ne change : les ombres
// sont calculées comme avant.
// ?allege=0 : sans formes allégées, pour comparer.
import * as THREE from '../vendor/three.module.min.js';

/** Écart permis entre la forme allégée et le maillage, en mètres (un demi-texel de la carte d'ombre la plus fine). */
export const ECART = 0.005;
/** En dessous, un maillage n'est pas allégé (rien à gagner). */
export const TRIANGLES_MIN = 300;
/** Au-dessus, non plus (le calcul recopie les sommets : trop de mémoire d'un coup). */
export const TRIANGLES_MAX = 1000000;
/** Le fil de calcul est arrêté après ce temps sans travail, en millisecondes (il repart à la demande). */
const REPOS = 30000;

const ATTENTE = 1, CALCUL = 2, PRET = 3, NON = 4;
const ETATS = ['', 'attente', 'calcul', 'pret', 'non'];
const version = a => (a.isInterleavedBufferAttribute ? a.data.version : a.version);

/** Le matériau donne-t-il, dans la passe d'ombres, la même ombre quelle que soit la liste de triangles ? */
function materiauSimple(m) {
  return !!m && !Array.isArray(m) && !(m.alphaTest > 0) && !m.alphaToCoverage && !m.displacementMap && !m.wireframe
    && !(m.clipShadows && m.clippingPlanes && m.clippingPlanes.length);
}
/** Maillage dont l'ombre peut venir d'une forme allégée (la géométrie est examinée à part). */
function maillageSimple(o) {
  return !o.isSkinnedMesh && !o.isBatchedMesh && !o.customDepthMaterial && !o.customDistanceMaterial && !o.morphTargetInfluences && materiauSimple(o.material);
}
/**
 * Plus grande échelle d'une copie d'un maillage instancié (patins de chenille : une géométrie, une matrice par copie).
 * Recalculée seulement quand les matrices ont changé.
 */
const echelles = new WeakMap();
function echelleCopies(o) {
  const a = o.instanceMatrix, n = o.count;
  let c = echelles.get(o);
  if (!c || c.v !== a.version || c.n !== n || c.a !== a) {
    const A = a.array; let s2 = 0;
    for (let i = 0; i < n; i++) {
      const k = i * 16;
      const x = A[k] * A[k] + A[k + 1] * A[k + 1] + A[k + 2] * A[k + 2];
      const y = A[k + 4] * A[k + 4] + A[k + 5] * A[k + 5] + A[k + 6] * A[k + 6];
      const z = A[k + 8] * A[k + 8] + A[k + 9] * A[k + 9] + A[k + 10] * A[k + 10];
      if (x > s2) s2 = x; if (y > s2) s2 = y; if (z > s2) s2 = z;
    }
    echelles.set(o, c = { a, v: a.version, n, s: Math.sqrt(s2) });
  }
  return c.s;
}
/** Triangles dessinés par la géométrie, ou 0 si elle ne se prête pas à l'allègement. */
function trianglesDe(g) {
  const p = g.attributes.position;
  if (!p || p.itemSize !== 3 || g.isInstancedBufferGeometry) return 0;
  // sommets déclarés changeants (boyaux simulés) : la forme serait à refaire à chaque pas, et gardée pour rien
  if ((p.isInterleavedBufferAttribute ? p.data.usage : p.usage) !== THREE.StaticDrawUsage) return 0;
  if (g.morphAttributes && g.morphAttributes.position) return 0;
  if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return 0;
  const n = g.index ? g.index.count : p.count;
  return n % 3 ? 0 : n / 3;
}

/**
 * Sommets et triangles d'une géométrie, recopiés pour le fil de calcul. Seuls les sommets utilisés sont envoyés quand
 * la géométrie n'en dessine qu'une part (tranches qui partagent un même tableau de sommets).
 * Renvoie { position, index, glob } : glob[i] = numéro d'origine du sommet i envoyé (null : mêmes numéros).
 */
let renum = new Int32Array(0);
export function extrait(g) {
  const p = g.attributes.position, idx = g.index, n = p.count;
  const direct = !p.isInterleavedBufferAttribute && p.array instanceof Float32Array && !p.normalized;
  const copie = (i, out, o) => {
    if (direct) { const a = p.array; out[o] = a[i * 3]; out[o + 1] = a[i * 3 + 1]; out[o + 2] = a[i * 3 + 2]; }
    else { out[o] = p.getX(i); out[o + 1] = p.getY(i); out[o + 2] = p.getZ(i); }
  };
  if (!idx || idx.count >= n) {
    let position;
    if (direct) position = p.array.slice(0, n * 3);
    else { position = new Float32Array(n * 3); for (let i = 0; i < n; i++) copie(i, position, i * 3); }
    return { position, index: idx ? new Uint32Array(idx.array.subarray(0, idx.count)) : null, glob: null };
  }
  // la géométrie ne dessine qu'une part des sommets : numéros resserrés, dans l'ordre de première rencontre
  if (renum.length < n) renum = new Int32Array(n).fill(-1);
  const I = idx.array, ni = idx.count, index = new Uint32Array(ni), glob = [];
  for (let i = 0; i < ni; i++) {
    const v = I[i]; let l = renum[v];
    if (l < 0) { l = renum[v] = glob.length; glob.push(v); }
    index[i] = l;
  }
  const position = new Float32Array(glob.length * 3);
  for (let l = 0; l < glob.length; l++) { copie(glob[l], position, l * 3); renum[glob[l]] = -1; }
  return { position, index, glob: Uint32Array.from(glob) };
}

/**
 * Installe les formes allégées sur le moteur de rendu. Rien ne se passe avant demarre() (le chargement dessine une
 * fois toute la scène, objets cachés compris : on ne calcule pas de formes pour eux).
 *   options : ecart (mètres), garde (vrai : les listes de triangles restent lisibles en mémoire vive, pour les essais),
 *             creeFil () => Worker (essais)
 */
export function installeAllege(renderer, options = {}) {
  const ecart = options.ecart ?? ECART, garde = !!options.garde;
  const creeFil = options.creeFil ?? (() => new Worker(new URL('./allege-travail.js', import.meta.url), { type: 'module' }));
  const ombres = renderer.shadowMap, rendu = ombres.render;
  const fiches = new WeakMap();          // géométrie → fiche
  const file = [];                       // fiches en attente de calcul (vues au moins une fois dans une passe d'ombres)
  const echanges = [], pile = [];
  const stat = { examinees: 0, pretes: 0, sansGain: 0, mouvantes: 0, erreurs: 0, relues: 0, triOrigine: 0, triForme: 0, msCalcul: 0, passes: 0, poses: 0, msPose: 0 };
  // actif : installé et démarré ; emploi : les formes prêtes servent (essais : comparer avec et sans, même page) ;
  // calcule : le fil de calcul répond (sinon les formes déjà prêtes continuent de servir, rien de neuf n'est calculé)
  let actif = false, emploi = true, calcule = true;
  let fil = null, filPret = false, enCours = null, numero = 0, arret = 0, erreursDeSuite = 0, nEch = 0;
  const attentes = [];

  // ---- passe d'ombres : la forme allégée remplace le maillage le temps de l'appel de three
  ombres.render = function (lights, scene, camera) {
    // rien à faire : pas démarré, passe déjà en cours, passe que three ne fera pas, ou ni forme prête ni calcul possible
    if (!actif || nEch || !this.enabled || (!this.autoUpdate && !this.needsUpdate) || !lights.length || (!calcule && !stat.pretes)) return rendu.call(this, lights, scene, camera);
    try {
      const t = performance.now();
      pose(scene, camera);
      stat.msPose += performance.now() - t;                           // ce que le parcours coûte au fil d'affichage
      return rendu.call(this, lights, scene, camera);
    } finally {
      // quoi qu'il arrive, chaque maillage retrouve sa géométrie
      stat.passes++; stat.poses = nEch / 2;
      for (let i = 0; i < nEch; i += 2) { echanges[i].geometry = echanges[i + 1]; echanges[i] = echanges[i + 1] = null; }
      nEch = 0;
      planifie();
    }
  };

  // parcourt ce que three va dessiner dans les cartes d'ombre (objets visibles, sur une couche de la caméra, qui
  // portent ombre) et pose les formes prêtes ; « echanges » retient maillage et géométrie d'origine, deux par deux
  function pose(scene, camera) {
    const masque = camera.layers.mask;
    pile.length = 0; pile.push(scene);
    while (pile.length) {
      const o = pile.pop();
      if (!o.visible) continue;
      if (o.isMesh && o.castShadow && (o.layers.mask & masque) !== 0) {
        const g = o.geometry, f = g && g.isBufferGeometry ? formePour(o, g) : null;
        if (f) { echanges[nEch] = o; echanges[nEch + 1] = g; nEch += 2; o.geometry = f; }
      }
      const c = o.children;
      for (let i = 0; i < c.length; i++) pile.push(c[i]);
    }
  }

  function formePour(o, g) {
    let f = fiches.get(g);
    if (f === undefined) {
      const tri = trianglesDe(g), p = g.attributes.position;
      f = { g: null, etat: tri >= TRIANGLES_MIN && tri <= TRIANGLES_MAX ? ATTENTE : NON, tri, triForme: 0, poids: 0, echelle: 0, echelleMax: 0, forme: null, position: null, vPos: p ? version(p) : 0, index: null, vIdx: 0, fin: null };
      fiches.set(g, f); stat.examinees++;
    }
    if (f.etat === NON || f.etat === CALCUL || !maillageSimple(o)) return null;
    const copies = o.isInstancedMesh ? o.count : 1;
    const e = o.matrixWorld.getMaxScaleOnAxis() * (o.isInstancedMesh ? echelleCopies(o) : 1);
    if (f.etat === ATTENTE) {
      if (!(e > 0) || !(copies > 0)) return null;
      if (f.g === null) {
        // première fois qu'un maillage qui s'y prête la porte : elle entre dans la file ; si elle est rendue à la carte
        // graphique (dispose) avant, pendant ou après le calcul, elle en sort et sa forme est rendue avec elle
        if (!calcule) return null;
        f.g = g; file.push(f);
        f.fin = () => { const i = file.indexOf(f); if (i >= 0) { file[i] = file[file.length - 1]; file.pop(); } ecarte(f, g); };
        g.addEventListener('dispose', f.fin);
      }
      f.poids += f.tri * copies; if (e > f.echelle) f.echelle = e;
      return null;
    }
    // forme prête : encore valable ? (sommets ou triangles changés depuis le calcul : abandonnée pour de bon)
    if (!pareille(g, f)) { ecarte(f, g); stat.mouvantes++; return null; }
    if (!(e <= f.echelleMax)) return null;         // maillage plus agrandi que celui qui a servi au calcul : l'écart serait plus grand
    if (emploi !== true && (emploi === false || !emploi(o, g))) return null;
    const F = f.forme;
    if (g.boundingSphere !== null && F.boundingSphere !== g.boundingSphere) F.boundingSphere = g.boundingSphere;
    if (g.boundingBox !== null && F.boundingBox !== g.boundingBox) F.boundingBox = g.boundingBox;
    return F;
  }

  // la forme est rendue à la carte graphique sans toucher aux sommets, qu'elle partage avec le maillage d'origine
  // (three, en libérant une géométrie, libère aussi ses tableaux de sommets : on les lui retire d'abord)
  function libere(f) {
    if (!f.forme) return;
    f.forme.deleteAttribute('position'); f.forme.dispose(); f.forme = null;
    stat.pretes--; stat.triOrigine -= f.tri; stat.triForme -= f.triForme;
  }
  // la géométrie ne sera plus allégée : forme rendue, plus rien n'est retenu d'elle
  function ecarte(f, g) {
    libere(f); f.etat = NON; f.g = null; f.position = f.index = null;
    if (f.fin) { g.removeEventListener('dispose', f.fin); f.fin = null; }
  }
  const pareille = (g, f) => {
    const p = g.attributes.position;
    return p === f.position && version(p) === f.vPos && g.index === f.index && (!f.index || f.index.version === f.vIdx) && trianglesDe(g) === f.tri;
  };

  // ---- fil de calcul : un maillage à la fois, le plus lourd d'abord ; le premier part quand la page a un instant libre
  function planifie() {
    if (enCours || !calcule || !actif || !file.length) return;
    enCours = { attente: true };
    const va = () => { enCours = null; lance(); };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(va, { timeout: 60 }); else setTimeout(va, 0);
  }
  function lance() {
    if (!actif || !calcule || enCours) return;
    clearTimeout(arret);
    while (file.length) {
      // la fiche la plus lourde (poids = triangles × passes d'ombres où elle a été vue)
      let k = 0;
      for (let i = 1; i < file.length; i++) if (file[i].poids > file[k].poids) k = i;
      const f = file[k], g = f.g, p = g.attributes.position;
      file[k] = file[file.length - 1]; file.pop();
      // sommets déjà modifiés depuis qu'on l'a vue (boyau qui se pose), ou triangles changés : on n'y touche pas
      if (trianglesDe(g) !== f.tri || version(p) !== f.vPos) { ecarte(f, g); stat.mouvantes++; continue; }
      if (!fil) {
        try { fil = creeFil(); } catch (e) { ecarte(f, g); panne(e); return; }
        fil.onmessage = ev => recoit(ev.data);
        fil.onerror = ev => { ev.preventDefault?.(); panne(ev.message || 'fil de calcul en erreur'); };
      }
      let x;
      try { x = extrait(g); } catch (e) { ecarte(f, g); stat.erreurs++; stat.erreur = String((e && e.message) || e); continue; }
      f.etat = CALCUL; f.position = p; f.index = g.index; f.vIdx = g.index ? g.index.version : 0;
      // écart permis dans les unités du maillage, pris sur une grille (pas de 4 %, vers le bas) : la même géométrie
      // redonne la même clé de réserve d'un lancement à l'autre, même si son échelle diffère au dernier chiffre
      const tol = 2 ** (Math.floor(Math.log2(ecart / f.echelle) * 16 + 1e-9) / 16);
      f.echelleMax = ecart / tol * (1 + 1e-9);
      enCours = { id: ++numero, f, g, glob: x.glob, n: p.count };
      fil.postMessage({ id: numero, position: x.position, index: x.index, ecart: tol }, x.index ? [x.position.buffer, x.index.buffer] : [x.position.buffer]);
      return;
    }
    repos();
  }
  function recoit(m) {
    if (m.pret) { filPret = true; stat.reserve = !!m.reserve; return; }
    const c = enCours;
    if (!c || m.id !== c.id) return;
    enCours = null;
    const { f, g } = c;
    if (f.etat === CALCUL) {                                          // sinon : rendue à la carte graphique pendant le calcul
      f.g = null;
      if (m.erreur !== undefined) {
        ecarte(f, g); stat.erreurs++; stat.erreur = m.erreur;
        if (++erreursDeSuite >= 3) { panne(m.erreur); return; }
      } else {
        erreursDeSuite = 0; stat.msCalcul += m.ms; if (m.reserve) stat.relues++;
        if (!pareille(g, f)) { ecarte(f, g); stat.mouvantes++; }
        else if (!m.index) { ecarte(f, g); stat.sansGain++; }
        else {
          // numéros de sommets d'origine, sur 16 bits quand le tableau de sommets le permet
          let I = m.index;
          if (c.glob || (c.n <= 65535) !== (I instanceof Uint16Array)) {
            const J = new (c.n <= 65535 ? Uint16Array : Uint32Array)(I.length), G = c.glob;
            if (G) for (let i = 0; i < I.length; i++) J[i] = G[I[i]]; else J.set(I);
            I = J;
          }
          const F = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(I, 1);
          if (!garde) a.onUpload(function () { this.array = null; });   // une fois sur la carte graphique, la copie en mémoire vive ne sert plus
          F.setAttribute('position', f.position); F.setIndex(a);
          F.boundingSphere = g.boundingSphere; F.boundingBox = g.boundingBox;
          F.name = 'ombre_' + (g.name || '');
          f.forme = F; f.triForme = m.triangles.forme; f.etat = PRET;
          stat.pretes++; stat.triOrigine += f.tri; stat.triForme += f.triForme;
        }
      }
    }
    lance();                                                          // le suivant part tout de suite : le fil ne chôme pas
  }
  // plus rien à calculer : ceux qui attendent le repos sont prévenus, le fil de calcul est arrêté après REPOS
  function repos() {
    for (const r of attentes.splice(0)) r(etat());
    clearTimeout(arret);
    if (fil) arret = setTimeout(() => { if (!enCours && fil) { fil.terminate(); fil = null; filPret = false; } }, REPOS);
  }
  // le fil de calcul ne répond pas : plus de calcul ; les formes déjà prêtes, vérifiées une à une, continuent de servir
  function panne(e) {
    const texte = String((e && e.message) || e);
    console.warn('Ombres : formes allégées non calculées (' + texte + ') ; les ombres sont calculées comme avant.');
    calcule = false; stat.panne = texte;
    try { fil?.terminate(); } catch (_) { }
    fil = null; filPret = false;
    if (enCours && enCours.f) ecarte(enCours.f, enCours.g);
    enCours = null;
    for (const f of file.splice(0)) ecarte(f, f.g);
    for (const r of attentes.splice(0)) r(etat());
  }
  function etat() { return { actif, emploi: emploi !== false, calcule, attente: file.length, calcul: !!(enCours && enCours.f), filPret, ...stat }; }

  return {
    /** À appeler quand le jeu est prêt : les formes sont calculées à partir de la prochaine passe d'ombres. */
    demarre() { actif = true; if (typeof Worker !== 'function') panne('pas de fil de calcul dans ce navigateur'); },
    etat,
    /** Les formes prêtes servent-elles dans la passe d'ombres ? Vrai, faux, ou (maillage, géométrie) => vrai ou faux
     *  (essais : comparer avec et sans dans la même page, chercher quelle forme change une ombre). */
    emploie(oui) { emploi = typeof oui === 'function' ? oui : !!oui; },
    /** Fiche d'une géométrie (essais) : { etat, tri, triForme, forme, echelle } ou undefined. */
    fiche: g => { const f = fiches.get(g); return f && { etat: ETATS[f.etat], tri: f.tri, triForme: f.triForme, forme: f.forme, echelle: f.echelle, echelleMax: f.echelleMax }; },
    /** Promesse tenue quand il ne reste rien à calculer (essais). */
    repos: () => new Promise(r => { if (!actif || !calcule || (!enCours && !file.length)) r(etat()); else attentes.push(r); }),
    /** Retire tout : passe d'ombres d'origine, fil arrêté (les formes déjà faites sont laissées au ramasse-miettes). */
    arrete() {
      actif = false; ombres.render = rendu; clearTimeout(arret);
      try { fil?.terminate(); } catch (_) { }
      fil = null; filPret = false;
      if (enCours && enCours.f) ecarte(enCours.f, enCours.g);
      enCours = null;
      for (const f of file.splice(0)) ecarte(f, f.g);
      for (const r of attentes.splice(0)) r(etat());
    },
  };
}
