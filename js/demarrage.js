// demarrage.js (v71) : le menu pendant le chargement du chantier.
// Avant, un écran noir « Chargement… » durait tout le chargement et le menu n'arrivait qu'à la fin. Le menu est maintenant
// là tout de suite, sur fond noir tant que la scène n'est pas prête : on le lit, on change la qualité (ce qui recharge la
// page, sans avoir attendu pour rien), on prépare le hors-ligne, et on choisit déjà son activité. L'activité choisie est
// retenue (contour jaune, sablier) et démarre toute seule dès que le chantier est prêt ; la toucher de nouveau l'annule.
// Rien ne se charge plus vite : l'attente se passe après le choix au lieu d'avant.

/** Nom d'une tuile du menu, sans sa description (<small>) : « Piloter la Cubex, mât couché (transport) » pour un départ. */
export function nomActivite(b) {
  const propre = e => [...e.childNodes].filter(n => n.nodeType === 3 || n.nodeName === 'B').map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
  const tuile = b.closest?.('.piloter');
  if (tuile && tuile !== b) return `${propre(tuile)}, ${propre(b).toLowerCase()}`;
  return propre(b);
}

/** Texte de la ligne d'état : progression, puis ce qui se passera une fois le chantier prêt. */
export function texteAttente(progression, retenue) {
  const p = progression || 'Chargement du chantier…';
  return retenue ? `${p} « ${retenue} » démarrera dès que le chantier sera prêt (un second toucher l'annule).`
    : `${p} Touchez déjà une activité : elle démarrera toute seule.`;
}

/**
 * Affiche le menu pendant le chargement. Renvoie :
 *   progres(texte, part)  texte de progression (null : inchangé) et part faite, de 0 à 1 (indéfini : inchangée) ;
 *   erreur(texte)         le chargement a échoué : message dans le menu et bouton « Recharger le jeu », activités grisées ;
 *   demande(texte, bouton)  rien ne se télécharge avant un oui : la question et son bouton sont dans le menu. Renvoie une promesse
 *                         et accepte() (réponse donnée autrement : l'appareil a retrouvé le Wi-Fi) ;
 *   perdu(texte, bouton)  la carte graphique a lâché : retour à l'écran de chargement seul, avec ce texte (bouton : rien ne se
 *                         relance tout seul, « Recharger le jeu » le propose) ;
 *   pret()                le chantier est prêt : le fond noir s'en va et l'activité retenue démarre.
 */
export function installeDemarrage() {
  const $ = s => document.querySelector(s);
  const accueil = $('#accueil'), fond = $('#chargement'), choix = accueil?.querySelector('.choix');
  const etat = $('#accueil-charge'), etatTxt = $('#accueil-charge-txt'), barreMenu = etat?.querySelector('.barre i');
  const txt = $('#charge-txt'), barre = $('#barre i');
  const oui = $('#accueil-charge-oui');
  // « Recharger le jeu » : l'appli Android et le jeu en plein écran n'ont aucun bouton du navigateur pour le faire
  const proposeRecharge = (b, oui) => { if (!b) return; b.hidden = !oui; if (oui) { b.textContent = 'Recharger le jeu'; b.onclick = () => location.reload(); } };
  let retenue = null, fini = false, lache = false, question = '', progression = txt?.textContent || 'Chargement du chantier…';   // (le poids du premier chargement est déjà écrit)
  // réglages branchés seulement une fois le jeu chargé (texte, son, mesure) : inertes d'ici là
  const geles = ['#sel-texte', '#sel-son', '#chk-mesure'].map($).filter(e => e && !e.disabled);
  const ecrit = () => { if (etatTxt && !fini) etatTxt.textContent = question || texteAttente(progression, retenue ? nomActivite(retenue) : ''); };
  const marque = () => { for (const x of choix.querySelectorAll('.retenu')) x.classList.remove('retenu'); retenue?.classList.add('retenu'); };
  // pendant le chargement, toucher une activité la retient (les vrais boutons ne sont branchés qu'à la fin)
  const retient = e => {
    if (fini) return;
    const b = e.target.closest?.('button, [role=button]');
    if (!b || !choix.contains(b) || b.hidden) return;
    e.preventDefault(); e.stopPropagation();
    retenue = retenue === b ? null : b;
    marque(); ecrit();
  };
  if (accueil && fond && choix && etat) {
    fond.classList.add('fond'); accueil.hidden = false; etat.hidden = false;
    for (const e of geles) e.disabled = true;
    choix.addEventListener('click', retient, true);
    // « Piloter la Cubex » contient deux boutons : c'est un bloc et non un vrai bouton, Entrée et Espace n'y faisaient rien
    choix.addEventListener('keydown', e => {
      const b = e.target; if (e.repeat || (e.key !== 'Enter' && e.key !== ' ') || !b.classList?.contains('piloter')) return;
      e.preventDefault(); b.click();
    });
    ecrit();
  }
  return {
    progres(texte, part) {
      // (v74) la carte graphique a lâché : son message reste à l'écran (le chargement, qui continue un instant, l'effaçait)
      if (lache) return;
      if (texte != null) { progression = texte; if (txt) txt.textContent = texte; ecrit(); }
      if (part !== undefined) { const l = Math.round(100 * Math.min(1, Math.max(0, part))) + '%'; if (barre) barre.style.width = l; if (barreMenu) barreMenu.style.width = l; }
    },
    erreur(texte) {
      if (lache) return;   // (v74) suite de la perte de la carte graphique : son message en dit plus
      // les activités ne peuvent plus démarrer : grisées, sans toucher (le reste du menu, hors ligne et qualité, reste)
      fini = true; retenue = null; if (choix) { marque(); choix.classList.add('inerte'); }
      if (txt) txt.textContent = texte;
      if (etat && etatTxt) { etat.hidden = false; etat.classList.add('mal'); etatTxt.textContent = texte; }
      proposeRecharge(oui, true);
    },
    demande(texte, bouton) {
      let accepte = () => { };
      const reponse = !oui || !etatTxt ? Promise.resolve() : new Promise(ok => {
        accepte = () => { question = ''; oui.hidden = true; ecrit(); ok(); };
        question = texte; oui.textContent = bouton; oui.hidden = false; oui.onclick = accepte; ecrit();
      });
      return { reponse, accepte };
    },
    perdu(texte, bouton = false) {
      fini = true; lache = true; retenue = null; if (choix) marque();
      if (fond) { fond.classList.remove('fond'); fond.hidden = false; }
      if (accueil) accueil.hidden = true;   // le menu laisse la place au message (il le recouvrait)
      if (txt && texte) txt.textContent = texte;
      proposeRecharge($('#charge-recharge'), bouton);
    },
    pret() {
      if (fini) return;
      fini = true;
      choix?.removeEventListener('click', retient, true);
      for (const e of geles) e.disabled = false;
      if (etat) etat.hidden = true;
      if (fond) { fond.hidden = true; fond.classList.remove('fond'); }
      const b = retenue; retenue = null;
      if (choix) marque();
      if (b && accueil && !accueil.hidden) b.click();
    },
    get retenue() { return retenue; },
  };
}

/**
 * Choix de la qualité au menu (v82). La qualité se décide au chargement : la page doit être rechargée. Même règle que « repartir
 * d'un chantier neuf » (recharge() et repart(), main.js) : une partie en cours n'est perdue qu'après un oui, et sans réseau un jeu
 * gardé en partie reste ouvert (il ne rouvrirait pas sous terre). Le choix est retenu dans tous les cas : il sert à la prochaine
 * ouverture. Rien en cours et jeu rechargeable : la page se recharge tout de suite.
 *   sel : la liste ; bouton : « Recharger maintenant » (caché d'ici là) ; enCours() : une partie serait perdue ;
 *   rechargeable() : promesse, la page rouvrirait-elle ? ; garde(valeur) : retient le choix ; dit(texte, ms) ; recharge()
 */
export function installeQualite({ sel, bouton, enCours, rechargeable, garde, dit, recharge }) {
  const depart = sel.value; let tour = 0;
  const nom = () => `Qualité « ${(sel.selectedOptions?.[0]?.textContent || sel.value).split(' (')[0]} » retenue pour la prochaine ouverture`;
  const previent = () => { bouton.hidden = false; dit(`${nom()} du jeu. Votre partie continue. Pour l'avoir tout de suite, touchez « ${bouton.textContent} » : le chantier repart à neuf.`, 8000); };
  const essaie = async confirme => {
    const n = ++tour, attente = setTimeout(() => dit('Vérification du réseau…', 6000), 700);
    const possible = await rechargeable().catch(() => false); clearTimeout(attente);
    if (n !== tour) return;                              // un autre choix a été fait pendant l'attente
    if (!possible) { bouton.hidden = false; dit(`Pas de réseau, et le jeu n'est pas au complet dans cet appareil : il ne rouvrirait pas.${enCours() ? ' Votre partie est gardée.' : ''} ${nom()} : reconnectez-vous, puis touchez « ${bouton.textContent} ».`, 8000); return; }
    if (!confirme && enCours()) previent(); else recharge();   // (une activité a pu commencer pendant l'attente)
  };
  bouton.hidden = true; bouton.onclick = () => essaie(true);
  sel.addEventListener('change', () => {
    tour++; garde(sel.value);
    if (sel.value === depart) bouton.hidden = true;      // revenu à la qualité en cours : rien à recharger
    else if (enCours()) previent(); else essaie(false);
  });
}

/**
 * « Touchez encore pour confirmer » (v82) : le premier toucher d'un bouton affiche l'avertissement, le second agit. Un double toucher
 * (doigt qui rebondit, double clic) effaçait la partie avant qu'on ait pu lire : le second ne compte qu'après une seconde, et
 * pendant dix. Une touche Entrée tenue enfoncée répète le clic : tant que les clics se suivent de près, ils ne confirment rien.
 * Renvoie demande(id) : 'avertir' (afficher le message), 'attendre' (trop vite : le message reste à l'écran) ou 'oui'.
 */
export function creeConfirmation({ horloge = () => performance.now(), mini = 1000, maxi = 10000, suite = 300 } = {}) {
  let qui = null, averti = 0, dernier = 0;
  return id => {
    const t = horloge(), depuis = t - dernier; dernier = t;
    if (qui !== id || t - averti > maxi) { qui = id; averti = t; return 'avertir'; }
    if (t - averti < mini || depuis < suite) return 'attendre';
    qui = null; return 'oui';
  };
}
