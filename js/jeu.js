// jeu.js : modes « Repérer les erreurs » et « Ordonner les étapes ».
import { SCENARIOS, jouable } from './dangers.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GRAV = { 1: 'Écart d\'organisation', 2: 'Blessure sérieuse possible', 3: 'Blessure grave ou mortelle possible' };
/** Durée d'un message bref (ms) : celle qu'on demande, jamais moins que le temps de le lire (0,4 s par mot, 3 s au moins). */
export const dureeMessage = (t, ms = 0) => Math.max(ms, 3000, 400 * String(t).split(/\s+/).filter(m => /[\p{L}\d]/u.test(m)).length);
const melange = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class Jeu {
  constructor(ch, ctl, donnees) {
    this.ch = ch; this.ctl = ctl; this.dangers = donnees.dangers.dangers; this.etapes = donnees.etapes.etapes;
    this.mode = 'visite'; this.partie = null;
  }

  // ---------------- Repérer ----------------
  // tire n erreurs : au moins 2 de gravité 3 et 1 de gravité 2, jamais deux erreurs sur le même acteur
  tire(n = 5) {
    // erreurs possibles : leurs acteurs doivent être dans la scène (équipement retiré à l'aménagement, mât couché…)
    const possibles = this.dangers.filter(d => jouable(this.ch, d.id));
    let mieux = [];
    for (let essai = 0; essai < 200; essai++) {
      const pris = [], occupes = new Set();
      for (const d of melange(possibles.slice())) {
        const sc = SCENARIOS[d.id];
        if (sc.modifie.some(a => occupes.has(a))) continue;
        pris.push(d); sc.modifie.forEach(a => occupes.add(a));
        if (pris.length === n) break;
      }
      const g3 = pris.filter(d => d.gravite === 3).length, g2 = pris.filter(d => d.gravite === 2).length;
      if (pris.length === n && g3 >= 2 && g2 >= 1) return pris;
      if (pris.length > mieux.length) mieux = pris;
    }
    return mieux;   // chantier dégarni : moins d'erreurs, ou moins graves, mais toutes trouvables
  }

  demarreReperer(ids) {
    this.ch.animCubex?.termine(); this.ch.restaure(); this.remetPostures();
    const choisis = ids ? ids.map(id => this.dangers.find(d => d.id === id)) : this.tire(5);
    this.partie = { erreurs: choisis.map(d => ({ d, cibles: SCENARIOS[d.id].cibles.slice(), trouvee: false })), rates: 0, debut: performance.now() };
    for (const e of this.partie.erreurs) { const r = SCENARIOS[e.d.id].applique(this.ch); if (Array.isArray(r)) e.cibles = r; }
    this.ch.asseoirTravailleurs();   // les travailleurs déplacés par les scénarios reprennent la hauteur du sol
    this.mode = 'reperer'; this.majHud();
    $('#hud').hidden = false; $('#accueil').hidden = true;
    this.ctl.place(24.4, 0.4, Math.PI / 2);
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
    if (e) { e.trouvee = true; this.majHud(); this.fiche(e.d, true); return; }
    const deja = this.partie.erreurs.find(e => e.trouvee && e.cibles.includes(id));
    if (deja) { this.toast('Déjà signalée : ' + deja.d.titre); return; }
    this.partie.rates++; this.majHud();
    this.toast('Rien d\'anormal ici : ' + (this.ch.acteurs[id]?.nom || 'cet objet'));
  }

  majHud() {
    const p = this.partie; if (!p) return;
    const n = p.erreurs.filter(e => e.trouvee).length;
    $('#compte').textContent = `${n} / ${p.erreurs.length}`;
    $('#rates').textContent = p.rates;
    $('#points').innerHTML = p.erreurs.map(e => `<i class="${e.trouvee ? 'ok' : ''}"></i>`).join('');
  }

  fiche(d, trouvee) {
    const r = d.regle;
    $('#fiche-contenu').innerHTML = `
      <div class="fiche-tete g${d.gravite}"><span class="etiq">${trouvee ? 'Erreur trouvée' : 'Erreur manquée'}</span><span class="grav">Gravité ${d.gravite} · ${esc(GRAV[d.gravite])}</span></div>
      <h2>${esc(d.titre)}</h2>
      <p class="desc">${esc(d.description)}</p>
      <section class="regle"><h3>La règle</h3><p class="ref">${esc(r.procedure)} · point ${esc(r.point)}</p><blockquote>${esc(r.texte)}</blockquote>
        ${(d.regles_complementaires || []).map(x => `<p class="compl">${esc(x)}</p>`).join('')}</section>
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
    const tot = p.erreurs.reduce((s, e) => s + e.d.gravite, 0), pts = p.erreurs.filter(e => e.trouvee).reduce((s, e) => s + e.d.gravite, 0);
    const manquees = p.erreurs.filter(e => !e.trouvee), trouvees = p.erreurs.filter(e => e.trouvee);
    const procs = [...new Set(manquees.map(e => e.d.regle.procedure))];
    const min = Math.round((performance.now() - p.debut) / 60000);
    $('#bilan-contenu').innerHTML = `
      <h2>Bilan de la partie</h2>
      <div class="score"><b>${trouvees.length} / ${p.erreurs.length}</b> erreurs trouvées<br><span>${pts} / ${tot} points pondérés par la gravité · ${p.rates} clic${p.rates > 1 ? 's' : ''} à côté · ${min} min</span></div>
      ${trouvees.length ? `<h3>Trouvées</h3><ul>${trouvees.map(e => `<li><button class="lien" data-id="${e.d.id}">${esc(e.d.titre)}</button> <span class="g g${e.d.gravite}">Gravité ${e.d.gravite}</span></li>`).join('')}</ul>` : ''}
      ${manquees.length ? `<h3>Manquées</h3><ul>${manquees.map(e => `<li><button class="lien" data-id="${e.d.id}">${esc(e.d.titre)}</button> <span class="g g${e.d.gravite}">Gravité ${e.d.gravite}</span></li>`).join('')}</ul>` : ''}
      <p class="aide">${[...new Set(p.erreurs.map(e => e.d.gravite))].sort().reverse().map(g => `Gravité ${g} : ${GRAV[g].toLowerCase()}.`).join(' ')}</p>
      <h3>Procédures à revoir</h3><p>${procs.length ? procs.map(esc).join(', ') : 'Aucune : toutes les erreurs ont été trouvées.'}</p>
      <p class="aide">Touchez une erreur pour revoir sa fiche et sa question de causerie.</p>`;
    $('#bilan').hidden = false; $('#hud').hidden = true;
    for (const b of document.querySelectorAll('#bilan .lien')) b.onclick = () => { const d = this.dangers.find(x => x.id === b.dataset.id); $('#bilan').hidden = true; this.fiche(d, p.erreurs.find(e => e.d.id === d.id).trouvee); this.retourBilan = true; };
  }

  // ---------------- Ordonner ----------------
  demarreOrdonner() {
    this.mode = 'ordonner'; this.ctl.actif = false;
    $('#accueil').hidden = true; $('#ordonner').hidden = false; $('#ord-resultat').textContent = '';
    this.ordre = melange(this.etapes.slice());
    this.dessineCartes(false);
  }

  dessineCartes(verifie) {
    const L = $('#cartes'); L.innerHTML = '';
    this.ordre.forEach((e, i) => {
      const li = document.createElement('li'); li.className = 'carte'; li.dataset.id = e.id;
      if (verifie) li.classList.add(this.bienPlacee(i) ? 'juste' : 'faux');
      li.tabIndex = 0;
      li.innerHTML = `<span class="rang">${i + 1}</span><span class="txt">${esc(e.texte_court)}${e.conditionnelle ? `<em>Conditionnelle : ${esc(e.conditionnelle)}</em>` : ''}${verifie ? `<small>${esc(e.point)}</small>` : ''}</span><span class="poignee" aria-hidden="true"></span>`;
      L.appendChild(li);
    });
    this.activeGlisser(L);
  }

  bienPlacee(i) {
    const e = this.ordre[i], attendu = this.etapes.find(x => x.ordre === i + 1);
    return e.ordre === i + 1 || (e.groupe_permutable && attendu && attendu.groupe_permutable === e.groupe_permutable);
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
    const relit = () => {
      this.ordre = [...L.children].map(li => this.etapes.find(e => e.id === li.dataset.id));
      [...L.children].forEach((li, i) => { li.querySelector('.rang').textContent = i + 1; li.classList.remove('juste', 'faux'); });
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
      if (!tenue) return; tenue.classList.remove('tenue'); fantome.remove(); tenue = null;
      relit();
    };
    // clavier : ↑ et ↓ déplacent la carte choisie avec Tab
    L.onkeydown = ev => {
      const c = ev.target.closest('.carte'), haut = ev.key === 'ArrowUp'; if (!c || tenue || (!haut && ev.key !== 'ArrowDown')) return;
      ev.preventDefault();
      const v = haut ? c.previousElementSibling : c.nextElementSibling; if (!v) return;
      if (haut) L.insertBefore(c, v); else L.insertBefore(v, c);
      relit(); c.focus(); c.scrollIntoView({ block: 'nearest' });
    };
    L.onpointerup = fin; L.onpointercancel = fin;
  }

  verifieOrdre() {
    this.dessineCartes(true);
    const justes = this.ordre.filter((_, i) => this.bienPlacee(i)).length;
    $('#ord-resultat').innerHTML = `<b>${justes} / ${this.ordre.length}</b> étapes à la bonne place. ${justes === this.ordre.length ? 'Séquence conforme à PRO-OP-ITH-004.' : 'Les cartes rouges sont mal placées ; déplacez-les puis vérifiez de nouveau.'}`;
  }

  // ---------------- utilitaires ----------------
  // le message reste le temps de le lire ; une faute ou une alarme (⚠) attend ensuite qu'on touche l'écran ou une touche :
  // quand elle arrive, on regarde la machine, pas le texte
  toast(t, ms = 2600) {
    // espaces insécables du français : avant « : » et « », fines avant ; ! ?, après «
    t = String(t).replace(/ ([:»])/g, '\u00a0$1').replace(/ ([;!?])/g, '\u202f$1').replace(/« /g, '«\u00a0');
    const el = $('#toast'); el.textContent = t; el.hidden = false; el.classList.remove('anim'); void el.offsetWidth; el.classList.add('anim');
    clearTimeout(this._t); this._attend?.();
    this._t = setTimeout(() => {
      if (!t.startsWith('⚠')) { el.hidden = true; return; }
      const E = ['pointerdown', 'keydown'], fin = () => { this._attend(); el.hidden = true; };
      this._attend = () => { for (const e of E) removeEventListener(e, fin, true); this._attend = null; };
      for (const e of E) addEventListener(e, fin, true);
    }, dureeMessage(t, ms));
  }

  accueil() {
    this.mode = 'visite'; this.partie = null; this.ch.animCubex?.termine(); this.ch.restaure(); this.remetPostures();
    for (const s of ['#hud', '#fiche', '#bilan', '#ordonner']) $(s).hidden = true;
    $('#accueil').hidden = false; this.ctl.actif = false;
  }
}
