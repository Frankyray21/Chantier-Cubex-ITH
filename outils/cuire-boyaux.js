// cuire-boyaux.js : cuit la simulation des boyaux du mât (js/boyaux.js) sur la séquence « Dévisser une tige »
// en GLB à os animés pour Unreal : même solveur, mêmes tracés et même mouvement de tête que le jeu.
// Utilisation (page du jeu chargée, console ou Playwright) :
//   const m = await import('./outils/cuire-boyaux.js'); const glb = await m.cuire(window.__cubex.ch);
// Rend { boyaux, bas, embouts } (ArrayBuffer GLB) :
//   boyaux  : SK_Cubex_Boyaux_Mat (9 boyaux + 2 spirales, un os tous les 3 points de simulation, animation
//             « Boyaux_Devisser_Tige » à 30 i/s, 22,5 s de séquence + 4 s où les boyaux finissent de se poser) ;
//   bas     : Cubex_Boyaux_Mat_Bas3 = Bas2 sans les 9 tronçons repris par la simulation ;
//   embouts : Cubex_Boyaux_Mat_Haut5_Embouts = raccords de la tête seuls (suivent le chariot comme Haut5).
// Repère : celui des GLB du jeu (posés à l'origine) ; Unreal les lit au même endroit que les autres détails.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFExporter } from './GLTFExporter.js';
import { creeBoyauxMat, PAS, RenduBoyau, RenduSpirale } from '../js/boyaux.js';

export async function cuire(ch, { fps = 30, queue = 4, pasOs = 3 } = {}) {
  ch.renderer.setAnimationLoop(null);   // la page ne joue plus : on pilote le temps nous-mêmes
  const { boyaux: routes } = await fetch('donnees/boyaux_mat.json').then(r => r.json());
  const sc = ch.suitChariot, { anim, DUREE } = ch.animCubex, cp = anim.corps.chariot[0];
  // déplacement monde du chariot par rapport à sa base (même calcul que scene.js)
  const garde = cp.p.position.clone(); cp.p.position.copy(cp.base); cp.p.updateWorldMatrix(true, false);
  const w0 = cp.p.getWorldPosition(new THREE.Vector3()); cp.p.position.copy(garde);
  const placeTete = t => { anim.poser(t); cp.p.updateWorldMatrix(true, false); sc.position.copy(cp.p.getWorldPosition(new THREE.Vector3()).sub(w0)); sc.updateMatrixWorld(true); };

  sc.position.set(0, 0, 0); sc.updateMatrixWorld(true);
  const { sys } = creeBoyauxMat(routes, sc, { iterations: 12 });
  sys.stabilise(2.5); placeTete(0); sys.stabilise(2);

  // chaînes d'os : points de simulation retenus (un sur pasOs, plus le dernier)
  const chaine = n => { const s = []; for (let i = 0; i < n - 1; i += pasOs) s.push(i); s.push(n - 1); return s; };
  const chaines = sys.boyaux.map(b => ({ nom: b.nom, sel: chaine(b.n), pos: f => b.x }));
  // centre de chaque faisceau (porte la spirale)
  const centre = f => { const nk = f.i1 - f.i0 + 1, c = new Float32Array(nk * 3), m = f.boyaux.length;
    for (let k = 0; k < nk; k++) for (let j = 0; j < 3; j++) { let s = 0; f.boyaux.forEach((b, q) => { s += b.x[f.idx[q][k] * 3 + j]; }); c[k * 3 + j] = s / m; }
    return c; };
  for (const f of sys.faisceaux) chaines.push({ nom: 'Spirale' + f.groupe, sel: chaine(f.i1 - f.i0 + 1), faisceau: f });

  // enregistrement des positions à chaque image
  const nF = Math.round((DUREE + queue) * fps) + 1, sousPas = Math.max(1, Math.round(1 / (fps * PAS)));
  const enr = chaines.map(c => new Float32Array(nF * c.sel.length * 3));
  const note = fi => chaines.forEach((c, ci) => {
    const src = c.faisceau ? centre(c.faisceau) : sys.boyaux[ci].x;
    c.sel.forEach((i, j) => { for (let q = 0; q < 3; q++) enr[ci][(fi * c.sel.length + j) * 3 + q] = src[i * 3 + q]; });
  });
  // géométries de rendu à l'image 0 (pose de liaison)
  const haut = ch.scene.getObjectByName('Cubex_Boyaux_Mat_Haut5'), mats = {};
  haut?.traverse(m => { if (m.isMesh) mats[m.material.name] = m.material; });
  const caou = mats.Caoutchouc || new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.85, name: 'Caoutchouc' });
  const rendus = sys.boyaux.map(b => new RenduBoyau(b, caou, { sub: 2, radial: 12 }));
  for (const f of sys.faisceaux) rendus.push(new RenduSpirale(f, mats[f.groupe === 'A' ? 'Spirale' : 'SpiraleNoire'] || caou, { rayon: 0.042 }));
  for (const r of rendus) r.maj();
  note(0);
  for (let fi = 1; fi < nF; fi++) { placeTete(Math.min(fi / fps, DUREE)); for (let k = 0; k < sousPas; k++) sys.pas(PAS); note(fi); }

  // os : repère à transport parallèle le long de chaque chaîne (Y = tangente), recalculé à chaque image
  const racine = new THREE.Bone(); racine.name = 'Racine';
  const os = [], pistes = [], temps = Float32Array.from({ length: nF }, (_, i) => i / fps);
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion();
  const reperes = (ci, fi, out) => {   // out : [{p, q}] pour chaque os de la chaîne ci à l'image fi
    const c = chaines[ci], ns = c.sel.length, P = k => new THREE.Vector3().fromArray(enr[ci], (fi * ns + k) * 3);
    N.set(1, 0, 0);
    for (let k = 0; k < ns; k++) {
      T.copy(P(Math.min(ns - 1, k + 1))).sub(P(Math.max(0, k - 1))).normalize();
      if (k === 0 && Math.abs(N.dot(T)) > 0.9) N.set(0, 0, 1);
      N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(N, T);
      M.makeBasis(N, T, B); Q.setFromRotationMatrix(M);
      out[k] = { p: P(k), q: Q.clone() };
    }
    return out;
  };
  chaines.forEach((c, ci) => {
    const ns = c.sel.length, liste = [], pos = new Float32Array(nF * ns * 3), rot = new Float32Array(nF * ns * 4);
    for (let fi = 0; fi < nF; fi++) reperes(ci, fi, []).forEach((r, k) => { r.p.toArray(pos, (fi * ns + k) * 3); r.q.toArray(rot, (fi * ns + k) * 4); });
    for (let k = 0; k < ns; k++) {
      const b = new THREE.Bone(); b.name = `${c.nom}_${String(ci).padStart(2, '0')}_${String(k).padStart(2, '0')}`;
      b.position.fromArray(pos, k * 3); b.quaternion.fromArray(rot, k * 4); racine.add(b); liste.push(b); os.push(b);
      const pp = new Float32Array(nF * 3), qq = new Float32Array(nF * 4);
      for (let fi = 0; fi < nF; fi++) { pp.set(pos.subarray((fi * ns + k) * 3, (fi * ns + k) * 3 + 3), fi * 3); qq.set(rot.subarray((fi * ns + k) * 4, (fi * ns + k) * 4 + 4), fi * 4); }
      pistes.push(new THREE.VectorKeyframeTrack(b.name + '.position', temps, pp), new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', temps, qq));
    }
    c.os = liste;
  });
  racine.updateMatrixWorld(true);
  const squelette = new THREE.Skeleton([racine, ...os]);

  // peau : chaque anneau du tube suit les deux os qui l'encadrent (paramètre = indice de point de simulation)
  const peau = (rendu, ci, param) => {
    const g = rendu.mesh.geometry.clone(), c = chaines[ci], nv = g.attributes.position.count, rad = rendu.mesh.radial + 1;
    const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
    for (let v = 0; v < nv; v++) {
      const u = param(Math.floor(v / rad));
      let j = 0; while (j < c.sel.length - 2 && c.sel[j + 1] < u) j++;
      const f = Math.min(1, Math.max(0, (u - c.sel[j]) / (c.sel[j + 1] - c.sel[j])));
      si[v * 4] = 1 + os.indexOf(c.os[j]); si[v * 4 + 1] = 1 + os.indexOf(c.os[j + 1]); sw[v * 4] = 1 - f; sw[v * 4 + 1] = f;
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.attributes.position.setUsage(THREE.StaticDrawUsage); g.computeBoundingBox(); g.computeBoundingSphere();
    const m = new THREE.SkinnedMesh(g, rendu.mesh.material); m.name = rendu.mesh.name + '_' + ci; m.bind(squelette, new THREE.Matrix4());
    return m;
  };
  const sk = new THREE.Group(); sk.name = 'SK_Cubex_Boyaux_Mat'; sk.add(racine);
  rendus.forEach((r, ci) => {
    if (r instanceof RenduBoyau) { sk.add(peau(r, ci, ring => ring / r.sub)); return; }
    // spirale : anneau i → longueur le long du centre → indice du centre
    const c = chaines[ci], cen = centre(r.f), nk = r.f.i1 - r.f.i0 + 1, cum = [0];
    for (let k = 1; k < nk; k++) cum.push(cum[k - 1] + Math.hypot(cen[k * 3] - cen[k * 3 - 3], cen[k * 3 + 1] - cen[k * 3 - 2], cen[k * 3 + 2] - cen[k * 3 - 1]));
    const L = cum.at(-1);
    sk.add(peau(r, ci, ring => { const s = ring / (r.nPts - 1) * L; let k = 0; while (k < nk - 2 && cum[k + 1] < s) k++; return k + (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k]); }));
  });
  // raccord du boyau d'air au pied du mât : douille et écrou, liés au dernier os du boyau d'air
  const ia = sys.boyaux.findIndex(b => b.nom === 'air');
  if (ia >= 0) {
    const b = sys.boyaux[ia], ca = chaines[ia], dernier = ca.os.at(-1);
    const geo = [new THREE.CylinderGeometry(b.r * 1.12, b.r * 1.12, 0.075, 24).translate(0, -0.035, 0), new THREE.CylinderGeometry(b.r * 1.25, b.r * 1.25, 0.03, 6).translate(0, 0.012, 0)];
    for (const g0 of geo) {
      const g = g0.toNonIndexed ? g0 : g0;
      const p = new THREE.Vector3().fromArray(enr[ia], (ca.sel.length - 1) * 3), q = new THREE.Vector3().fromArray(enr[ia], (ca.sel.length - 2) * 3);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.clone().sub(q).normalize())); g.translate(p.x, p.y, p.z);
      const nv = g.attributes.position.count, si = new Uint16Array(nv * 4).fill(0), sw = new Float32Array(nv * 4);
      for (let v = 0; v < nv; v++) { si[v * 4] = 1 + os.indexOf(dernier); sw[v * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      const m = new THREE.SkinnedMesh(g, mats.Embout || new THREE.MeshStandardMaterial({ color: 0x77736c, metalness: 0.9, roughness: 0.4, name: 'Embout' }));
      m.name = 'Raccord_Air_Pied_Mat'; m.bind(squelette, new THREE.Matrix4()); sk.add(m);
    }
  }
  const clip = new THREE.AnimationClip('Boyaux_Devisser_Tige', temps[nF - 1], pistes);
  const ex = new GLTFExporter();
  const glb = o => ex.parseAsync(o, { binary: true, animations: o === sk ? [clip] : [] });

  // Bas3 : Bas2 déjà nettoyé par le jeu ; embouts de la tête : Haut5 sans caoutchouc ni spirales, tête au repos
  const bas = ch.scene.getObjectByName('Cubex_Boyaux_Mat_Bas2').clone(); bas.name = 'Cubex_Boyaux_Mat_Bas3';
  const emb = new THREE.Group(); emb.name = 'Cubex_Boyaux_Mat_Haut5_Embouts';
  haut.traverse(m => { if (m.isMesh && m.material.name === 'Embout') { const c = m.clone(); m.updateWorldMatrix(true, false); c.matrix.copy(sc.matrixWorld.clone().invert().multiply(m.matrixWorld)); c.matrix.decompose(c.position, c.quaternion, c.scale); emb.add(c); } });
  return { boyaux: await glb(sk), bas: await glb(bas), embouts: await glb(emb), images: nF, os: os.length + 1 };
}
