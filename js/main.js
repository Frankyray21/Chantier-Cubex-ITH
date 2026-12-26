// main.js : démarrage, boucle de rendu, choix d'objet au clic, bandeau d'invite près de l'objet visé.
import * as THREE from '../vendor/three.module.min.js';
import './rapide.js';   // (v72) en premier : calculs par sommet de three sans un appel par sommet, mêmes résultats
import { Chantier, U, DEPART } from './scene.js';
import { Controles } from './controles.js';
import { Jeu } from './jeu.js';
import { Amenagement, presDuMat, entreZone } from './amenagement.js';
import { REGLES } from './regles.js';
import { ChariotMarteau } from './chariot.js';
import { installePilotage } from './piloter.js';
import { installePasAPas } from './pas-a-pas.js';
import { installeDepartAjout } from './ajout-tige.js';
import { Arrosage } from './arrosage.js';
import { adapteTextures, libereImages } from './qualite.js';
import { installeHorsLigne } from './hors-ligne.js';
import { installeEquipements } from './equipements/simulateur.js';
import { installeInterface } from './interface.js';
import { creeEffets } from './effets.js';
import { installeSons } from './sons.js';
import { installePlan } from './plan.js';
import { creeCadence, profilCadence } from './cadence.js';
import { installeMesure } from './mesure.js';
import { installeAllege } from './allege.js';
import { installeDemarrage, installeQualite, creeConfirmation } from './demarrage.js';
import { installeRetour } from './retour.js';
import { installePerteContexte, installeVeille } from './contexte.js';
import { Entretien } from './entretien.js';
import { ouvreCalculs, clotCalculs, ligneCalculs } from './reserve-garde.js';

const $ = s => document.querySelector(s);
// espaces insécables du français : avant « : » et « », fines avant ; ! ?, après «
const fr = t => String(t).replace(/ ([:»])/g, '\u00a0$1').replace(/ ([;!?])/g, '\u202f$1').replace(/« /g, '«\u00a0');
const params = new URLSearchParams(location.search);
// (v71) le menu est affiché dès maintenant, pendant le chargement (demarrage.js) : l'activité qu'on y touche est retenue
// et démarre dès que le chantier est prêt
const dem = installeDemarrage();
// bouton Retour du téléphone et du navigateur : il ferme ce qui est ouvert, du dessus vers le dessous ; au menu, il quitte la page
const retour = installeRetour({ jeu: () => window.__cubex?.jeu });
// chantier neuf demandé (repart()) : la page a été rechargée exprès, l'activité demandée est retenue
try { const d = sessionStorage.getItem('cubex-depart'); if (d) { sessionStorage.removeItem('cubex-depart'); document.getElementById(d)?.click(); } } catch (_) { }
// qualité auto : « mobile » sur écran tactile (téléphone, tablette, iPad qui se présente comme un Mac),
// forçable par ?qualite=mobile|haute ; ?qualite=legere : mobile avec moins de mémoire graphique (repli après un manque)
// (v57) ?qualite=max : qualité ordinateur complète (textures pleine résolution) et définition d'écran jusqu'à 2× ;
// c'est le réglage de l'appli Android (APK, repérée par « CubexAPK » dans son agent utilisateur).
const apk = /CubexAPK/.test(navigator.userAgent);
// (v61) qualité choisie dans le menu (« Qualité : Auto / Maximale / Haute / Tablette / Économie ») et gardée dans ce
// navigateur ; ?qualite=… dans l'adresse passe avant. Auto : selon l'appareil (voir profilAuto).
let choixQualite = null; try { choixQualite = localStorage.getItem('cubex-qualite'); } catch (_) { }
// (v61) téléphone : petit écran tactile (le plus petit côté sous 600 px) → 30 images/s au plus, pour la batterie et la chaleur
const cell = Math.min(screen.width, screen.height) < 600 && (matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent));
const qualite = params.get('qualite') || (choixQualite && choixQualite !== 'auto' ? choixQualite : null);
const legere = qualite === 'legere';
const max = qualite === 'max';
const mobile = qualite ? qualite === 'mobile' || legere
  : (matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
// (v59) effets de l'appareil (ombres, nombre de roches et de gouttes, distance de rendu) : allégés sur tablette et dans
// l'appli Android ; les textures, elles, restent en pleine résolution en qualité max (adapteTextures reçoit « mobile »).
const tablette = mobile || apk;
// Version Unreal : une autre page, jamais gardée avec le jeu. Le lien est au menu dès le chargement, et regarde si elle
// répond avant d'y aller : sans réseau, un toucher fermait la partie sur la page d'erreur du navigateur.
const lienUnreal = $('#lien-unreal');
if (lienUnreal) {
  // (v56) elle pèse 390 Mo : sur tablette et téléphone, le lien le dit (elle est faite pour l'ordinateur)
  if (mobile) lienUnreal.textContent = 'Version Unreal (ordinateur, 390 Mo)';
  // (v57) appli Android : elle n'est pas dans l'APK, le lien ouvre la page en ligne dans le navigateur
  if (apk) { lienUnreal.href = 'https://frankyray21.github.io/Chantier-Cubex-ITH/unreal/'; lienUnreal.textContent = 'Version Unreal (en ligne, ordinateur)'; }
  lienUnreal.addEventListener('click', async e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;   // autre onglet : la partie reste ouverte
    e.preventDefault();
    const repond = navigator.onLine !== false && await fetch(lienUnreal.href, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout?.(8000) }).then(r => r.ok || r.type === 'opaque', () => false);
    if (repond) location.href = lienUnreal.href;
    else Jeu.prototype.toast.call({}, 'La version Unreal a besoin du réseau : elle n\'est pas gardée dans l\'appareil. Votre partie reste ouverte.', 5000);
  });
}
// (v60) jeu hors ligne : service worker et fenêtre « Télécharger / Valider » (dans l'appli Android : validation seulement)
const horsLigne = installeHorsLigne({ apk });
// écran gardé allumé en activité, pendant le chargement et un téléchargement (l'appli Android le fait déjà elle-même)
if (!apk) installeVeille({ verrou: navigator.wakeLock, doc: document, occupe: () => $('#accueil').hidden || !window.__cubex?.pret || horsLigne.occupe });
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('capture') }); }
catch (e) {   // pas de carte graphique pour la page (WebGL coupé ou refusé) : on le dit, le menu restait en « Chargement… » pour toujours
  dem.erreur(apk ? 'L’affichage 3D (WebGL) n’a pas pu démarrer. Fermez les autres applis, puis touchez « Recharger le jeu ».'
    : 'Le navigateur n’a pas pu démarrer l’affichage 3D (WebGL). Fermez les autres onglets, puis touchez « Recharger le jeu ». Si le message revient, activez l’accélération matérielle dans les réglages du navigateur, ou essayez un autre navigateur.');
  throw e;
}
const ratioMax = Math.min(devicePixelRatio, legere ? 1 : max ? 2 : cell ? 1.35 : tablette ? 1.5 : 1.75);
// (v61) images par seconde visées : 30 sur téléphone et en économie (batterie, chaleur), 60 ailleurs
const ipsMax = (cell || legere) ? 30 : 60;
renderer.setPixelRatio(ratioMax);
// (v56) la carte graphique a manqué de mémoire (tablette, téléphone) : on recharge en qualité allégée au lieu d'un écran noir.
// (v57) qualité forcée haute ou max (appli Android) : on descend d'abord d'un cran (mobile), puis allégée.
// (v74) si la carte graphique a été reprise pendant que le jeu était à l'arrière-plan (autre appli, écran éteint,
// ordinateur en veille), rien n'a manqué : le jeu reprend à la même qualité, au retour devant l'écran (contexte.js).
const perteContexte = installePerteContexte({
  canevas: renderer.domElement, doc: document, etat: () => ({ mobile, legere, apk }), affiche: (t, bouton) => dem.perdu(t, bouton),
  recharge: () => location.reload(),
  descend: cran => { const u = new URL(location.href); u.searchParams.set('qualite', cran); retour.quitte(() => location.replace(u.href)); },
});
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = tablette ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
// ombres figées : le chantier ne bouge qu'à l'application d'une partie → cartes d'ombre recalculées seulement à ce moment
renderer.shadowMap.autoUpdate = false;
const majOmbres = () => { renderer.shadowMap.needsUpdate = true; };
// (v70) formes allégées dans la passe d'ombres seulement (allege.js) : la vue est dessinée comme avant.
// ?allege=0 : sans elles, pour comparer ; ?allege=garde : listes de triangles gardées lisibles (essais) ;
// ?ecart=3 : écart permis en millimètres (essais)
const allege = params.get('allege') === '0' ? null : installeAllege(renderer, { garde: params.get('allege') === 'garde', ecart: +params.get('ecart') > 0 ? +params.get('ecart') / 1000 : undefined });
$('#scene').appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.05, tablette ? 44 : 60);
let effets = null;   // (v63) effets d'image (ordinateur) : occlusion ambiante, halo, anticrénelage — voir effets.js
let effetsActifs = true;   // (v65) coupés par le régulateur de cadence quand ils coûtent la fluidité (cadence.js)
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); effets?.majTaille(); });

// (v77) Réserve des calculs du lancement, gardés dans l'appareil d'une visite à l'autre (usure de la Cubex, galerie,
// boyaux du mât) : ouverte pendant que les modèles arrivent ; ?reserve=0 pour comparer sans (tout est recalculé).
const calculs = params.get('reserve') === '0' ? Promise.resolve(null) : ouvreCalculs({ apk });
const ch = new Chantier(renderer, { mobile: tablette, formats: params.get('formats'), reserve: calculs.then(o => o?.reserve || null) }); ch.camera = camera;
// première ouverture dans cet appareil : le poids est dit dès le début (données cellulaires) ; ensuite, plus rien à reprendre.
// Il compte les fichiers chargés au lancement (essais/manifeste.test.mjs le compare à la liste).
const POIDS_MO = 63; let titreCharge = 'Chargement du chantier…';
const modelesLa = () => (window.caches ? caches.match(new URL('modeles/Lot_Securite_Complet.glb', location.href).href).then(r => !!r, () => false) : Promise.resolve(false));
// Sur données cellulaires (ou économie de données demandée à l'appareil), rien ne part avant un oui, ou le retour du Wi-Fi ;
// ailleurs, et quand l'appareil ne dit pas sur quel réseau il est, le chargement part tout seul comme avant.
async function accordDonnees() {
  if (apk || deja() || await modelesLa()) return;
  titreCharge = `Premier chargement (${POIDS_MO}\u00a0Mo)…`;
  const reseau = navigator.connection, compte = () => reseau?.type === 'cellular' || !!reseau?.saveData;
  if (!compte()) return;
  const q = dem.demande(`Premier chargement : ${POIDS_MO}\u00a0Mo, sur vos données cellulaires. En Wi-Fi, il partira tout seul.`, `Charger maintenant (${POIDS_MO}\u00a0Mo)`);
  const change = () => { if (!compte()) q.accepte(); }; reseau.addEventListener?.('change', change);
  await q.reponse; reseau.removeEventListener?.('change', change);
}
function deja() { try { return !!localStorage.getItem('cubex-deja-charge'); } catch (_) { return false; } }
ch.onProgres = (n, t, nom) => dem.progres(`${titreCharge} ${n} / ${t}.`, n / Math.max(t, 1));
const ctl = new Controles(camera, renderer.domElement, ch);
ctl.actif = false;
window.__cubex = { ch, camera, ctl, THREE, U, qualite: legere ? 'legere' : mobile ? 'mobile' : max ? 'max' : 'haute', apk, cell, ipsMax, allege, perteContexte };
window.__cubex.calculs = { fin: null, etat: null, ligne: '' };   // (v77) essais et ligne « Mesure » : ce que la réserve a relu ou gardé

// Ce qu'un rechargement ferait perdre (console prise, cycle de tiges, compresseur en marche…) : connu une fois le chantier construit.
let partieEnCours = () => false;
// (v61) choix de la qualité (accueil) : gardé dans ce navigateur, appliqué au rechargement (textures et ombres se
// décident au chargement). L'appli Android garde son propre réglage (qualité maximale, repli automatique).
// (v71) branché avant le chargement : on change de qualité sans attendre la fin d'un chargement trop lourd.
{
  const sel = $('#sel-qualite'), nomQ = { max: 'maximale', haute: 'haute', mobile: 'tablette', legere: 'économie' };
  // (v68) seul le choix de qualité est caché dans l'appli : depuis la v62, cacher toute la ligne y cachait aussi
  // Texte et Son
  if (apk) { const e = $('#regl-qualite'); if (e) e.hidden = true; }
  else if (sel) {
    // qualité forcée par l'adresse (repli après un manque de mémoire graphique) : le menu montre celle-là. Il montrait le
    // choix gardé, « Auto » le plus souvent : choisir « Auto » ne changeait rien et l'appareil restait en économie.
    sel.value = nomQ[qualite] ? qualite : 'auto';
    $('#qualite-actuelle').textContent = `en cours : ${nomQ[window.__cubex.qualite]}${cell ? ', 30 images/s' : ''}`;
    // (v82) une partie en cours, ou un jeu qui ne rouvrirait pas sans réseau : la page ne se recharge pas sans un oui (demarrage.js)
    const oui = Object.assign(document.createElement('button'), { type: 'button', className: 'sec', textContent: 'Recharger maintenant' }), avantJeu = {};
    ($('#regl-qualite') || sel).after(oui);
    const sansForce = () => { const u = new URL(location.href); u.searchParams.delete('qualite'); return u.href; };   // le choix retenu passe avant une qualité forcée par l'adresse
    installeQualite({ sel, bouton: oui, enCours: () => partieEnCours() || $('#accueil').hidden, rechargeable: () => horsLigne.rechargeable(),
      garde: v => { try { localStorage.setItem('cubex-qualite', v); retour.adresse(sansForce()); } catch (_) { } },
      dit: (t, ms) => Jeu.prototype.toast.call(window.__cubex.jeu || avantJeu, t, ms, /./),   // comme auMenu, plus bas
      recharge: () => retour.quitte(() => location.replace(sansForce())) });
  }
  // (v68) téléphone : les réglages se déplient d'un toucher (index.html), pour que l'accueil tienne sans défiler
  { const bR = $('#btn-reglages'), L = $('#ligne-qualite');
    if (bR && L) bR.addEventListener('click', () => { const o = L.classList.toggle('ouvert'); bR.setAttribute('aria-expanded', o ? 'true' : 'false'); if (o) L.scrollIntoView({ block: 'nearest' }); }); }
}
if (apk && $('#version')) $('#version').textContent += ' · appli Android · qualité ' + ({ max: 'maximale', haute: 'haute', mobile: 'tablette', legere: 'allégée' }[window.__cubex.qualite] || window.__cubex.qualite);

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function vise(x, y) {
  ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); ray.far = 14;
  // un objet caché ne compte pas (sauf la boîte fantôme d'un objet manquant, au matériau invisible mais présente)
  const visible = o => { for (let v = o; v; v = v.parent) if (!v.visible) return false; return true; };
  const h = ray.intersectObjects([...ch.pickables, ...ch.occultants], true).find(i => visible(i.object));
  if (!h) return null;
  let o = h.object; while (o && !o.userData.acteur) o = o.parent;
  return o ? { id: o.userData.acteur, point: h.point } : null;
}

// ---------- préparation de l'affichage (v31) ----------
// Sans elle, la première image compilait tous les shaders, envoyait les textures et calculait les ombres d'un coup
// (≈ 14 s figées sur un portable Iris Xe) et les premières secondes dans la scène restaient saccadées.
// Tout se fait maintenant derrière l'écran de chargement : on n'entre dans la scène que lorsqu'elle est fluide.
// Rien n'est modifié dans la scène : les états de visibilité sont remis exactement après la passe de préchauffage.
async function prepareAffichage() {
  const S = ch.scene, t0 = performance.now();
  const etape = (t, p) => dem.progres(`Préparation de l’affichage… ${t}.`, p);
  // attend l'image suivante ; si l'onglet est caché (requestAnimationFrame suspendu), le chargement continue quand même
  const image = () => new Promise(r => { let fait = false; const ok = () => { if (!fait) { fait = true; r(); } }; requestAnimationFrame(ok); setTimeout(ok, 100); });
  ctl.maj(0); ch.reveleTout();
  // 1) shaders : compilés en parallèle par le pilote (KHR_parallel_shader_compile), la page reste vivante
  // (v65) avec les effets d'image, la scène est rendue dans une image intermédiaire : ce sont d'autres variantes des
  // shaders (sans courbe de tons ni sRGB) que celles du rendu direct. Les v63 et v64 préparaient ici les variantes du
  // rendu direct, puis compilaient les autres au vol (à-coup en se retournant vers un objet pas encore vu). On prépare
  // maintenant celles du chemin qui sert vraiment ; les variantes du rendu direct sont préparées en arrière-plan une
  // fois le jeu lancé (prepareRenduDirect), pour le cas où le régulateur de cadence coupe les effets.
  const cible = effets ? new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType }) : null;
  etape('shaders', 0); await image();
  {
    if (cible) renderer.setRenderTarget(cible);
    const p = renderer.compileAsync(S, camera); renderer.setRenderTarget(null);   // les variantes sont choisies à l'appel
    await p.catch(e => console.warn('compileAsync :', e));
  }
  // 2) textures envoyées à la carte graphique par petits lots
  const textures = new Set();
  S.traverse(o => { for (const m of [o.material].flat()) if (m) for (const k in m) { const v = m[k]; if (v?.isTexture && v.image && !v.isRenderTargetTexture) textures.add(v); } });
  let i = 0;
  // (v58) tablette, téléphone et appli Android : la copie de chaque image (mémoire vive) est libérée dès que sa texture
  // est sur la carte graphique, lot par lot, pour ne jamais garder les deux en entier en même temps (pic de mémoire)
  const libereAuFil = mobile || apk;
  for (const t of textures) {
    renderer.initTexture(t);
    if (++i % 12 === 0) {
      if (libereAuFil) try { libereImages(renderer, S); } catch (_) { }
      etape(`textures ${i} / ${textures.size}`, 0.2 + 0.4 * i / textures.size); await image();
    }
  }
  // 3) une passe sans tri ni masque : toutes les géométries (pièces cachées, niveaux de détail proches) et toutes les variantes
  //    de shaders (ombres comprises) sont prêtes avant qu'elles servent. L'écran de chargement couvre le canevas.
  etape('géométries et ombres', 0.65); await image();
  const remis = [];
  S.traverse(o => { if (o === S || o.isLight || o.isCamera) return; remis.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
  try { renderer.shadowMap.needsUpdate = true; if (cible) renderer.setRenderTarget(cible); renderer.render(S, camera); }
  finally { renderer.setRenderTarget(null); cible?.dispose(); for (const [o, v, f] of remis) { o.visible = v; o.frustumCulled = f; } }
  // 4) images réelles au point de départ jusqu'à ce que le rendu soit régulier (au plus 8 s)
  majOmbres();
  const durees = []; let prec = performance.now(); const t4 = prec;
  for (let n = 0; n < 240; n++) {
    ch.reveleTout(); if (effets) effets.rend(); else renderer.render(S, camera); await image();
    const t = performance.now(); durees.push(t - prec); prec = t;
    etape('stabilisation', Math.min(0.98, 0.7 + n / 60 * 0.28));
    const der = durees.slice(-6);
    if (n >= 6 && Math.max(...der) < Math.max(40, 1.5 * Math.min(...durees))) break;
    if (t - t4 > 8000) break;
  }
  majOmbres();
  dem.progres(null, 1);
  window.__cubex.preparation = { s: +((performance.now() - t0) / 1000).toFixed(1), textures: textures.size, programmes: renderer.info.programs.length };
}
// (v65) variantes « rendu direct » des shaders, compilées en parallèle par le pilote pendant que le jeu tourne déjà :
// le régulateur de cadence n'a le droit de couper les effets d'image qu'une fois qu'elles sont prêtes (pas d'à-coup).
let renduDirectPret = true;
function prepareRenduDirect() {
  if (!effets) return;
  renduDirectPret = false;
  const fini = () => { renduDirectPret = true; window.__cubex.renduDirectPret = true; };
  try { renderer.setRenderTarget(null); renderer.compileAsync(ch.scene, camera).then(fini, fini); } catch (e) { console.warn('rendu direct non préparé :', e); fini(); }
}

(async () => {
  window.__cubex.lance = true;   // à partir d'ici, une erreur a son message dans le menu (catch plus bas)
  const [dangers, etapes, ficheEntretien] = await Promise.all(['donnees/dangers_ith004.json', 'donnees/etapes_mise_en_place.json', 'donnees/entretien_mensuel.json'].map(u => fetch(u).then(r => r.json())));
  ch.pointsEntretien = ficheEntretien.points;   // (v76) repères des pièces de la fiche d'entretien, pris avant la fusion du décor
  await accordDonnees();
  await ch.construit();
  // (v77) les calculs gardés sont tous faits : la séance est vérifiée puis confirmée (ou effacée) pendant que le reste
  // du lancement continue ; rien n'attend après elle
  window.__cubex.calculs.fin = calculs.then(clotCalculs).then(e => { window.__cubex.calculs.etat = e; window.__cubex.calculs.ligne = ligneCalculs(e); return e; });
  ch.scene.add(camera); camera.add(ch.lampeCasque, ch.lampeCasque.target); ch.lampeCasque.position.set(0.1, 0.1, 0); ch.lampeCasque.target.position.set(0, -0.3, -4);
  const jeu = new Jeu(ch, ctl, { dangers, etapes }); window.__cubex.jeu = jeu;
  for (const f of ['demarreReperer', 'accueil']) { const o = jeu[f].bind(jeu); jeu[f] = (...a) => { const r = o(...a); majOmbres(); return r; }; }
  // aménagement de la place de travail (catalogue d'équipements) ; l'aménagement gardé dans ce navigateur est remis
  const am = new Amenagement(ch, ctl, { camera, majOmbres, toast: (t, ms) => jeu.toast(t, ms), enPartie: () => !['visite', 'amenager'].includes(jeu.mode) }); window.__cubex.am = am;
  await am.restaure().catch(e => console.warn('aménagement non remis :', e));
  // chariot à marteau : icône pour le déplacer en visite libre, fiche de sécurité (poids du marteau)
  const chariot = new ChariotMarteau(ch, am, { camera, majOmbres, toast: (t, ms) => jeu.toast(t, ms) }); window.__cubex.chariot = chariot;
  // console de la Cubex (v43) : piloter la foreuse par ses vraies commandes
  const pil = installePilotage(ch, ctl, jeu, am, { camera, majOmbres, toast: (t, ms) => jeu.toast(t, ms), onMenu: () => document.querySelector('.btn-accueil').click(),
    onMarteau: () => { document.querySelector('.btn-accueil').click(); marteau('pose-marteau'); }, onRepart: (id, nom) => recharge(id, nom) });
  window.__cubex.pil = pil;
  // (v60) équipements simulés : panneaux du R-55 et du surcompresseur, scénarios, démonstration
  const eq = installeEquipements(ch, ctl, am, { camera, majOmbres, toast: (t, ms) => jeu.toast(t, ms),
    onMenu: () => { if (jeu.mode === 'equipements') { jeu.mode = 'visite'; $('#hud-visite').hidden = false; } } });
  window.__cubex.eq = eq; window.__cubex.horsLigne = horsLigne;
  const ent = new Entretien(ch, ctl, { camera, fiche: ficheEntretien, toast: (t, ms) => jeu.toast(t, ms), onMenu: () => { jeu.oublieMessages(); jeu.accueil(); } });
  window.__cubex.ent = ent;
  // arrosage (v46) : bourrelet de cuttings lavable au collet du trou en cours, eau qui coule sur le sol, boyau d'arrosage
  const arro = new Arrosage(ch, ctl, { camera, renderer, toast: (t, ms) => jeu.toast(t, ms), mobile: tablette }); window.__cubex.arro = arro;
  await arro.prepare().catch(e => console.warn('arrosage non préparé :', e));
  majOmbres();
  ctl.place(...DEPART);
  // (v56) mémoire graphique : images en double partagées partout ; sur tablette et téléphone, résolution selon l'objet
  dem.progres('Préparation de l’affichage… textures.');
  try { window.__cubex.textures = adapteTextures(ch.scene, { mobile, budgetMo: legere ? 220 : 480 }); } catch (e) { console.warn('textures non adaptées :', e); }
  // (v63) effets d'image : ordinateur en qualité haute ou maximale ; ?effets=0 pour les couper (comparaison)
  if (!tablette && !legere && params.get('effets') !== '0') try { effets = creeEffets(renderer, ch.scene, camera, { max }); window.__cubex.effets = effets; } catch (e) { console.warn('effets non créés :', e); effets = null; }
  await prepareAffichage();
  // les fichiers des modèles (68 Mo) et leur analyse ne servent qu'au chargement : gardés, ils doublaient en mémoire vive
  // ce que la scène contient déjà. Un équipement ajouté plus tard relit le sien (dans l'appareil, s'il est hors ligne).
  ch.cache.clear(); ch.analyses.clear();
  allege?.demarre();   // (v70) pas avant : la préparation dessine une fois tous les objets, cachés compris
  prepareRenduDirect();
  if (mobile || apk) try { window.__cubex.liberees = libereImages(renderer, ch.scene); } catch (e) { console.warn('images gardées :', e); }
  // (v71) le menu est déjà là depuis le début ; le fond noir s'en va tout à la fin (dem.pret), boutons branchés
  // (v58) appli Android : le jeu est chargé, l'appli retient cette qualité comme celle qui marche sur l'appareil
  try { window.CubexAndroid?.charge(window.__cubex.qualite); } catch (_) { }

  // ---------- bandeau d'invite (style « Bandeau ») près de l'objet visé ----------
  let survol = null;
  const bandeau = $('#bandeau'), corpsB = bandeau.querySelector('.corps');
  const zoomB = () => (document.body.classList.contains('grand-texte') ? 1.15 : 1);
  let tailleB = [0, 0];   // taille du bandeau à l'écran, lue quand son texte change
  const montre = (id, point) => {
    // équipement visé (null : un objet du chantier) : le bandeau le suit quand on le glisse, et s'en va quand on le retire
    const E = id?.startsWith('equip:') ? am.liste.find(e => e.id === id.slice(6)) : null;
    if (!id || !(jeu.mode === 'reperer' || jeu.mode === 'visite' || jeu.mode === 'amenager' || jeu.mode === 'equipements') || E === undefined || E && !E.racine.visible) { bandeau.hidden = true; survol = null; return; }
    const invite = jeu.mode === 'amenager' || (id === 'chariot' && chariot.ouvert) ? 'Glissez pour déplacer'
      : jeu.mode === 'visite' && ['chariot', 'marteau6', 'driver_sub', 'chaine'].includes(id) ? 'Touchez pour déplacer le chariot'
      : jeu.mode === 'reperer' ? 'Touchez pour signaler une erreur'
      : id === 'cubex' && jeu.mode === 'visite' && ch.pilote?.prend ? 'Touchez pour : reprendre la console'
      : id === 'cubex' && jeu.mode === 'visite' && ch.repliCubex?.transport && !ch.repliCubex.enCours() ? `Touchez pour : ${ch.repliCubex.replie() ? 'déplier' : 'replier'} le mât`
      : id === 'cubex' && jeu.mode === 'visite' && cubexPrete() ? `Touchez pour : ${ac.prochaine().bouton.toLowerCase()}`
      : id.startsWith('equip:') && (jeu.mode === 'visite' || jeu.mode === 'equipements') ? 'Touchez pour : panneau de commande'
      : jeu.mode === 'visite' && REGLES[id] ? 'Touchez pour : lire sa règle' : 'Objet du chantier';
    if (!survol || survol.id !== id || survol.invite !== invite) { bandeau.querySelector('b').textContent = nomDe(id); bandeau.querySelector('span').textContent = invite; bandeau.classList.remove('entre'); void bandeau.offsetWidth; bandeau.classList.add('entre'); bandeau.hidden = false; tailleB = [corpsB.offsetWidth * zoomB(), corpsB.offsetHeight * zoomB()]; }
    survol = { id, invite, point: point.clone(), racine: E?.racine, local: E ? E.racine.worldToLocal(point.clone()) : null }; bandeau.hidden = false;
  };
  const nomDe = id => id.startsWith('equip:') ? am.nom(id.slice(6)) : ch.acteurs[id]?.nom || id;
  const viseAm = (x, y) => { const v = am.vise(x, y); return v ? { id: 'equip:' + v.e.id, point: v.point, e: v.e } : null; };
  // (v60) compresseurs : un toucher ouvre leur panneau de commande (visite libre et « Simuler les équipements »)
  const viseSim = (x, y) => { if (jeu.mode !== 'visite' && jeu.mode !== 'equipements') return null; const v = viseAm(x, y); return v && eq.pour(v.e.type) ? v : null; };
  ctl.onSurvol = (x, y) => { if (!ctl.actif) return; if (jeu.mode === 'entretien') { ent.survol(x, y); bandeau.hidden = true; return; } const v = jeu.mode === 'amenager' ? viseAm(x, y) : viseSim(x, y) || vise(x, y); montre(v?.id, v?.point); };
  ctl.onChoix = (x, y) => {
    // (v61) renvoie vrai si un objet a été touché (sinon, sur ordinateur, le clic verrouille la souris pour regarder)
    if (!ctl.actif) return false;
    if (jeu.mode === 'entretien') return ent.choisit(x, y);
    if (jeu.mode === 'amenager') { const v = viseAm(x, y); am.choisit(v ? v.e : null); if (v) montre(v.id, v.point); return !!v; }
    { const v = viseSim(x, y); if (v) { montre(v.id, v.point); simuler(v.e.type); return true; } }
    const v = vise(x, y); if (!v) return false;
    montre(v.id, v.point);
    if (jeu.mode === 'reperer') jeu.choix(v.id);
    // directement sur la foreuse ; console déjà prise : elle seule la commande, les manœuvres du bouton ne se jouent plus
    else if (jeu.mode === 'visite' && v.id === 'cubex') { if (ch.pilote?.prend) piloter(); else (ch.repliCubex?.transport ? lanceRepli : lanceDevissage)(); }
    else if (jeu.mode === 'visite' && ['chariot', 'marteau6', 'driver_sub', 'chaine'].includes(v.id)) chariot.ouvre();   // directement sur le chariot
    else if (jeu.mode === 'visite' && REGLES[v.id]) jeu.toast(REGLES[v.id], 7000);   // objet de sécurité : sa règle
    return true;
  };

  // ---------- manœuvres de la Cubex (commande du foreur) ----------
  // Le bouton lance la manœuvre suivante : dévisser la tige, puis la sortir et la ranger au rack.
  // Chacune se joue une fois ; la Cubex, la tige et l'aide-foreur gardent ensuite leur état, même en changeant de mode.
  const ac = ch.animCubex, cmd = $('#commande-cubex'), btnDev = $('#btn-devisser'), txt = cmd.querySelector('.etape');
  const cubexPrete = () => !!ac?.prochaine();
  let cle = null, ombreT = 0, joue = null;   // joue : la manœuvre de tiges lancée
  const ecrit = (titre, texte) => { const b = document.createElement('b'); b.textContent = fr(titre); txt.replaceChildren(b, fr(texte)); txt.classList.remove('ouverte'); };
  // texte de l'étape : tronqué sur téléphone, déplié d'une touche
  txt.onclick = () => txt.classList.toggle('ouverte');
  // ce qui empêche la manœuvre p (null si rien) : foreur à la console, aide-foreur et rack pour sortir la tige (et la place
  // de s'y tenir), et personne à moins de 1,5 m du mât quand la machine bouge (PRO-OP-ITH-004, point 15)
  const empechement = p => {
    if (!am.presents('foreur').length) return 'Le foreur doit être à la console : remettez-le avec « Aménager ».';
    if (p.aide && (!am.presents('aide').length || !am.presents('rack').length)) return '« Sortir la tige » demande l\'aide-foreur et le rack à tiges : ajoutez-les avec « Aménager ».';
    return p.aide ? ch.pilote?.placeAuRack?.()?.join(' ') || null : zoneDuMat(`avant de lancer « ${p.bouton} »`);
  };
  // personne dans la zone du mât, le joueur compris : il pouvait faire tourner la tête ou bouger le mât, collé dessus
  const zoneDuMat = (avant, axe = ac.axe()) => { const q = presDuMat(ch, axe, camera.position); return q && `${q} à moins de 1,5 m du mât : ${q === 'Vous êtes' ? 'reculez' : 'déplacez-le'} ${avant} (PRO-OP-ITH-004, point 15).`; };
  function lanceDevissage() {
    const p = ac?.prochaine(); if (!p || jeu.mode !== 'visite') return;
    const e = empechement(p); if (e) { jeu.toast(e, 4200); return; }
    if (!ac.lance()) return;
    joue = p;
    const messages = {
      'Dévisser la tige': 'Le foreur ferme les tables et dévisse le joint ; personne à moins de 1,5 m du mât.',
      'Sortir la tige': 'Le foreur met la foreuse au neutre ; l\'aide-foreur s\'approche pour dévisser la tige à la main.',
      'Tige suivante': 'Le foreur descend la tête sur la tige restée dans les tables pour remonter le train ; personne à moins de 1,5 m du mât.',
    };
    jeu.toast(messages[p.bouton] || p.bouton, 3200);
  }
  btnDev.onclick = lanceDevissage;
  // Option : replier le mât pour le transport, ou le déplier (cubex-transport.js). Offert quand la foreuse est au repos.
  const rc = ch.repliCubex, btnRepli = $('#btn-repli');
  if (!rc) btnRepli.hidden = true;
  function lanceRepli() {
    if (!rc || ac?.enCours()) return;
    // couché, l'axe du mât est à 60 cm du trou : le contrôle va jusqu'où le mât se pose debout (il se relevait à 1 m de quelqu'un)
    const pres = zoneDuMat('avant de bouger le mât', ch.pilote?.cubex.localToWorld(ch.pilote.axe0.clone())); if (pres) { jeu.toast(pres, 4200); return; }
    if (!rc.lance()) return;
    jeu.toast(rc.replie() && rc.etape() === rc.ETAPES[0] ? 'Le foreur relève le mât ; personne à moins de 1,5 m du mât.'
      : 'Le foreur replie le mât pour le transport ; personne à moins de 1,5 m du mât.', 3200);
  }
  btnRepli.onclick = lanceRepli;
  function majCommande(dt) {
    if (!ac) return;
    // les manœuvres se jouent en visite libre seulement (en Repérer, les erreurs mises en scène restent telles quelles)
    cmd.hidden = !(ctl.actif && jeu.mode === 'visite' && am.presents('cubex').length) || !!ch.pilote?.prend;
    $('#btn-equipements').disabled = ac.enCours() || !!rc?.enCours();
    // (PRO-OP-ITH-004, point 15) la règle vaut aussi PENDANT la manœuvre : trop près, le foreur arrête tout, puis reprend quand la
    // zone est libre. « Sortir la tige » : foreuse au neutre, l'aide travaille au mât, rien ne bouge.
    const mat = !!rc?.enCours(), axes = mat ? [ac.axe(), ch.pilote.cubex.localToWorld(ch.pilote.axe0.clone())] : ac.enCours() && !joue?.aide ? [ac.axe()] : null;
    const pres = axes && entreZone(ch, camera.position, axes), etait = ch.zoneOccupee;
    ch.zoneOccupee = !!pres;
    const zone = /Vous êtes à .* m du mât|Zone du mât libre/;   // un seul message à la fois : « arrête tout » et « reprend » se lisaient ensemble
    if (pres) {
      if (!etait) jeu.toast(`⚠ Vous êtes à ${pres} m du mât : le foreur arrête tout. Reculez à 1,5 m ou plus, il reprendra (PRO-OP-ITH-004, point 15).`, 4200, zone);
      const k = `${mat ? 'repli' : 'run'} zone ${pres}`;
      if (k !== cle) { cle = k; btnDev.disabled = btnRepli.disabled = true; ecrit('Manœuvre arrêtée', `Vous êtes à ${pres} m du mât. Reculez à 1,5 m ou plus : elle reprend.`); }
      return;
    }
    if (etait && axes) jeu.toast('Zone du mât libre : le foreur reprend la manœuvre.', 2600, zone);
    if (rc?.enCours()) {
      cmd.querySelector('.progres i').style.width = (100 * rc.progres()).toFixed(1) + '%';
      const e = rc.etape(), i = rc.ETAPES.indexOf(e), k = 'repli' + i;
      if (k !== cle) { cle = k; btnDev.disabled = btnRepli.disabled = true; btnRepli.textContent = 'En cours…'; ecrit(`${i + 1} / ${rc.ETAPES.length} · ${e.titre}`, e.texte); }
      if ((ombreT += dt) > 0.25) { ombreT = 0; majOmbres(); }
      return;
    }
    if (rc) {
      // Départ en transport : seul le repli / dépliage est offert (trou vide). Départ en forage : seul le cycle de tiges.
      const tr = !!rc.transport, txtR = rc.replie() ? 'Déplier le mât' : 'Replier le mât';   // le DOM n'est touché que s'il change
      if (btnRepli.hidden !== !tr) btnRepli.hidden = !tr;
      if (btnDev.hidden !== tr) btnDev.hidden = tr;
      if (btnRepli.disabled !== ac.enCours()) btnRepli.disabled = ac.enCours();
      if (btnRepli.textContent !== txtR) btnRepli.textContent = txtR;
    }
    if (rc?.replie()) {
      const k = 'replie';
      if (k === cle) return;
      if (cle && cle.startsWith('repli')) { majOmbres(); am.onFin?.(); }   // l'étiquette de la visite suit le mât
      cle = k; btnDev.disabled = true; btnDev.textContent = 'Mât replié';
      cmd.querySelector('.progres i').style.width = '100%';
      const e = rc.ETAPES.at(-1); ecrit(e.titre, e.texte);
      return;
    }
    if (cle && cle.startsWith('repli')) { majOmbres(); am.onFin?.(); cle = null; }
    if (rc?.transport) {
      // mât déplié en partant du transport : prêt à forer, trou vide
      if (cle === 'pret') return;
      cle = 'pret'; cmd.querySelector('.progres i').style.width = '100%';
      const e = rc.ETAPES[3]; ecrit(e.titre, e.texte);
      return;
    }
    const t = ac.temps();
    cmd.querySelector('.progres i').style.width = (ac.DUREE ? 100 * t / ac.DUREE : 0).toFixed(1) + '%';
    if (ac.enCours()) {
      const e = ac.etape(), k = 'run' + ac.ETAPES.indexOf(e) + ac.ETAPES.length;
      if (k !== cle) { cle = k; btnDev.disabled = true; btnDev.textContent = 'En cours…'; ecrit(`${ac.ETAPES.indexOf(e) + 1} / ${ac.ETAPES.length} · ${e.titre}`, e.texte); }
      if ((ombreT += dt) > 0.25) { ombreT = 0; majOmbres(); }   // les ombres du mât et de l'aide suivent le mouvement
      return;
    }
    const p = ac.prochaine(), d = ac.derniere(), manque = p ? empechement(p) : null;
    const k = `${p?.bouton}|${d?.fait}|${manque}`;
    if (k === cle) return;
    if (cle && cle.startsWith('run')) majOmbres();   // fin d'une manœuvre : ombres à jour
    cle = k;
    btnDev.disabled = !p;
    btnDev.textContent = p ? p.bouton : d?.fait === 'Tige au rack' ? 'Rack plein' : (d?.fait || 'Terminé');
    if (manque) ecrit(d ? d.fait : 'Fin du forage', manque);
    else if (!p && d) ecrit('Rack plein', 'Toutes les places du rack à tiges sont prises : la remontée du train s\'arrête ici.');
    else if (d) { const e = d.ETAPES.at(-1); ecrit(e.titre, e.texte); }
    else ecrit('Fin du forage', 'Rotation arrêtée, joint du saver sub juste au-dessus des tables. Le foreur peut dévisser la tige.');
  }

  partieEnCours = () => !!(ch.pilote?.prend || ac?.enCours() || rc?.enCours() || ac?.temps() > 0 || ac?.derniere()
    || eq.scenario && !eq.scenario.fini || Object.values(eq.etats).some(e => e.moteur !== 'arret'));
  // ---------- boutons ----------
  // au menu, la réponse au dernier bouton touché remplace les autres : deux « Touchez encore… » l'un sous l'autre en couvraient la moitié au téléphone
  const auMenu = (t, ms) => jeu.toast(t, ms, /./);
  // Repartir d'un chantier neuf. La foreuse garde son état (simulation continue) : une console prise ou un cycle de tiges
  // commencé ferme les autres départs. Le premier toucher dit pourquoi, le second (après 1 s, dans les 10 s) recharge la page et mène
  // à l'activité demandée : le message disait « Rechargez la page », et l'appli Android n'a aucun bouton pour le faire.
  const confirme = creeConfirmation();
  // sans réseau, un jeu gardé en partie ne rouvrirait pas : on garde la partie en cours, et on le dit
  async function recharge(id, nom) {
    if (!await horsLigne.rechargeable()) { auMenu(`Pas de réseau, et le jeu n'est pas au complet dans cet appareil : il ne rouvrirait pas. Votre partie est gardée. Reconnectez-vous, puis touchez « ${nom} ».`, 8000); return; }
    try { sessionStorage.setItem('cubex-depart', id); } catch (_) { }
    location.reload();
  }
  const repart = async (id, nom, suite = '') => {
    const c = confirme(id);
    if (c === 'avertir') auMenu(`${ch.pilote?.prend ? 'La console est déjà prise' : 'Le cycle de tiges est commencé'} : la foreuse garde son état (simulation continue). ${suite}Touchez encore « ${nom} » pour repartir d'un chantier neuf.`, 8000);
    if (c === 'oui') await recharge(id, nom);
  };
  // « chantier conforme » : seulement au départ d'origine. Un équipement déplacé, rangé ou ajouté est gardé dans l'appareil, et le
  // jeu ne vérifie pas tout le chantier : il dit « modifié »
  let enTransport = false;
  const etiquette = am.onFin = () => { $('#hud-visite .pastille').textContent = 'Visite libre : ' + (enTransport ? ch.repliCubex?.replie() === false ? 'Cubex, mât relevé' : 'Cubex en position de transport' : am.modifie() ? 'chantier modifié' : 'chantier conforme'); };
  const visite = (transport) => {
    if (ch.repliCubex && !ch.repliCubex.modeTransport(transport) && transport) { repart('btn-transport', 'Cubex en transport'); return; }
    jeu.oublieMessages(); enTransport = transport; etiquette();
    jeu.mode = 'visite'; $('#accueil').hidden = true; $('#hud-visite').hidden = false; ctl.actif = true;
  };
  $('#btn-visite').onclick = () => visite(false);
  // aménager : visite libre + catalogue ; « Terminer » revient à la visite libre
  const amenager = () => {
    if (ac?.enCours() || rc?.enCours()) { jeu.toast('Manœuvre en cours : attendez qu\'elle finisse pour aménager la place.', 3200); return; }
    if (jeu.mode !== 'visite' || !$('#accueil').hidden) visite(false);
    jeu.mode = 'amenager'; $('#hud-visite').hidden = true; bandeau.hidden = true; am.ouvre();
  };
  $('#btn-amenager').onclick = amenager;
  $('#btn-equipements').onclick = amenager;
  $('#am-fermer').onclick = () => { am.ferme(); jeu.mode = 'visite'; $('#hud-visite').hidden = false; };
  $('#btn-transport').onclick = () => visite(true);
  // (v60) simuler les équipements : visite libre + panneau de la machine choisie
  function simuler(type) {
    if (ac?.enCours() || rc?.enCours()) { jeu.toast('Manœuvre en cours : attendez qu\'elle finisse.', 3200); return; }
    if (jeu.mode !== 'visite' && jeu.mode !== 'equipements' || !$('#accueil').hidden) visite(false);
    jeu.mode = 'equipements'; $('#hud-visite').hidden = true; eq.ouvre(type);
  }
  $('#btn-equip-sim').onclick = () => simuler();
  $('#btn-entretien').onclick = () => {
    if (ac?.enCours() || rc?.enCours()) { jeu.toast('Manœuvre en cours : attendez qu\'elle finisse.', 3200); return; }
    if (!am.presents('cubex').length) { jeu.toast('La foreuse est retirée de la scène : remettez-la avec « Aménager la place de travail ».', 3600); return; }
    jeu.oublieMessages(); jeu.mode = 'entretien'; $('#hud-visite').hidden = true; bandeau.hidden = true; ent.ouvre();
  };
  $('#btn-simuler').onclick = () => simuler();
  if (!ch.repliCubex) $('#btn-transport').hidden = true;
  $('#btn-reperer').onclick = () => { $('#hud-visite').hidden = true; jeu.demarreReperer(); ctl.actif = true; };
  $('#btn-ordonner').onclick = () => jeu.demarreOrdonner();
  // changer le marteau, geste par geste (PRO-OP-ITH-016), la bit à la main et le collet : même mode « Ordonner », un geste à la fois
  const pas = installePasAPas({ onMenu: () => document.querySelector('.btn-accueil').click(), toast: (t, ms) => jeu.toast(t, ms) }); window.__cubex.pas = pas;
  const marteau = serie => { jeu.oublieMessages(); jeu.mode = 'ordonner'; ctl.actif = false; $('#accueil').hidden = true; $('#hud-visite').hidden = true; bandeau.hidden = true; pas.ouvre(serie); };
  $('#btn-marteau').onclick = () => marteau();
  $('#btn-terminer').onclick = () => jeu.bilan();
  $('#btn-fiche-ok').onclick = () => { jeu.fermeFiche(); if (jeu.retourBilan) { jeu.retourBilan = false; $('#bilan').hidden = false; ctl.actif = false; } };
  $('#btn-rejouer').onclick = () => { $('#bilan').hidden = true; jeu.demarreReperer(); ctl.actif = true; };
  for (const b of document.querySelectorAll('.btn-accueil')) b.onclick = () => { jeu.oublieMessages(); if (eq.ouvert) eq.ferme(true); ent.ferme(); $('#hud-visite').hidden = true; am.ferme(); pil?.ferme(); jeu.accueil(); ch.repliCubex?.modeTransport(false); };
  // piloter la Cubex depuis sa console (v43) : vue de l'opérateur, console IP67 en bas de l'écran
  const piloter = (transport) => {
    if (!pil) return;
    const [depart, nom, autre] = transport ? ['btn-piloter-transport', 'Mât couché', 'Train dans le trou'] : ['btn-piloter-forage', 'Train dans le trou', 'Mât couché'];
    if (!am.presents('cubex').length) { jeu.toast('La foreuse est retirée de la scène : remettez-la avec « Aménager la place de travail ».', 3600); return; }
    // console déjà prise dans l'autre état : on reste au menu (il rouvrait l'ancien état, comme si le départ était accepté)
    if (ch.pilote.prend && transport !== undefined && !!transport !== !!ch.pilote.s.transport) { repart(depart, nom, `Pour continuer, touchez « ${autre} ». `); return; }
    // cycle de tiges commencé avec le bouton, puis au repos : attendre n'y change rien (prendConsole)
    if (!ch.pilote.prend && !ac?.enCours() && !rc?.enCours() && (ac?.temps() > 0 || ac?.derniere())) { repart(depart, nom); return; }
    jeu.oublieMessages(); if (!pil.ouvre(transport)) return;
    $('#accueil').hidden = true; $('#hud-visite').hidden = true; bandeau.hidden = true;
    jeu.mode = 'pilote'; ctl.actif = true;
  };
  $('#btn-piloter').onclick = () => piloter(false);
  $('#btn-piloter-transport').onclick = e => { e.stopPropagation(); piloter(true); };
  if (!pil) $('#btn-piloter').hidden = true;
  // « Ajouter une tige » : un exercice à part, sur la même console (js/ajout-tige.js)
  if (pil) installeDepartAjout({ tuile: $('#btn-piloter'), pilote: () => ch.pilote, toast: auMenu,
    empeche: () => am.presents('cubex').length ? null : 'La foreuse est retirée de la scène : remettez-la avec « Aménager la place de travail ».',
    commence: () => !ac?.enCours() && !rc?.enCours() && (ac?.temps() > 0 || !!ac?.derniere()),
    repart: id => recharge(id, { 'btn-piloter-ajout': 'Ajouter une tige', 'btn-piloter-transport': 'Mât couché' }[id] || 'Train dans le trou'),
    entre: () => { jeu.oublieMessages(); if (!pil.ouvre(false, true)) return; $('#accueil').hidden = true; $('#hud-visite').hidden = true; bandeau.hidden = true; jeu.mode = 'pilote'; ctl.actif = true; } });
  $('#btn-verifier').onclick = () => jeu.verifieOrdre();
  $('#btn-melanger').onclick = () => jeu.demarreOrdonner();
  if (matchMedia('(pointer: coarse)').matches) $('#manette').hidden = false;
  // vues de contrôle pour les captures : ?vue=dessus | ?vue=ensemble | ?partie=D01,D04,...
  if (params.get('vue') === 'dessus') { $('#accueil').hidden = true; ctl.actif = false; window.__vueDessus = true; }
  if (params.get('cam')) { window.__cam = params.get('cam').split(',').map(Number); $('#accueil').hidden = true; }
  if (params.get('partie')) { jeu.demarreReperer(params.get('partie').split(',')); }

  // (v62) interface selon l'appareil : souris verrouillée, touche E, aide H, plein écran, vibration, premiers pas, texte
  // une fenêtre qui s'ouvre (aide H, plan) relâche tout, et les touches ne vont plus à la foreuse ni à la marche derrière elle
  const ui = window.__cubex.ui = installeInterface({ ctl, jeu, renderer, toast: (t, ms) => jeu.toast(t, ms), cell, onFenetre: () => { ctl.touches.clear(); pil?.console.oublieTouches(); },
    tactile: apk || matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) });
  ctl.occupe = ui.fenetreOuverte; if (pil) pil.console.occupee = ui.fenetreOuverte;

  // (v64) son d'ambiance spatial (suit l'état des machines) et plan du chantier
  const sons = installeSons({ ch, camera, ctl, eq, arro }); window.__cubex.sons = sons;
  { const sel = $('#sel-son'); if (sel) { sel.value = sons.actif ? 'oui' : 'non'; sel.onchange = () => sons.regle(sel.value === 'oui'); } }
  window.__cubex.plan = installePlan({ ch, ctl, jeu });

  const horloge = new THREE.Clock();
  let fondVu = null;   // fond du trou à l'image précédente (pilotage)
  const boucle = () => {
    const dt = Math.min(horloge.getDelta(), 0.05);
    if (window.__cam) { const c = window.__cam; camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); }
    else if (window.__vueDessus) { camera.position.set(9, 26, 0.01); camera.lookAt(9, 0, 0); camera.fov = 50; camera.updateProjectionMatrix(); }
    else ctl.maj(dt);
    arro.maj(dt, ctl.actif && jeu.mode === 'visite' && !window.__cam && !window.__vueDessus);
    ch.maj(dt);
    majCommande(dt);
    if (jeu.mode === 'entretien') ent.maj();
    pil?.maj(dt, jeu.mode === 'pilote' && ctl.actif);
    eq.maj(dt, jeu.mode === 'equipements' && ctl.actif);
    {   // forage (pilotage) : la roche forée depuis l'image précédente ressort au collet, soufflée par l'air du marteau
      const P = ch.pilote, f = P?.prend ? P.s.fond : null;
      if (f !== null && fondVu !== null && P.fore && f < fondVu) { const A = ch.animCubex.axe(); arro.forage(fondVu - f, A.x, A.z, P.s.eau, Math.min(1, (fondVu - f) / (0.012 * dt)), dt); }
      else arro.forage(0);
      fondVu = f;
    }
    if (renderer.shadowMap.needsUpdate) { ch.reveleTout(); ch.majReliefSol(); arro.solChange(); }   // un objet a bougé : le sol se remet plat dessous
    if (effets && effetsActifs) effets.rend(); else renderer.render(ch.scene, camera);
    sons.maj(dt);
    am.majFlottant();
    chariot.maj(dt, ctl.actif && jeu.mode === 'visite' && !window.__cam && !window.__vueDessus);
    // l'invite et sa place suivent l'état : manœuvre lancée ou finie, mode changé, équipement glissé ou retiré
    if (survol && !bandeau.hidden) montre(survol.id, survol.local ? survol.local.applyMatrix4(survol.racine.matrixWorld) : survol.point);
    if (survol && !bandeau.hidden) {   // le bandeau suit l'objet à l'écran
      const p = survol.point.clone().project(camera);
      if (p.z > 1) bandeau.hidden = true;
      else {
        const x = (p.x + 1) / 2 * innerWidth, y = (1 - p.y) / 2 * innerHeight, z = zoomB();
        bandeau.style.transform = `translate(${x}px, ${y}px)`;
        // le texte reste à l'écran : il recule vers la gauche près du bord droit, et passe sous le point près du haut
        const dx = Math.max(8 - x, Math.min(14, innerWidth - 8 - tailleB[0] - x)), dy = y - 54 < 8 ? 18 : -54;
        corpsB.style.left = dx / z + 'px'; corpsB.style.top = dy / z + 'px';
      }
    }
  };
  // (v59) définition d'écran ajustée à la vitesse de l'appareil ; les textures et la scène ne changent pas, seul le
  // nombre de pixels calculés baisse quand l'appareil peine. (v61) cadence plafonnée à 30 images/s sur téléphone.
  // (v65) le régulateur est dans cadence.js (essais : essais/cadence.test.mjs). L'ancienne boucle ne savait que baisser :
  // la netteté ne revenait jamais, et pouvait baisser pour rien quand la géométrie était le frein. Maintenant chaque
  // baisse est un essai (annulé s'il n'apporte rien), la netteté remonte dès que l'appareil a de la marge, l'ordinateur
  // ne descend jamais sous la définition de l'écran, et les effets d'image se coupent s'ils coûtent la fluidité.
  {
    const cad = creeCadence(profilCadence({ ratioMax, tablette, ipsMax, effets: !!effets }));
    const pasMin = 1000 / ipsMax - 4;
    let prec = performance.now(), derniere = 0, vu = 0;
    const applique = e => {
      if (Math.abs(e.ratio - renderer.getPixelRatio()) > 0.001) { renderer.setPixelRatio(e.ratio); renderer.setSize(innerWidth, innerHeight); }
      effetsActifs = e.effets || !cad.echelons[0].effets;      // sans échelon « effets » (tablette), rien à couper
      if (effets && effetsActifs) effets.majTaille();
    };
    const note = () => { const s = cad.etat(); window.__cubex.ratio = s.ratio; window.__cubex.msImage = Math.round(s.ms); window.__cubex.effetsActifs = !!effets && effetsActifs; };
    window.__cubex.cadence = cad; window.__cubex.echelon = n => { applique(cad.echelons[n]); note(); };   // essais : forcer un échelon
    note();
    // (v68) mesure à l'écran, à la demande (mesure.js) : ce que donne le jeu sur l'appareil qu'on a en main
    const mesure = installeMesure({ renderer, plafond: ipsMax,
      etat: () => ({ qualite: window.__cubex.qualite, effets: !!effets && effetsActifs, defaits: ch.statCorps?.defaits || 0, calculs: window.__cubex.calculs.ligne }) });
    window.__cubex.mesure = mesure;
    renderer.setAnimationLoop(() => {
      const t = performance.now();
      if (t - derniere < pasMin) return;        // plafond de cadence : l'image suivante attend
      derniere = t;
      mesure?.debut();
      boucle();
      mesure?.image(t);
      const d = t - prec; prec = t;
      const e = renduDirectPret ? cad.image(d) : null;
      if (e) applique(e);
      if (e || ++vu >= 30) { vu = 0; note(); }
    });
  }
  window.__cubex.boucle = boucle;   // essais sans écran : une image à la demande
  window.__cubex.pret = true;
  try { localStorage.setItem('cubex-deja-charge', '1'); } catch (_) { }
  // (v71) le fond noir s'en va ; l'activité touchée pendant le chargement démarre
  try { dem.pret(); } catch (e) { console.error(e); }
})().catch(e => {
  console.error(e);
  // sans réseau et jeu incomplet dans l'appareil : recharger n'y change rien tant qu'il n'est pas revenu, on dit quoi faire.
  // (appli Android : les fichiers sont dans l'appli, le réseau n'y est jamais pour rien)
  const reseau = !apk && (navigator.onLine === false || (e instanceof TypeError && /fetch|load failed|network/i.test(e.message)));
  dem.erreur(reseau ? 'Il manque des fichiers du jeu dans cet appareil, et le réseau ne répond pas. Reconnectez-vous, touchez « Recharger le jeu », puis « Hors ligne : télécharger et valider » avant de descendre sous terre.'
    : `Erreur de chargement (${e.message}). Touchez « Recharger le jeu ».`);
});
