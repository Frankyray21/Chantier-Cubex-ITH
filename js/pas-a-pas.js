// pas-a-pas.js : « Changer le marteau », geste par geste (PRO-OP-ITH-016), et deux courtes séries du même genre : installer
// la bit à la main (PRO-OP-ITH-001, points 6 à 11) et nettoyer le collet (PRO-OP-ITH-014, points 3 g à k).
// À chaque étape, la personne choisit le prochain geste parmi quelques cartes. Un geste qui vient trop tôt est refusé, avec
// la raison, le point et la page ; le bilan dit les gestes à revoir. Tous les textes viennent de
// donnees/gestes_pas_a_pas.json, où chaque geste porte son point, sa page et ce qui doit être fait avant.
// Essai : essais/pas-a-pas.test.mjs
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fr = t => String(t).replace(/ ([:»])/g, '\u00a0$1').replace(/ ([;!?])/g, '\u202f$1').replace(/« /g, '«\u00a0');   // espaces insécables du français
// séries en cours, une par série : « Menu » ou « Autre série » au milieu remettait tout à zéro (34 gestes au complet)
const CLE = 'chantierCubex.marteau.v1';
const lisGardees = () => { try { const o = JSON.parse(localStorage.getItem(CLE)); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } };
const ecritGardees = o => { try { localStorage.setItem(CLE, JSON.stringify(o)); } catch (_) { /* stockage indisponible : la série reste en mémoire */ } };
const melange = (a, h) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(h() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Gestes d'une série, dans l'ordre à suivre, chacun avec sa partie. */
export function gestesDe(donnees, serie) {
  return serie.parties.flatMap(id => { const partie = donnees.parties.find(p => p.id === id); return partie.etapes.map(e => ({ ...e, partie })); });
}
/** « PRO-OP-ITH-016, point 5, page 2 » ; sans page quand la page n'est pas dans le dépôt. */
export function reference(g) {
  const p = g.partie; return `${p.procedure}, ${p.ensemble ? p.points : `point ${g.point}`}${g.page ? `, page ${g.page}` : ''}`;
}
/**
 * Cartes proposées pour le geste k : le bon, les deux suivants (ceux qu'on ferait en sautant une étape) et un autre plus
 * loin dans la même partie ; à la fin de la série, des gestes déjà faits. Jamais deux gestes pareils (« Ouvrir les jaws »
 * revient deux fois) ; une autre partie ne vient pas d'avance (approcher le chariot plus tôt ne serait pas une erreur).
 */
export function cartes(G, k, hasard = Math.random) {
  const pris = [k], pareil = (i, j) => G[i].texte === G[j].texte || !!G[i].pareil && G[i].pareil === G[j].pareil;
  const ajoute = i => { if (pris.length < 4 && !pris.some(j => pareil(i, j))) pris.push(i); };
  const apres = G.map((_, i) => i).filter(i => i > k), loin = melange(apres.slice(2).filter(i => G[i].partie === G[k].partie), hasard);
  for (const i of [...apres.slice(0, 2), ...loin]) ajoute(i);
  for (let i = k - 1; i >= 0 && pris.length < 3; i--) ajoute(i);
  return melange(pris, hasard);
}

/** Une partie : l'état du jeu, sans écran. */
export class Partie {
  constructor(donnees, serie, hasard = Math.random) {
    this.serie = serie; this.G = gestesDe(donnees, serie); this.hasard = hasard; this.k = 0; this.manques = new Map();
    this.sers();
  }
  sers() { this.offre = this.k < this.G.length ? cartes(this.G, this.k, this.hasard) : []; this.refus = new Map(); }
  get finie() { return this.k >= this.G.length; }
  /** Le geste i est choisi : { juste, texte, ref }. Un refus dit pourquoi, et compte une fois pour le geste attendu. */
  choisit(i) {
    if (this.finie || !this.offre.includes(i) || this.refus.has(i)) return null;
    const G = this.G, g = G[i];
    if (i === this.k) { this.k++; this.sers(); return { juste: true, texte: g.texte, ref: reference(g) }; }
    this.manques.set(this.k, (this.manques.get(this.k) || 0) + 1);
    const avant = i < this.k ? g : G.find(x => x.partie.procedure === g.partie.procedure && x.point === g.voir) || g;
    const r = { juste: false, texte: i < this.k ? 'Déjà fait.' : `Pas encore. ${g.raison}`, ref: reference(avant) };
    this.refus.set(i, r); return r;
  }
  /** De quoi la reprendre plus tard ; null si rien n'est commencé, ou si tout est fait. */
  aGarder() { return this.finie || !this.k && !this.manques.size ? null : { k: this.k, sur: this.G.length, manques: [...this.manques] }; }
  /** La série reprise au geste où elle en était, avec ses fautes ; null si la garde est abîmée ou d'une autre version. */
  static reprise(donnees, serie, o, hasard) {
    const p = new Partie(donnees, serie, hasard), nb = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
    if (o?.sur !== p.G.length || !nb(o.k, 0, o.sur - 1) || !Array.isArray(o.manques) || !o.manques.every(m => nb(m?.[0], 0, o.k) && nb(m[1], 1, 1e6))) return null;
    p.k = o.k; p.manques = new Map(o.manques); p.sers(); return p;
  }
  /** Gestes trouvés du premier coup, gestes à revoir (avec la raison) et pages à relire. */
  bilan() {
    const G = this.G, revoir = [...this.manques].sort((a, b) => a[0] - b[0]).map(([k, n]) => ({ texte: G[k].texte, ref: reference(G[k]), n,
      pourquoi: k + 1 < G.length ? `Avant « ${G[k + 1].texte} » : ${G[k + 1].raison.charAt(0).toLowerCase()}${G[k + 1].raison.slice(1)}` : 'C\'est le dernier geste de la série.' }));
    const pages = [...new Set([...this.manques.keys()].sort((a, b) => a - b).map(k => { const g = G[k]; return `${g.partie.procedure}, ${g.page ? `page ${g.page}` : g.partie.points}`; }))];
    return { sur: G.length, bons: this.k - [...this.manques.keys()].filter(k => k < this.k).length, revoir, pages, atteint: this.finie };
  }
}

/**
 * Double toucher : le second tombait sur une carte dessinée entre les deux, et comptait une réponse que personne n'avait
 * donnée. Un écran neuf (neuf()) attend donc 0,4 s avant de répondre. C'est l'heure du toucher qui compte, même si la page
 * le traite en retard ; passé 2 s, tout répond : une horloge décalée ne bloquerait pas l'écran. Sert aussi à entretien.js.
 */
export function attente(ms = 400) {
  const maintenant = () => new Event('x').timeStamp;   // la même horloge que les touchers
  let dessin = -1e9;
  return { neuf() { dessin = maintenant(); }, tropTot: e => e?.timeStamp - dessin < ms && maintenant() - dessin < 2000 };
}

const STYLE = `#pas-a-pas { position: fixed; inset: 0; z-index: 15; display: grid; place-items: center; padding: 16px; background: #000a; }
#pas-a-pas .panneau { width: min(680px, 100%); max-height: calc(100dvh / var(--zoom) - 32px); display: flex; flex-direction: column; padding: 16px 18px; }
#pas-a-pas .panneau:focus { outline: none; }
#pas-a-pas h2 { margin: 0 0 4px; font-size: 21px; } #pas-a-pas h3 { margin: 14px 0 8px; font-size: 17px; }
#pas-a-pas .sous { margin: 0 0 10px; color: var(--doux); font-size: 13.5px; }
#pas-a-pas .note-serie { margin: 6px 0 0; }
#pas-a-pas .barre-pas { height: 6px; border-radius: 3px; background: #3a3f45; margin: 0 0 10px; flex: none; } #pas-a-pas .barre-pas i { display: block; height: 100%; border-radius: 3px; background: var(--jaune); }
#pas-a-pas .rappel { margin: 0; padding: 6px 0 6px 12px; border-left: 3px solid var(--rouge); font-size: 13.5px; line-height: 1.4; }
#pas-a-pas .fait { margin: 10px 0 0; padding: 0; list-style: none; color: var(--doux); font-size: 13.5px; } #pas-a-pas .fait li { margin: 3px 0; }
#pas-a-pas .gestes { display: grid; gap: 8px; } #pas-a-pas .gestes button { text-align: left; background: #262a2e; color: var(--texte); border: 1px solid var(--bord); font-weight: 500; line-height: 1.35; padding: 11px 12px; min-height: 48px; }
#pas-a-pas .gestes button small { display: block; margin-top: 4px; font-size: 13px; line-height: 1.4; }
@media (pointer: fine) { #pas-a-pas .gestes button[data-touche]::before { content: attr(data-touche) '. '; color: var(--doux); } }   /* les touches 1 à 4, au clavier */
#pas-a-pas .gestes button.faux { border-color: var(--rouge); background: #2e1c19; opacity: 1; cursor: default; } #pas-a-pas .gestes button.plein { border-color: var(--jaune); }
#pas-a-pas .dit { position: absolute; top: 0; left: 0; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
#pas-a-pas ul { margin: 0; padding-left: 18px; } #pas-a-pas ul li { margin: 7px 0; } #pas-a-pas ul li p { margin: 2px 0 0; color: var(--doux); }
#pas-a-pas .pied { margin: 12px 0 0; flex: none; } #pas-a-pas .defile { flex: 1 1 auto; min-height: 0; }
body:has(#pas-a-pas:not([hidden])) :is(#version, #lien-unreal, #manette) { display: none !important; }
@media (max-width: 600px) { #pas-a-pas { padding: 10px; } #pas-a-pas .panneau { max-height: calc(100dvh / var(--zoom) - 20px); padding: 12px; } #pas-a-pas h2 { font-size: 18px; } #pas-a-pas .pied button { flex: 1 1 auto; } }
@media (max-height: 700px) { #pas-a-pas .fait li:not(:last-child) { display: none; } #pas-a-pas .fait { margin-top: 6px; } #pas-a-pas h3 { margin-top: 10px; } }
@media (max-height: 480px) { #pas-a-pas { padding: 8px; } #pas-a-pas .panneau { max-height: calc(100dvh / var(--zoom) - 16px); padding: 10px 14px; } #pas-a-pas .gestes { grid-template-columns: 1fr 1fr; } #pas-a-pas .pied { margin-top: 8px; }
  #pas-a-pas .jeu { position: relative; } #pas-a-pas .jeu .pied { position: absolute; top: 10px; right: 14px; margin: 0; } #pas-a-pas .jeu :is(h2, h2 + .sous) { margin-right: 220px; }
  #pas-a-pas h2 { font-size: 17px; } #pas-a-pas .sous { margin-bottom: 6px; font-size: 13px; } #pas-a-pas .rappel { padding-block: 2px; font-size: 13px; line-height: 1.3; } #pas-a-pas h3 { margin: 6px 0; font-size: 15.5px; } #pas-a-pas .barre-pas { margin-bottom: 6px; height: 4px; } }`;

/** Écran du mode : liste des séries, partie, bilan. ouvre(id) : va droit à une série. */
export function installePasAPas({ onMenu, toast, lis = () => fetch('donnees/gestes_pas_a_pas.json').then(r => r.json()) }) {
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = fr(h); return e; };
  const racine = el('div'), carte = el('div', 'panneau'), corps = el('div', 'defile'), pied = el('div', 'pied');
  racine.id = 'pas-a-pas'; racine.hidden = true; carte.tabIndex = -1; carte.setAttribute('role', 'dialog'); carte.setAttribute('aria-label', 'Changer le marteau, geste par geste');
  // la réponse au dernier choix, pour le lecteur d'écran (à l'écran, elle est sur la carte et dans les gestes faits)
  const message = el('p', 'dit'); message.setAttribute('role', 'status');
  carte.append(corps, pied); racine.append(carte, message); document.head.append(el('style', '', '')); document.head.lastElementChild.textContent = STYLE; document.body.append(racine);
  let donnees = null, partie = null; const gardees = lisGardees();
  const { neuf, tropTot } = attente();
  const bouton = (texte, f, classe = '') => { const b = el('button', classe, texte); b.type = 'button'; b.onclick = e => { if (!tropTot(e)) f(); }; return b; };
  const pose = (haut, gestes, bas) => { neuf(); carte.className = `panneau${partie && !partie.finie ? ' jeu' : ''}`; corps.replaceChildren(...haut, ...(gestes ? [gestes] : [])); pied.replaceChildren(...bas); corps.scrollTop = 0; };
  const menu = () => bouton('Menu', () => {
    const k = partie?.aGarder() ? partie.k + 1 : 0; ferme(); onMenu();
    if (k) toast?.(`Série gardée dans cet appareil : « Changer le marteau » la reprend au geste ${k}.`, 4200);
  }, 'sec'), autres = () => bouton('Autre série', choix, 'sec');
  const nb = s => gestesDe(donnees, s).length;
  // après chaque réponse : la série est gardée ; au bilan, il n'y a plus rien à reprendre
  const garde = () => { const o = partie.aGarder(), id = partie.serie.id; if (o) gardees[id] = { ...o, quand: Date.now() }; else delete gardees[id]; ecritGardees(gardees); };
  const enCours = s => Partie.reprise(donnees, s, gardees[s.id]);

  function choix() {
    partie = null;
    const L = el('div', 'gestes');
    for (const s of donnees.series) {
      const P = s.parties.map(id => donnees.parties.find(p => p.id === id)), p = P[0], c = enCours(s);
      const b = bouton(`<b>${esc(s.titre)}</b><small>${c ? `En cours : geste ${c.k + 1} sur ${nb(s)}` : P.length > 1 ? `${nb(s)} gestes : ${P.map(x => esc(x.titre.toLowerCase())).join(', ')}` : `${nb(s)} gestes · ${esc(p.procedure)}, ${esc(p.points)}`}</small>`, () => commence(s), P.length > 1 ? 'plein' : '');
      L.append(b);
    }
    pose([el('h2', '', 'Changer le marteau, geste par geste'), el('p', 'sous', 'Choisissez à chaque fois le prochain geste. Un geste trop tôt est refusé, avec la raison et la page de la procédure.')], L, [menu()]);
    carte.focus({ preventScroll: true });
  }
  // une série est en cours : on demande toujours, la tablette sert à plusieurs personnes ; le jour et l'heure disent si c'est la sienne
  function commence(s) {
    const p = enCours(s); if (!p) return joue(s);
    partie = null;
    const d = new Date(gardees[s.id].quand), quand = isNaN(d) ? '' : `, le ${d.toLocaleString('fr-CA', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).replace(/ (h) /, '\u00a0$1\u00a0')}`;
    const L = el('div', 'gestes'), n = p.manques.size;
    L.append(bouton(`<b>Reprendre au geste ${p.k + 1}</b><small>${p.k} geste${p.k > 1 ? 's' : ''} fait${p.k > 1 ? 's' : ''} sur ${p.G.length}${n ? `, ${n} à revoir` : ', sans faute'}</small>`, () => joue(s, p), 'plein'),
      bouton('<b>Recommencer à neuf</b><small>Les réponses gardées sont effacées</small>', () => { delete gardees[s.id]; ecritGardees(gardees); joue(s); }));
    pose([el('h2', '', esc(s.titre)), el('p', 'sous', `Série laissée au geste ${p.k + 1}${esc(quand)}. Ce n'est pas la vôtre ? Recommencez à neuf.`)], L, [menu(), autres()]);
    message.textContent = ''; carte.focus({ preventScroll: true });
  }
  function joue(s, p) { partie = p || new Partie(donnees, s); message.textContent = ''; montre(); carte.focus({ preventScroll: true }); }
  function montre() {
    const { G, k } = partie, g = G[k], p = g.partie, L = el('div', 'gestes');
    partie.offre.forEach((i, n) => {
      const r = partie.refus.get(i), b = bouton(`${esc(G[i].texte)}${r ? `<small>✕ ${esc(r.texte)} (${esc(r.ref)})</small>` : ''}`, () => choisit(i), r ? 'faux' : '');
      if (r) b.setAttribute('aria-disabled', 'true'); b.dataset.touche = n + 1; L.append(b);
    });
    const barre = el('div', 'barre-pas', '<i></i>'); barre.firstElementChild.style.width = `${Math.round(100 * k / G.length)}%`;
    const fait = el('ol', 'fait'); for (const x of G.slice(Math.max(0, k - 2), k)) fait.append(el('li', '', `✓ ${esc(x.texte)}`));
    pose([el('h2', '', esc(p.titre)), el('p', 'sous', `Geste ${k + 1} sur ${G.length} · ${esc(p.procedure)}, ${esc(p.points)}`), barre,
      el('p', 'rappel', `${esc(p.rappel.texte)}${p.rappel.page ? ` (page ${p.rappel.page})` : ''}`), ...(p.note && G[k - 1]?.partie !== p ? [el('p', 'sous note-serie', esc(p.note))] : []), ...(k ? [fait] : []), el('h3', '', 'Quel est le prochain geste ?')], L, [menu(), autres()]);
  }
  function choisit(i) {
    const r = partie.choisit(i); if (!r) return;
    garde(); const y = corps.scrollTop;
    if (partie.finie) return bilan();
    message.textContent = `${r.juste ? '✓' : '✕'} ${r.texte}`; montre();
    if (!r.juste) corps.scrollTop = y;   // même question : la liste ne saute pas sous le doigt
    carte.focus({ preventScroll: true });
  }
  function bilan() {
    const b = partie.bilan(), s = partie.serie, P = donnees.parties, i = s.parties.length > 1 ? -1 : P.findIndex(p => p.id === s.parties[0]);
    const suite = i >= 0 && P[i + 1]?.procedure === P[i].procedure ? donnees.series.find(x => x.parties.length === 1 && x.parties[0] === P[i + 1].id) : null;
    pose([el('h2', '', 'Bilan'), el('div', 'score', `<b>${b.bons} / ${b.sur}</b> gestes trouvés du premier coup<br><span>${esc(s.titre)}</span>`),
      el('p', '', !b.revoir.length ? 'Réussi : tous les gestes dans l\'ordre de la procédure.' : 'Tous les gestes sont faits. Voici ceux à revoir.'),
      ...(b.revoir.length ? [el('h3', '', 'À revoir'), el('ul', '', b.revoir.map(r => `<li><b>${esc(r.texte)}</b><p>${esc(r.pourquoi)} (${esc(r.ref)})</p></li>`).join('')),
        el('h3', '', 'Pages à relire'), el('p', '', esc(b.pages.join(' ; ')))] : [])], null,
    [menu(), autres(), bouton('Recommencer', () => joue(s), suite ? 'sec' : ''), ...(suite ? [bouton(`Suite : ${esc(suite.titre.toLowerCase())}`, () => commence(suite))] : [])]);
    carte.focus({ preventScroll: true });
  }
  function ferme() { racine.hidden = true; partie = null; }
  // une autre fenêtre est ouverte par-dessus (l'aide, avec H) : les touches 1 à 4 ne comptent rien derrière elle
  const couvert = () => [...document.querySelectorAll('[aria-modal="true"]')].some(f => !racine.contains(f) && f.getClientRects().length > 0);
  // clavier : 1 à 4 choisit une carte (Tab et Entrée aussi)
  addEventListener('keydown', e => {
    if (racine.hidden || !partie || partie.finie || e.repeat || e.ctrlKey || e.metaKey || e.altKey || tropTot(e) || couvert()) return;
    const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code)?.[1]; if (n && partie.offre[n - 1] !== undefined) { e.preventDefault(); choisit(partie.offre[n - 1]); }
  });
  return {
    async ouvre(id) {
      racine.hidden = false; if (!donnees) { pose([el('p', '', 'Chargement…')], null, [menu()]); }
      try { donnees ||= await lis(); } catch (_) { pose([el('p', '', 'Les gestes ne se chargent pas. Vérifiez le réseau, ou préparez le hors ligne dans le menu.')], null, [menu()]); return; }
      if (racine.hidden) return;   // refermé pendant le chargement
      const s = id && donnees.series.find(x => x.id === id); if (s) commence(s); else choix();
    },
    ferme, racine, get partie() { return partie; },
  };
}
