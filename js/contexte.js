// contexte.js (v74) : que faire quand la carte graphique lâche (événement « webglcontextlost » du navigateur).
//
// Deux causes très différentes donnent le même événement :
//  - la mémoire graphique a manqué pendant qu'on jouait (tablette, téléphone) : il faut alléger, sinon ça recommence ;
//  - le jeu était à l'arrière-plan (autre appli, autre onglet, écran éteint, ordinateur en veille) et le système a
//    repris la carte graphique : le chantier tenait très bien en mémoire, il n'y a rien à alléger.
// Jusqu'à la v73, les deux cas descendaient la qualité d'un cran, et le second cran finissait sur un message sans
// issue. Maintenant, une perte à l'arrière-plan fait reprendre le jeu à la MÊME qualité, au retour devant l'écran.
//
// Module sans dépendance (essais/contexte.test.mjs) ; le branchement est dans main.js.

/** Après le retour au premier plan, une perte signalée dans ce délai vient encore de la mise en veille (ms). */
export const DELAI_RETOUR_MS = 5000;

/**
 * Décide de la suite après la perte de la carte graphique.
 *   cachee          la page est à l'arrière-plan au moment de la perte (document.hidden)
 *   depuisRetourMs  temps écoulé depuis le dernier retour au premier plan (Infinity : jamais partie)
 *   mobile          qualité tablette / téléphone en cours ; legere : qualité allégée en cours (dernier cran)
 *   apk             appli Android : ni page ni onglets, le message parle des autres applis
 * Renvoie { action, cran, message } :
 *   'reprendre'  recharger à la même qualité (au retour devant l'écran si la page est cachée) ;
 *   'descendre'  recharger un cran plus bas (cran : 'mobile' ou 'legere') ;
 *   'bloquer'    dernier cran déjà atteint et perte en plein jeu : message et bouton « Recharger le jeu », sans rien relancer seul.
 */
export function decidePerte({ cachee = false, depuisRetourMs = Infinity, mobile = false, legere = false, apk = false } = {}) {
  const veille = cachee || (depuisRetourMs >= 0 && depuisRetourMs < DELAI_RETOUR_MS);
  if (veille) return { action: 'reprendre', cran: null, message: 'Le jeu était en veille : reprise du chantier à la même qualité…' };
  if (legere) return { action: 'bloquer', cran: null, message: `Cet appareil n’a pas assez de mémoire graphique pour le chantier. Fermez les autres ${apk ? 'applis' : 'onglets'}, puis touchez « Recharger le jeu ».` };
  // qualité haute ou maximale (ordinateur, appli Android) : d'abord la qualité tablette, puis l'allégée
  const cran = mobile ? 'legere' : 'mobile';
  return { action: 'descendre', cran, message: cran === 'mobile' ? 'Mémoire graphique pleine : rechargement en qualité tablette…' : 'Mémoire graphique pleine : rechargement en qualité allégée…' };
}

/**
 * Branche la décision sur une page. Tout ce qui touche au navigateur est passé en paramètre (essais sans navigateur) :
 *   canevas   élément qui reçoit « webglcontextlost » ; doc : document (hidden, visibilitychange)
 *   etat      () => ({ mobile, legere, apk }) ; affiche(texte, bouton) : montre le message, avec « Recharger le jeu » si rien ne suit
 *   recharge()            recharge la page telle quelle ; descend(cran) : recharge un cran plus bas
 *   horloge() en ms ; plusTard(fn, ms) : setTimeout
 * Renvoie { derniere() } : la dernière décision prise (essais, mesure).
 */
export function installePerteContexte({ canevas, doc, etat, affiche, recharge, descend, horloge = () => performance.now(), plusTard = (f, ms) => setTimeout(f, ms) }) {
  let retour = -Infinity, derniere = null, enAttente = false;
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) return;
    retour = horloge();
    if (enAttente) { enAttente = false; plusTard(recharge, 300); }   // retour devant l'écran : on reprend maintenant
  });
  canevas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    if (derniere && derniere.action !== 'bloquer') return;   // une suite est déjà lancée (rechargement en cours ou attendu)
    const d = derniere = decidePerte({ cachee: !!doc.hidden, depuisRetourMs: horloge() - retour, ...etat() });
    affiche(d.message, d.action === 'bloquer');
    if (d.action === 'reprendre') { if (doc.hidden) enAttente = true; else plusTard(recharge, 800); }
    else if (d.action === 'descendre') plusTard(() => descend(d.cran), 800);
  });
  return { derniere: () => derniere };
}

/** Sans toucher ni touche pendant ce temps, l'appareil peut s'éteindre : une tablette oubliée en jeu se viderait (ms). */
export const OUBLI_MS = 20 * 60000;

/**
 * Garde l'écran allumé pendant une activité, le chargement ou un téléchargement. En démonstration devant un groupe, la
 * tablette s'éteignait au bout d'une minute ou deux sans toucher ; et un téléphone éteint arrête son téléchargement.
 * Au menu, l'appareil fait comme d'habitude. Le navigateur rend l'écran dès que la page est cachée : on le redemande au
 * retour. S'il refuse (batterie basse) ou ne sait pas le faire, rien ne change.
 *   verrou : navigator.wakeLock ; occupe() : il faut garder l'écran ; doc : document ; horloge() en ms ; chaque(fn, ms) : setInterval
 */
export function installeVeille({ verrou, doc, occupe, horloge = () => performance.now(), chaque = (f, ms) => setInterval(f, ms) }) {
  if (!verrou) return null;
  let garde = null, enCours = false, touche = horloge();
  const voulu = () => !doc.hidden && horloge() - touche < OUBLI_MS && !!occupe();
  const regle = async () => {
    if (enCours || voulu() === !!garde) return;
    enCours = true;
    try {
      if (garde) { const g = garde; garde = null; await g.release(); }
      else { const g = garde = await verrou.request('screen'); g.addEventListener('release', () => { if (garde === g) garde = null; }); }
    } catch (_) { }
    enCours = false;
  };
  for (const t of ['pointerdown', 'keydown']) doc.addEventListener(t, () => { touche = horloge(); }, { capture: true, passive: true });
  doc.addEventListener('visibilitychange', regle); chaque(regle, 3000); regle();
  return { regle, garde: () => !!garde };
}
