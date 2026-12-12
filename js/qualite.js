// qualite.js : mémoire graphique adaptée à l'appareil (v56).
// Le jeu chargeait ~940 Mo de textures (non compressées en mémoire graphique) : trop pour une tablette ou un téléphone,
// où le navigateur perd le contexte WebGL ou recharge la page. Deux passes, faites une fois après le chargement :
//  1) partout : une image identique chargée par plusieurs modèles (mêmes pixels, même taille) n'est envoyée qu'une fois
//     à la carte graphique (les deux travailleurs, les lots air/eau/électricité, etc.). Aucun changement à l'image.
//  2) tablette et téléphone seulement : chaque texture garde la résolution que l'écran peut montrer pour l'objet qui la
//     porte (taille de l'objet × densité de pixels vue de près). Un gros objet garde 1024 ; une botte, un gant, un œil
//     descendent à 512, 256 ou 128 sans différence visible à l'écran. Occlusion et rugosité (variations douces) :
//     un cran de moins. L'ordinateur garde toutes ses textures telles quelles.
// Rien n'est retiré de la scène : seuls les octets des images changent.
import * as THREE from '../vendor/three.module.min.js';

const ROLES_DOUX = new Set(['aoMap', 'roughnessMap', 'metalnessMap', 'specularIntensityMap', 'lightMap']);
const ROLES = ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'specularIntensityMap', 'bumpMap', 'alphaMap', 'lightMap', 'clearcoatNormalMap'];

const dims = im => [im?.naturalWidth || im?.videoWidth || im?.width || 0, im?.naturalHeight || im?.videoHeight || im?.height || 0];
const estImage = im => im && (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap
  || typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement
  || typeof HTMLCanvasElement !== 'undefined' && im instanceof HTMLCanvasElement
  || typeof OffscreenCanvas !== 'undefined' && im instanceof OffscreenCanvas);

// empreinte des pixels (image réduite à 16 × 16) pour reconnaître deux fois la même image
function empreinte(im, w, h, cv) {
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.clearRect(0, 0, 16, 16); c.drawImage(im, 0, 0, w, h, 0, 0, 16, 16);
  const d = c.getImageData(0, 0, 16, 16).data;
  let a = 2166136261 >>> 0, b = 5381;
  for (let i = 0; i < d.length; i++) { a = Math.imul(a ^ d[i], 16777619) >>> 0; b = (Math.imul(b, 33) + d[i]) >>> 0; }
  return a.toString(36) + b.toString(36);
}

// réduction par moitiés successives (filtrage propre, comme une chaîne de mipmaps)
function reduit(im, w, h, W, H) {
  let src = im, sw = w, sh = h;
  while (sw > W || sh > H) {
    const nw = Math.max(W, sw >> 1), nh = Math.max(H, sh >> 1);
    const cv = document.createElement('canvas'); cv.width = nw; cv.height = nh;
    const c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(src, 0, 0, sw, sh, 0, 0, nw, nh);
    src = cv; sw = nw; sh = nh;
  }
  return src;
}

const p2 = v => 2 ** Math.round(Math.log2(Math.max(1, v)));

/** Empreinte d'un échantillon régulier des octets (4 096 prises de 4 octets au plus), la même où que soit le tableau en mémoire. */
export function echantillon(d) {
  const u = new Uint8Array(d.buffer, d.byteOffset, d.byteLength), n = u.length, pas = Math.max(4, Math.floor(n / 4096));
  let h = 2166136261 >>> 0, h2 = 5381;
  for (let i = 0; i + 3 < n; i += pas) {
    const m = u[i] | u[i + 1] << 8 | u[i + 2] << 16 | u[i + 3] << 24;
    h = Math.imul(h ^ m, 16777619) >>> 0; h2 = (Math.imul(h2, 33) + m) >>> 0;
  }
  for (let i = Math.max(0, n - 3); i < n; i++) { h = Math.imul(h ^ u[i], 16777619) >>> 0; h2 = (Math.imul(h2, 33) + u[i]) >>> 0; }
  return h.toString(36) + h2.toString(36);
}
/** Vrai si deux tableaux ont exactement les mêmes octets (comparés par mots de 32 bits quand leur place en mémoire le permet). */
export function memesOctets(a, b) {
  if (a === b) return true;
  const n = a.byteLength; if (n !== b.byteLength) return false;
  let i = 0;
  if (a.byteOffset % 4 === 0 && b.byteOffset % 4 === 0 && n >= 4) {
    const x = new Uint32Array(a.buffer, a.byteOffset, n >> 2), y = new Uint32Array(b.buffer, b.byteOffset, n >> 2);
    for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return false;
    i = x.length * 4;
  }
  const x = new Uint8Array(a.buffer, a.byteOffset, n), y = new Uint8Array(b.buffer, b.byteOffset, n);
  for (; i < n; i++) if (x[i] !== y[i]) return false;
  return true;
}

/** Formats compressés d'ordinateur (S3TC, RGTC, BPTC), par leur numéro WebGL. */
const formatBC = f => (f >= 33776 && f <= 33779) || (f >= 35916 && f <= 35919) || (f >= 36283 && f <= 36286) || (f >= 36492 && f <= 36495);

/**
 * scene : la scène chargée ; mobile : tablette ou téléphone.
 * Renvoie un bilan { avantMo, apresMo, partagees, reduites }.
 */
export function adapteTextures(scene, { mobile = false, budgetMo = 480 } = {}) {
  const t0 = performance.now();
  // sources d'images → textures qui les utilisent, rôle et taille des objets qui les portent
  const sources = new Map();
  const sphere = new THREE.Sphere(), boite = new THREE.Box3(), ech = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    let D = 0;
    if (o.geometry) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      boite.copy(o.geometry.boundingBox);
      if (o.isInstancedMesh) { D = 99; }   // instances semées sur toute la place : garder la texture
      else if (!boite.isEmpty()) { boite.getBoundingSphere(sphere); o.matrixWorld.decompose(ech, new THREE.Quaternion(), ech); D = 2 * sphere.radius * Math.max(Math.abs(ech.x), Math.abs(ech.y), Math.abs(ech.z)); }
    }
    for (const m of [o.material].flat()) {
      if (!m) continue;
      for (const k of ROLES) {
        const t = m[k];
        if (!t?.isTexture || t.isRenderTargetTexture || t.isDataTexture || t.isData3DTexture || !t.source) continue;
        if (t.isCompressedTexture && !t.mipmaps?.length) continue;
        let e = sources.get(t.source);
        if (!e) sources.set(t.source, e = { textures: new Set(), D: 0, doux: true, transparent: false, rep: 1 });
        e.textures.add(t); e.D = Math.max(e.D, D);
        if (!ROLES_DOUX.has(k)) e.doux = false;
        if (m.transparent || m.alphaTest > 0 || k === 'alphaMap') e.transparent = true;
        e.rep = Math.max(e.rep, Math.abs(t.repeat.x), Math.abs(t.repeat.y));
      }
    }
  });

  const cv = document.createElement('canvas'); cv.width = cv.height = 16;
  const octets = (w, h) => w * h * 4 * 1.333;
  let avant = 0, apres = 0, partagees = 0, reduites = 0; const detail = [];
  const parCle = new Map();
  const comp = [];   // (v61) textures KTX2 : traitées à part (pas d'image à redessiner, des mipmaps déjà compressées)
  for (const [src, e] of sources) {
    const t0x = [...e.textures][0];
    if (t0x.isCompressedTexture) { comp.push({ src, e, t: t0x }); continue; }
    const im = src.data; if (!estImage(im)) continue;
    const [w, h] = dims(im); if (!w || !h) continue;
    avant += octets(w, h);
    // 1) même image déjà vue : les textures pointent vers la première source (une seule copie en mémoire graphique)
    let cle = null;
    try { cle = `${w}x${h}:${empreinte(im, w, h, cv)}`; } catch (_) { /* image d'un autre domaine : on la garde */ }
    const deja = cle && parCle.get(cle);
    if (deja) {
      for (const t of e.textures) { t.source = deja.src; t.needsUpdate = true; }
      deja.e.D = Math.max(deja.e.D, e.D); deja.e.doux &&= e.doux; deja.e.transparent ||= e.transparent; deja.e.rep = Math.max(deja.e.rep, e.rep);
      for (const t of e.textures) deja.e.textures.add(t);
      partagees++; continue;
    }
    if (cle) parCle.set(cle, { src, e });
  }
  // 2) tablette / téléphone : résolution selon la taille de l'objet à l'écran, dans un budget de mémoire.
  //    Vu de près (≈ 1,5 m) sur tablette, un objet de D m couvre ~800 × D pixels ; le dépliage UV en demande ~1000 × D texels.
  //    Si le total dépasse le budget, la densité baisse par paliers (les gros objets gardent toujours plus que les petits).
  const liste = [...parCle.values()].map(({ src, e }) => { const [w, h] = dims(src.data); return { src, e, w, h, W: w, H: h }; });
  const taille = (x, k) => {
    if (!mobile || x.e.transparent) return 1;
    let cible = p2(x.e.D * x.e.rep * k);
    if (x.e.doux) cible /= 2;
    cible = Math.min(1024, Math.max(128, cible));
    return Math.min(1, cible / Math.max(x.w, x.h));
  };
  let k = 1000;
  for (let essai = 0; essai < 8; essai++) {
    let tot = 0;
    for (const x of liste) { const f = taille(x, k); x.W = Math.max(4, Math.round(x.w * f)); x.H = Math.max(4, Math.round(x.h * f)); tot += octets(x.W, x.H); }
    if (!mobile || tot <= budgetMo * 1e6 || k < 300) break;
    k /= Math.SQRT2;
  }
  for (const { src, e, w, h, W, H } of liste) {
    let w2 = W, h2 = H;
    if (W < w) {
      try {
        const im = src.data;
        src.data = reduit(im, w, h, W, H); src.needsUpdate = true;
        for (const t of e.textures) t.needsUpdate = true;
        if (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) im.close?.();
        reduites++;
      } catch (err) { console.warn('texture non réduite :', err); w2 = w; h2 = h; }
    }
    apres += octets(w2, h2);
    detail.push([+(octets(w2, h2) / 1e6).toFixed(1), [...e.textures][0].name || '?', `${w}→${w2}`, +e.D.toFixed(2), e.doux ? 'doux' : '', e.transparent ? 'alpha' : '']);
  }
  // (v61) textures compressées (KTX2) : même image = mêmes octets compressés → une seule copie ; sur tablette et
  // téléphone, la résolution voulue est atteinte en sautant les premiers niveaux de mipmaps (déjà calculés, aucun
  // redessin). Octets réels : ceux de la carte graphique (½ à 1 octet par pixel selon le format).
  // (v72) Deux textures ne sont réunies que si tous les octets de leur premier niveau sont égaux, comme avant, mais
  // sans hacher 180 Mo octet par octet à chaque lancement : une empreinte d'un échantillon régulier (4 096 prises de
  // 4 octets) range les textures par familles, puis les membres d'une famille sont comparés en entier, par mots de
  // 32 bits. L'échantillon seul ne suffirait pas (v61 : il confondait les textures des travailleurs) ; ici il ne fait
  // que désigner qui comparer.
  const parCleC = new Map(), uniques = []; const octC = mips => mips.reduce((s, m) => s + (m.data?.byteLength || 0), 0);
  for (const x of comp) {
    const m0 = x.t.mipmaps[0], d = m0.data; if (!d) continue;
    avant += octC(x.t.mipmaps);
    const cle = `${m0.width}x${m0.height}:${x.t.format}:${x.t.colorSpace}:${d.byteLength}:${echantillon(d)}`;
    let famille = parCleC.get(cle); if (!famille) parCleC.set(cle, famille = []);
    const deja = famille.find(y => memesOctets(y.t.mipmaps[0].data, d));
    if (deja) {
      for (const t of x.e.textures) { t.source = deja.src; t.mipmaps = deja.t.mipmaps; t.needsUpdate = true; }
      deja.e.D = Math.max(deja.e.D, x.e.D); deja.e.doux &&= x.e.doux; deja.e.transparent ||= x.e.transparent; deja.e.rep = Math.max(deja.e.rep, x.e.rep);
      for (const t of x.e.textures) deja.e.textures.add(t);
      partagees++; continue;
    }
    famille.push(x); uniques.push(x);
  }
  for (const x of uniques) {
    const m0 = x.t.mipmaps[0], w = m0.width, h = m0.height;
    const f = taille({ e: x.e, w, h }, k);
    let mips = x.t.mipmaps;
    if (f < 1) {
      const W = Math.max(4, w * f);
      let j = 0; while (j < mips.length - 1 && mips[j].width > W && mips[j + 1].width >= 4) j++;
      // (v65) formats d'ordinateur (BC1 à BC7 : écran tactile sous Windows, ou qualité « Tablette » choisie sur un
      // ordinateur) : WebGL refuse un premier niveau dont la largeur ou la hauteur n'est pas un multiple de 4 (texture
      // noire). On s'arrête alors au niveau valide juste au-dessus (ex. logo 554 × 218 : 277 × 109 est refusé).
      if (formatBC(x.t.format)) while (j > 0 && (mips[j].width % 4 || mips[j].height % 4)) j--;
      if (j > 0) mips = mips.slice(j);
      if (mips !== x.t.mipmaps) {
        for (const t of x.e.textures) { t.mipmaps = mips; t.image = { width: mips[0].width, height: mips[0].height }; t.needsUpdate = true; }
        x.src.data = x.t.image; reduites++;
      }
    }
    apres += octC(mips);
    detail.push([+(octC(mips) / 1e6).toFixed(1), x.t.name || '?', `${w}→${mips[0].width} ktx2`, +x.e.D.toFixed(2), x.e.doux ? 'doux' : '', x.e.transparent ? 'alpha' : '']);
  }
  detail.sort((a, b) => b[0] - a[0]);
  const bilan = { densite: Math.round(k), budgetMo: mobile ? budgetMo : null, avantMo: Math.round(avant / 1e6), apresMo: Math.round(apres / 1e6), partagees, reduites, ms: Math.round(performance.now() - t0), detail: detail.slice(0, 40) };
  return bilan;
}

/**
 * Tablette et téléphone : une fois les textures envoyées à la carte graphique, la copie des images gardée par le
 * navigateur est remplacée par une vignette de 8 × 8 (sur ces appareils, la mémoire graphique et la mémoire vive sont
 * la même : la copie doublait la place prise). Si une texture devait être renvoyée plus tard, elle le serait depuis la
 * vignette (floue) au lieu de faire planter la page ; aucun code du jeu ne renvoie ces images après le chargement.
 */
export function libereImages(renderer, scene) {
  const vues = new Set(); let n = 0, mo = 0;
  scene.traverse(o => { for (const m of [o.material].flat()) if (m) for (const k of ROLES) { const t = m[k]; if (t?.isTexture && t.source && !t.isDataTexture && !t.isData3DTexture) vues.add(t); } });
  const parSource = new Map();
  for (const t of vues) { const l = parSource.get(t.source) || []; l.push(t); parSource.set(t.source, l); }
  for (const [src, ts] of parSource) {
    if (ts[0].isCompressedTexture) {
      // (v61) KTX2 : une fois sur la carte graphique, les mipmaps transcodées gardées en mémoire vive sont lâchées
      if (!ts.every(t => { const p = renderer.properties.get(t); return p.__webglTexture && p.__version === t.version; })) continue;
      const mips = ts[0].mipmaps; if (!mips?.[0]?.data || mips.libere) continue;
      for (const m of mips) { mo += (m.data?.byteLength || 0) / 1e6; m.data = new Uint8Array(0); }
      mips.libere = true; n++; continue;
    }
    const im = src.data; if (!estImage(im)) continue;
    // toutes les textures de cette image doivent déjà être sur la carte graphique, à jour
    if (!ts.every(t => { const p = renderer.properties.get(t); return p.__webglTexture && p.__version === t.version; })) continue;
    const [w, h] = dims(im); if (w <= 8 && h <= 8) continue;
    try {
      src.data = reduit(im, w, h, 8, 8);
      if (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) im.close?.();
      n++; mo += w * h * 4 / 1e6;
    } catch (_) { /* on garde l'image */ }
  }
  return { images: n, mo: Math.round(mo) };
}
