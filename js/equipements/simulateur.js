// simulateur.js (v60) : « Simuler les équipements ». Panneau de commande de chaque équipement du chantier (compresseur
// R-55, surcompresseur R-55 Booster), cadrans et voyants vivants, scénarios notés, « Que faire ? » et mode démonstration
// (le jeu prend les commandes et montre chaque geste du doigt, comme la formation du simulateur DU).
// Simulation continue : les machines gardent leur état (pression, température, cadenas) quand on ferme le panneau,
// change de mode ou de machine ; rien n'apparaît ni ne disparaît dans la scène.
import * as THREE from '../../vendor/three.module.min.js';
import { MACHINES, etapeCourante, majEnv as majEnvMachines } from './machines.js';
import { boite } from '../amenagement.js';
import { attente } from '../pas-a-pas.js';
import { fr } from '../typo.js';

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = fr(txt); return e; };
const val = (x, s) => typeof x === 'function' ? x(s) : x;
const CLE_SCORES = 'chantierCubex.scoresEquipements.v1';

export function installeEquipements(ch, ctl, am, { camera, toast, onMenu, majOmbres }) {
  const etats = Object.fromEntries(MACHINES.map(M => [M.id, M.etat0()]));
  const parId = Object.fromEntries(MACHINES.map(M => [M.id, M]));
  const present = M => am.presents(M.type).length > 0;
  const racine = M => am.presents(M.type)[0]?.racine;
  let ouvert = false, courant = MACHINES[0], scen = null, demo = null, accel = 1;
  const scores = (() => { try { return JSON.parse(localStorage.getItem(CLE_SCORES)) || {}; } catch (_) { return {}; } })();

  // ---------------------------------------------------------------- couplage entre machines (ligne d'air)
  const env = { alarme: (M, t) => { toast('⚠ ' + M.nom + ' : ' + t, 4600); if (scen?.M === M) note(); } };
  function majEnv() {
    // la Cubex tire l'air haute pression quand le foreur ouvre l'air à la console (pilotage)
    const P = ch.pilote;
    majEnvMachines(env, etats, { r55: present(parId.r55), booster: present(parId.surcompresseur), demandeHP: P?.prend && P.s.air ? (P.fore ? 10 : 6) : 0 });
  }

  // ---------------------------------------------------------------- interface
  const p = el('div', 'panneau'); p.id = 'sim-equip'; p.hidden = true; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Simuler les équipements');
  p.innerHTML = `
    <div class="se-tete"><b class="se-titre"></b><button class="sec se-vue" title="Revenir devant la machine">Vue</button><button class="se-fermer">Fermer</button></div>
    <div class="se-machines" role="tablist"></div>
    <p class="se-sous"></p>
    <div class="se-scen"></div>
    <div class="se-defile">
      <div class="se-cadrans"></div>
      <p class="aide" style="margin:4px 2px 0">${fr('Valeurs d\'exemple : suivez la plaque de la machine.')}</p>
      <div class="se-voyants"></div>
      <div class="se-groupes"></div>
    </div>`;
  document.body.appendChild(p);
  const doigt = el('div'); doigt.id = 'se-doigt'; doigt.hidden = true; doigt.innerHTML = '<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M11 3a3 3 0 0 1 6 0v13l7.4 1.6a4 4 0 0 1 3.1 4.6L25.6 34a4 4 0 0 1-3.9 3.3H13a4 4 0 0 1-3.3-1.8L3.6 26a2.6 2.6 0 0 1 4-3.2L11 26z" fill="#fff" stroke="#111" stroke-width="2.2" stroke-linejoin="round"/></svg>';
  const bulle = el('div'); bulle.id = 'se-bulle'; bulle.hidden = true;
  document.body.append(doigt, bulle);
  const $ = s => p.querySelector(s);
  const boutons = new Map();   // id de commande → bouton (machine courante)
  // double toucher : la liste des scénarios, l'étape et le bilan se remplacent sous le doigt, et le panneau défile jusqu'au bouton
  // montré ; le second toucher tombait sur « Abandonner », sur « Continuer » ou sur une commande. Un écran neuf attend 0,4 s
  const { neuf, tropTot } = attente(); p.addEventListener('click', e => { if (tropTot(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
  // amène une commande entière à l'écran, sous ce qui reste collé en haut du panneau au téléphone (titre et étape, sur une ou deux lignes)
  function amene(b, doux) {
    const cap = scen && !scen.fini && $('.se-cap'); p.style.scrollPaddingTop = cap ? $('.se-tete').offsetHeight + cap.offsetHeight + 8 + 'px' : '';
    b?.scrollIntoView?.({ block: 'nearest', behavior: doux ? 'smooth' : 'auto' });
  }
  let cadransUI = [], voyantsUI = null;

  function construit() {
    const M = courant, s = etats[M.id];
    $('.se-titre').textContent = fr(M.nom);
    $('.se-sous').textContent = fr(present(M) ? M.sousTitre : `${M.nom} : rangé (pas dans la scène). Ajoutez-le avec « Aménager la place de travail ».`);
    // onglets des machines
    const tabs = $('.se-machines'); tabs.replaceChildren();
    for (const N of MACHINES) {
      const b = el('button', 'sec' + (N === M ? ' choisi' : ''), N.nom.replace('Surcompresseur R-55 Booster', 'Surcompresseur'));
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', N === M);
      if (!present(N)) { b.disabled = true; b.title = 'Rangé : pas dans la scène'; }
      b.onclick = () => choisit(N, true); tabs.appendChild(b);
    }
    // cadrans
    const zc = $('.se-cadrans'); zc.replaceChildren(); cadransUI = [];
    for (const c of M.cadrans) {
      const d = el('div', 'se-cadran'); d.dataset.id = c.id;
      d.innerHTML = `<svg viewBox="0 0 100 70" aria-hidden="true"><path d="M12 62a40 40 0 1 1 76 0" fill="none" stroke="#3a3f45" stroke-width="7" stroke-linecap="round"/>
        <path class="rouge" fill="none" stroke="#c23a26" stroke-width="7"/><path class="val" fill="none" stroke="#f2c230" stroke-width="7" stroke-linecap="round"/>
        <line class="aig" x1="50" y1="50" x2="50" y2="16" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="50" r="4.5" fill="#fff"/></svg>
        <b></b><span></span>`;
      d.querySelector('span').textContent = fr(c.libelle);
      // zone rouge (au-dessus du seuil)
      const arc = (a0, a1) => { const P = a => [50 + 40 * Math.cos(Math.PI * (1.25 - 1.5 * a)), 50 - 40 * Math.sin(Math.PI * (1.25 - 1.5 * a))]; const [x0, y0] = P(a0), [x1, y1] = P(a1); return `M${x0.toFixed(1)} ${y0.toFixed(1)}A40 40 0 ${a1 - a0 > 2 / 3 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
      d.querySelector('.rouge').setAttribute('d', arc(c.rouge / c.max, 1));
      zc.appendChild(d); cadransUI.push({ c, d, arc, prec: null });
    }
    voyantsUI = $('.se-voyants'); voyantsUI.replaceChildren();
    // commandes
    const zg = $('.se-groupes'); zg.replaceChildren(); boutons.clear();
    for (const g of M.groupes) {
      const f = el('fieldset', 'se-groupe'); f.appendChild(el('legend', '', g.titre));
      for (const c of g.commandes) {
        const b = el('button', 'se-cmd ' + c.type + (c.couleur ? ' ' + c.couleur : '')); b.dataset.cmd = c.id;
        b.onclick = () => action(c.id, false);
        f.appendChild(b); boutons.set(c.id, { b, c });
      }
      zg.appendChild(f);
    }
    majScen(); majUI(true);
  }

  function majUI(force) {
    const M = courant, s = etats[M.id];
    for (const u of cadransUI) {
      const v = u.c.val(s), k = Math.round(v * 2);
      if (!force && k === u.prec) continue; u.prec = k;
      const a = Math.max(0, Math.min(1, v / u.c.max)), ang = Math.PI * (1.25 - 1.5 * a);
      u.d.querySelector('.aig').setAttribute('x2', (50 + 34 * Math.cos(ang)).toFixed(1));
      u.d.querySelector('.aig').setAttribute('y2', (50 - 34 * Math.sin(ang)).toFixed(1));
      u.d.querySelector('.val').setAttribute('d', a > 0.003 ? u.arc(0, a) : '');
      u.d.querySelector('b').textContent = fr(`${Math.round(v)} ${u.c.unite}`);
      u.d.classList.toggle('alerte', v >= u.c.rouge);
    }
    const vs = M.voyants(s), cle = vs.map(v => v.libelle + v.on + v.clignote).join('|');
    if (force || voyantsUI.dataset.cle !== cle) {
      voyantsUI.dataset.cle = cle; voyantsUI.replaceChildren();
      for (const v of vs) { const d = el('span', `se-voyant ${v.couleur}${v.on ? ' on' : ''}${v.clignote ? ' clignote' : ''}`); d.appendChild(el('i')); d.appendChild(el('span', '', v.libelle)); voyantsUI.appendChild(d); }
    }
    const etape = scen && !scen.fini ? scen.def.etapes[scen.i] : null;
    for (const [id, { b, c }] of boutons) {
      const t = fr(val(c.libelle, s));
      if (b.textContent !== t) b.textContent = t;
      const on = c.on ? !!c.on(s) : c.fait ? !!c.fait(s) : false;
      b.classList.toggle('on', on);
      // « Jouer » : le bouton ne s'entoure qu'après une erreur à cette étape, ou sur demande (il l'était toujours : on
      // finissait à 100 / 100 sans rien lire)
      b.classList.toggle('cible', !!etape && aToucher() === id && scen.M === M && !demo && scen.montre === scen.i);
      b.setAttribute('aria-pressed', on);
    }
  }

  // ---------------------------------------------------------------- scénarios
  // bouton à entourer : celui que le dernier refus demande (« posez votre cadenas avant de… »), sinon celui de l'étape. Le
  // bouton de l'étape restait entouré pendant que la machine le refusait
  const aToucher = () => scen.suite[0] || scen.def.etapes[scen.i]?.cmd;
  let montree = 'liste';   // ce que montre l'encadré : la liste des scénarios, l'étape en cours ou le bilan
  function majScen() {
    dessineScen();
    const v = !scen ? 'liste' : scen.fini ? 'bilan' : 'etape'; if (v === montree) return;
    montree = v; neuf(); p.scrollTop = 0;   // par le haut : au téléphone, le bilan arrivait plus haut que ce qu'on voyait
  }
  function dessineScen() {
    const z = $('.se-scen'); z.replaceChildren();
    const M = courant;
    if (scen && scen.fini) {
      const r = scen.resultat, d = el('div', 'se-bilan');
      d.appendChild(el('b', '', `${scen.def.titre} : ${r.score} / 100`));
      d.appendChild(el('p', '', r.fautes.length ? 'À retenir :' : `Aucune faute : séquence complète${scen.reste ? '' : ' et sécuritaire'}.`));
      if (r.fautes.length) { const ul = el('ul'); for (const f of r.fautes) ul.appendChild(el('li', 'g' + f.g, f.texte)); d.appendChild(ul); }
      if (scen.reste) d.appendChild(el('p', '', scen.reste));   // boyau encore plein : dit, sans changer la note
      if (r.demo) d.appendChild(el('p', 'aide', 'Démonstration : la partie ne compte pas.'));
      const pied = el('div', 'se-pied'); const ok = el('button', '', 'Continuer'); ok.onclick = () => { scen = null; majScen(); majUI(true); }; pied.appendChild(ok);
      d.appendChild(pied); z.appendChild(d); return;
    }
    if (scen) {
      // au téléphone, seul « se-cap » (l'étape, son titre et, en démonstration, « Reprendre les commandes ») reste collé en haut du
      // panneau : l'encadré au complet cachait les commandes
      const e = scen.def.etapes[scen.i], N = scen.def.etapes.length;
      const d = el('div', 'se-encours'), cap = el('div', 'se-cap'), suite = el('div', 'se-suite');
      const t = el('div', 'se-etape'); t.appendChild(el('span', '', `Étape ${scen.i + 1} / ${N}`));
      const pr = el('div', 'se-progres'); const i = el('i'); i.style.width = (100 * scen.i / N) + '%'; pr.appendChild(i);
      const titre = el('div', 'se-quefaire'); titre.appendChild(el('b', '', e ? e.titre : ''));
      cap.append(t, pr, titre);
      const q = el('div', 'se-quefaire'); if (e?.pourquoi) q.appendChild(el('span', '', e.pourquoi));
      if (e?.attente) q.appendChild(el('em', '', 'Attente : la machine travaille.'));
      if (scen.M !== M) q.appendChild(el('em', '', `Ce scénario se joue sur : ${scen.M.nom}.`));
      suite.appendChild(q);
      const bs = el('div', 'se-pied');
      const bd = el('button', demo ? 'se-reprendre' : 'sec', demo ? '⏸ Reprendre les commandes' : '▶ Démonstration');
      bd.onclick = () => demo ? arreteDemo('Vous avez les commandes.') : demarreDemo(); (demo ? cap : bs).appendChild(bd);
      if (aToucher() && scen.M === M && !demo && scen.montre !== scen.i) { const bb = el('button', 'sec', 'Montrer le bouton'); bb.onclick = () => { scen.montre = scen.i; majScen(); majUI(true); neuf(); amene(boutons.get(aToucher())?.b); }; bs.appendChild(bb); }
      if (scen.M !== M) { const bm = el('button', 'sec', 'Aller à la machine'); bm.onclick = () => choisit(scen.M, true); bs.appendChild(bm); }
      const ba = el('button', 'sec', 'Abandonner'); ba.onclick = () => { arreteDemo(); scen.def.fin?.(etats[scen.M.id]); scen = null; majScen(); majUI(true); }; bs.appendChild(ba);
      suite.appendChild(bs); d.append(el('div', 'se-nomscen', scen.def.titre), cap, suite); z.appendChild(d); return;
    }
    const d = el('div', 'se-liste'); d.appendChild(el('span', 'se-lib', 'Scénarios'));
    for (const S of M.scenarios) {
      const b = el('button', 'sec se-scenario'), best = scores[S.id], N = present(M) ? manque(S) : null;
      b.appendChild(el('b', '', S.titre)); b.appendChild(el('small', '', N ? ilManque(N) : S.but + (best !== undefined ? ` Meilleur score : ${best}.` : '')));
      const go = el('span', 'se-depart');
      const jouer = el('button', '', 'Jouer'), voir = el('button', 'sec', '▶ Démonstration');
      jouer.onclick = e => { e.stopPropagation(); lance(M, S, false); }; voir.onclick = e => { e.stopPropagation(); lance(M, S, true); };
      go.append(jouer, voir); b.appendChild(go); b.onclick = () => lance(M, S, false);
      if (!present(M) || N) b.disabled = jouer.disabled = voir.disabled = true;
      d.appendChild(b);
    }
    z.appendChild(d);
  }

  // machine dont un scénario a besoin et qui est rangée (le R-55 pour démarrer le surcompresseur) : il restait bloqué sans le dire
  const manque = S => S.etapes.map(e => e.equipement && parId[e.equipement]).find(N => N && !present(N)) || null;
  const ilManque = N => `Il faut le ${N.nom}, et il est rangé : remettez-le d'abord avec « Aménager la place de travail ».`;
  function lance(M, S, enDemo) {
    const s = etats[M.id], N = manque(S);
    if (N) { toast(ilManque(N), 4600); return; }
    if (!S.depart(s, env)) { toast(val(S.departTxt, env), 4200); return; }
    if (S.id.endsWith('-demarrer')) s.verifs = {};   // une vérification se refait à chaque démarrage
    s.tour = false; s.signale = false; s.essai = false;
    S.prepare?.(s);
    // tout de suite à la première étape qui reste à faire : une étape déjà faite s'affichait le temps d'un éclair
    scen = { M, def: S, i: etapeCourante(S, 0, s, env), fautes: [], demandes: new Set(), suite: [], fini: false, demo: !!enDemo };
    if (enDemo) demarreDemo(); else majScen();
    majUI(true);
  }
  const note = () => { };
  function faute(f) {
    if (!scen || scen.fini) return;
    if (scen.fautes.some(x => x.texte === f.texte)) return;
    scen.fautes.push(f);
  }
  function avanceScen() {
    if (!scen || scen.fini) return;
    const s = etats[scen.M.id], i = etapeCourante(scen.def, scen.i, s, env), bouge = i !== scen.i;
    scen.i = i;
    if (scen.i >= scen.def.etapes.length) {
      const g2 = scen.fautes.filter(f => f.g === 2).length, g1 = scen.fautes.filter(f => f.g === 1).length, g0 = scen.fautes.filter(f => !f.g).length;
      const score = Math.max(0, 100 - 25 * g2 - 10 * g1 - 3 * g0);
      scen.fini = true; scen.reste = scen.def.reste?.(s, env); scen.resultat = { score, fautes: scen.fautes, demo: scen.demo };
      if (!scen.demo) { scores[scen.def.id] = Math.max(score, scores[scen.def.id] ?? 0); try { localStorage.setItem(CLE_SCORES, JSON.stringify(scores)); } catch (_) { } }
      scen.def.fin?.(s); arreteDemo(); cacheDoigt();
      toast(`Scénario terminé : ${score} / 100`, 3000);
      majScen(); return;
    }
    if (bouge) { scen.suite = []; majScen(); majUI(true); }   // le bouton de l'étape finie ne reste pas entouré : y toucher coûtait une faute
  }

  // ---------------------------------------------------------------- actions
  function action(id, parDemo) {
    const M = courant, s = etats[M.id];
    if (!present(M)) { toast(`${M.nom} est rangé : ajoutez-le avec « Aménager la place de travail ».`, 3400); return; }
    if (!parDemo && demo) arreteDemo('Vous reprenez les commandes.');
    const etape = scen && !scen.fini && scen.M === M ? scen.def.etapes[scen.i] : null;
    // nom du geste avant de le faire : après, « Poser mon cadenas » est devenu « Retirer mon cadenas »
    const bc = boutons.get(id)?.c, geste = fr(val(bc?.geste || bc?.libelle, s) || id);
    const raison = e => e.pourquoi ? ' ' + e.pourquoi : ''; let saute = false, erreur = false;
    const juge = scen && !scen.fini && scen.M === M, interdit = juge && scen.def.interdit?.find(x => x.cmd === id && x.si(s));   // vu avant le geste
    const r = M.agir(s, id, env) || {};
    if (interdit) toast('⚠ ' + interdit.texte, 5200);   // à la place du refus de la machine : « laissez refroidir » apprenait à attendre
    else if (r.refus) { toast(r.refus, 3600); }
    else if (r.msg) toast(r.msg, 2600);
    if (juge) {
      // un seul geste, une seule faute : le geste interdit passe avant ce que la machine lui reproche
      if (interdit) faute({ g: interdit.g, texte: interdit.texte }); else if (r.faute) faute(r.faute);
      // un geste qui change la machine hors de l'ordre de la procédure : remarque (sans danger direct) ; pendant une attente
      // aussi, sauf ce que l'étape permet (arrêter un compresseur qui chauffe) et l'arrêt d'urgence, jamais compté. Ni un
      // geste sans effet (« Déjà arrêté »), ni celui qu'un message vient de demander (« Arrêt d'urgence enfoncé : tirez-le »)
      const demande = scen.demandes.delete(id);
      const horsOrdre = !r.refus && !r.rien && !demande && !interdit && etape && etape.cmd !== id && !id.startsWith('v_') && id !== 'signaler' && !r.faute && !(etape.attente && (id === 'urgence' || etape.permis?.includes(id)));
      if (!interdit) for (const c of r.demande || []) scen.demandes.add(c);
      // la suite demandée ne vaut que pour la machine d'alors : un autre geste entre-temps (« Démarrer »), et on revient au bouton de
      // l'étape. Le sectionneur restait entouré, moteur relancé
      scen.suite = r.refus ? (interdit ? [] : [...r.demande || []]) : id === scen.suite[0] ? scen.suite.slice(1) : r.rien || id.startsWith('v_') ? scen.suite : [];
      if (horsOrdre) { saute = true; faute({ g: 0, texte: `Hors de l'ordre : « ${geste} » ${etape.attente ? 'pendant' : 'avant'} « ${etape.titre} ».${raison(etape)}` }); }
      erreur = !!(r.refus || r.faute || interdit || horsOrdre); if (erreur) scen.montre = scen.i;   // après une erreur, le bon bouton s'entoure
    } else if (r.faute && !parDemo) toast('⚠ ' + r.faute.texte, 4600);
    if (r.faute && scen && !parDemo && !interdit) toast('⚠ ' + r.faute.texte, 4600);
    majUI(true); avanceScen();
    if (erreur && !scen.fini && scen.montre !== scen.i) { scen.montre = scen.i; majScen(); majUI(true); }   // l'erreur a changé d'étape (cadenas retiré) : le bouton de celle-là
    // geste hors de l'ordre : dit sur le moment (il ne se lisait qu'au bilan), avec l'étape où la machine en est après lui
    if (saute && !scen.fini) { const e = scen.def.etapes[scen.i]; toast(`Hors de l'ordre. À faire maintenant : « ${e.titre} ».${raison(e)}`, 3600); }
  }

  // ---------------------------------------------------------------- démonstration (le jeu prend les commandes)
  function demarreDemo() { if (!scen) return; demo = { t: 0, etape: -1, pile: [] }; scen.demo = true; majScen(); }
  function arreteDemo(msg) { if (!demo) return; demo = null; accel = 1; cacheDoigt(); if (msg) toast(msg, 2200); if (scen && !scen.fini) majScen(); }
  function cacheDoigt() { doigt.hidden = bulle.hidden = true; }
  function montre(cible, titre, texte) {
    const r = cible.getBoundingClientRect(); if (!r.width) { cacheDoigt(); return; }
    amene(cible, true);
    const x = r.left + r.width * 0.5, y = r.top + r.height * 0.6, dessous = document.elementFromPoint?.(x, y);
    // le doigt ne se pose que sur ce qu'il montre : caché le temps que le panneau défile (il se posait sur « Abandonner »)
    doigt.hidden = dessous !== undefined && !cible.contains(dessous); doigt.style.transform = `translate(${x - 6}px, ${y}px)`;
    bulle.hidden = false; bulle.replaceChildren(el('b', '', titre)); if (texte) bulle.appendChild(el('span', '', texte));
    const bw = Math.min(300, innerWidth - 20), bh = bulle.offsetHeight || 60;
    let bx = Math.max(10, Math.min(innerWidth - bw - 10, x - bw / 2)), by = r.top - bh - 12;
    if (by < 10) by = r.bottom + 46;
    bulle.style.width = bw + 'px'; bulle.style.transform = `translate(${bx}px, ${by}px)`;
  }
  function pasDemo(dt) {
    if (!demo || !scen || scen.fini) return;
    let M = scen.M, e = scen.def.etapes[scen.i];
    // étape qui attend une autre machine (le R-55 pour le surcompresseur) : la démonstration la prépare d'abord
    if (e?.equipement && !e.fait(etats[M.id], env)) {
      const N = parId[e.equipement], sN = etats[N.id];
      const S = N.scenarios.find(x => x.id.endsWith('-demarrer'));
      // déjà en marche : on ne refait pas les vérifications (la courroie ne s'approche pas moteur en marche, la
      // démonstration y restait bloquée) ; il reste la purge à refermer, la pression à attendre et la sortie à ouvrir
      const enMarche = sN.moteur !== 'arret', iDem = S.etapes.findIndex(x => x.cmd === 'demarrer');
      const purge = enMarche && sN.purge > 0.5 ? S.etapes.find(x => x.titre === 'Refermer la purge') : null;
      const sous = purge || S.etapes.find((x, i) => (!enMarche || i >= iDem) && !x.fait(sN, env));
      if (sous) { M = N; e = sous; if (courant !== N) choisit(N, false); if (!demo.sous) { demo.sous = true; if (!enMarche) sN.verifs = {}; toast(`Démonstration : on ${enMarche ? 'prépare' : 'démarre'} d'abord le ${N.nom}.`, 3000); } }
    } else if (demo.sous) { demo.sous = false; choisit(scen.M, false); }
    if (!e) return;
    if (courant !== M) choisit(M, false);
    const k = M.id + ':' + (scen.i) + ':' + e.titre;
    if (demo.etape !== k) { demo.etape = k; demo.t = 0; }
    demo.t += dt;
    if (e.attente) {
      accel = 4;   // l'attente passe plus vite pendant la démonstration
      const c = p.querySelector('.se-cadran') || p; montre(c, e.titre, e.pourquoi || 'La machine travaille : on surveille les cadrans.');
      return;
    }
    accel = 1;
    const u = boutons.get(e.cmd); if (!u) return;
    montre(u.b, e.titre, e.pourquoi || '');
    if (demo.t > 2.4) { demo.t = -1.2; u.b.classList.add('appui'); setTimeout(() => u.b.classList.remove('appui'), 300); action(e.cmd, true); }
  }

  // ---------------------------------------------------------------- vues et ouverture
  function vue(M) {
    const R = racine(M); if (!R) return;
    const b = boite(R), c = b.getCenter(new THREE.Vector3()), dim = b.getSize(new THREE.Vector3());
    // D'où la regarder : par le bout, côté entrée ; de trois quarts, depuis l'allée, côté foreuse ; par l'autre bout. La première
    // place libre d'où rien ne la cache : le R-55 derrière le surcompresseur, une personne, le conteneur (js/plan.js fait de même).
    const vers = c.z > 0 ? -1 : 1, z0 = c.z * 0.55, flanc = vers > 0 ? b.max.z : b.min.z, autres = (ch.obstacles?.() || ch.solides || []).filter(s => { let v = s.repere; while (v && v !== R) v = v.parent; return !v; });
    const places = [[b.max.x + 2.7, z0, 1], [b.min.x - 1, flanc + vers * 1.1, -1], [b.min.x - 2.7, z0, -1]].map(([x, z, bout]) => ({ x, z: Math.max(-2.2, Math.min(2.2, z)), bout }));
    const vueLibre = ({ x, z, bout }) => x > 0.4 && x < 36.2 && !autres.some(s => s.touche(x, z, 0.3)) && [b.min.z, c.z, b.max.z].every(cz => {   // vers le milieu et les deux coins du bout regardé
      const cx = bout > 0 ? b.max.x : b.min.x; for (let k = 1; k < 20; k++) if (autres.some(s => s.touche(x + (cx - x) * k / 20, z + (cz - z) * k / 20, 0.05))) return false; return true;
    });
    const { x, z, bout } = places.find(vueLibre) || places[0], pos = new THREE.Vector3(x, 0, z), cible = new THREE.Vector3(c.x + bout * dim.x * 0.25, c.y * 0.8, c.z);
    const v = cible.clone().sub(pos); v.y = cible.y - 1.75;
    ctl.oeil = 1.75; ctl.place(pos.x, pos.z, Math.atan2(-v.x, -v.z), Math.atan2(v.y, Math.hypot(v.x, v.z)));
    ctl.maj(0);
  }
  function choisit(M, avecVue) {
    if (courant !== M) { courant = M; construit(); }
    if (avecVue) vue(M);
  }
  $('.se-fermer').onclick = () => ferme(false);
  $('.se-vue').onclick = () => vue(courant);

  // vibration du moteur en marche (quelques dixièmes de millimètre : on la voit de près, rien ne se déplace)
  const vibre = new Map();
  function majVibration(t) {
    for (const M of MACHINES) {
      const R = racine(M), s = etats[M.id]; if (!R) continue;
      const kids = R.children; const amp = s.moteur === 'marche' ? (s.charge ? 0.0011 : 0.0006) : s.moteur === 'demarrage' ? 0.0016 : 0;
      if (!amp && !vibre.get(M.id)) continue;
      vibre.set(M.id, amp > 0);
      for (const k of kids) {
        if (k.userData.baseVib === undefined) k.userData.baseVib = k.position.y;
        k.position.y = k.userData.baseVib + amp * Math.sin(t * 157 + k.id) ;
      }
    }
  }

  let tUI = 0;
  const api = {
    ouvre(type) {
      const M = (type && MACHINES.find(x => x.type === type)) || MACHINES.find(present) || MACHINES[0];
      ouvert = true; p.hidden = false; neuf(); document.body.classList.add('sim-equip');
      courant = M; construit(); vue(M);
      const man = document.getElementById('manette'); if (man && matchMedia('(max-width: 700px)').matches) man.hidden = true;
      return true;
    },
    ferme,
    maj(dt, actif) {
      majEnv();
      const n = accel > 1 ? 4 : 1, h = dt * accel / n;
      for (let i = 0; i < n; i++) for (const M of MACHINES) M.pas(etats[M.id], h, env);
      majVibration(performance.now() / 1000);
      if (!ouvert) return;
      if (actif) pasDemo(dt);
      if ((tUI += dt) > 0.1) { tUI = 0; majUI(false); avanceScen(); }
    },
    get ouvert() { return ouvert; },
    etats, env, machines: MACHINES,
    pour: type => MACHINES.find(M => M.type === type),
    action: (id) => action(id, false),
    lance: (id, d) => { for (const M of MACHINES) { const S = M.scenarios.find(x => x.id === id); if (S) { courant = M; construit(); lance(M, S, d); return true; } } return false; },
    get scenario() { return scen; },
  };
  function ferme(silencieux) {
    arreteDemo(); ouvert = false; p.hidden = true; ctl.oeil = 1.65; document.body.classList.remove('sim-equip'); cacheDoigt();
    const man = document.getElementById('manette'); if (man) man.hidden = !matchMedia('(pointer: coarse)').matches;
    if (!silencieux) onMenu?.(api);
  }
  return api;
}
