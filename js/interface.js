// interface.js (v62) : interface adaptée à l'appareil (plan « expérience, réalisme et appareils », lot 2).
//  - ordinateur : souris verrouillée pour regarder (clic dans le vide), E pour agir, Maj pour marcher vite,
//    H ou « ? » pour l'aide des touches ; la souris se libère d'elle-même quand un panneau s'ouvre ;
//  - tablette et téléphone : bouton plein écran, petite vibration au toucher d'un objet et à une erreur trouvée,
//    lien Unreal seulement sur l'accueil, invitation à tourner le téléphone à l'horizontale ;
//  - tous : premiers pas guidés (une fois par appareil), taille du texte (normale ou grande), gardée dans le navigateur.
// (v71) téléphone : plan, plein écran et aide regroupés sous « ⋯ » dans la barre du haut ; la carte des premiers pas
// se retire d'elle-même quand on quitte la visite ou le repérage.
// Rien ne change dans la scène : seulement la façon de la regarder et de la commander.

const $ = s => document.querySelector(s);
const garde = (cle, v) => { try { if (v === undefined) return localStorage.getItem(cle); localStorage.setItem(cle, v); } catch (_) { return null; } };

export function installeInterface({ ctl, jeu, renderer, toast, tactile, cell }) {
  const corps = document.body;
  corps.classList.toggle('tactile', tactile);
  corps.classList.toggle('cell', cell);
  const accueilVisible = () => !$('#accueil').hidden;
  const visible = el => el && !el.hidden && el.offsetParent !== null;

  // ---------- état « en jeu » : l'accueil est fermé (sert au lien Unreal et aux premiers pas) ----------
  const majEnJeu = () => corps.classList.toggle('en-jeu', !accueilVisible() && $('#chargement').hidden);
  new MutationObserver(majEnJeu).observe($('#accueil'), { attributes: true, attributeFilter: ['hidden'] });
  // (v71) l'écran de chargement s'en va après l'installation de l'interface : on suit aussi sa disparition
  new MutationObserver(majEnJeu).observe($('#chargement'), { attributes: true, attributeFilter: ['hidden'] });
  majEnJeu();

  // ---------- ordinateur : souris verrouillée ----------
  const modesLibres = new Set(['visite', 'reperer']);
  const panneauOuvert = () => ['#fiche', '#bilan', '#info-chariot', '#sim-equip', '#amenager', '#ordonner', '#hors-ligne', '#aide-touches', '#premiers-pas', '#plan']
    .some(s => visible($(s)));
  ctl.peutVerrouiller = () => !tactile && ctl.actif && modesLibres.has(jeu.mode) && !panneauOuvert() && !corps.classList.contains('arrosage');
  let dejaDit = false;
  ctl.onVerrou = v => {
    corps.classList.toggle('verrou', v);
    if (v && !dejaDit) { dejaDit = true; toast('Souris verrouillée : bougez-la pour regarder, clic ou E pour agir sur l\'objet au centre, Échap pour la libérer.', 5200); }
  };
  // un panneau s'ouvre, le mode change ou l'accueil revient : la souris est rendue
  setInterval(() => { if (ctl.verrouille && (!ctl.actif || !modesLibres.has(jeu.mode) || panneauOuvert() || accueilVisible())) ctl.libere(); }, 200);

  // ---------- aide des touches (H, ou bouton « ? ») ----------
  const aide = $('#aide-touches');
  const ouvreAide = () => { ctl.libere(); aide.hidden = false; $('#aide-fermer').focus(); };
  const fermeAide = () => { aide.hidden = true; };
  $('#aide-fermer').onclick = fermeAide;
  aide.addEventListener('click', e => { if (e.target === aide) fermeAide(); });
  for (const b of document.querySelectorAll('.btn-aide')) b.onclick = ouvreAide;
  addEventListener('keydown', e => {
    if (e.target.closest?.('input,textarea,select')) return;
    if (e.code === 'KeyH' && !e.repeat && accueilVisible() === false) { aide.hidden ? ouvreAide() : fermeAide(); }
    else if (e.code === 'Escape' && !aide.hidden) fermeAide();
    else if (e.code === 'KeyF' && !e.repeat && !accueilVisible() && !tactile) basculePleinEcran();
  });
  $('#aide-ordi').hidden = tactile; $('#aide-tactile').hidden = !tactile;

  // ---------- plein écran ----------
  const pePossible = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  function basculePleinEcran() {
    const d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen)?.call(d);
    else {
      const el = d.documentElement, r = (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' });
      // téléphone : à l'horizontale en plein écran quand le navigateur le permet (Android)
      Promise.resolve(r).then(() => { if (cell) screen.orientation?.lock?.('landscape').catch(() => { }); }).catch(() => { });
    }
  }
  for (const b of document.querySelectorAll('.btn-plein-ecran')) { b.hidden = !pePossible || window.__cubex?.apk; b.onclick = basculePleinEcran; }
  const majPE = () => corps.classList.toggle('plein-ecran', !!(document.fullscreenElement || document.webkitFullscreenElement));
  document.addEventListener('fullscreenchange', majPE); document.addEventListener('webkitfullscreenchange', majPE);

  // ---------- (v71) téléphone : plan, plein écran et aide sous « ⋯ » (index.html : .hud-plus) ----------
  // Sur tablette et ordinateur le bouton « ⋯ » n'existe pas à l'écran : les trois boutons restent côte à côte.
  for (const g of document.querySelectorAll('.hud-plus')) {
    const b = g.querySelector('.btn-plus'), barre = g.parentElement;
    const regle = o => { g.classList.toggle('ouvert', o); barre.classList.toggle('plus-ouvert', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); };
    b.addEventListener('click', e => { e.stopPropagation(); regle(!g.classList.contains('ouvert')); });
    g.querySelector('.plus-contenu').addEventListener('click', () => regle(false));          // un choix fait, la liste se referme
    addEventListener('pointerdown', e => { if (g.classList.contains('ouvert') && !g.contains(e.target)) regle(false); }, { capture: true, passive: true });
  }

  // ---------- vibration (tactile) : objet touché, erreur trouvée ----------
  const vibre = ms => { if (tactile) try { navigator.vibrate?.(ms); } catch (_) { } };
  const choix = ctl.onChoix;
  ctl.onChoix = (x, y) => { const r = choix?.(x, y); if (r) vibre(12); return r; };
  new MutationObserver(() => { if (!$('#fiche').hidden) vibre([30, 60, 30]); }).observe($('#fiche'), { attributes: true, attributeFilter: ['hidden'] });

  // ---------- téléphone tenu à la verticale : proposer de le tourner (une fois par partie) ----------
  let tourneDit = false;
  const verifieOrientation = () => {
    if (!cell || tourneDit || accueilVisible() || !matchMedia('(orientation: portrait)').matches) return;
    tourneDit = true; toast('Conseil : tournez le téléphone à l\'horizontale pour mieux voir le chantier.', 4200);
  };
  new MutationObserver(verifieOrientation).observe($('#accueil'), { attributes: true, attributeFilter: ['hidden'] });

  // ---------- taille du texte ----------
  const selTexte = $('#sel-texte');
  const appliqueTexte = v => corps.classList.toggle('grand-texte', v === 'grand');
  appliqueTexte(garde('cubex-texte'));
  if (selTexte) { selTexte.value = garde('cubex-texte') === 'grand' ? 'grand' : 'normal'; selTexte.onchange = () => { garde('cubex-texte', selTexte.value); appliqueTexte(selTexte.value); }; }

  // ---------- premiers pas (une fois par appareil, en entrant dans le chantier) ----------
  const pp = $('#premiers-pas');
  // (v71) sur téléphone, plan, plein écran et aide sont sous « ⋯ » : la troisième carte le dit
  const sousPlus = () => { const b = document.querySelector('.btn-plus'); return !!b && getComputedStyle(b).display !== 'none'; };
  const etapes = tactile ? [
    ['Regarder', 'Glissez un doigt sur l\'écran pour tourner la tête.'],
    ['Marcher', 'Poussez la manette jaune en bas à gauche dans la direction voulue.'],
    ['Agir', () => 'Touchez un objet (foreuse, boyau, compresseur, chariot) pour le choisir ou vous en servir. '
      + (sousPlus() ? 'Le bouton ⋯ en haut donne le plan du chantier, le plein écran et l\'aide.' : 'Le bouton ⛶ met le jeu en plein écran.')],
  ] : [
    ['Regarder', 'Cliquez dans la scène : la souris se verrouille et vous regardez en la bougeant. Échap la libère. (Glisser avec le bouton enfoncé marche aussi.)'],
    ['Marcher', 'Z Q S D (ou W A S D) ou les flèches pour marcher, Maj pour aller plus vite, molette pour avancer d\'un pas.'],
    ['Agir', 'Visez un objet avec le point blanc puis cliquez ou appuyez sur E. H affiche l\'aide des touches, F le plein écran.'],
  ];
  let n = 0;
  const montreEtape = () => {
    const [t, d] = etapes[n];
    $('#pp-titre').textContent = t; $('#pp-texte').textContent = typeof d === 'function' ? d() : d; $('#pp-rang').textContent = `${n + 1} / ${etapes.length}`;
    $('#pp-suivant').textContent = n < etapes.length - 1 ? 'Suivant' : 'C\'est parti';
  };
  $('#pp-suivant').onclick = () => { if (++n >= etapes.length) { pp.hidden = true; garde('cubex-premiers-pas', '1'); } else montreEtape(); };
  $('#pp-passer').onclick = () => { pp.hidden = true; garde('cubex-premiers-pas', '1'); };
  const proposePremiersPas = () => {
    // (v65) seulement en visite libre et en repérage (au pilotage et dans les panneaux, ces cartes ne s'appliquent pas)
    if (garde('cubex-premiers-pas') || accueilVisible() || !ctl.actif || !modesLibres.has(jeu.mode)) return;
    n = 0; montreEtape(); pp.hidden = false;
  };
  new MutationObserver(() => setTimeout(proposePremiersPas, 600)).observe($('#accueil'), { attributes: true, attributeFilter: ['hidden'] });
  // (v71) la carte ne s'applique qu'à la visite et au repérage : elle se retire quand on les quitte (elle restait posée
  // sur le menu, sur une fiche ou sur un panneau). Elle n'est pas notée comme vue : elle revient à la prochaine visite.
  setInterval(() => { if (!pp.hidden && (accueilVisible() || !modesLibres.has(jeu.mode))) pp.hidden = true; }, 200);
  const btnPP = $('#btn-premiers-pas');
  if (btnPP) btnPP.onclick = () => { garde('cubex-premiers-pas', ''); try { localStorage.removeItem('cubex-premiers-pas'); } catch (_) { } fermeAide(); n = 0; montreEtape(); pp.hidden = false; };

  // ---------- manette de jeu branchée : on le dit une fois ----------
  ctl.onManetteJeu = nom => toast('Manette de jeu détectée : stick gauche marcher, stick droit regarder, A agir.', 4200);

  return { basculePleinEcran, vibre };
}
