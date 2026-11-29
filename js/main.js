// main.js : démarrage, boucle de rendu, choix d'objet au clic, bandeau d'invite près de l'objet visé.
import * as THREE from '../vendor/three.module.min.js';
import { Chantier, U } from './scene.js';
import { Controles } from './controles.js';
import { Jeu } from './jeu.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
// qualité auto : « mobile » sur écran tactile / téléphone, forçable par ?qualite=mobile|haute
const mobile = params.has('qualite') ? params.get('qualite') === 'mobile'
  : (matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('capture') });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
// ombres figées : le chantier ne bouge qu'à l'application d'une partie → cartes d'ombre recalculées seulement à ce moment
renderer.shadowMap.autoUpdate = false;
const majOmbres = () => { renderer.shadowMap.needsUpdate = true; };
$('#scene').appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.05, mobile ? 44 : 60);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const ch = new Chantier(renderer, { mobile }); ch.camera = camera;
ch.onProgres = (n, t, nom) => { $('#barre i').style.width = Math.round(100 * n / Math.max(t, 1)) + '%'; $('#charge-txt').textContent = `Chargement du chantier… ${n} / ${t}`; };
const ctl = new Controles(camera, renderer.domElement, ch);
ctl.actif = false;
window.__cubex = { ch, camera, ctl, THREE, U, qualite: mobile ? 'mobile' : 'haute' };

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

(async () => {
  const [dangers, etapes] = await Promise.all(['donnees/dangers_ith004.json', 'donnees/etapes_mise_en_place.json'].map(u => fetch(u).then(r => r.json())));
  await ch.construit();
  ch.scene.add(camera); camera.add(ch.lampeCasque, ch.lampeCasque.target); ch.lampeCasque.position.set(0.1, 0.1, 0); ch.lampeCasque.target.position.set(0, -0.3, -4);
  const jeu = new Jeu(ch, ctl, { dangers, etapes }); window.__cubex.jeu = jeu;
  for (const f of ['demarreReperer', 'accueil']) { const o = jeu[f].bind(jeu); jeu[f] = (...a) => { const r = o(...a); majOmbres(); return r; }; }
  majOmbres();
  ctl.place(24.4, 0.4, Math.PI / 2);
  $('#chargement').hidden = true; $('#accueil').hidden = false;

  // ---------- bandeau d'invite (style « Bandeau ») près de l'objet visé ----------
  let survol = null;
  const bandeau = $('#bandeau');
  const montre = (id, point) => {
    if (!id || !(jeu.mode === 'reperer' || jeu.mode === 'visite')) { bandeau.hidden = true; survol = null; return; }
    const invite = jeu.mode === 'reperer' ? 'Touchez pour signaler une erreur'
      : id === 'cubex' && cubexPrete() ? 'Touchez pour dévisser la tige' : 'Objet du chantier';
    if (!survol || survol.id !== id) { bandeau.querySelector('b').textContent = ch.acteurs[id]?.nom || id; bandeau.querySelector('span').textContent = invite; bandeau.classList.remove('entre'); void bandeau.offsetWidth; bandeau.classList.add('entre'); }
    survol = { id, point: point.clone() }; bandeau.hidden = false;
  };
  ctl.onSurvol = (x, y) => { if (!ctl.actif) return; const v = vise(x, y); montre(v?.id, v?.point); };
  ctl.onChoix = (x, y) => {
    if (!ctl.actif) return;
    const v = vise(x, y); if (!v) return;
    montre(v.id, v.point);
    if (jeu.mode === 'reperer') jeu.choix(v.id);
    else if (jeu.mode === 'visite' && v.id === 'cubex') lanceDevissage();   // directement sur la foreuse
  };

  // ---------- dévissage de la tige (commande du foreur) ----------
  // Une seule séquence, jouée quand le joueur la lance : la Cubex garde ensuite son état (tige dévissée),
  // même en changeant de mode ; aucun retour en arrière.
  const ac = ch.animCubex, cmd = $('#commande-cubex'), btnDev = $('#btn-devisser');
  const cubexPrete = () => ac && !ac.enCours() && !ac.fini();
  let derniereEtape = null, ombreT = 0;
  function lanceDevissage() {
    if (!ac?.lance()) return;
    jeu.toast('Rotation arrêtée, tables ouvertes : le foreur lance le dévissage du joint.', 3200);
  }
  btnDev.onclick = lanceDevissage;
  function majCommande(dt) {
    if (!ac) return;
    cmd.hidden = !(ctl.actif && (jeu.mode === 'visite' || jeu.mode === 'reperer'));
    const t = ac.temps(), e = ac.etape();
    cmd.querySelector('.progres i').style.width = (100 * t / ac.DUREE).toFixed(1) + '%';
    if (ac.enCours()) {
      btnDev.disabled = true; btnDev.textContent = 'En cours…';
      if (e !== derniereEtape) {
        derniereEtape = e; const p = cmd.querySelector('.etape'), b = document.createElement('b');
        b.textContent = `${ac.ETAPES.indexOf(e) + 1} / ${ac.ETAPES.length} · ${e.titre}`; p.replaceChildren(b, e.texte);
      }
      if ((ombreT += dt) > 0.5) { ombreT = 0; majOmbres(); }   // les ombres du mât suivent la tête
    } else if (ac.fini()) {
      if (!btnDev.disabled || derniereEtape !== 'fin') {
        derniereEtape = 'fin'; btnDev.disabled = true; btnDev.textContent = 'Tige dévissée';
        const b = document.createElement('b'); b.textContent = 'Joint dévissé';
        cmd.querySelector('.etape').replaceChildren(b, 'La tige du haut reste vissée au saver sub, la tige du bas reste prise dans les tables.');
        majOmbres();
      }
    }
  }

  // ---------- boutons ----------
  $('#btn-visite').onclick = () => { jeu.mode = 'visite'; $('#accueil').hidden = true; $('#hud-visite').hidden = false; ctl.actif = true; };
  $('#btn-reperer').onclick = () => { $('#hud-visite').hidden = true; jeu.demarreReperer(); ctl.actif = true; };
  $('#btn-ordonner').onclick = () => jeu.demarreOrdonner();
  $('#btn-terminer').onclick = () => jeu.bilan();
  $('#btn-fiche-ok').onclick = () => { jeu.fermeFiche(); if (jeu.retourBilan) { jeu.retourBilan = false; $('#bilan').hidden = false; ctl.actif = false; } };
  $('#btn-rejouer').onclick = () => { $('#bilan').hidden = true; jeu.demarreReperer(); ctl.actif = true; };
  for (const b of document.querySelectorAll('.btn-accueil')) b.onclick = () => { $('#hud-visite').hidden = true; jeu.accueil(); };
  $('#btn-verifier').onclick = () => jeu.verifieOrdre();
  $('#btn-melanger').onclick = () => jeu.demarreOrdonner();
  if (matchMedia('(pointer: coarse)').matches) $('#manette').hidden = false;

  // vues de contrôle pour les captures : ?vue=dessus | ?vue=ensemble | ?partie=D01,D04,...
  if (params.get('vue') === 'dessus') { $('#accueil').hidden = true; ctl.actif = false; window.__vueDessus = true; }
  if (params.get('cam')) { window.__cam = params.get('cam').split(',').map(Number); $('#accueil').hidden = true; }
  if (params.get('partie')) { jeu.demarreReperer(params.get('partie').split(',')); }

  const horloge = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(horloge.getDelta(), 0.05);
    if (window.__cam) { const c = window.__cam; camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); }
    else if (window.__vueDessus) { camera.position.set(9, 26, 0.01); camera.lookAt(9, 0, 0); camera.fov = 50; camera.updateProjectionMatrix(); }
    else ctl.maj(dt);
    ch.maj(dt);
    majCommande(dt);
    if (renderer.shadowMap.needsUpdate) ch.reveleTout();
    renderer.render(ch.scene, camera);
    if (survol && !bandeau.hidden) {   // le bandeau suit l'objet à l'écran
      const p = survol.point.clone().project(camera);
      if (p.z > 1) bandeau.hidden = true;
      else bandeau.style.transform = `translate(${(p.x + 1) / 2 * innerWidth}px, ${(1 - p.y) / 2 * innerHeight}px)`;
    }
  });
  window.__cubex.pret = true;
})().catch(e => { console.error(e); $('#charge-txt').textContent = 'Erreur de chargement : ' + e.message; });
