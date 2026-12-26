// jeu.js : modes « Repérer les erreurs » et « Ordonner les étapes ».
import { SCENARIOS, jouable, malPlace } from './dangers.js';
import { DEPART } from './scene.js';
import { fr, ordinaire } from './typo.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GRAV = { 1: 'Écart d\'organisation', 2: 'Blessure sérieuse possible', 3: 'Blessure grave ou mortelle possible' };
/** Durée d'un message bref (ms) : celle qu'on demande, jamais moins que le temps de le lire (0,4 s par mot, 3 s au moins). */
export const dureeMessage = (t, ms = 0) => Math.max(ms, 3000, 400 * String(t).split(/\s+/).filter(m => /[\p{L}\d]/u.test(m)).length);
// Messages brefs à l'écran, du plus ancien au plus récent. Deux de suite se lisent l'un sous l'autre : aucun ne part avant sa
// durée, qui compte après ce qu'il reste à lire de celui d'avant. Une faute (⚠) attend ensuite un toucher, et un message
// ordinaire ne la chasse pas. Seule exception, `perime` : un message qui n'est plus vrai (ou, au menu, qui répond à un autre bouton) part quand le suivant arrive. (Hors de la classe : le lien Unreal parle avant que le jeu existe, js/main.js.)
const messages = [], TOUCHERS = ['pointerdown', 'keydown'], touche = () => { for (const m of messages.filter(m => m.lu)) retire(m); };
function retire(m) {
  clearTimeout(m.horloge); messages.splice(messages.indexOf(m), 1); m.ligne.remove(); $('#toast').hidden = !messages.length;
  if (!messages.some(m => m.lu)) for (const e of TOUCHERS) removeEventListener(e, touche, true);
}
function affiche(t, duree, perime) {
  const el = $('#toast'), faute = t.startsWith('⚠'), pareils = () => messages.filter(m => m.faute === faute);
  if (el.hidden) while (messages.length) retire(messages[0]);
  for (const m of messages.filter(m => m.t === t || perime?.test(ordinaire(m.t)))) retire(m);
  // deux de chaque genre et trois en tout, au plus, deux au téléphone couché : au-delà, le plus ancien laisse la place, jamais une
  // faute pour un message ordinaire
  while (pareils().length > 1) retire(pareils()[0]);
  const ancien = messages.find(m => !m.faute); if (ancien && messages.length >= (globalThis.innerHeight < 480 ? 2 : 3)) retire(ancien);
  const reste = Math.max(0, ...messages.map(m => Math.min(m.duree, m.fin - Date.now()))), seul = el.hidden;
  const m = { t, faute, duree, depuis: Date.now(), fin: Date.now() + reste + duree, lu: false, ligne: document.createElement('div') };
  // toucher le message l'enlève (il peut couvrir un bouton), une seconde après son arrivée ; une faute garde le temps d'être lue
  el.onclick = () => { for (const m of messages.filter(m => !m.faute && Date.now() - m.depuis > 1000)) retire(m); };
  m.ligne.textContent = t; m.ligne.className = seul ? '' : 'anim'; el.append(m.ligne); messages.push(m);
  el.classList.toggle('anim', seul); if (seul) void el.offsetWidth; el.hidden = false;
  m.horloge = setTimeout(() => { if (!faute) { retire(m); return; } m.lu = true; for (const e of TOUCHERS) addEventListener(e, touche, true); }, reste + duree);
}
const melange = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------------- mémoire de « Repérer » ----------------
// erreurs déjà trouvées dans cet appareil, et celles à revoir (manquées depuis) : les autres sortent en premier au tirage
const CLE_REPERER = 'chantierCubex.reperer.v1';
const lisReperer = () => {
  let v = null; try { v = JSON.parse(localStorage.getItem(CLE_REPERER)); } catch (_) { }   // stockage refusé ou abîmé : tout est neuf
  const L = x => new Set(Array.isArray(x) ? x : []); return { trouvees: L(v?.trouvees), revoir: L(v?.revoir) };
};
const ecritReperer = V => { try { localStorage.setItem(CLE_REPERER, JSON.stringify({ trouvees: [...V.trouvees], revoir: [...V.revoir] })); } catch (_) { } };

// ---------------- ordre des étapes ----------------
// deux étapes d'un même groupe permutable se suivent dans un sens ou dans l'autre
const peutPreceder = (e, f) => e.ordre < f.ordre || !!e.groupe_permutable && e.groupe_permutable === f.groupe_permutable;
/**
 * Cartes à déplacer, le moins possible : celles qui ne sont pas dans la plus longue suite déjà dans l'ordre (une seule
 * carte déplacée : une seule signalée). Map place → { haut, voisine } : va plus haut, avant `voisine`, ou plus bas, après elle.
 */
export function aDeplacer(ordre) {
  const L = [], de = [];
  ordre.forEach((e, i) => { L[i] = 1; de[i] = -1; for (let j = 0; j < i; j++) if (peutPreceder(ordre[j], e) && L[j] + 1 > L[i]) { L[i] = L[j] + 1; de[i] = j; } });
  const bons = []; for (let i = L.indexOf(Math.max(...L)); i >= 0; i = de[i]) bons.unshift(i);
  const R = new Map();
  ordre.forEach((e, i) => {
    if (bons.includes(i)) return;
    const suivante = bons.find(k => ordre[k].ordre > e.ordre), avant = bons.filter(k => ordre[k].ordre < e.ordre).at(-1);
    R.set(i, suivante !== undefined && i > suivante ? { haut: true, voisine: ordre[suivante] } : { haut: false, voisine: ordre[avant] });
  });
  return R;
}
// d'où vient une règle : la procédure, puis son point (« 6, 11 et 12 » en est plusieurs)
const refDe = r => [r.procedure, (/^\d+(,| et )/.test(r.point) ? 'points ' : /^\d/.test(r.point) ? 'point ' : '') + r.point];
const pointDe = e => /points? \d+( et \d+)?/.exec(e.point)?.[0] || e.point, lePoint = e => (/^points/.test(pointDe(e)) ? 'les ' : 'le ') + pointDe(e);

export class Jeu {
  constructor(ch, ctl, donnees) {
    this.ch = ch; this.ctl = ctl; this.dangers = donnees.dangers.dangers; this.etapes = donnees.etapes.etapes;
    this.mode = 'visite'; this.partie = null; this.majMenu();
  }

  // ---------------- Repérer ----------------
  // tire n erreurs : au moins 2 de gravité 3 et 1 de gravité 2, jamais deux erreurs sur le même acteur ; celles que la
  // personne n'a jamais trouvées, ou manquées depuis, passent devant (il fallait une vingtaine de parties pour voir les vingt)
  tire(n = 5) {
    // erreurs possibles : leurs acteurs doivent être dans la scène (équipement retiré à l'aménagement, mât couché…)
    const possibles = this.dangers.filter(d => jouable(this.ch, d.id));
    const V = lisReperer(), neuve = d => !V.trouvees.has(d.id) || V.revoir.has(d.id), nb = (L, f) => L.filter(f).length;
    const parfait = n * 100 + 50 + Math.min(n, nb(possibles, neuve));
    let mieux = [], note = -1;
    for (let essai = 0; essai < 200 && note < parfait; essai++) {
      const sac = melange(possibles.slice()).sort((a, b) => neuve(b) - neuve(a)), pris = [], occupes = new Set();
      const prend = (k, ok) => {
        for (const d of sac) {
          if (pris.length >= n || k <= 0) return;
          const sc = SCENARIOS[d.id]; if (!ok(d) || pris.includes(d) || sc.modifie.some(a => occupes.has(a))) continue;
          pris.push(d); sc.modifie.forEach(a => occupes.add(a)); k--;
        }
      };
      prend(2, d => d.gravite === 3); prend(1, d => d.gravite === 2); prend(n, () => true);
      // le plus d'erreurs d'abord, puis les gravités voulues, puis le plus de neuves
      const g = pris.length * 100 + (nb(pris, d => d.gravite === 3) >= 2 && nb(pris, d => d.gravite === 2) >= 1 ? 50 : 0) + nb(pris, neuve);
      if (g > note) { note = g; mieux = pris; }
    }
    return melange(mieux);   // chantier dégarni : moins d'erreurs, ou moins graves, mais toutes trouvables
  }
  // menu : combien des vingt erreurs cet appareil a déjà vu trouver (rien avant la première)
  majMenu() {
    const b = $('#btn-reperer'), n = this.trouveesEnTout(); if (!b?.querySelector || !n) return;
    let c = b.querySelector('.reperees');
    if (!c) { c = document.createElement('span'); c.className = 'reperees'; c.style.cssText = 'margin-left:8px;font-weight:400;font-size:.86em;opacity:.85;white-space:nowrap'; b.insertBefore(c, b.querySelector('small')); }
    c.textContent = `${n} / ${this.dangers.length} trouvées`;
  }
  trouveesEnTout() { const V = lisReperer(); return this.dangers.filter(d => V.trouvees.has(d.id)).length; }

  demarreReperer(ids) {
    this.oublieMessages(); this.ch.animCubex?.termine(); this.ch.restaure(); this.remetPostures();
    const choisis = ids ? ids.map(id => this.dangers.find(d => d.id === id)) : this.tire(5);
    this.partie = { erreurs: choisis.map(d => ({ d, cibles: SCENARIOS[d.id].cibles.slice(), trouvee: false })), rates: 0, debut: performance.now() };
    // D08 avance la console et le foreur : elle passe avant D09, qui place l'aide-foreur entre la console et le mât (sinon il
    // finissait dans le corps du foreur, et l'erreur ne se voyait plus)
    const ordre = [...this.partie.erreurs].sort((a, b) => (b.d.id === 'D08') - (a.d.id === 'D08'));
    for (const e of ordre) { const r = SCENARIOS[e.d.id].applique(this.ch); if (Array.isArray(r)) { e.cibles = r; e.d = { ...e.d, description: e.d.description_variante || e.d.description }; } }   // variante jouée : la fiche décrit celle-là
    this.ch.asseoirTravailleurs();   // les travailleurs déplacés par les scénarios reprennent la hauteur du sol
    this.mode = 'reperer'; this.majHud();
    $('#hud').hidden = false; $('#accueil').hidden = true;
    this.ctl.place(...DEPART);
    const n = choisis.length;
    this.toast(n === 1 ? 'Une erreur se cache dans ce chantier. Touchez l\'objet fautif.'
      : `${['Aucune', 'Une', 'Deux', 'Trois', 'Quatre', 'Cinq'][n] || n} erreurs se cachent dans ce chantier. Touchez les objets fautifs.`, 4200);
  }

  remetPostures() {
    const c = this.ch;
    for (const o of [c.foreur, c.aide]) { o.userData.wLeviers = 0; o.userData.enMarche = false; c.posture(o, 'debout'); }
  }

  choix(id) {
    if (this.mode !== 'reperer' || !this.partie) return;
    const e = this.partie.erreurs.find(e => !e.trouvee && e.cibles.includes(id));
    if (e) {
      e.trouvee = true; this.majHud(); this.fiche(e.d, true);
      const V = lisReperer(); V.trouvees.add(e.d.id); V.revoir.delete(e.d.id); ecritReperer(V); return;
    }
    const deja = this.partie.erreurs.find(e => e.trouvee && e.cibles.includes(id));
    if (deja) { this.toast('Déjà signalée : ' + deja.d.titre); return; }
    const mal = malPlace(this.ch, id);   // une vraie faute, laissée là par quelqu'un : le jeu la mesure, il ne peut pas dire « rien d'anormal »
    if (mal) { this.toast(`Bien vu : ${mal} C'était ainsi avant la partie : ni erreur cachée, ni point en moins.`, 6000); return; }
    this.partie.rates++; this.majHud();
    this.toast(`Rien d'anormal ici : ${this.ch.acteurs[id]?.nom || 'cet objet'} (1 point de moins au bilan)`);
  }

  majHud() {
    const p = this.partie; if (!p) return;
    const n = p.erreurs.filter(e => e.trouvee).length;
    $('#compte').textContent = fr(`${n} / ${p.erreurs.length}`);
    $('#rates').textContent = p.rates;
    $('#points').innerHTML = p.erreurs.map(e => `<i class="${e.trouvee ? 'ok' : ''}"></i>`).join('');
  }

  fiche(d, trouvee) {
    const r = d.regle;
    $('#fiche-contenu').innerHTML = `
      <div class="fiche-tete g${d.gravite}"><span class="etiq">${trouvee ? 'Erreur trouvée' : 'Erreur manquée'}</span><span class="grav">Gravité ${d.gravite} · ${esc(GRAV[d.gravite])}</span></div>
      <h2>${esc(d.titre)}</h2>
      <p class="desc">${esc(d.description)}</p>
      <section class="regle"><h3>La règle</h3><p class="ref">${refDe(r).map(esc).join(' · ')}</p><blockquote>${esc(r.texte)}</blockquote>
        ${[...(d.regles_complementaires || []), ...(d.origine_regle ? [d.origine_regle] : [])].map(x => `<p class="compl">${esc(x)}</p>`).join('')}</section>
      <section class="causerie"><h3>Question de causerie</h3><p class="q">${esc(d.question_causerie)}</p>
        <button class="sec" id="voir-rep">Voir la réponse attendue</button><p class="rep" hidden>${esc(d.reponse_attendue)}</p></section>`;
    $('#fiche').hidden = false; this.ctl.actif = false;
    $('#voir-rep').onclick = () => { $('#fiche .rep').hidden = false; $('#voir-rep').hidden = true; };
  }

  fermeFiche() {
    $('#fiche').hidden = true; this.ctl.actif = true;
    if (this.mode === 'reperer' && this.partie && this.partie.erreurs.every(e => e.trouvee)) { const p = this.partie; setTimeout(() => { if (this.partie === p && this.mode === 'reperer') this.bilan(); }, 400); }
  }

  bilan() {
    const p = this.partie; if (!p) return;
    this.mode = 'bilan'; this.ctl.actif = false;
    // chaque objet signalé sans raison enlève un point : toucher à tout donnait la note parfaite
    const tot = p.erreurs.reduce((s, e) => s + e.d.gravite, 0), pts = Math.max(0, p.erreurs.filter(e => e.trouvee).reduce((s, e) => s + e.d.gravite, 0) - p.rates);
    const manquees = p.erreurs.filter(e => !e.trouvee), trouvees = p.erreurs.filter(e => e.trouvee);
    const V = lisReperer(); for (const e of manquees) V.revoir.add(e.d.id); ecritReperer(V); this.majMenu();
    const sans = `${p.rates} objet${p.rates > 1 ? 's' : ''} signalé${p.rates > 1 ? 's' : ''} sans raison`, enTout = this.trouveesEnTout(), N = this.dangers.length;
    const procs = [...new Set(manquees.map(e => refDe(e.d.regle).join(', ')))];   // avec le point : le nom seul renvoyait à la procédure au complet
    const min = Math.round((performance.now() - p.debut) / 60000);
    $('#bilan-contenu').innerHTML = `
      <h2>Bilan de la partie</h2>
      <div class="score"><b>${trouvees.length} / ${p.erreurs.length}</b> erreurs trouvées<br><span>${pts} / ${tot} points selon la gravité · ${p.rates ? `${sans} (1 point de moins chacun)` : 'rien signalé sans raison'} · ${min} min</span></div>
      ${trouvees.length ? `<h3>Trouvées</h3><ul>${trouvees.map(e => `<li><button class="lien" data-id="${e.d.id}">${esc(e.d.titre)}</button> <span class="g g${e.d.gravite}">Gravité ${e.d.gravite}</span></li>`).join('')}</ul>` : ''}
      ${manquees.length ? `<h3>Manquées</h3><ul>${manquees.map(e => `<li><button class="lien" data-id="${e.d.id}">${esc(e.d.titre)}</button> <span class="g g${e.d.gravite}">Gravité ${e.d.gravite}</span></li>`).join('')}</ul>` : ''}
      <p class="aide">${[...new Set(p.erreurs.map(e => e.d.gravite))].sort().reverse().map(g => `Gravité ${g} : ${GRAV[g].toLowerCase()}.`).join(' ')}</p>
      <h3>Procédures à revoir</h3>${procs.length ? `<ul>${procs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${p.rates ? `Toutes les erreurs sont trouvées, mais ${sans} : revoyez les fiches ci-dessus, chacune dit à quoi reconnaître l'erreur.` : 'Aucune : toutes les erreurs ont été trouvées, sans rien signaler à tort.'}</p>`}
      <p class="aide">Touchez une erreur pour revoir sa fiche et sa question de causerie. ${enTout < N ? `Dans cet appareil : ${enTout} des ${N} erreurs du jeu déjà trouvées. Les autres sortiront en premier à la prochaine partie.` : `Dans cet appareil, les ${N} erreurs du jeu ont été trouvées.`}</p>`;
    $('#bilan').hidden = false; $('#hud').hidden = true;
    for (const b of document.querySelectorAll('#bilan .lien')) b.onclick = () => { const e = p.erreurs.find(e => e.d.id === b.dataset.id); $('#bilan').hidden = true; this.fiche(e.d, e.trouvee); this.retourBilan = true; };
  }

  // ---------------- Ordonner ----------------
  demarreOrdonner() {
    this.oublieMessages(); this.mode = 'ordonner'; this.ctl.actif = false;
    $('#accueil').hidden = true; $('#ordonner').hidden = false; $('#ord-resultat').textContent = '';
    this.ordre = melange(this.etapes.slice()); this.essais = 0;
    this.dessineCartes(null);
  }

  // faux : cartes à déplacer (aDeplacer), ou null avant la vérification. Le signe double la couleur ; les trois premières
  // cartes à déplacer disent où aller et pourquoi, les suivantes seulement dans quel sens.
  dessineCartes(faux) {
    const L = $('#cartes'), indices = faux ? [...faux.keys()].slice(0, 3) : []; L.innerHTML = '';
    this.ordre.forEach((e, i) => {
      const li = document.createElement('li'), f = faux?.get(i); li.className = 'carte'; li.dataset.id = e.id;
      if (faux) li.classList.add(f ? 'faux' : 'juste');
      li.tabIndex = 0;
      const sens = f && (f.haut ? '✕ Plus haut' : '✕ Plus bas'), v = f?.voisine, mot = f?.haut ? 'avant' : 'après';
      const note = !faux ? '' : !f ? `<small>✓ ${esc(e.point)}</small>` : !indices.includes(i) ? `<small>${sens}.</small>`
        : `<small>${sens} : ${mot} « ${esc(v.texte_court)} ». Pourquoi : ${pointDe(v) === pointDe(e) ? `les deux sont au ${pointDe(e)}, dans cet ordre` : `${esc(e.point)}, ${mot} ${lePoint(v)}`}.</small>`;
      li.innerHTML = `<span class="rang">${i + 1}</span><span class="txt">${fr(`${esc(e.texte_court)}${e.conditionnelle ? `<em>Conditionnelle : ${esc(e.conditionnelle)}</em>` : ''}${note}`)}</span><span class="poignee" aria-hidden="true"></span>`;
      L.appendChild(li);
    });
    this.activeGlisser(L);
  }

  activeGlisser(L) {
    let tenue = null, fantome = null, dy = 0, y = 0, defile = 0, bouge = false;
    const liste = L.parentElement;
    // place la carte tenue sous le doigt ; près d'un bord, la liste défile tant qu'on y reste
    const suit = () => {
      fantome.style.top = (y - dy) + 'px';
      let avant = null; for (const x of L.children) { if (x === tenue) continue; const r = x.getBoundingClientRect(); if (y < r.top + r.height / 2) { avant = x; break; } }
      if (avant ? tenue.nextElementSibling !== avant : L.lastElementChild !== tenue) L.insertBefore(tenue, avant);
    };
    const bords = () => {
      const b = liste.getBoundingClientRect(), d = y < b.top + 50 ? -9 : y > b.bottom - 50 ? 9 : 0;
      if (d && bouge && tenue) { liste.scrollTop += d; suit(); }
    };
    // carte posée : elle seule perd son signe (les couleurs de toutes les cartes s'effaçaient au premier déplacement)
    const relit = c => {
      const avant = this.ordre.map(e => e.id).join();
      this.ordre = [...L.children].map(li => this.etapes.find(e => e.id === li.dataset.id));
      if (this.ordre.map(e => e.id).join() === avant) return;
      [...L.children].forEach((li, i) => { li.querySelector('.rang').textContent = i + 1; });
      if (c.classList.contains('juste') || c.classList.contains('faux')) { c.classList.remove('juste', 'faux'); c.querySelector('small')?.remove(); $('#ord-resultat').textContent = fr('Carte déplacée. Touchez « Vérifier » quand vous êtes prêt.'); }
    };
    L.onpointerdown = ev => {
      const c = ev.target.closest('.carte'); if (!c || tenue || ev.button > 0) return;   // un second doigt laissait la première carte en double à l'écran
      if (ev.pointerType === 'touch' && !ev.target.closest('.poignee')) return;   // au doigt, hors de la poignée : la liste défile
      ev.preventDefault(); tenue = c; y = ev.clientY; bouge = false; const r = c.getBoundingClientRect(); dy = ev.clientY - r.top;
      fantome = c.cloneNode(true); fantome.classList.add('fantome'); fantome.style.width = r.width + 'px'; fantome.style.left = r.left + 'px'; fantome.style.top = r.top + 'px';
      document.body.appendChild(fantome); c.classList.add('tenue'); L.setPointerCapture(ev.pointerId);
      clearInterval(defile); defile = setInterval(bords, 30);
    };
    L.onpointermove = ev => {
      if (!tenue) return;
      y = ev.clientY; bouge = true; suit();
    };
    const fin = () => {
      clearInterval(defile);
      if (!tenue) return; const c = tenue; tenue.classList.remove('tenue'); fantome.remove(); tenue = null;
      relit(c);
    };
    // clavier : ↑ et ↓ déplacent la carte choisie avec Tab
    L.onkeydown = ev => {
      const c = ev.target.closest('.carte'), haut = ev.key === 'ArrowUp'; if (!c || tenue || (!haut && ev.key !== 'ArrowDown')) return;
      ev.preventDefault();
      const v = haut ? c.previousElementSibling : c.nextElementSibling; if (!v) return;
      if (haut) L.insertBefore(c, v); else L.insertBefore(v, c);
      relit(c); c.focus(); c.scrollIntoView({ block: 'nearest' });
    };
    L.onpointerup = fin; L.onpointercancel = fin;
  }

  verifieOrdre() {
    const faux = aDeplacer(this.ordre), N = this.ordre.length, k = faux.size, R = $('#ord-resultat'); this.dessineCartes(faux);
    R.innerHTML = fr(`<b>${N - k} / ${N}</b> étapes dans le bon ordre. ${!k ? 'Séquence conforme à PRO-OP-ITH-004.'
      : k === 1 ? 'Une seule carte à déplacer (✕, en rouge) : elle dit où aller.' : `${k} cartes à déplacer (✕, en rouge)${k > 3 ? ' ; les trois premières disent où aller' : ' : elles disent où aller'}.`}`);
    if (!k || ++this.essais < 3) return;
    // après trois essais, la réponse est offerte
    const b = document.createElement('button'); b.className = 'sec'; b.textContent = 'Voir l\'ordre de la procédure'; b.style.cssText = 'display:block;margin-top:8px'; b.onclick = () => this.montreOrdre(); R.append(b);
  }
  montreOrdre() {
    this.ordre = this.etapes.slice().sort((a, b) => a.ordre - b.ordre); this.essais = 0; this.dessineCartes(new Map());
    $('#ord-resultat').textContent = fr('Voici l\'ordre de PRO-OP-ITH-004. « Mélanger » pour réessayer.'); $('#cartes').parentElement.scrollTop = 0;
  }

  // ---------------- utilitaires ----------------
  // le message reste le temps de le lire ; une faute ou une alarme (⚠) attend ensuite qu'on touche l'écran ou une touche :
  // quand elle arrive, on regarde la machine, pas le texte
  toast(t, ms = 2600, perime = null) { t = fr(t); affiche(t, dureeMessage(t, ms), perime); }
  /** On change d'endroit (menu, activité, nouvelle partie) : les messages de celui qu'on quitte partent avec lui. « Cinq erreurs se cachent… » se lisait encore à la console, à la place de sa consigne. */
  oublieMessages() { while (messages.length) retire(messages[0]); }
  /** Retire ce message s'il est encore à l'écran : on a fait ce qu'il demandait. */
  retireToast(t) { const m = messages.find(m => m.t === fr(t)); if (m) retire(m); }

  accueil() {
    this.mode = 'visite'; this.partie = null; this.ch.animCubex?.termine(); this.ch.restaure(); this.remetPostures();
    for (const s of ['#hud', '#fiche', '#bilan', '#ordonner']) $(s).hidden = true;
    $('#accueil').hidden = false; this.ctl.actif = false; this.majMenu();
  }
}
