// entretien.js (v76) : mode « Entretien mensuel » de la Cubex MRI 5200.
// La fiche d'entretien mensuel (donnees/entretien_mensuel.json) devient une tournée de la machine : chaque ligne est
// posée sur sa pièce (repères numérotés à l'écran), la personne lit le constat ou le cadran et juge « Vérifié » ou
// « À faire », règle les pressions, choisit les pièces à changer. Essais foreuse en marche d'abord, puis cadenassage
// des énergies, puis l'inspection foreuse arrêtée et la remise en service. À la fin, la fiche remplie est corrigée ligne
// par ligne.
// Les règles sont dans entretien-logique.js ; ici, la page et la 3D.
import * as THREE from '../vendor/three.module.min.js';
import { enfonce } from './controles.js';
import { attente } from './pas-a-pas.js';
import { tirePartie, constat, repond, tourneVis, cadenasse, remet, enService, bonOrdre, finitEssais, finitInspection, restantes, dePhase, bilan, enSpec, ecartSpec, specDe, fmt, tachesDe, aGarder, reprend, vides } from './entretien-logique.js';

// fiches en cours, une par zone : « Menu » au milieu de la fiche complète effaçait toutes les réponses (76 lignes)
const CLE = 'chantierCubex.entretien.v1';
const lisGardees = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (_) { return {}; } };
const ecritGardees = o => { try { localStorage.setItem(CLE, JSON.stringify(o)); } catch (_) { /* stockage indisponible : la fiche reste en mémoire */ } };

const copie = o => JSON.parse(JSON.stringify(o));
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fr = t => String(t).replace(/ ([:»])/g, ' $1').replace(/ ([;!?])/g, ' $1').replace(/« /g, '« ')
  .replace(/\bPRO(?:-[A-Z0-9]+)+/g, s => s.replace(/-/g, '\u2011'));

// Défauts qui se voient de l'extérieur : l'huile ou la graisse que décrit le constat de la fiche suinte sur la pièce, du
// début à la fin de la tournée. Les autres défauts (jeu, serrage, lecture, fonctionnement) sont dits par le constat seul.
const SUINTE = {
  E06: { point: 'pompe_rockdrill', couleur: 0x1c1106, poli: 0.08 },  // huile autour de la pompe Rockdrill
  M11: { point: 'dump', couleur: 0x1c1106, poli: 0.08 },             // film d'huile au joint d'un vérin de Dump
  M16: { point: 'tete_rotation', couleur: 0x4a0f06, poli: 0.2 },     // graisse liquide et rougeâtre au gearbox
};
const _ray = new THREE.Raycaster();
// Points de la surface d'une pièce, vus de l'extérieur à l'horizontale : [point, direction vers l'extérieur], repère du nœud.
function faces(n, boite) {
  const c = boite.getCenter(new THREE.Vector3()), t = boite.getSize(new THREE.Vector3()), R = t.length() / 2 + 0.3, L = [], q = n.getWorldQuaternion(new THREE.Quaternion()).invert();
  for (const h of [0.3, 0.1, -0.1]) for (let i = 0; i < 16; i++) {
    const d = new THREE.Vector3(Math.cos(i * Math.PI / 8), 0, Math.sin(i * Math.PI / 8)), o = c.clone().addScaledVector(d, R); o.y += h * t.y;
    _ray.set(o, d.clone().negate()); _ray.far = R; const i0 = _ray.intersectObject(n, true)[0];
    if (i0) L.push([n.worldToLocal(i0.point.clone()), d.applyQuaternion(q)]);
  }
  return L;
}
// Coulure sur la pièce : des gouttes plates qui suivent la surface vers le bas, à l'endroit le mieux dégagé. null si la pièce
// est cachée par une autre de partout : rien n'est dessiné sur la mauvaise pièce.
export function coulure(cubex, r, S) {
  if (!r?.faces?.length) return null;
  const vu = o => { for (let v = o; v; v = v.parent) if (!v.visible) return false; return true; };
  const touche = (o, d, loin) => { _ray.set(o, d); _ray.far = loin; return _ray.intersectObject(cubex, true).find(i => i.face && vu(i.object)); };
  r.noeud.updateWorldMatrix(true, false); const q = r.noeud.getWorldQuaternion(new THREE.Quaternion());
  // places dégagées : rien devant à moins de 1,2 m ; les trois premières suffisent (un rayon coûte cher sur une tablette)
  const libres = [];
  for (const [p, dir] of r.faces) {
    const P = r.noeud.localToWorld(p.clone()), D = dir.clone().applyQuaternion(q), a = touche(P.clone().addScaledVector(D, 1.2), D.clone().negate(), 1.3);
    if (a && a.point.distanceTo(P) < 0.02 && libres.push([P, D]) === 3) break;
  }
  let G = [];
  for (const [P, D] of libres) {
    const M = D.clone().negate(), cote = new THREE.Vector3(-D.z, 0, D.x), L = [];
    const pose = (x, y, l, h) => {   // une goutte de l × h (demi-largeur, demi-hauteur) sur la surface, à côté du point
      const i = touche(P.clone().addScaledVector(cote, x).addScaledVector(D, 0.1).setY(P.y + y), M, 0.2); if (!i || Math.abs(i.distance - 0.1) > 0.035) return false;
      const N = i.face.normal.clone().transformDirection(i.object.matrixWorld); if (N.dot(D) < 0) N.negate(); if (N.dot(D) < 0.4) return false;
      L.push([i.point, N, l, h]); return true;
    };
    for (let k = 0; k < 9; k++) { const w = k * 2.4, s = 0.004 + 0.0014 * k; pose(Math.cos(w) * s, Math.sin(w) * s, 0.011 - 0.0004 * k, 0.0095); }   // la tache
    for (let k = 1; k <= 16; k++) if (!pose(0.004 * Math.sin(k * 0.7), -0.012 * k, k === 16 ? 0.007 : 0.0055 - 0.0001 * k, 0.0085)) break;            // la coulure
    if (L.length > G.length) G = L;
  }
  if (G.length < 8) return null;
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ color: S.couleur, roughness: S.poli, metalness: 0 }), G.length);
  const X = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1), rot = new THREE.Quaternion();
  G.forEach(([p, N, l, h], i) => m.setMatrixAt(i, X.compose(p, rot.setFromUnitVectors(Z, N), new THREE.Vector3(l, h, 0.0022))));
  m.receiveShadow = true; m.name = 'suintement'; m.userData.horsBoite = m.userData.sansRelief = true;
  return m;
}

// Repères des pièces : appelé par scene.js pendant la construction, avant la fusion du décor (les pièces ont encore leurs
// maillages). Pour chaque point de la fiche, on garde le nœud de la pièce (il suit le mât quand il bouge) et le centre de
// sa boîte dans le repère du nœud, plus la position monde à la construction en secours.
export function resoutReperes(ch, points) {
  const racines = [ch.cubex, ch.consoleGLB].filter(Boolean), sortie = {};
  if (!racines.length || !points) return sortie;
  ch.scene.updateMatrixWorld(true);
  const cherche = (depart, ref) => {   // premier descendant (en largeur) qui porte ce numéro de pièce
    const file = [...depart];
    while (file.length) { const o = file.shift(); for (const c of o.children) { if (c.userData.partRef === ref) return c; file.push(c); } }
    return null;
  };
  const b = new THREE.Box3();
  for (const [id, p] of Object.entries(points)) {
    let n = null, dep = racines;
    for (const ref of p.chemin) { n = cherche(dep, ref); if (!n) break; dep = [n]; }
    if (!n) { console.warn('entretien : pièce introuvable', id, p.chemin.join(' > ')); continue; }
    b.setFromObject(n); if (b.isEmpty()) continue;
    const monde = b.getCenter(new THREE.Vector3());
    sortie[id] = { noeud: n, local: n.worldToLocal(monde.clone()), monde, rayon: b.getSize(new THREE.Vector3()).length() / 2 };
    if (Object.values(SUINTE).some(s => s.point === id)) sortie[id].faces = faces(n, b);
  }
  return sortie;
}

/**
 * Nom d'un repère à l'écran : à droite de son disque ; s'il dépassait le bord, du côté où il y a le plus de place, sur
 * plusieurs lignes au besoin. x : milieu du disque ; W : largeur de l'écran ; long : longueur du nom sur une ligne.
 */
export function placeNom(x, W, long) {
  const droite = W - x - 26, gauche = x - 26, retourne = droite < long && gauche > droite;   // disque, écart et marge : 26 points
  const max = Math.max(80, Math.floor(retourne ? gauche : droite));
  return { gauche: retourne, max, lignes: Math.ceil(long / max) };
}

/**
 * Disques qui se recouvrent à l'écran : écartés juste assez pour qu'on voie et touche chacun. L : [{ x, y }], déplacés sur
 * place ; d : distance voulue entre deux centres ; W, H : écran. Chaque image repart de la place des pièces : rien ne dérive.
 */
export function ecarte(L, W, H, d = 33) {
  const bord = v => { v.x = Math.max(16, Math.min(W - 16, v.x)); v.y = Math.max(16, Math.min(H - 16, v.y)); };
  const dedans = L.map(v => v.x >= 16 && v.x <= W - 16 && v.y >= 16 && v.y <= H - 16);
  for (let tour = 0; tour < 24; tour++) {
    let bouge = false;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; let x = b.x - a.x, y = b.y - a.y; const l = Math.hypot(x, y);
      if (l >= d - 0.5) continue;
      if (l < 0.01) { x = 0; y = 1; } else { x /= l; y /= l; }   // même place exactement : l'un sous l'autre
      const k = (d - l) / 2; a.x -= x * k; a.y -= y * k; b.x += x * k; b.y += y * k; bouge = true;
      if (dedans[i]) bord(a); if (dedans[j]) bord(b);
    }
    if (!bouge) break;
  }
  return L;
}

/**
 * Regard (lacet, tangage) qui met le plus de points à l'écran, l'œil en q. points : positions (monde) ; champ : { fov, aspect,
 * W, H, haut, bas, cote } avec les marges de l'écran, en points, où un repère serait caché ou coupé. Renvoie { lacet, tangage, vus }.
 */
export function meilleurRegard(q, points, { fov, aspect, W, H, haut = 70, bas = 26, cote = 26 }) {
  const t = Math.tan(fov * Math.PI / 360), X = t * aspect * (1 - 2 * cote / W), Y0 = t * (1 - 2 * bas / H), Y1 = t * (1 - 2 * haut / H);
  const V = points.map((p, i) => ({ i, x: p.x - q.x, y: p.y - q.y, z: p.z - q.z })).filter(v => { const l = Math.hypot(v.x, v.y, v.z); return l > 1 && l < 6.5; });
  if (!V.length) return { lacet: 0, tangage: 0, vus: [] };
  const vus = (lacet, tangage) => {   // repère de la caméra : x à droite, y en haut, -z devant
    const cl = Math.cos(lacet), sl = Math.sin(lacet), ct = Math.cos(tangage), st = Math.sin(tangage), O = [];
    for (const v of V) { const x = v.x * cl - v.z * sl, z0 = v.x * sl + v.z * cl, y = v.y * ct + z0 * st, z = -v.y * st + z0 * ct; if (z < -0.1 && Math.abs(x) <= -z * X && y <= -z * Y1 && y >= z * Y0) O.push(v.i); }
    return O;
  };
  // on essaie de viser chaque point, chaque milieu de deux points, et de lever ou baisser les yeux
  const L = [...new Set(V.flatMap((a, i) => V.slice(i).map(b => { const m = { x: a.x / Math.hypot(a.x, a.z) + b.x / Math.hypot(b.x, b.z), z: a.z / Math.hypot(a.x, a.z) + b.z / Math.hypot(b.x, b.z) }; return Math.round(Math.atan2(-m.x, -m.z) * 20) / 20; })))];
  let m = null;
  for (const lacet of L) for (let tangage = 0.2; tangage > -0.85; tangage -= 0.1) { const O = vus(lacet, tangage), note = O.length - Math.abs(tangage) * 0.2; if (!m || note > m.note) m = { lacet, tangage, vus: O, note }; }
  // au milieu de ce qu'on voit, pas au bord
  let bon = [0, 0, 0]; const n = m.vus.length;
  for (let a = -0.3; a <= 0.301; a += 0.05) for (let b = -0.3; b <= 0.301; b += 0.05) if (m.tangage + b < 0.3 && m.tangage + b > -0.95 && vus(m.lacet + a, m.tangage + b).length === n) { bon[0] += a; bon[1] += b; bon[2]++; }
  if (bon[2]) { const l = m.lacet + bon[0] / bon[2], g = m.tangage + bon[1] / bon[2]; if (vus(l, g).length >= n) { m.lacet = l; m.tangage = g; m.vus = vus(l, g); } }
  return m;
}

export class Entretien {
  constructor(ch, ctl, { camera, toast, fiche, onMenu }) {
    Object.assign(this, { ch, ctl, camera, toast, fiche, onMenu });
    this.p = null; this.ouvert = false; this.marques = []; this.zoneChoisie = 'hydraulique';
    this.racine = $('#ent-marqueurs');
    // double toucher : sur une zone en cours, le second tombait sur « Recommencer à neuf » (fiche effacée) ; sur « Ligne suivante
    // ici », sur « Vérifié » de la ligne d'après ; dans la barre, « Remettre en service » devient « Voir la fiche remplie » sous le
    // doigt, et la question « Terminer… ? » s'ouvrait. Un écran neuf attend 0,4 s (js/pas-a-pas.js, attente)
    const { neuf, tropTot } = attente(); this.neuf = neuf;
    for (const s of ['#ent-choix', '#ent-carte', '#ent-fiche', '#ent-bilan', '#ent-hud']) $(s).addEventListener('click', e => { if (tropTot(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
    this.gardees = lisGardees(); this.montreZones();
    $('#ent-choix-fermer').onclick = () => { this.ferme(); this.onMenu?.(); };
    $('#ent-btn-fiche').onclick = () => this.montreFiche();
    $('#ent-btn-suite').onclick = () => this.suite();
    $('#ent-btn-terminer').onclick = () => this.termine();
    $('#ent-carte-fermer').onclick = () => this.fermeCarte();
    $('#ent-fiche-fermer').onclick = () => { $('#ent-fiche').hidden = true; this.ctl.actif = true; };
    $('#ent-fiche-terminer').onclick = () => { $('#ent-fiche-fermer').onclick(); this.termine(); };   // au téléphone, « Terminer » n'a pas de place dans la barre
    $('#ent-bilan-rejouer').onclick = () => { $('#ent-bilan').hidden = true; this.demarre(this.p.zone); };
    $('#ent-bilan-zones').onclick = () => { $('#ent-bilan').hidden = true; this.ouvre(); };
  }

  // huile et graisse des défauts tirés, sur leur pièce ; retirées quand la tournée est quittée
  montreDefauts() {
    for (const m of this.coulures || []) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); m.dispose(); }
    this.coulures = !this.p ? [] : this.p.taches.filter(t => SUINTE[t.id] && this.p.etats[t.id].defaut).map(t => coulure(this.ch.cubex, this.reperes[t.point], SUINTE[t.id])).filter(Boolean);
    for (const m of this.coulures) this.ch.scene.add(m);
  }

  // ---------------- fiches gardées ----------------
  /** Fiche en cours d'une zone (null si aucune ou si la fiche du jeu a changé depuis). */
  gardee(zone) { const o = this.gardees[zone], p = o ? reprend(this.fiche, copie(o)) : null; return p && vides(p) < p.taches.length ? p : null; }
  sauve() { const p = this.p; if (!p) return; this.gardees[p.zone] = copie(aGarder(p)); ecritGardees(this.gardees); }
  oublie(zone) { delete this.gardees[zone]; ecritGardees(this.gardees); }

  // ---------------- choix de la zone ----------------
  nomZone(zone) { return zone === 'tout' ? 'Fiche complète' : this.fiche.zones.find(z => z.id === zone).nom; }
  montreZones() {
    this.neuf();
    $('#ent-zones').innerHTML = [...this.fiche.zones, { id: 'tout', detail: 'Les cinq zones à la suite' }].map(z => {
      const p = this.gardee(z.id), n = tachesDe(this.fiche, z.id).length;
      return `<button class="sec" data-zone="${z.id}"><b>${esc(this.nomZone(z.id))}</b><small>${p ? `En cours : ${n - vides(p)} ligne${n - vides(p) > 1 ? 's' : ''} sur ${n}` : `${n} lignes · ${esc(z.detail)}`}</small></button>`;
    }).join('');
    for (const b of document.querySelectorAll('#ent-zones button')) b.onclick = () => this.choisitZone(b.dataset.zone);
  }
  // une fiche est en cours dans cette zone : la reprendre, ou en commencer une autre (on le demande avant d'effacer)
  choisitZone(zone) {
    const p = this.gardee(zone); if (!p) { this.demarre(zone); return; }
    this.neuf(); const n = p.taches.length - vides(p), s = n > 1 ? 's' : '';
    $('#ent-zones').innerHTML = `<button id="ent-reprendre"><b>Reprendre la fiche</b><small>${esc(this.nomZone(zone))} : ${n} ligne${s} faite${s} sur ${p.taches.length}</small></button>
      <button class="sec" id="ent-neuf"><b>Recommencer à neuf</b><small>${n > 1 ? `Les ${n} réponses sont effacées` : 'La réponse est effacée'}</small></button><button class="sec" id="ent-autre"><b>Autre zone</b><small>La fiche reste gardée</small></button>`;
    $('#ent-reprendre').onclick = () => this.demarre(zone, p);
    $('#ent-neuf').onclick = () => this.demarre(zone);
    $('#ent-autre').onclick = () => this.montreZones();
    $('#ent-reprendre').focus();
  }
  ouvre() {
    this.ouvert = true; this.p = null; this.videMarques(); this.montreDefauts(); this.montreZones();
    $('#accueil').hidden = true; $('#ent-hud').hidden = true; $('#ent-choix').hidden = false; this.ctl.actif = false;
  }

  ferme() {
    if (this.gardee(this.p?.zone)) this.toast('Fiche gardée dans cet appareil : « Entretien mensuel » la reprend où vous l\'avez laissée.', 4200);
    this.ouvert = false; this.p = null; this.videMarques(); this.montreDefauts();
    for (const s of ['#ent-choix', '#ent-hud', '#ent-carte', '#ent-fiche', '#ent-bilan']) $(s).hidden = true;
  }

  // p : fiche gardée à reprendre ; sinon, une fiche neuve
  demarre(zone, p = null) {
    this.repondu = false;
    this.p = p || tirePartie(this.fiche, zone);
    this.sauve();
    this.reperes = this.ch.reperesEntretien || {};
    this.montreDefauts();
    $('#ent-choix').hidden = true; $('#ent-hud').hidden = false;
    $('#ent-zone').textContent = this.nomZone(zone);
    this.majPhase(true);
    this.ctl.actif = true;
    if (p) this.toast('Fiche reprise où vous l\'aviez laissée. Touchez un repère jaune ou un cadenas rouge.', 4200);
    else this.carteAvant();
  }

  // Avant les essais : le train de tiges sort du trou, sinon le mât ne bouge pas (js/pilotage.js le refuse) ; avant l'arrêt,
  // le mât est appuyé et les tables ouvertes : une fois le courant coupé, plus rien ne bouge.
  carteAvant() {
    const A = this.fiche.avant, dit = () => this.toast(this.p?.phase === 'marche'
      ? 'Essais foreuse en marche : touchez un repère jaune. Personne à moins de 1,5 m du mât pendant les essais.'
      : 'Cadenassez d\'abord les énergies : touchez les cadenas rouges. À vous de choisir l\'ordre.', 5200);
    if (!A) { dit(); return; }
    this.ouvreCarte(`<div class="ent-tete"><span>${esc(this.nomZone(this.p.zone))}</span></div><h2>${esc(fr(A.titre))}</h2>
      <section><h3>Dans l'ordre</h3><ol style="margin:0;padding-left:22px">${A.gestes.map(g => `<li style="margin:6px 0">${esc(fr(g))}</li>`).join('')}</ol></section>
      <section><h3>Pourquoi</h3><p>${esc(fr(A.pourquoi))}</p></section>
      <div class="pied"><button id="ent-commencer">${this.p.phase === 'marche' ? 'Commencer les essais' : 'Commencer'}</button></div>`);
    $('#ent-commencer').onclick = () => { this.fermeCarte(); dit(); };
    $('#ent-commencer').focus({ preventScroll: true });   // au téléphone, la carte défilait jusqu'au bouton : on ne voyait ni le titre ni les gestes
  }

  // ---------------- repères à l'écran ----------------
  videMarques() { this.marques = []; if (this.racine) this.racine.innerHTML = ''; }

  // repères de la phase en cours : un par pièce (ses lignes restantes), ou un cadenas par énergie
  majMarques() {
    this.videMarques();
    const p = this.p; if (!p) return;
    if (p.phase === 'cadenassage' || p.phase === 'remise') {   // pas de numéro : l'ordre est à trouver
      const [liste, faits] = this.gestes();
      for (const e of liste) if (!faits[e.id]) this.ajoute({ type: 'energie', id: e.id, point: e.point, nom: e.nom });
    } else {
      const parPoint = new Map();
      for (const t of restantes(p, p.phase)) { if (!parPoint.has(t.point)) parPoint.set(t.point, []); parPoint.get(t.point).push(t); }
      let i = 0;
      for (const [point, L] of parPoint) this.ajoute({ type: 'point', id: point, point, num: ++i, nom: this.fiche.points[point].nom, n: L.length });
    }
    // deux repères sur la même pièce (énergie hydraulique et essai à la console) : le second est décalé à l'écran
    const vus = new Map(); for (const m of this.marques) { const k = m.point; m.decale = vus.get(k) || 0; vus.set(k, m.decale + 1); }
  }

  // gestes de la phase (cadenassage ou remise en service) et ceux déjà faits
  gestes() { const p = this.p; return p.phase === 'remise' ? [this.fiche.remise, p.remise] : [this.fiche.energies, p.energies]; }

  ajoute(m) {
    const r = this.reperes[m.point];
    if (!r) return;
    const el = document.createElement('div');
    el.className = 'ent-marque ' + (m.type === 'energie' ? 'energie' : 'point');
    el.innerHTML = m.type === 'energie'
      ? `<i><svg viewBox="0 0 20 22" aria-hidden="true"><rect x="3" y="9" width="14" height="11" rx="2" fill="currentColor"/><path d="M6 9V6a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg></i><span>${esc(m.nom)}</span>`
      : `<i>${m.num}</i><span>${esc(m.nom)}${m.n > 1 ? ` · ${m.n}` : ''}</span>`;
    this.racine.appendChild(el);
    this.marques.push({ ...m, el, r, ecran: new THREE.Vector2(), vu: false, largeur: el.querySelector('span').textContent.length * 7.2 + 24 });
  }

  position(r) { return r.noeud.parent ? r.noeud.localToWorld(r.local.clone()) : r.monde.clone(); }

  // à chaque image : les repères suivent leur pièce à l'écran (au travers de la machine : on voit où est la pièce)
  maj() {
    if (!this.p || !this.marques.length) return;
    const W = innerWidth, H = innerHeight, cam = this.camera.position, ouvert = !$('#ent-carte').hidden || !$('#ent-fiche').hidden;
    this.racine.hidden = ouvert;
    for (const m of this.marques) {
      const w = this.position(m.r), s = w.project(this.camera);
      m.d = this.position(m.r).distanceTo(cam);
      m.vu = s.z < 1 && Math.abs(s.x) < 1.1 && Math.abs(s.y) < 1.1 && m.d < 16;
      m.ecran.set((s.x + 1) / 2 * W, (1 - s.y) / 2 * H + m.decale * 34);   // 34 : les deux étiquettes tiennent l'une sous l'autre
      m.el.style.display = m.vu ? '' : 'none'; m.px = m.ecran.x; m.py = m.ecran.y;
    }
    ecarte(this.marques.filter(m => m.vu).map(m => m.ecran), W, H);   // pièces voisines : un disque n'en cache plus un autre
    for (const m of this.marques) {
      if (!m.vu) continue;
      const x = m.px - m.ecran.x, y = m.py - m.ecran.y, l = Math.hypot(x, y);   // disque écarté : un trait le relie à sa pièce
      m.el.style.setProperty('--trait', l > 17 ? (l - 15).toFixed(1) + 'px' : '0px'); m.el.style.setProperty('--angle', Math.atan2(y, x).toFixed(3) + 'rad');
      const n = m.place = placeNom(m.ecran.x, W, m.largeur), nom = m.el.lastElementChild;
      m.el.classList.toggle('gauche', n.gauche); m.el.classList.toggle('plie', n.lignes > 1);
      if (nom.style.maxWidth !== n.max + 'px') nom.style.maxWidth = n.max + 'px';
      m.el.style.transform = `translate(${m.ecran.x.toFixed(1)}px, ${m.ecran.y.toFixed(1)}px)${n.gauche ? ' translateX(calc(30px - 100%))' : ''}`;
    }
    // étiquettes : la plus proche d'abord ; une étiquette qui chevaucherait un autre nom ou un autre numéro reste cachée
    // (le nom se lit alors en visant le repère)
    const poses = [], vus = this.marques.filter(m => m.vu).sort((a, b) => a.d - b.d);
    for (const m of vus) {
      const { gauche, max, lignes } = m.place, l = Math.min(max, m.largeur), h = Math.max(16, 8 * lignes + 4);
      const r = { x0: m.ecran.x - (gauche ? 22 + l : 16), x1: m.ecran.x + (gauche ? 16 : 22 + l), y0: m.ecran.y - h, y1: m.ecran.y + h };
      const libre = m.d < 9 && !poses.some(q => r.x0 < q.x1 && q.x0 < r.x1 && r.y0 < q.y1 && q.y0 < r.y1)
        && !vus.some(({ ecran: e }) => e !== m.ecran && r.x0 < e.x + 10 && e.x - 10 < r.x1 && r.y0 < e.y + 10 && e.y - 10 < r.y1);
      m.el.classList.toggle('loin', !libre);
      poses.push(libre ? r : { x0: m.ecran.x - 16, x1: m.ecran.x + 16, y0: m.ecran.y - 16, y1: m.ecran.y + 16 });
    }
  }

  // repère le plus proche d'un point de l'écran (clic, toucher, centre de l'écran quand la souris est verrouillée)
  vise(x, y, rayon = 34) {
    let meilleur = null, dm = rayon;
    for (const m of this.marques) { if (!m.vu) continue; const d = Math.hypot(m.ecran.x - x, m.ecran.y - y); if (d < dm) { dm = d; meilleur = m; } }
    return meilleur;
  }

  survol(x, y) { const m = this.vise(x, y); for (const k of this.marques) k.el.classList.toggle('survol', k === m); return m; }

  choisit(x, y) {
    if (!this.p) return false;
    const m = this.vise(x, y); if (!m) return false;
    if (m.type === 'energie') this.carteEnergie(m.id); else this.carteTache(restantes(this.p, this.p.phase).find(t => t.point === m.point));
    return true;
  }

  /** Repère entier à l'écran, sous la barre du haut. */
  entier({ vu, ecran: e }) { return vu && e.x > 16 && e.x < innerWidth - 16 && e.y > 60 && e.y < innerHeight - 16; }

  // ---------------- regard vers la zone ----------------
  // Postes possibles le long des deux parois et aux deux bouts de la foreuse ; on garde celui d'où l'on voit le plus de
  // repères de la phase à l'écran, à une distance de travail, avec le moins d'obstacles devant (rayons sur le décor).
  // Le champ compte en hauteur aussi : le cadenas de la console tombait sous le bas de l'écran, à toutes les tailles.
  // siMieux : on ne bouge que si l'on en voit plus que d'où l'on est.
  vers(points, siMieux = false) {
    const P = points.map(id => this.reperes[id]).filter(Boolean).map(r => this.position(r));
    if (!P.length) return;
    const B = this.ctl.bornes || { xmin: -1e9, xmax: 1e9, zmin: -2.45, zmax: 2.45 }, oeil = this.ctl.oeil;
    const c = P.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(P.length);
    const xs = P.map(v => v.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const zb = [B.zmin + 0.15, B.zmax - 0.15], cands = [];
    for (const z of zb) for (const dx of [-2.6, -1.6, -0.6, 0.6, 1.6, 2.6]) cands.push(new THREE.Vector3(c.x + dx, oeil, z));
    for (const x of [x0 - 3.6, x0 - 2.4, x1 + 2.4, x1 + 3.6]) for (const z of [-1, 0, 1]) cands.push(new THREE.Vector3(x, oeil, z));
    // obstacles : tout le décor visible sauf la foreuse elle-même (les repères sont dedans) ; champ selon l'écran, sans la
    // barre du haut ni le bord du bas (deux énergies au même endroit : la seconde est 34 points plus bas)
    const ray = new THREE.Raycaster(), d = new THREE.Vector3(), decor = [];
    const ramasse = o => { if (o === this.ch.cubex || !o.visible) return; if (o.isMesh) decor.push(o); for (const e of o.children) ramasse(e); };
    ramasse(this.ch.scene);
    const champ = { fov: this.camera.fov, aspect: this.camera.aspect, W: innerWidth, H: innerHeight, bas: 26 + 34 * Math.max(0, ...this.marques.map(m => m.decale)) };
    const solides = this.ch.solides || [], postes = [];
    for (const q of cands) {
      if (q.x < B.xmin || q.x > B.xmax || solides.some(b => enfonce(b, q.x, q.z, 0.2) > 0)) continue;   // pas dans une machine
      const r = meilleurRegard(q, P, champ); postes.push({ q, r, score: 3 * r.vus.length - c.distanceTo(q) * 0.05 - Math.abs(r.tangage) * 0.5 });
    }
    // le plus de repères d'abord ; les rayons (lents) seulement pour les postes qui peuvent encore l'emporter
    let meilleur = null;
    for (const p of postes.sort((a, b) => b.score - a.score)) {
      if (meilleur && p.score <= meilleur.score) break;
      for (const i of p.r.vus) { d.copy(P[i]).sub(p.q); ray.far = d.length(); ray.set(p.q, d.normalize()); if (decor.some(o => ray.intersectObject(o, false).length)) p.score -= 2; }
      if (!meilleur || p.score > meilleur.score) meilleur = p;
    }
    if (!meilleur || siMieux && meilleur.r.vus.length <= this.marques.filter(m => this.entier(m)).length) return;
    this.ctl.place(meilleur.q.x, meilleur.q.z, meilleur.r.lacet, meilleur.r.tangage);
  }

  // ---------------- phase ----------------
  majPhase(regarder) {
    const p = this.p; this.sauve();
    if (p.phase !== 'marche') this.arreteForeuse();
    const nom = { marche: 'Essais foreuse en marche', cadenassage: 'Cadenassage des énergies', arret: 'Inspection foreuse cadenassée', remise: 'Remise en service' }[p.phase];
    const geste = p.phase === 'cadenassage' || p.phase === 'remise', [liste, faits] = this.gestes();
    const reste = geste ? liste.filter(e => !faits[e.id]).length : restantes(p, p.phase).length;
    const total = geste ? liste.length : dePhase(p, p.phase).length;
    $('#ent-phase').textContent = `${nom} · ${total - reste} / ${total}`;
    const suite = $('#ent-btn-suite');
    suite.hidden = p.phase === 'cadenassage';
    suite.textContent = { marche: 'Arrêter et cadenasser', arret: 'Remettre en service' }[p.phase] || 'Voir la fiche remplie';
    suite.classList.toggle('pret', reste === 0);
    this.majMarques();
    // un cadenas qui reste est hors de l'écran (téléphone debout) : on se tourne pour en voir plus, si c'est possible
    let siMieux = false;
    if (geste && this.marques.length && !regarder) { this.maj(); regarder = siMieux = !this.marques.every(m => this.entier(m)); }
    if (regarder) this.vers(geste ? liste.filter(e => !faits[e.id]).map(e => e.point) : [...new Set(restantes(p, p.phase).map(t => t.point))], siMieux);
  }

  // essais finis : le groupe hydraulique démarré à la console s'arrête (il tournait encore, et s'entendait, une fois la foreuse
  // « cadenassée »), l'air et l'eau se ferment. De retour à la console, on le redémarre.
  arreteForeuse() {
    const P = this.ch.pilote; if (!P) return;
    P.arrete(); for (const id of P.ouverts()) P.s[id] = false;
  }

  suite() {
    const p = this.p; this.neuf();
    if (p.phase === 'marche') {
      const r = restantes(p, 'marche').length;
      finitEssais(p); this.majPhase(true);
      this.toast((r ? `${r} essai${r > 1 ? 's' : ''} laissé${r > 1 ? 's' : ''} vide${r > 1 ? 's' : ''}. ` : '') + 'Mât appuyé, tables ouvertes, foreuse arrêtée : cadenassez chaque énergie. À vous de choisir l\'ordre.', 5200);
    } else if (p.phase === 'arret') {
      const r = restantes(p, 'arret').length;
      finitInspection(p); this.majPhase(true);
      this.toast((r ? `${r} ligne${r > 1 ? 's' : ''} laissée${r > 1 ? 's' : ''} vide${r > 1 ? 's' : ''}. ` : '') + 'La foreuse est encore cadenassée : remettez-la en service, dans le bon ordre.', 4800);
    } else this.termine();
  }
  // des lignes sont sans réponse, ou la foreuse est encore cadenassée : on demande avant de corriger, la fiche ne se rouvre pas après
  termine() {
    const n = this.p ? vides(this.p) : 0, pose = !!this.p?.energies.electricite && !this.p.remise.cadenas; if (!n && !pose) { this.montreBilan(); return; }
    const titre = [n && `avec ${n} ligne${n > 1 ? 's' : ''} sans réponse`, pose && 'en laissant votre cadenas sur la foreuse'].filter(Boolean).join(' et ');
    this.ouvreCarte(`<div class="ent-tete"><span>${esc(this.nomZone(this.p.zone))}</span></div><h2>Terminer ${titre} ?</h2>
      <section><p>La fiche est corrigée tout de suite et ne se rouvre pas après. Pour la finir plus tard, touchez « Menu » : elle est gardée.</p></section>
      <div class="pied"><button class="sec" id="ent-finir">Terminer et corriger</button><button id="ent-rester">Continuer la fiche</button></div>`);
    $('#ent-finir').onclick = () => this.montreBilan(); $('#ent-rester').onclick = () => this.fermeCarte();
  }

  // ---------------- cartes ----------------
  ouvreCarte(html, classe = '') {
    this.neuf(); $('#ent-carte-contenu').innerHTML = html; $('#ent-carte').className = classe; $('#ent-carte').hidden = false; this.ctl.actif = false;
    this.racine.hidden = true;
    // une carte s'ouvre par le haut, titre visible. « Ligne suivante ici » remplace la carte sans la fermer : js/interface.js ne
    // voit rien, elle gardait le défilement de la ligne d'avant, et le focus s'en allait avec son bouton
    const P = $('#ent-carte .panneau'); P.scrollTop = 0; if (document.activeElement === document.body) P.focus({ preventScroll: true });
  }
  fermeCarte() {
    $('#ent-carte').hidden = true; this.ctl.actif = true;
    // fermée par ✕ après une réponse : le compte et les repères suivent quand même (le repère d'une pièce finie restait)
    if (this.p && this.repondu) { this.repondu = false; this.majPhase(false); this.finPhase(); }
  }

  lexique(t) {
    if (!t.lexique?.length) return '';
    return `<div class="ent-mots">${t.lexique.map(m => `<button class="sec ent-mot" data-mot="${esc(m)}">${esc(m)}</button>`).join('')}<p class="ent-def" hidden></p></div>`;
  }
  brancheLexique() {
    for (const b of document.querySelectorAll('#ent-carte .ent-mot')) b.onclick = () => {
      const p = $('#ent-carte .ent-def'), m = b.dataset.mot, ouvert = !p.hidden && p.dataset.mot === m;
      p.hidden = ouvert; p.dataset.mot = m; p.innerHTML = `<b>${esc(m)} :</b> ${esc(fr(this.fiche.lexique[m]))}`;
      for (const x of document.querySelectorAll('#ent-carte .ent-mot')) x.classList.toggle('actif', !ouvert && x === b);
    };
  }

  // cadenas à poser, ou geste de la remise en service : un mauvais ordre est refusé avec sa raison (et compté au bilan)
  carteEnergie(id) {
    const p = this.p, remise = p.phase === 'remise', [liste, faits] = this.gestes(), e = liste.find(x => x.id === id);
    this.ouvreCarte(`
      <div class="ent-tete energie"><span>${remise ? 'Remise en service' : 'Cadenassage'} · ${liste.filter(x => faits[x.id]).length} sur ${liste.length} faits</span><span>${esc(this.fiche.points[e.point].nom)}</span></div>
      <h2>${esc(e.nom)}</h2>
      <section><h3>Le geste</h3><p>${esc(fr(e.geste))}</p></section>
      <section><h3>Pourquoi</h3><p>${esc(fr(e.pourquoi))}</p></section>
      <section class="ent-verdict faux" id="ent-refus" role="alert" hidden><h3>Pas encore</h3><p id="ent-refus-txt"></p></section>
      <div class="pied"><button class="sec" id="ent-annule">Plus tard</button><button id="ent-cadenasse">${esc(fr(e.bouton || (id === 'essai' ? 'Essai fait : rien ne démarre' : 'Cadenas posé')))}</button></div>`, 'energie');
    $('#ent-annule').onclick = () => this.fermeCarte();
    $('#ent-cadenasse').onclick = () => {
      const r = (remise ? remet : cadenasse)(this.fiche, p, id); this.sauve();
      if (!r.ok && r.avant) {   // le refus s'écrit dans la carte : en message bref, il passait derrière elle au téléphone
        $('#ent-refus-txt').textContent = fr(remise ? r.avant.refus : r.raison === 'essai-trop-tot' ? 'L\'essai de démarrage vient en dernier : il prouve que toutes les énergies sont coupées.'
          : `D'abord « ${r.avant.nom} ». Tant que le disjoncteur n'est pas à OFF et cadenassé, le moteur peut repartir.`);
        this.neuf(); const refus = $('#ent-refus'); refus.hidden = false; refus.scrollIntoView?.({ block: 'nearest' }); return;
      }
      this.fermeCarte(); this.majPhase(!!r.fini && !remise);
      if (r.fini) this.toast(remise ? 'Foreuse remise en service. Touchez « Voir la fiche remplie ».' : 'Foreuse cadenassée. Inspection : touchez un repère jaune.', 4200);
    };
  }

  carteTache(t) {
    if (!t) return;
    const p = this.p, e = p.etats[t.id], L = restantes(p, p.phase).filter(x => x.point === t.point);
    const tete = `<div class="ent-tete"><span>${esc(this.fiche.zones.find(z => z.id === t.zone).nom)} · ${esc(this.fiche.points[t.point].nom)}</span>${L.length > 1 ? `<span>${L.indexOf(t) + 1} / ${L.length} ici</span>` : ''}</div>
      <p class="ent-ligne">Ligne de la fiche</p><h2>${esc(fr(t.texte))}</h2>${t.spec && t.type !== 'changer' ? `<p class="ent-spec">Spec OEM : <b>${esc(specDe(t))}</b></p>` : ''}${this.lexique(t)}`;
    let corps = '';
    if (t.type === 'inspecter') {
      corps = t.essai
        ? `<section class="ent-constat"><h3>Essai</h3><button id="ent-essai">${esc(t.essai)}</button><p id="ent-vu" hidden>${esc(fr(constat(t, e)))}</p>${t.precision ? `<p style="margin-top:8px;font-size:14px;color:var(--doux)">${esc(fr(t.precision))}</p>` : ''}</section>`
        : `<section class="ent-constat"><h3>Ce que vous constatez</h3><p id="ent-vu">${esc(fr(constat(t, e)))}</p></section>`;
      corps += `<div class="pied ent-juge"${t.essai ? ' hidden' : ''}><button class="ent-afaire" data-r="afaire">À faire</button><button class="ent-verifie" data-r="verifie">Vérifié</button></div>`;
    } else if (t.type === 'regler') {
      corps = `<section class="ent-reglage"><h3>Cadran</h3><div class="ent-cadran">${this.cadran(t, e)}</div>
        <div class="ent-vis"><button class="sec" data-s="-1" aria-label="Desserrer la vis de réglage">−</button><span>Vis de réglage</span><button class="sec" data-s="1" aria-label="Serrer la vis de réglage">+</button></div></section>
        <div class="pied"><button class="ent-verifie" id="ent-valide">Valider la lecture</button></div>`;
    } else {
      corps = `<section><h3>${esc(fr(t.question))}</h3><div class="ent-choix">${e.choix.map(c => `<button class="sec" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div></section>`;
    }
    this.ouvreCarte(tete + corps + '<div id="ent-retour"></div>');
    this.brancheLexique();
    const verdict = (v, texte) => {
      this.repondu = true; this.sauve(); this.neuf();
      const suivante = restantes(p, p.phase).find(x => x.point === t.point);
      $('#ent-retour').innerHTML = `<section class="ent-verdict ${v.juste ? 'juste' : 'faux'}"><h3>${v.juste ? 'Juste' : 'À revoir'}</h3><p>${texte}</p></section>
        <div class="pied"><button id="ent-suivant">${suivante ? 'Ligne suivante ici' : 'Continuer'}</button></div>`;
      for (const b of document.querySelectorAll('#ent-carte .ent-juge button, #ent-carte .ent-vis button, #ent-valide, #ent-carte .ent-choix button')) b.disabled = true;
      $('#ent-suivant').onclick = () => { this.fermeCarte(); if (suivante) this.carteTache(suivante); };
      $('#ent-suivant').focus();
    };
    if (t.type === 'inspecter') {
      if (t.essai) $('#ent-essai').onclick = () => { $('#ent-vu').hidden = false; $('#ent-essai').disabled = true; $('#ent-carte .ent-juge').hidden = false; };
      for (const b of document.querySelectorAll('#ent-carte .ent-juge button')) b.onclick = () => {
        const v = repond(t, e, b.dataset.r);
        verdict(v, e.defaut ? `C'est un défaut : ligne à cocher « À faire ». Note attendue : ${esc(fr(v.note))}`
          : `Rien d'anormal : ligne à cocher « Vérifié ».${b.dataset.r === 'afaire' ? ' Une fausse alerte immobilise la foreuse pour rien.' : ''}`);
      };
    } else if (t.type === 'regler') {
      for (const b of document.querySelectorAll('#ent-carte .ent-vis button')) b.onclick = () => { tourneVis(t, e, +b.dataset.s); $('#ent-carte .ent-cadran').innerHTML = this.cadran(t, e); };
      $('#ent-valide').onclick = () => {
        const v = repond(t, e, null), u = t.reglage.unite;
        verdict(v, v.juste ? (e.valeur !== e.lu ? `Lu ${fmt(e.lu)} ${u} : ${enSpec(t.reglage, e.lu) ? 'déjà dans la spec' : 'hors spec'}. Réglé à ${fmt(e.valeur)} ${u}, dans la spec (${esc(t.spec)}).` : `Lecture dans la spec (${esc(t.spec)}).`)
          : `${fmt(e.valeur)} ${u} : hors spec, ${ecartSpec(t.reglage, e.valeur)}. Spec : ${esc(specDe(t))}. Il fallait tourner la vis jusqu'à la zone verte avant de valider.`);
      };
    } else {
      for (const b of document.querySelectorAll('#ent-carte .ent-choix button')) b.onclick = () => {
        const v = repond(t, e, b.dataset.c);
        // la réponse dit à quoi sert ce qu'on a touché et où le lire, et elle reste à l'écran
        const c = b.dataset.c, dit = t.non?.[c] || (this.fiche.pieces[c] ? `c'est ${this.fiche.pieces[c]}` : 'ce n\'est pas le bon choix');
        if (!v.juste) { this.sauve(); this.neuf(); b.classList.add('faux'); b.disabled = true; $('#ent-retour').innerHTML = `<section class="ent-verdict faux"><h3>Pas ici</h3><p>${esc(fr(`${c} : ${dit}. Essayez encore.`))}</p></section>`; $('#ent-retour').scrollIntoView?.({ block: 'nearest' }); return; }
        b.classList.add('juste');
        verdict({ juste: e.reponse.juste }, `${esc(fr(`${t.choix[0]} : c'est la bonne réponse${e.reponse.juste ? '' : ', mais pas du premier coup'}.`))}</p><p style="margin-top:8px"><b>À quoi ça sert :</b> ${esc(fr(t.sert))}</p><p style="margin-top:8px"><b>Où le lire :</b> ${esc(fr(t.lire))}`);
      };
    }
  }

  finPhase() {
    const p = this.p;
    if (restantes(p, p.phase).length) return;
    if (p.phase === 'marche') this.toast('Essais en marche terminés. Touchez « Arrêter et cadenasser ».', 4200);
    else if (p.phase === 'arret') this.toast('Toutes les lignes sont faites. Touchez « Remettre en service ».', 4200);
  }

  // cadran : arc de 270°, zone verte de la spec, aiguille sur la valeur
  cadran(t, e) {
    const r = t.reglage, A0 = -225, A1 = 45, ang = v => (A0 + (A1 - A0) * Math.min(1, Math.max(0, v / r.echelle))) * Math.PI / 180;
    const pt = (v, R) => [60 + R * Math.cos(ang(v)), 60 + R * Math.sin(ang(v))].map(x => x.toFixed(2));
    const arc = (a, b, R) => { const [x0, y0] = pt(a, R), [x1, y1] = pt(b, R), grand = (b - a) / r.echelle * 270 > 180 ? 1 : 0; return `M${x0} ${y0}A${R} ${R} 0 ${grand} 1 ${x1} ${y1}`; };
    const lo = r.cible !== undefined ? r.cible - r.tol : (r.min ?? r.pas), hi = r.cible !== undefined ? r.cible + r.tol : (r.max ?? r.echelle);
    const n = 10, ticks = Array.from({ length: n + 1 }, (_, i) => { const v = r.echelle * i / n, [a, b] = pt(v, 50), [c, d] = pt(v, 44), [tx, ty] = pt(v, 35);
      return `<path d="M${a} ${b}L${c} ${d}"/>${i % 2 === 0 ? `<text x="${tx}" y="${ty}">${fmt(v)}</text>` : ''}`; }).join('');
    const [nx, ny] = pt(e.valeur, 44), ok = enSpec(r, e.valeur);
    return `<svg viewBox="0 0 120 112" role="img" aria-label="Cadran : ${fmt(e.valeur)} ${r.unite}">
      <circle cx="60" cy="60" r="56" class="fond"/><path d="${arc(0, r.echelle, 50)}" class="piste"/><path d="${arc(Math.max(0, lo), Math.min(r.echelle, hi), 50)}" class="spec"/>
      <g class="ticks">${ticks}</g><path d="M60 60L${nx} ${ny}" class="aiguille"/><circle cx="60" cy="60" r="4" class="axe"/>
      <text x="60" y="86" class="val ${ok ? 'ok' : 'hors'}">${fmt(e.valeur)}</text><text x="60" y="97" class="unite">${r.unite}</text></svg>`;
  }

  // ---------------- fiche en cours et bilan ----------------
  tableau(lignes, corrige) {
    const zones = this.fiche.zones.filter(z => lignes.some(l => l.t.zone === z.id));
    return zones.map(z => `<h3>${esc(z.nom)}</h3><table class="ent-table"><thead><tr><th>Tâche d'entretien</th><th>Spec OEM</th><th>Vérifié</th><th>À faire</th><th>Notes</th></tr></thead><tbody>${
      lignes.filter(l => l.t.zone === z.id).map(({ t, e }) => {
        const r = e.reponse, cl = !corrige || !r ? '' : r.juste ? 'juste' : 'faux';
        let note = r?.note || '';
        if (corrige && e.defaut && t.type === 'inspecter' && r?.choix !== 'afaire') note = `Défaut manqué : ${t.defauts[e.variante].note}`;
        if (corrige && r && !r.juste && t.type === 'changer') note += `. Où le lire : ${t.lire}`;
        if (corrige && !r) note = e.defaut ? `Non faite. Défaut : ${t.type === 'inspecter' ? t.defauts[e.variante].note : 'lecture hors spec'}` : 'Non faite';
        // la note deux fois : en colonne, ou sous la tâche au téléphone ; index.html n'en montre qu'une
        return `<tr class="${cl}"><td>${esc(fr(t.texte))}${note ? `<small class="ent-note">${esc(fr(note))}</small>` : ''}</td><td>${esc(specDe(t))}</td><td class="c">${r?.choix === 'verifie' ? '✓' : ''}</td><td class="c">${r?.choix === 'afaire' ? '✓' : ''}</td><td>${esc(fr(note))}</td></tr>`;
      }).join('')}</tbody></table>`).join('');
  }

  montreFiche() {
    const p = this.p; if (!p) return;
    this.neuf(); $('#ent-fiche-contenu').innerHTML = `<h2>Fiche en cours</h2><p class="aide">Les lignes cochées jusqu'ici. La correction vient à la fin.</p>${this.tableau(bilan(p).lignes, false)}`;
    $('#ent-fiche').hidden = false; this.ctl.actif = false;
  }

  montreBilan() {
    const p = this.p; if (!p) return;
    this.neuf(); this.oublie(p.zone);   // corrigée : elle ne se reprend plus
    const b = bilan(p), date = new Date().toLocaleDateString('fr-CA'), s = n => n > 1 ? 's' : '', ordre = bonOrdre(this.fiche, p);
    const puces = L => L.length ? `<ul style="margin:6px 0 0;padding-left:20px">${L.map(t => `<li>${esc(fr(t))}</li>`).join('')}</ul>` : '';
    const revoir = (titre, L) => L.length ? `<div class="ent-alerte" style="margin:1em 0">${fr(titre + ' :')}${puces(L.map(l => l.t.texte))}</div>` : '';
    const cadenas = !p.energies.electricite ? 'Foreuse jamais cadenassée : l\'inspection se fait énergies coupées et cadenassées.'
      : `${enService(this.fiche, p) ? 'Foreuse remise en service.' : p.remise.cadenas ? 'Cadenas retiré, mais les énergies ne sont pas remises.' : 'Votre cadenas est encore sur la foreuse : personne ne peut la remettre en service.'} ${p.refus ? `${p.refus} geste${s(p.refus)} dans le mauvais ordre.` : 'Aucun geste dans le mauvais ordre.'}`;
    $('#ent-bilan-contenu').innerHTML = `
      <div class="ent-entete"><div><b>Programme d'entretien mensuel</b><span>Foreuse ITH · Machines Roger International</span></div>
        <dl><dt>Unité</dt><dd>Cubex MRI 5200</dd><dt>Date</dt><dd>${date}</dd></dl></div>
      <div class="score"><b>${b.justes} / ${b.total}</b> lignes justes<br><span>${b.faites} ligne${s(b.faites)} faite${s(b.faites)} sur ${b.total} · ${b.defauts} défaut${b.defauts > 1 ? 's' : ''} caché${b.defauts > 1 ? 's' : ''}, ${b.defauts - b.manques.length} trouvé${b.defauts - b.manques.length > 1 ? 's' : ''} · ${b.faussesAlertes.length} fausse${b.faussesAlertes.length > 1 ? 's' : ''} alerte${b.faussesAlertes.length > 1 ? 's' : ''}</span></div>
      <div class="${enService(this.fiche, p) && !p.refus ? 'aide' : 'ent-alerte'}" style="margin:1em 0">Cadenassage : ${esc(fr(cadenas))}${puces(ordre)}</div>
      ${revoir('Défauts manqués', b.manques)}${revoir('Fausses alertes, il n\'y avait rien d\'anormal', b.faussesAlertes)}${revoir('Pièces et réglages à revoir', b.ratees)}
      ${this.tableau(b.lignes, true)}`;
    for (const s of ['#ent-carte', '#ent-fiche', '#ent-hud']) $(s).hidden = true;
    this.videMarques(); $('#ent-bilan').hidden = false; this.ctl.actif = false;
  }
}
