// retour.js : le bouton Retour du téléphone, le geste du bord de l'écran et le Retour du navigateur.
// Un appui ferme une seule chose, celle du dessus : fenêtre, panneau, puis l'activité en cours ; au menu, il quitte la page.
// Avant, le premier Retour fermait le jeu (ou l'appli) au milieu d'une partie.
//
// Tant que quelque chose est ouvert, l'historique du navigateur porte RESERVE entrées de plus que le menu. Retour en
// retire une : on ferme la chose du dessus, puis on remonte à la même place (history.go), prêt pour le prochain appui.
// De retour au menu, par n'importe quel bouton, elles sont toutes retirées.
// Aucune entrée n'est ajoutée en réponse à Retour : Chrome (et donc l'appli Android) saute celles qu'une page ajoute sans
// qu'on l'ait touchée depuis, et l'appui suivant quittait le jeu. La réserve couvre des appuis rapides sur un appareil lent.
import { creeConfirmation } from './demarrage.js';

export const RESERVE = 3;

/**
 * L'historique du navigateur suit le jeu. ouvert() : quelque chose est ouvert par-dessus le menu ; ferme() : ferme ce qui
 * est au-dessus. Rend regle (à appeler quand l'un ou l'autre change), quitte(f) (revient au point de départ de
 * l'historique, puis f : à faire avant d'ouvrir une autre adresse) et adresse(u) (change l'adresse de la page).
 */
export function suitHistorique({ ouvert, ferme, histoire = history, fenetre = window, delai = (f, ms) => setTimeout(f, ms) }) {
  const lu = () => histoire.state?.cubex || 0;
  // rang : entrées au-dessus du menu ; haut : la dernière encore en place devant nous ; cible : rang où notre propre
  // déplacement doit arriver ; touche : on a touché la page depuis le dernier Retour
  let rang = lu(), haut = rang, cible = null, tour = 0, touche = false, apres = null, enBas = null;

  const va = n => {
    cible = n; const c = ++tour;
    histoire.go(n - rang);
    // jamais arrivé (navigateur qui refuse) : on n'attend pas pour toujours, et ce qui devait suivre se fait quand même
    delai(() => { if (cible === null || c !== tour) return; cible = null; rang = lu(); suite(); }, 1000);
  };
  const suite = () => { const f = apres; apres = null; f?.(); };
  function regle() {
    if (cible !== null) return;
    if (apres || !ouvert()) {
      if (rang) { va(0); return; }
      enBas?.(); enBas = null; suite(); return;
    }
    if (rang >= RESERVE) return;
    if (!rang && touche) {
      try { for (let i = 1; i <= RESERVE; i++) { histoire.pushState({ cubex: i }, ''); rang = haut = i; } } catch (_) { /* refusé : Retour quitte la page, comme avant */ }
    } else if (haut > rang) va(haut);
  }

  fenetre.addEventListener('popstate', () => {
    const recul = rang - lu(); rang = lu();
    if (recul <= 0 || rang === cible) { cible = null; regle(); return; }   // notre déplacement, ou « Avancer » du navigateur
    touche = false;
    for (let i = 0; i < recul && ouvert(); i++) ferme();
    regle();
  });
  // page rendue telle quelle par le navigateur (retour de la version Unreal)
  fenetre.addEventListener('pageshow', e => { if (e.persisted) { rang = haut = lu(); cible = null; regle(); } });
  // (Échap ne compte pas comme un toucher pour Chrome)
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) fenetre.addEventListener(t, e => { if (e.isTrusted === false || e.key === 'Escape') return; touche = true; regle(); }, { capture: true, passive: true });
  if (rang) va(0);   // page rechargée au milieu d'une activité : on repart du menu, l'historique aussi

  return {
    regle,
    quitte(f) { apres = f; regle(); },
    adresse(u) { const pose = () => histoire.replaceState(histoire.state, '', u); pose(); if (rang) enBas = pose; },
  };
}

const visible = e => !!e && !e.hidden && e.getClientRects().length > 0;
const nomme = (f, nom) => [...f.querySelectorAll('button')].find(b => b.textContent.trim() === nom && visible(b));
const menu = f => nomme(f, 'Menu');

/** Ce qui peut être ouvert, du dessus vers le dessous : [son cadre, le bouton qui le ferme]. */
export const COUCHES = [
  ['#aide-touches', '#aide-fermer'], ['#plan', '#plan-fermer'], ['#hors-ligne', '#hl-fermer'],
  ['.hud-plus.ouvert', f => f.querySelector('.btn-plus')],
  // bilans : on sort. « Reprendre la console » ferait tourner en rond, son « Menu » rouvre le bilan.
  ['#pil-bilan', menu], ['#ent-bilan', menu], ['#bilan', menu],
  ['#fiche', '#btn-fiche-ok'], ['#ent-fiche', '#ent-fiche-fermer'], ['#ent-carte', '#ent-carte-fermer'],
  // entretien : la question « Reprendre ? » ramène au choix des zones, le choix des zones au menu
  ['#ent-choix', () => document.querySelector('#ent-autre') || document.querySelector('#ent-choix-fermer')],
  ['#pas-a-pas', f => nomme(f, 'Autre série') || menu(f)],
  ['#ordonner', menu, 'ordonner'],
  ['#premiers-pas', '#pp-passer'], ['#info-chariot', '#ch-fermer'],
  ['#console-ip67.tel.ouvert', f => f.querySelector('.ip-outils [aria-expanded="true"]')],   // téléphone : l'écran de la console
  ['#amenager', () => (visible(document.querySelector('#am-sel')) ? '#am-desel' : '#am-fermer')], ['#sim-equip', '#sim-equip .se-fermer'],
];
const REGLAGES = ['#ligne-qualite.ouvert', () => { const b = document.querySelector('#btn-reglages'); return visible(b) ? b : null; }];   // téléphone, au menu

/** Branche le bouton Retour sur la page. jeu() : le jeu une fois chargé (undefined avant). */
export function installeRetour({ jeu, histoire, fenetre, delai, horloge }) {
  const $ = s => document.querySelector(s), accueil = $('#accueil');
  const bouton = ([cadre, b]) => { const f = $(cadre); if (!visible(f)) return null; const x = typeof b === 'function' ? b(f) : b; return typeof x === 'string' ? $(x) : x; };
  const dessus = () => { for (const c of accueil.hidden ? COUCHES : [...COUCHES, REGLAGES]) { const b = bouton(c); if (b) return { b, perd: c[2] }; } return null; };

  // une partie serait perdue : le premier Retour le dit, le second (après une seconde) sort ; la même confirmation
  // qu'ailleurs dans le jeu (demarrage.js). Un geste du bord de l'écran part facilement en tournant la tête du doigt.
  const confirme = creeConfirmation(horloge ? { horloge } : {}), etapes = () => jeu()?.ordre || [], ordre = () => etapes().map(e => e.id).join();
  let depart = '';
  const ordonner = $('#ordonner'); if (ordonner) new MutationObserver(() => { if (!ordonner.hidden) depart = ordre(); }).observe(ordonner, { attributes: true, attributeFilter: ['hidden'] });
  const PERTES = {
    reperer: () => (jeu()?.mode === 'reperer' && jeu().partie ? 'Votre partie n\'est pas finie, et elle ne sera pas gardée.' : ''),
    // rien de déplacé, ou tout est à sa place : rien à perdre
    ordonner: () => (ordre() !== depart && !etapes().every((e, i, l) => !i || l[i - 1].ordre <= e.ordre) ? 'L\'ordre de vos étapes ne sera pas gardé.' : ''),
  };
  const sort = (b, perd) => {
    const p = PERTES[perd]?.(), t = `${p} Faites Retour encore une fois pour revenir au menu.`, c = p ? confirme(perd) : 'oui';
    if (c === 'avertir') jeu().toast(t, 8000);
    if (c === 'oui') { if (p) jeu().retireToast(t); b?.click(); }
  };

  // la carte graphique a lâché (demarrage.js, perdu) : il ne reste que le message ; Retour quitte la page, il ne rouvre pas le menu
  const charge = $('#chargement'), perdu = () => visible(charge) && !charge.classList.contains('fond');
  const suivi = suitHistorique({
    ouvert: () => !perdu() && (accueil.hidden || !!dessus()),
    ferme: () => { const x = dessus(); if (x) sort(x.b, x.perd); else if (accueil.hidden) sort(menu(document) || $('.btn-accueil'), 'reperer'); },
    ...(histoire && { histoire }), ...(fenetre && { fenetre }), ...(delai && { delai }),
  });
  const o = new MutationObserver(suivi.regle);
  for (const [s, a] of [['#accueil', 'hidden'], ['#chargement', 'hidden'], ['#aide-touches', 'hidden'], ['#plan', 'hidden'], ['#hors-ligne', 'hidden'], ['#ligne-qualite', 'class']]) if ($(s)) o.observe($(s), { attributes: true, attributeFilter: [a] });
  return suivi;
}
