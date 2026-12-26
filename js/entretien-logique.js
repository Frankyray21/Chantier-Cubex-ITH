// entretien-logique.js (v76) : règles du mode « Entretien mensuel », sans page ni 3D (essais/entretien.test.mjs).
// La fiche est donnees/entretien_mensuel.json : une tâche par ligne du programme d'entretien mensuel de la foreuse ITH
// (Machines Roger), placée sur une pièce de la Cubex MRI 5200.
// Types de tâche :
//   inspecter : un constat (normal ou défaut tiré au hasard) ; la personne coche « Vérifié » ou « À faire ».
//   regler    : une lecture au cadran ; la personne tourne la vis jusqu'à la spec puis valide (elle peut valider sans régler).
//   changer   : la pièce ou le réglage à mettre ; la personne choisit parmi trois, puis la ligne est faite.
// Déroulement : les tâches « marche » (essais et réglages, foreuse en marche) d'abord, puis le cadenassage des énergies,
// puis les tâches foreuse arrêtée, puis la remise en service (son cadenas retiré, les énergies rendues).

export const PHASES = ['marche', 'cadenassage', 'arret', 'remise'];

// générateur pseudo-aléatoire à graine (mulberry32) : parties rejouables dans les essais
export function aleatoire(graine = Date.now()) {
  let a = graine >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const tachesDe = (fiche, zone) => fiche.taches.filter(t => !zone || zone === 'tout' || t.zone === zone);

// une valeur lue est-elle dans la spec ? (spec « max » sans minimum connu : à zéro, rien n'est réglé, ce n'est pas juste)
export function enSpec(r, v) {
  if (r.cible !== undefined) return Math.abs(v - r.cible) <= r.tol + 1e-9;
  if (v < (r.min ?? 0) - 1e-9 || v <= 0) return false;
  if (r.max !== undefined && v > r.max + 1e-9) return false;
  return true;
}

// spec d'une ligne ; le minimum des Jaw vient de la procédure, pas de la fiche mensuelle : sa source est écrite avec lui
export const specDe = t => (t.spec === '%' ? 'usure à noter en %' : t.spec || '') + (t.reglage?.sourceMin ? ` ; ${fmt(t.reglage.min)} ${t.reglage.unite} au moins (${t.reglage.sourceMin})` : '');
// côté où la valeur sort de la spec
export const ecartSpec = (r, v) => enSpec(r, v) ? '' : v <= 0 ? 'à zéro, rien n\'est réglé' : v < (r.cible ?? r.min ?? 0) ? 'trop bas' : 'trop haut';

const arrondi = (v, pas) => Math.round(v / pas) * pas;

// lecture au cadran : hors spec (défaut) ou dans la spec, toujours sur un cran de la vis
export function lecture(r, defaut, rnd) {
  if (defaut) {
    for (let i = 0; i < 50; i++) {
      const [a, b] = r.defaut, v = arrondi(a + (b - a) * rnd(), r.pas);
      if (!enSpec(r, v) && v >= 0 && v <= r.echelle) return v;
    }
    return r.defaut[1];
  }
  if (r.cible !== undefined) return r.cible + arrondi((rnd() * 2 - 1) * r.tol, r.pas);
  const lo = r.min ?? r.max * 0.8, hi = r.max ?? r.min * 1.5;
  let v = arrondi(lo + (hi - lo) * rnd(), r.pas);
  return enSpec(r, v) ? v : arrondi((lo + hi) / 2, r.pas);
}

// tire les défauts d'une partie : environ un tiers des tâches qui peuvent en avoir, au moins 2
export function tirePartie(fiche, zone, rnd = Math.random) {
  const taches = tachesDe(fiche, zone);
  const possibles = taches.filter(t => t.type === 'inspecter' || t.type === 'regler');
  const n = Math.min(possibles.length, Math.max(2, Math.round(possibles.length * 0.33)));
  const ordre = possibles.map(t => [rnd(), t.id]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
  const fautifs = new Set(ordre);
  const etats = {};
  for (const t of taches) {
    const e = { defaut: fautifs.has(t.id), reponse: null };
    if (t.type === 'inspecter' && e.defaut) e.variante = Math.floor(rnd() * t.defauts.length);
    if (t.type === 'regler') { e.lu = lecture(t.reglage, e.defaut, rnd); e.valeur = e.lu; }
    if (t.type === 'changer') { e.choix = t.choix.map(c => [rnd(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]); e.essais = 0; }
    etats[t.id] = e;
  }
  return { zone: zone || 'tout', taches, etats, energies: {}, remise: {}, refus: 0, desordre: {}, phase: taches.some(t => t.marche) ? 'marche' : 'cadenassage' };
}

// fiche en cours, à garder dans l'appareil (js/entretien.js) : tout, sauf les lignes, qui viennent de la fiche du jeu
export const aGarder = ({ taches, ...p }) => p;
// remet une fiche gardée où on l'a laissée ; null si elle ne correspond plus à la fiche du jeu (ligne ajoutée, choix changé)
export function reprend(fiche, o) {
  if (!o?.etats || !PHASES.includes(o.phase)) return null;
  const taches = tachesDe(fiche, o.zone);
  if (!taches.length || taches.length !== Object.keys(o.etats).length) return null;
  for (const t of taches) {
    const e = o.etats[t.id]; if (!e) return null;
    if (t.type === 'inspecter' && e.defaut && !t.defauts[e.variante]) return null;
    if (t.type === 'regler' && !Number.isFinite(e.valeur)) return null;
    if (t.type === 'changer' && (e.choix?.length !== t.choix.length || !t.choix.every(c => e.choix.includes(c)))) return null;
  }
  return { ...o, energies: o.energies || {}, remise: o.remise || {}, taches };
}
// lignes sans réponse, toutes étapes comprises
export const vides = p => p.taches.filter(t => !p.etats[t.id].reponse).length;

export const constat = (t, e) => t.type !== 'inspecter' ? null : e.defaut ? t.defauts[e.variante].constat : t.normal;

// tourne la vis de réglage d'un cran (sens = +1 ou -1)
export function tourneVis(t, e, sens) {
  const r = t.reglage;
  e.valeur = Math.min(r.echelle, Math.max(0, +(e.valeur + sens * r.pas).toFixed(3)));
  return e.valeur;
}

// réponse de la personne ; renvoie le verdict { juste, attendu, note }
export function repond(t, e, rep) {
  if (t.type === 'changer') {
    e.essais++;
    const juste = rep === t.spec || rep === t.choix[0];
    if (juste) e.reponse = { choix: 'verifie', juste: e.essais === 1, note: (/^Changer/.test(t.texte) ? `${t.choix[0]} installé` : `Réglé à ${t.choix[0]}`) + (e.essais === 1 ? '' : ', pas du premier coup') };
    return { juste, attendu: t.choix[0] };
  }
  if (t.type === 'regler') {
    const ok = enSpec(t.reglage, e.valeur), regle = e.valeur !== e.lu;
    const u = t.reglage.unite;
    const note = regle ? `Lu ${fmt(e.lu)} ${u}, réglé à ${fmt(e.valeur)} ${u}` : `Lu ${fmt(e.lu)} ${u}`;
    e.reponse = { choix: ok ? 'verifie' : 'afaire', juste: ok, note: ok ? note : `${note} : hors spec (${ecartSpec(t.reglage, e.valeur)})` };
    return { juste: ok, attendu: specDe(t), lu: e.lu, valeur: e.valeur };
  }
  const attendu = e.defaut ? 'afaire' : 'verifie';
  e.reponse = { choix: rep, juste: rep === attendu, note: rep === 'afaire' ? (e.defaut ? t.defauts[e.variante].note : 'Signalé sans défaut réel') : t.noteVerifie || '' };
  return { juste: rep === attendu, attendu, note: e.defaut ? t.defauts[e.variante].note : null };
}

export const fmt = v => (Math.round(v * 10) / 10).toLocaleString('fr-CA');

export const dePhase = (p, phase) => p.taches.filter(t => phase === 'marche' ? t.marche : !t.marche);
export const restantes = (p, phase) => dePhase(p, phase).filter(t => !p.etats[t.id].reponse);

// cadenassage : l'électricité d'abord et l'essai de démarrage en dernier (fiche CUBEX, juillet 2023) ; entre les deux, la
// personne choisit : aucune source n'ordonne l'air, l'hydraulique et l'eau. Un geste refusé est compté (bilan)
const refuse = (p, id, avant) => { p.refus = (p.refus || 0) + 1; (p.desordre ||= {})[id] = avant.id; };
export function cadenasse(fiche, p, id) {
  const liste = fiche.energies;
  if (!liste.some(x => x.id === id)) return { ok: false, raison: 'inconnue' };
  if (p.energies[id]) return { ok: false, raison: 'deja' };
  const avant = id === 'essai' ? liste.find(x => x.id !== 'essai' && !p.energies[x.id]) : id !== liste[0].id && !p.energies[liste[0].id] ? liste[0] : null;
  if (avant) { refuse(p, id, avant); return { ok: false, raison: id === 'essai' ? 'essai-trop-tot' : 'ordre', avant }; }
  p.energies[id] = true;
  const fini = liste.every(x => p.energies[x.id]);
  if (fini) p.phase = 'arret';
  return { ok: true, fini };
}

// remise en service, entretien fini : personne sur la foreuse, puis son cadenas, puis les énergies
export function remet(fiche, p, id) {
  const liste = fiche.remise, i = liste.findIndex(x => x.id === id), faits = p.remise || (p.remise = {});
  if (i < 0) return { ok: false, raison: 'inconnue' };
  if (faits[id]) return { ok: false, raison: 'deja' };
  const avant = liste.slice(0, i).find(x => !faits[x.id]);
  if (avant) { refuse(p, id, avant); return { ok: false, raison: 'ordre', avant }; }
  faits[id] = true; return { ok: true, fini: enService(fiche, p) };
}
export const enService = (fiche, p) => fiche.remise.every(x => p.remise?.[x.id]);
// au bilan : chaque geste fait trop tôt, celui qui passe avant et pourquoi (« 2 gestes dans le mauvais ordre » ne disait pas lesquels)
export function bonOrdre(fiche, p) {
  const G = [...fiche.energies, ...fiche.remise], L = new Map();   // geste qui passe avant → ceux faits trop tôt : sa raison ne se lit qu'une fois
  for (const g of G) { const a = p.desordre?.[g.id], k = g.id === 'essai' ? 'essai' : a; if (a) L.set(k, [...(L.get(k) || []), `« ${g.nom} »`]); }
  return [...L].map(([k, noms]) => { const a = G.find(x => x.id === k); return `« ${a.nom} » vient ${k === 'essai' ? 'en dernier' : `avant ${noms.join(', ').replace(/, ([^,]*)$/, ' et $1')}`}. ${a.pourquoi}`; });
}
export function finitInspection(p) { if (p.phase === 'arret') p.phase = 'remise'; return p.phase; }

// passe à l'étape suivante quand celle en cours est finie (ou que la personne choisit d'arrêter les essais)
export function finitEssais(p) { if (p.phase === 'marche') p.phase = 'cadenassage'; return p.phase; }

export function bilan(p) {
  const lignes = p.taches.map(t => ({ t, e: p.etats[t.id] }));
  const faites = lignes.filter(l => l.e.reponse);
  const justes = faites.filter(l => l.e.reponse.juste);
  const manques = lignes.filter(l => l.e.defaut && (l.t.type === 'inspecter' ? l.e.reponse?.choix !== 'afaire' : !l.e.reponse?.juste));
  const faussesAlertes = lignes.filter(l => l.t.type === 'inspecter' && !l.e.defaut && l.e.reponse?.choix === 'afaire');
  const ratees = faites.filter(l => !l.e.reponse.juste && l.t.type !== 'inspecter' && !manques.includes(l));   // pièce trouvée après un mauvais choix, bon réglage sorti de la spec
  const defauts = lignes.filter(l => l.e.defaut).length;
  return { total: lignes.length, faites: faites.length, justes: justes.length, defauts, manques, faussesAlertes, ratees, lignes };
}
