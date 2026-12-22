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

export function installeInterface({ ctl, jeu, renderer, toast, tactile, cell, onFenetre }) {
  const corps = document.body;
  corps.classList.toggle('tactile', tactile);
  corps.classList.toggle('cell', cell);
  const accueilVisible = () => !$('#accueil').hidden;
  // (offsetParent est toujours nul pour un élément « position: fixed », et tous les panneaux le sont : on regarde s'il a
  // une place à l'écran)
  const visible = el => !!el && !el.hidden && el.getClientRects().length > 0;

  // ---------- état « en jeu » : l'accueil est fermé (sert au lien Unreal et aux premiers pas) ----------
  const majEnJeu = () => corps.classList.toggle('en-jeu', !accueilVisible() && $('#chargement').hidden);
  new MutationObserver(majEnJeu).observe($('#accueil'), { attributes: true, attributeFilter: ['hidden'] });
  // (v71) l'écran de chargement s'en va après l'installation de l'interface : on suit aussi sa disparition
  new MutationObserver(majEnJeu).observe($('#chargement'), { attributes: true, attributeFilter: ['hidden'] });
  majEnJeu();

  // ---------- ordinateur : souris verrouillée ----------
  const modesLibres = new Set(['visite', 'reperer']);
  // (pas les premiers pas : leur première carte dit justement de cliquer dans la scène pour verrouiller la souris)
  const panneauOuvert = () => ['#fiche', '#bilan', '#info-chariot', '#sim-equip', '#amenager', '#ordonner', '#pas-a-pas', '#hors-ligne', '#aide-touches', '#plan']
    .some(s => visible($(s)));
  ctl.peutVerrouiller = () => !tactile && ctl.actif && modesLibres.has(jeu.mode) && !panneauOuvert() && !corps.classList.contains('arrosage');
  let dejaDit = false;
  ctl.onVerrou = v => {
    corps.classList.toggle('verrou', v);
    if (v && !dejaDit) { dejaDit = true; toast('Souris verrouillée : bougez-la pour regarder, clic ou E pour agir sur l\'objet au centre, Échap pour la libérer.', 5200); }
  };
  // un panneau s'ouvre, le mode change ou l'accueil revient : la souris est rendue
  setInterval(() => { if (ctl.verrouille && (!ctl.actif || !modesLibres.has(jeu.mode) || panneauOuvert() || accueilVisible())) ctl.libere(); }, 200);

  // ---------- fenêtres au clavier : le focus y entre à l'ouverture, Tab n'en sort pas, Échap ferme, et le focus revient
  // au bouton de départ. [fenêtre, bouton qu'Échap actionne] ; la dernière de la liste est au-dessus des autres.
  const liste = l => l.map(([s, b]) => ({ f: $(s), ferme: b })).filter(x => x.f);
  const fenetres = liste([['#ordonner', null], ['#pas-a-pas', null], ['#bilan', null], ['#ent-choix', '#ent-choix-fermer'], ['#ent-bilan', null], ['#ent-carte', '#ent-carte-fermer'], ['#ent-fiche', '#ent-fiche-fermer'],
    ['#fiche', '#btn-fiche-ok'], ['#hors-ligne', '#hl-fermer'], ['#plan', '#plan-fermer'], ['#aide-touches', '#aide-fermer']]);
  // panneaux posés à côté de la scène : la visite continue derrière, donc Tab peut en sortir ; le reste est pareil
  // (aménager : Échap lâche d'abord l'équipement choisi, puis ferme le panneau)
  const cotes = liste([['#amenager', () => (visible($('#am-sel')) ? '#am-desel' : '#am-fermer')], ['#premiers-pas', '#pp-passer'], ['#info-chariot', '#ch-fermer'], ['#sim-equip', '#sim-equip .se-fermer']]);
  const enHaut = l => { for (let i = l.length - 1; i >= 0; i--) if (visible(l[i].f)) return l[i]; return null; }, dessus = () => enHaut(fenetres);
  for (const x of [...fenetres, ...cotes]) {
    const p = x.f.classList.contains('panneau') ? x.f : x.f.querySelector('.panneau'); if (!p) continue;
    p.tabIndex = -1; if (fenetres.includes(x)) p.setAttribute('aria-modal', 'true');
    let avant = null, ouverte = visible(x.f);
    new MutationObserver(() => {
      const o = visible(x.f); if (o === ouverte) return; ouverte = o;
      if (o && fenetres.includes(x)) onFenetre?.();
      if (o) { avant = document.activeElement; if (!x.f.contains(avant)) { p.scrollTop = 0; p.focus({ preventScroll: true }); } }
      else { const a = document.activeElement; if (avant && avant !== document.body && visible(avant) && (!a || a === document.body || x.f.contains(a))) avant.focus({ preventScroll: true }); avant = null; }
    }).observe(x.f, { attributes: true, attributeFilter: ['hidden'] });
  }
  addEventListener('keydown', e => {
    if (e.key !== 'Tab' && e.key !== 'Escape') return;
    const x = dessus() || (e.key === 'Escape' ? enHaut(cotes) : null); if (!x) return;
    if (e.key === 'Escape') {   // une seule fenêtre à la fois : les autres écouteurs d'Échap n'en ferment pas une deuxième
      if (x.ferme) { e.preventDefault(); e.stopImmediatePropagation(); $(typeof x.ferme === 'function' ? x.ferme() : x.ferme).click(); }
      return;
    }
    const l = [...x.f.querySelectorAll('button, select, input, summary, a[href], [tabindex]')].filter(b => !b.disabled && b.tabIndex >= 0 && visible(b));
    if (!l.length) { e.preventDefault(); return; }
    const i = l.indexOf(document.activeElement);
    if (e.shiftKey ? i <= 0 : i < 0 || i === l.length - 1) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); }
  }, true);

  // une fenêtre est ouverte par-dessus le jeu : celles d'ici, et celles que les autres modules posent (bilan du pilotage)
  const fenetreOuverte = () => [...document.querySelectorAll('[aria-modal="true"]')].some(visible);

  // manette de jeu : A ou B ferme la fenêtre du dessus. Vrai si une fenêtre est ouverte (l'appui ne va pas à la scène).
  ctl.onFenetre = () => { const x = dessus(); if (x?.ferme) $(x.ferme).click(); return !!x; };

  // ---------- aide des touches (H, ou bouton « ? ») ----------
  const aide = $('#aide-touches');
  const ouvreAide = () => {
    // l'aide de ce qu'on a en main : aux commandes de la Cubex, les touches sont celles de la console
    const con = jeu.mode === 'pilote';
    $('#aide-titre').textContent = con ? 'Commandes de la console, au clavier' : 'Commandes';
    $('#aide-console').hidden = !con; $('#aide-ordi').hidden = con || tactile; $('#aide-tactile').hidden = con || !tactile;
    $('#btn-premiers-pas').hidden = !modesLibres.has(jeu.mode);   // ces cartes ne tiennent qu'en visite et en repérage
    ctl.libere(); aide.hidden = false;
  };
  const fermeAide = () => { aide.hidden = true; };
  $('#aide-fermer').onclick = fermeAide;
  aide.addEventListener('click', e => { if (e.target === aide) fermeAide(); });
  for (const b of document.querySelectorAll('.btn-aide')) b.onclick = ouvreAide;
  addEventListener('keydown', e => {
    if (e.target.closest?.('input,textarea,select')) return;
    if (e.code === 'KeyH' && !e.repeat && accueilVisible() === false) { aide.hidden ? ouvreAide() : fermeAide(); }
    else if (e.code === 'KeyF' && !e.repeat && !accueilVisible() && !tactile) basculePleinEcran();
  });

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
    if (!$('#toast').hidden) { setTimeout(verifieOrientation, 500); return; }   // la consigne de l'activité se lit d'abord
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
  ctl.onManetteJeu = nom => toast('Manette de jeu détectée : stick gauche marcher, stick droit regarder, A agir ou fermer une fiche.', 4200);

  return { basculePleinEcran, vibre, fenetreOuverte };
}
