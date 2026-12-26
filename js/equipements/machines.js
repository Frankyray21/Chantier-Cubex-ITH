// machines.js (v60) : la logique des équipements simulés du chantier (compresseur R-55, surcompresseur R-55 Booster).
// Chaque machine : état, commandes de son panneau, cadrans, physique (pas), réponses aux commandes (agir) et scénarios.
// Sources : surcompresseur = manuel ForceTech P15125-MRI section 2 (F03–F05 : remorque, moteur 1000 V 50 Hz 75 HP,
// 700 pi³/min à 90 psi en entrée, 350 psi au plus, panneau de commande du compresseur, item 11) ; R-55 = plans du dossier
// 35 (boîte à 4 cadrans 3110010, réservoir, soupape, purge, ligne d'air à vanne à actionneur, photo de terrain).
// Les seuils de régulation, les temps et l'ordre exact du panneau ne sont PAS dans ces documents : valeurs usuelles d'un
// compresseur à piston électrique, à faire confirmer (voir le README, « Choix à confirmer »). Temps accéléré ×4 environ.

const borne = (x, a, b) => Math.max(a, Math.min(b, x));
const vers = (x, cible, tau, dt) => x + (cible - x) * (1 - Math.exp(-dt / tau));
// Pression du boyau après une vanne de sortie. Vanne ouverte : celle de la machine. Vanne fermée : elle reste (une vanne isole,
// elle ne vide rien), sauf si l'autre bout tire l'air. Le boyau tombait à 0 psi tout seul en 8 s.
const boyau = (s, tire, dt) => s.sortie > 0 ? Math.max(s.p * s.sortie, Math.min(s.ligne, s.p)) : tire ? vers(s.ligne, 0, 0.8, dt) : s.ligne;
// Ce qui reste sous pression après « Arrêter et cadenasser ». Où vider ces boyaux : aucun document ne le montre, on ne le dit pas.
const reste = (...L) => (L = L.filter(Boolean)).length ? `Attention : ${L.join(' et ')} ${L.length > 1 ? 'sont encore pleins' : 'est encore plein'} d'air sous pression. Une vanne fermée ne vide rien, et la purge ne vide que la machine. N'y touchez pas avant 0 psi.` : '';
// Pression d'entrée du surcompresseur avant de démarrer (valeur d'exemple) : la même dans l'étape, le message et la faute, lue
// comme au cadran. La faute ne comptait que sous 70 psi.
const SEUIL_BP = 80, assez = psi => Math.round(psi) >= SEUIL_BP;

// ---------------------------------------------------------------- commandes communes (électricité, cadenassage)
// Cadenassage (SST) : le sectionneur ne se met pas à ON avec un cadenas posé ; un cadenas ne se pose que sectionneur à OFF.
// On dit « à ON » ou « à OFF », jamais « fermer » : dans la fiche de cadenassage CUBEX, « fermer » le disjoncteur, c'est le couper.
// Réponse : { msg } ou { refus }, faute au besoin ; demande : commandes que le message demande (jamais comptées ensuite
// comme « hors de l'ordre », simulateur.js) ; rien : le geste n'a rien changé.
// la vanne de sortie met 3 s à bouger : la toucher pendant qu'elle bouge renverse le mouvement (elle continuait de s'ouvrir, et
// se reprendre coûtait une deuxième faute)
const ouvrira = s => !(s.sortieCible ?? s.sortie > 0.5);
function agirElectrique(s, id, M) {
  if (id === 'cadenas') {
    if (s.cadenas) { s.cadenas = false; s.essai = false; return { msg: 'Votre cadenas est retiré (seul celui qui l\'a posé le retire).' }; }
    // moteur en marche : l'Arrêt d'abord (obéir à « mettez-le à OFF » coupait la machine au sectionneur, une faute)
    if (s.sect && s.moteur !== 'arret') return { refus: 'Moteur en marche : arrêtez d\'abord avec le bouton Arrêt, puis mettez le sectionneur à OFF et posez le cadenas.', demande: ['arret', 'sect', 'cadenas'] };
    if (s.sect) return { refus: 'Le sectionneur est à ON : mettez-le à OFF avant de poser le cadenas.', demande: ['sect', 'cadenas'] };
    s.cadenas = true; return { msg: 'Cadenas personnel posé sur le sectionneur, étiquette remplie.' };
  }
  if (id === 'sect') {
    if (!s.sect) {
      if (s.cadenas) return { refus: 'Un cadenas est posé sur le sectionneur : il reste à OFF.' };
      s.sect = true; return { msg: `${M.court} sous tension.` };
    }
    const enMarche = s.moteur !== 'arret';
    s.sect = false; s.moteur = 'arret'; s.tDem = 0;
    return enMarche ? { faute: { g: 1, texte: 'Sectionneur mis à OFF en marche : arrêtez d\'abord avec le bouton Arrêt. Le sectionneur coupe l\'énergie, il ne sert pas à arrêter la machine.' }, msg: 'Le moteur s\'arrête net.' }
      : { msg: `${M.court} hors tension.` };
  }
  if (id === 'arret') {
    if (s.moteur === 'arret') return { msg: 'Déjà arrêté.', rien: true };
    s.moteur = 'arret'; s.tDem = 0; return { msg: 'Arrêt : le moteur ralentit et s\'arrête.' };
  }
  if (id === 'urgence') { s.urgence = !s.urgence; if (s.urgence) { s.moteur = 'arret'; s.tDem = 0; return { msg: 'Arrêt d\'urgence enfoncé : moteur coupé.' }; } return { msg: 'Arrêt d\'urgence tiré.' }; }
  if (id === 'rearmer') {
    if (!s.defaut) return { msg: 'Aucun défaut à réarmer.', rien: true };
    if (s.T > 95) return { refus: `Température encore trop haute (${Math.round(s.T)} °C) : laissez refroidir, et trouvez la cause avant de réarmer.` };
    const d = s.defaut; s.defaut = null; s.signale = s.signale || false;
    return { msg: 'Défaut réarmé (' + d + ').' };
  }
  return null;
}

// Une vérification se fait énergie coupée : moteur arrêté, sectionneur à OFF, cadenas posé ; les boyaux, vidés aussi.
// Renvoie le refus et ce qu'il demande, ou null. Purge déjà ouverte, il n'y a qu'à attendre : demander « Purge » la faisait
// refermer, l'air restait dans la machine et la partie ne finissait plus.
function pasEncore(s, quoi, pression = 0) {
  if (s.moteur !== 'arret') return { refus: `Moteur en marche : on ne vérifie pas ${quoi}. Arrêtez et cadenassez d'abord.`, demande: ['arret', 'sect', 'cadenas'] };
  if (s.sect || !s.cadenas) return { refus: `Pas cadenassé : ${s.sect ? 'mettez le sectionneur à OFF et ' : ''}posez votre cadenas avant de vérifier ${quoi}.`, demande: s.sect ? ['sect', 'cadenas'] : ['cadenas'] };
  if (pression >= 5) return s.purge > 0.5 ? { refus: `Encore ${Math.round(pression)} psi : la purge est ouverte, l'air sort. Attendez 0 psi avant de toucher aux boyaux.` }
    : { refus: `Encore ${Math.round(pression)} psi : videz l'air (purge) avant de toucher aux boyaux.`, demande: ['purge'] };
  return null;
}

// Démarrage en faute : l'arrêter (bouton ou arrêt d'urgence) et refermer la vanne de sortie, c'est le corriger. Ces gestes ne sont
// jamais « hors de l'ordre » : arrêter pour fermer la vanne, comme le message le dit, coûtait plus cher que ne rien faire.
const enFaute = (r, g, texte, s) => { if (!r.faute) { r.faute = { g, texte }; r.demande = ['arret', 'urgence', ...(s.sortie > 0.05 ? ['sortie'] : [])]; } };
function demarrer(s, M) {
  if (s.urgence) return { refus: 'Arrêt d\'urgence enfoncé : tirez-le d\'abord.', demande: ['urgence'] };
  if (!s.sect) { if (s.cadenas) { s.essai = true; return { msg: 'Essai de démarrage : rien ne bouge. L\'énergie électrique est coupée et cadenassée.' }; } return { refus: 'Pas de tension : le sectionneur est à OFF.' }; }
  if (s.defaut) return { refus: `Défaut « ${s.defaut} » : trouvez la cause, puis réarmez.`, demande: ['rearmer'] };
  if (s.moteur !== 'arret') return { msg: 'Déjà en marche.', rien: true };
  s.moteur = 'demarrage'; s.tDem = 0;
  const r = { msg: 'Démarrage étoile-triangle…' };
  if (s.sortie > 0.05) enFaute(r, 2, 'Démarrage avec la vanne de sortie ouverte : la ligne se remplit sans avertissement. Fermez la vanne de sortie avant de démarrer, puis ouvrez-la lentement à pression.', s);
  if (!s.tour && M.id === 'r55') enFaute(r, 1, 'Démarrage sans la vérification avant démarrage (huile, courroie et garde, boyaux et câbles anti-fouet, purge).', s);
  return r;
}

// Première étape des deux scénarios « Démarrer » : machine partie avant les vérifications (« Démarrer » touché trop tôt, sectionneur
// resté à ON), on l'arrête au bouton. Le sectionneur s'entourait, et lui obéir en marche coûtait une deuxième faute. Moteur
// arrêté, ou vérifications finies : déjà faite, donc passée.
const FAUX_DEPART = { titre: 'Arrêter avec le bouton Arrêt', cmd: 'arret', garde: true, fait: s => s.moteur === 'arret' || !!s.tour, pourquoi: 'Le moteur tourne : on vérifie machine arrêtée et cadenassée.' };

// Étapes communes aux deux scénarios « Démarrer » : une machine laissée en défaut ou arrêt d'urgence enfoncé ne démarre
// pas. Elles sont déjà faites (donc passées) quand la machine est en ordre.
const REMISE = [
  { titre: 'Tirer l\'arrêt d\'urgence', cmd: 'urgence', garde: true, fait: s => !s.urgence, pourquoi: 'Il est resté enfoncé : s\'assurer que la raison de l\'arrêt est réglée avant de le tirer.' },
  { titre: 'Réarmer le défaut', cmd: 'rearmer', garde: true, fait: s => !s.defaut, pourquoi: 'Seulement une fois la cause trouvée et corrigée.' },
];

// ---------------------------------------------------------------- compresseur R-55
// le surcompresseur tourne sur l'air du R-55 (env.aval) : sans cet air, il s'arrête seul en défaut (voir son pas)
const COUPE_AVAL = { g: 1, texte: 'Air du R-55 coupé pendant que le surcompresseur tourne : il s\'arrête en défaut, encore sous pression et sans cadenas. Arrêtez-le et cadenassez-le d\'abord.' };
const LIGNE_R55 = s => reste(s.ligne >= 5 && 'le boyau après la vanne de sortie');
const RESTE_VU = ' Attention : le boyau après la vanne de sortie est encore plein d\'air. Regardez-le sans y toucher.';
export const R55 = {
  id: 'r55', type: 'r55', nom: 'Compresseur R-55', court: 'Le compresseur',
  sousTitre: 'Compresseur à piston électrique : réservoir, boîte à 4 cadrans, vanne de sortie vers la ligne d\'air.',
  etat0: () => ({ sect: false, cadenas: true, urgence: false, moteur: 'arret', tDem: 0, charge: false, p: 0, T: 18, heures: 2316.4,
    sortie: 0, ligne: 0, purge: 0, defaut: null, signale: false, tour: false, verifs: {}, panne: null, debit: 0 }),
  cadrans: [
    { id: 'p', libelle: 'Réservoir', unite: 'psi', max: 200, rouge: 150, val: s => s.p },
    { id: 'T', libelle: 'Température', unite: '°C', max: 150, rouge: 105, val: s => s.T },
  ],
  voyants: s => [
    { id: 'tension', libelle: 'Tension', on: s.sect, couleur: 'blanc' },
    { id: 'marche', libelle: s.moteur === 'demarrage' ? 'Démarrage' : s.charge ? 'En charge' : 'Marche', on: s.moteur !== 'arret', clignote: s.moteur === 'demarrage', couleur: 'vert' },
    { id: 'defaut', libelle: s.defaut ? 'Défaut : ' + s.defaut : 'Défaut', on: !!s.defaut, clignote: !!s.defaut, couleur: 'rouge' },
  ],
  groupes: [
    { titre: 'Vérifier avant de démarrer', commandes: [
      { id: 'v_huile', type: 'action', libelle: 'Niveau d\'huile (voyant)', fait: s => s.verifs.huile },
      { id: 'v_courroie', type: 'action', libelle: 'Courroie et garde jaune', fait: s => s.verifs.courroie },
      { id: 'v_boyaux', type: 'action', libelle: 'Boyaux et câbles anti-fouet', fait: s => s.verifs.boyaux },
    ] },
    { titre: 'Alimentation électrique', commandes: [
      { id: 'cadenas', type: 'bascule', libelle: s => s.cadenas ? 'Retirer mon cadenas' : 'Poser mon cadenas', on: s => s.cadenas, couleur: 'cadenas' },
      { id: 'sect', type: 'bascule', libelle: s => s.sect ? 'Sectionneur : ON' : 'Sectionneur : OFF', geste: s => `Mettre le sectionneur à ${s.sect ? 'OFF' : 'ON'}`, on: s => s.sect },
    ] },
    { titre: 'Marche', commandes: [
      { id: 'demarrer', type: 'bouton', libelle: 'Démarrer', couleur: 'vert' },
      { id: 'arret', type: 'bouton', libelle: 'Arrêt', couleur: 'rouge' },
      { id: 'urgence', type: 'bascule', libelle: s => s.urgence ? 'Arrêt d\'urgence (tirer)' : 'Arrêt d\'urgence', on: s => s.urgence, couleur: 'urgence' },
      { id: 'rearmer', type: 'bouton', libelle: 'Réarmer le défaut' },
    ] },
    { titre: 'Air', commandes: [
      { id: 'sortie', type: 'vanne', libelle: s => s.sortie > 0.98 ? 'Vanne de sortie : ouverte' : s.sortie < 0.02 ? 'Vanne de sortie : fermée' : 'Vanne de sortie…', geste: s => `${ouvrira(s) ? 'Ouvrir' : 'Fermer'} la vanne de sortie`, on: s => s.sortie > 0.5 },
      { id: 'purge', type: 'vanne', libelle: s => s.purge > 0.5 ? 'Purge du réservoir : ouverte' : 'Purge du réservoir : fermée', geste: s => `${s.purge > 0.5 ? 'Fermer' : 'Ouvrir'} la purge`, on: s => s.purge > 0.5 },
    ] },
    { titre: 'Signaler', commandes: [
      { id: 'signaler', type: 'action', libelle: 'Signaler au superviseur', fait: s => s.signale },
    ] },
  ],
  agir(s, id, env) {
    // une surchauffe passe avant : on arrête le R-55 tout de suite, sans faute. Un démarrage en faute aussi, quand le surcompresseur
    // tournait déjà sans son air : l'arrêter remet les choses comme avant
    const coupe = env.aval && !s.panne && !s.fauxDepart && (id === 'arret' && s.moteur !== 'arret' || id === 'sortie' && !ouvrira(s));
    const e = agirElectrique(s, id, R55); if (e) return coupe ? { ...e, faute: COUPE_AVAL } : e;
    if (id === 'demarrer') { const r = demarrer(s, R55); if (!r.rien) s.fauxDepart = !!r.faute && !!env.aval; return r; }
    if (id.startsWith('v_')) {
      const k = id.slice(2);
      const txt = { huile: 'Huile au milieu du voyant : niveau correct.', courroie: 'Courroie tendue, sans fissure ; garde jaune en place et boulonné.', boyaux: 'Boyaux sans coupure, raccords serrés, câbles anti-fouet (whip-check) attachés à chaque raccord.' }[k];
      const refus = pasEncore(s, { huile: 'le niveau d\'huile', courroie: 'la courroie', boyaux: 'les boyaux' }[k], k === 'boyaux' ? s.p : 0); if (refus) return refus;
      s.verifs[k] = true; s.tour = s.verifs.huile && s.verifs.courroie && s.verifs.boyaux;
      return { msg: txt + (k === 'boyaux' && s.ligne >= 5 ? RESTE_VU : '') };
    }
    if (id === 'sortie') {
      s.sortieCible = ouvrira(s) ? 1 : 0;
      const r = { msg: s.sortieCible ? 'Ouverture lente de la vanne de sortie…' : 'Fermeture de la vanne de sortie…', anime: true };
      if (s.sortieCible && s.moteur !== 'arret' && s.p < 95) r.faute = { g: 1, texte: `Vanne de sortie ouverte à ${Math.round(s.p)} psi : attendez au moins 100 psi au réservoir.` }, r.demande = ['sortie'];   // la refermer répare l'erreur
      if (coupe) r.faute = COUPE_AVAL;
      return r;
    }
    if (id === 'purge') {
      s.purge = s.purge > 0.5 ? 0 : 1;
      s.verifs.purge = true;   // une purge restée ouverte a déjà vidé l'eau : la refermer suffit
      if (s.purge) { return { msg: s.p > 5 ? 'Purge ouverte : l\'air et l\'eau de condensation sortent du réservoir (bruit fort, protecteurs auditifs).' : 'Purge ouverte : réservoir sans pression.' }; }
      return { msg: 'Purge fermée.' };
    }
    if (id === 'signaler') {
      s.signale = true; if (!(s.defaut || s.panne)) return { msg: 'Superviseur avisé.' };
      return { msg: (s.cadenas && !s.sect ? 'Superviseur avisé : défaut noté, machine cadenassée en attendant le mécanicien.' : 'Superviseur avisé : défaut noté. Le compresseur n\'est pas cadenassé : il peut encore repartir.')
        + (env.avalLibre ? ' Il reste le surcompresseur : il n\'a plus d\'air et il n\'est pas cadenassé.' : '') };
    }
    return null;
  },
  // un pas de simulation (temps accéléré : un compresseur réel met quelques minutes à monter en pression)
  pas(s, dt, env) {
    if (s.sortieCible !== undefined) {   // vanne ouverte ou fermée lentement (3 s)
      s.sortie = borne(s.sortie + Math.sign(s.sortieCible - s.sortie) * dt / 3, 0, 1);
      if (Math.abs(s.sortie - s.sortieCible) < 1e-3) { s.sortie = s.sortieCible; delete s.sortieCible; }
    }
    if (!s.sect || s.urgence) { s.moteur = 'arret'; }
    if (s.moteur === 'demarrage' && (s.tDem += dt) > 3.5) s.moteur = 'marche';
    const tourne = s.moteur === 'marche';
    // régulation : en charge jusqu'à 125 psi, à vide jusqu'à ce que la pression retombe à 100 psi
    if (!tourne) s.charge = false; else if (s.p >= 125) s.charge = false; else if (s.p <= 100) s.charge = true;
    const prod = tourne && s.charge ? 14 * (1 - s.p / 175) : 0;           // psi/s dans le réservoir
    const demande = (env.demandeR55 || 0) * s.sortie;                      // ce que tire la ligne (surcompresseur)
    const fuite = s.sortie * (env.ligneR55Ouverte ? 0.4 : 0) + s.purge * (0.05 * s.p + 2) + 0.01 * s.p * 0.02;
    s.p = borne(s.p + (prod - demande - fuite) * dt, 0, 200);
    s.debit = demande; s.ligne = boyau(s, env.tireR55, dt);
    if (s.p > 150) { s.p = 150; s.soupape = 1; } else s.soupape = Math.max(0, (s.soupape || 0) - dt);
    // température de refoulement : monte en charge, baisse à vide et à l'arrêt ; panne = refroidissement perdu (elle monte
    // aussi à vide : sinon, vanne de sortie fermée, le compresseur restait à vide et la panne n'arrivait jamais)
    const cible = !tourne ? 18 : s.charge ? (s.panne === 'chaud' ? 125 : 82) : (s.panne === 'chaud' ? 125 : 62);
    s.T = vers(s.T, cible, tourne ? 22 : 60, dt);
    if (tourne && s.T > 105) { s.moteur = 'arret'; s.defaut = 'haute température'; env.alarme?.(R55, 'Arrêt automatique : haute température de refoulement (105 °C).'); }
    if (tourne) s.heures += dt / 3600 * 4;
  },
  tourne: s => s.moteur !== 'arret',
  scenarios: [
    { id: 'r55-demarrer', titre: 'Démarrer et mettre en pression', but: 'Vérifier le compresseur, retirer son cadenas, le démarrer à vide et envoyer l\'air dans la ligne lentement.',
      depart: s => s.moteur === 'arret',
      departTxt: 'Le compresseur doit être arrêté pour commencer.',
      etapes: [
        FAUX_DEPART,
        // compresseur arrêté mais pas cadenassé (arrêt d'urgence, défaut, partie précédente) : on le cadenasse avant de s'en approcher
        { titre: 'Mettre le sectionneur à OFF', cmd: 'sect', fait: s => !s.sect || !!s.verifs.courroie, pourquoi: 'Les vérifications se font énergie coupée : la courroie est une pièce en mouvement.' },
        { titre: 'Poser votre cadenas', cmd: 'cadenas', fait: s => s.cadenas || !!s.verifs.courroie, pourquoi: 'Un cadenas par travailleur : personne ne peut démarrer le compresseur pendant la vérification.' },
        { titre: 'Vérifier le niveau d\'huile', cmd: 'v_huile', fait: s => s.verifs.huile, pourquoi: 'Un compresseur qui manque d\'huile chauffe et grippe.' },
        { titre: 'Vérifier la courroie et son garde', cmd: 'v_courroie', fait: s => s.verifs.courroie, pourquoi: 'Le garde jaune protège des pièces en mouvement : jamais de démarrage sans lui.' },
        // réservoir encore sous pression (arrêté sans purge) : on le vide avant de toucher aux boyaux ; gardée : refermée avant 0 psi, on y revient
        { titre: 'Ouvrir la purge : vider l\'air du réservoir', cmd: 'purge', garde: true, fait: s => s.p < 5 || s.purge > 0.5 || !!s.verifs.boyaux, pourquoi: 'On ne touche pas à un boyau sous pression.' },
        { titre: 'Attendre 0 psi au réservoir', attente: true, fait: s => s.p < 5 || !!s.verifs.boyaux },
        { titre: 'Vérifier les boyaux et les câbles anti-fouet', cmd: 'v_boyaux', fait: s => s.verifs.boyaux, pourquoi: 'Un boyau qui se détache sous pression fouette : câble anti-fouet à chaque raccord.' },
        { titre: 'Purger l\'eau du réservoir', cmd: 'purge', fait: s => s.verifs.purge, pourquoi: 'L\'eau de condensation rouille le réservoir et passe dans la ligne.' },
        { titre: 'Refermer la purge', cmd: 'purge', garde: true, fait: s => s.verifs.purge && s.purge < 0.5 },
        // gardée jusqu'au démarrage : rouverte par erreur, « Démarrer » restait entouré et coûtait 25 points
        { titre: 'Fermer la vanne de sortie', cmd: 'sortie', garde: true, fait: s => s.moteur !== 'arret' || s.sortie < 0.02 && s.sortieCible === undefined, pourquoi: 'On démarre à vide : la ligne ne se remplit pas sans avertissement.' },
        { titre: 'Retirer votre cadenas', cmd: 'cadenas', garde: true, fait: s => !s.cadenas, pourquoi: 'Seul celui qui a posé le cadenas le retire, après s\'être assuré que personne ne travaille sur la machine.' },
        { titre: 'Mettre le sectionneur à ON', cmd: 'sect', garde: true, fait: s => s.sect },
        ...REMISE,
        { titre: 'Démarrer', cmd: 'demarrer', garde: true, fait: s => s.moteur !== 'arret' },
        { titre: 'Attendre au moins 100 psi au réservoir', attente: true, fait: s => s.p >= 100 && s.moteur === 'marche', pourquoi: 'Le compresseur se met en charge seul et coupe à 125 psi.' },
        { titre: 'Ouvrir lentement la vanne de sortie', cmd: 'sortie', fait: s => s.sortie > 0.98, pourquoi: 'Prévenir l\'équipe, puis ouvrir lentement : la ligne se remplit sans à-coup.' },
      ] },
    { id: 'r55-arreter', titre: 'Arrêter et cadenasser', but: 'Isoler la ligne, arrêter, couper l\'énergie, poser son cadenas, vider l\'air et vérifier l\'énergie zéro.',
      depart: (s, env) => !env?.aval && (s.moteur !== 'arret' || s.p > 5 || !s.cadenas),
      departTxt: env => env.aval ? 'Le surcompresseur tourne encore sur l\'air du R-55 : jouez d\'abord son scénario « Arrêter et cadenasser ».' : 'Le compresseur est déjà arrêté, cadenassé et vide.',
      etapes: [
        { titre: 'Fermer la vanne de sortie', cmd: 'sortie', garde: true, fait: s => s.sortie < 0.02 && s.sortieCible === undefined, pourquoi: 'On isole d\'abord la ligne : les équipements en aval sont avisés.' },
        { titre: 'Arrêter avec le bouton Arrêt', cmd: 'arret', garde: true, fait: s => s.moteur === 'arret' },
        { titre: 'Mettre le sectionneur à OFF', cmd: 'sect', garde: true, fait: s => !s.sect },
        { titre: 'Poser votre cadenas', cmd: 'cadenas', garde: true, fait: s => s.cadenas, pourquoi: 'Un cadenas par travailleur : personne ne peut remettre l\'énergie.' },
        { titre: 'Ouvrir la purge : vider l\'air du réservoir', cmd: 'purge', garde: true, fait: s => s.purge > 0.5 || s.p < 1 },
        { titre: 'Attendre 0 psi au réservoir', attente: true, fait: s => s.p < 1, pourquoi: 'L\'air comprimé est une énergie : elle doit être à zéro avant toute intervention.' },
        { titre: 'Essayer de démarrer (vérifier l\'énergie zéro)', cmd: 'demarrer', fait: s => s.essai, pourquoi: 'L\'essai de démarrage prouve que l\'énergie est coupée.' },
      ],
      reste: LIGNE_R55 },
    { id: 'r55-panne', titre: 'Panne : haute température', but: 'Le compresseur chauffe en marche. Réagir à l\'alarme : arrêter, cadenasser, vider l\'air, signaler. Ne pas réarmer pour redémarrer.',
      depart: s => s.moteur === 'marche' && s.p > 60,
      departTxt: 'Démarrez d\'abord le compresseur (scénario « Démarrer et mettre en pression »).',
      prepare: s => { s.panne = 'chaud'; },
      etapes: [
        { titre: 'Surveiller la température (elle monte)', attente: true, permis: ['arret'], fait: s => s.T > 100 || !!s.defaut || s.moteur === 'arret', pourquoi: 'Au-dessus de 100 °C, l\'huile se dégrade ; le compresseur s\'arrête seul à 105 °C.' },
        { titre: 'Arrêter (si ce n\'est pas déjà fait)', cmd: 'arret', garde: true, fait: s => s.moteur === 'arret' },
        { titre: 'Fermer la vanne de sortie', cmd: 'sortie', garde: true, fait: s => s.sortie < 0.02 && s.sortieCible === undefined },
        { titre: 'Mettre le sectionneur à OFF', cmd: 'sect', garde: true, fait: s => !s.sect },
        { titre: 'Poser votre cadenas', cmd: 'cadenas', garde: true, fait: s => s.cadenas },
        { titre: 'Ouvrir la purge : vider l\'air du réservoir', cmd: 'purge', garde: true, fait: s => s.purge > 0.5 || s.p < 1 },
        { titre: 'Attendre 0 psi au réservoir', attente: true, fait: s => s.p < 1, pourquoi: 'L\'air comprimé est une énergie : elle doit être à zéro avant toute intervention.' },
        { titre: 'Essayer de démarrer (vérifier l\'énergie zéro)', cmd: 'demarrer', garde: true, fait: s => s.essai, pourquoi: 'L\'essai de démarrage prouve que l\'énergie est coupée.' },
        { titre: 'Signaler au superviseur', cmd: 'signaler', fait: s => s.signale, pourquoi: 'Une surchauffe a une cause (refroidissement, courroie, huile) : le mécanicien la trouve avant tout redémarrage.' },
      ],
      // jugé que la machine accepte le geste ou non (à 104 °C elle refusait, et on finissait à 100 / 100) ; une seule faute
      // pour les deux boutons. L'essai de démarrage, sectionneur à OFF et cadenas posé, reste un bon geste.
      interdit: [['rearmer', s => !!s.defaut], ['demarrer', s => s.sect && s.moteur === 'arret']].map(([cmd, si]) => ({ cmd, si, g: 2,
        texte: 'Réarmer ou redémarrer sans connaître la cause d\'une surchauffe : la machine peut prendre feu. Cadenassez, puis avisez le superviseur.' })),
      reste: LIGNE_R55, fin: s => { s.panne = null; } },
  ],
};

// ---------------------------------------------------------------- surcompresseur R-55 Booster
export const BOOSTER = {
  id: 'surcompresseur', type: 'surcompresseur', nom: 'Surcompresseur R-55 Booster', court: 'Le surcompresseur',
  sousTitre: 'Reçoit l\'air du R-55 (90 psi) et le monte jusqu\'à 350 psi pour le marteau ITH. Moteur 1000 V, 75 HP (manuel F03).',
  etat0: () => ({ sect: false, cadenas: true, urgence: false, moteur: 'arret', tDem: 0, charge: false, pe: 0, p: 0, T: 18, heures: 1408.2,
    entree: 0, sortie: 0, ligne: 0, purge: 0, defaut: null, signale: false, tour: false, verifs: {}, debit: 0 }),
  cadrans: [
    { id: 'pe', libelle: 'Entrée (BP)', unite: 'psi', max: 200, rouge: 150, val: s => s.pe },
    { id: 'p', libelle: 'Sortie (HP)', unite: 'psi', max: 500, rouge: 380, val: s => s.p },
    { id: 'T', libelle: 'Température', unite: '°C', max: 150, rouge: 110, val: s => s.T },
  ],
  voyants: R55.voyants,
  groupes: [
    { titre: 'Vérifier avant de démarrer', commandes: [
      { id: 'v_huile', type: 'action', libelle: 'Niveau d\'huile', fait: s => s.verifs.huile },
      { id: 'v_boyaux', type: 'action', libelle: 'Boyaux HP et câbles anti-fouet', fait: s => s.verifs.boyaux },
    ] },
    { titre: 'Alimentation 1000 V', commandes: [
      { id: 'cadenas', type: 'bascule', libelle: s => s.cadenas ? 'Retirer mon cadenas' : 'Poser mon cadenas', on: s => s.cadenas, couleur: 'cadenas' },
      { id: 'sect', type: 'bascule', libelle: s => s.sect ? 'Sectionneur : ON' : 'Sectionneur : OFF', geste: s => `Mettre le sectionneur à ${s.sect ? 'OFF' : 'ON'}`, on: s => s.sect },
    ] },
    { titre: 'Marche', commandes: [
      { id: 'demarrer', type: 'bouton', libelle: 'Démarrer', couleur: 'vert' },
      { id: 'arret', type: 'bouton', libelle: 'Arrêt', couleur: 'rouge' },
      { id: 'urgence', type: 'bascule', libelle: s => s.urgence ? 'Arrêt d\'urgence (tirer)' : 'Arrêt d\'urgence', on: s => s.urgence, couleur: 'urgence' },
      { id: 'rearmer', type: 'bouton', libelle: 'Réarmer le défaut' },
    ] },
    { titre: 'Air', commandes: [
      { id: 'entree', type: 'vanne', libelle: s => s.entree > 0.5 ? 'Vanne d\'entrée BP : ouverte' : 'Vanne d\'entrée BP : fermée', geste: s => `${s.entree > 0.5 ? 'Fermer' : 'Ouvrir'} la vanne d'entrée BP`, on: s => s.entree > 0.5 },
      { id: 'sortie', type: 'vanne', libelle: s => s.sortie > 0.98 ? 'Sortie HP (foreuse) : ouverte' : s.sortie < 0.02 ? 'Sortie HP (foreuse) : fermée' : 'Sortie HP…', geste: s => `${ouvrira(s) ? 'Ouvrir' : 'Fermer'} la sortie HP`, on: s => s.sortie > 0.5 },
      { id: 'purge', type: 'vanne', libelle: s => s.purge > 0.5 ? 'Purge HP : ouverte' : 'Purge HP : fermée', geste: s => `${s.purge > 0.5 ? 'Fermer' : 'Ouvrir'} la purge HP`, on: s => s.purge > 0.5 },
    ] },
    { titre: 'Signaler', commandes: [{ id: 'signaler', type: 'action', libelle: 'Signaler au superviseur', fait: s => s.signale }] },
  ],
  agir(s, id, env) {
    const e = agirElectrique(s, id, BOOSTER); if (e) return e;
    if (id === 'demarrer') {
      const r = demarrer(s, BOOSTER);
      if (!r.refus && s.moteur === 'demarrage') {
        if (!s.tour) enFaute(r, 1, 'Démarrage sans vérifier l\'huile, les boyaux HP et les câbles anti-fouet.', s);
        // l'air qui arrive, pas celui qui reste dans le boyau : vanne d'entrée ou vanne du R-55 fermée, il s'arrête aussitôt
        if (!assez(s.entree > 0.5 ? Math.min(s.pe, env.arriveeR55 ?? s.pe) : 0)) enFaute(r, 1, `Démarrage sans assez d'air à l'entrée : le surcompresseur doit être alimenté par le R-55 (au moins ${SEUIL_BP} psi) avant de démarrer.`, s);
      }
      return r;
    }
    if (id.startsWith('v_')) {
      const k = id.slice(2), refus = pasEncore(s, k === 'huile' ? 'le niveau d\'huile' : 'les boyaux HP', k === 'boyaux' ? s.p : 0); if (refus) return refus;
      s.verifs[k] = true; s.tour = s.verifs.huile && s.verifs.boyaux;
      return { msg: k === 'huile' ? 'Niveau d\'huile correct.' : 'Boyaux HP sans usure, raccords serrés, câbles anti-fouet attachés.' + (s.ligne >= 5 ? RESTE_VU : '') };
    }
    if (id === 'entree') { s.entree = s.entree > 0.5 ? 0 : 1; return { msg: s.entree ? 'Vanne d\'entrée ouverte : l\'air du R-55 arrive.' : 'Vanne d\'entrée fermée.' }; }
    if (id === 'sortie') {
      s.sortieCible = ouvrira(s) ? 1 : 0;
      const r = { msg: s.sortieCible ? 'Ouverture lente de la sortie HP vers la foreuse…' : 'Fermeture de la sortie HP…' };
      if (s.sortieCible && s.p < 250 && s.moteur !== 'arret') r.faute = { g: 1, texte: 'Sortie HP ouverte avant la pression de service : attendez au moins 300 psi.' };
      if (s.sortieCible && !env.boyauFixe) r.faute = { g: 2, texte: 'Sortie HP ouverte sans vérifier le boyau vers la foreuse (câbles anti-fouet).' };
      if (r.faute) r.demande = ['sortie'];
      return r;
    }
    if (id === 'purge') { s.purge = s.purge > 0.5 ? 0 : 1; return { msg: s.purge ? 'Purge HP ouverte : l\'air haute pression sort (très bruyant).' : 'Purge HP fermée.' }; }
    if (id === 'signaler') { s.signale = true; return { msg: 'Superviseur avisé.' }; }
    return null;
  },
  pas(s, dt, env) {
    if (s.sortieCible !== undefined) {
      s.sortie = borne(s.sortie + Math.sign(s.sortieCible - s.sortie) * dt / 3, 0, 1);
      if (Math.abs(s.sortie - s.sortieCible) < 1e-3) { s.sortie = s.sortieCible; delete s.sortieCible; }
    }
    if (!s.sect || s.urgence) s.moteur = 'arret';
    if (s.moteur === 'demarrage' && (s.tDem += dt) > 3.5) s.moteur = 'marche';
    // entrée : pression de la ligne du R-55, vanne d'entrée ouverte ; fermée, elle garde son air jusqu'à la purge (ou jusqu'à ce
    // que la machine l'aspire)
    const tourne = s.moteur === 'marche';
    s.pe = vers(s.pe, s.entree > 0.5 ? env.pressionLigneR55 ?? 0 : tourne ? 0 : s.purge > 0.5 ? Math.min(s.pe, s.p) : s.pe, 0.8, dt);
    if (tourne && s.pe < 45 && s.p > 0) { s.moteur = 'arret'; s.defaut = 'basse pression d\'entrée'; env.alarme?.(BOOSTER, 'Arrêt automatique : pression d\'entrée trop basse (vanne d\'entrée ou R-55).'); }
    if (!tourne) s.charge = false; else if (s.p >= 350) s.charge = false; else if (s.p <= 300) s.charge = true;
    const prod = tourne && s.charge ? 34 * Math.min(1, s.pe / 90) * (1 - s.p / 520) : 0;
    const demande = (env.demandeHP || 0) * s.sortie;
    const fuite = s.purge * (0.06 * s.p + 3) + s.sortie * (env.boyauFixe ? 0.6 : 0);
    s.p = borne(s.p + (prod - demande - fuite) * dt, 0, 500);
    if (s.p > 380) { s.p = 380; s.soupape = 1; } else s.soupape = Math.max(0, (s.soupape || 0) - dt);
    s.ligne = boyau(s, env.demandeHP > 0, dt);   // boyau de la foreuse : le foreur le vide quand il ouvre l'air à la console
    s.debit = prod;   // ce qu'il tire du R-55 : env.demandeR55
    s.T = vers(s.T, !tourne ? 18 : s.charge ? 88 : 64, tourne ? 22 : 60, dt);
    if (tourne) s.heures += dt / 3600 * 4;
  },
  tourne: s => s.moteur !== 'arret',
  scenarios: [
    { id: 'booster-demarrer', titre: 'Démarrer et alimenter la foreuse', but: 'Le R-55 envoie l\'air ; ouvrir l\'entrée, démarrer le surcompresseur à vide, monter à 350 psi, puis envoyer l\'air haute pression à la foreuse.',
      depart: s => s.moteur === 'arret', departTxt: 'Le surcompresseur doit être arrêté pour commencer.',
      etapes: [
        FAUX_DEPART,
        // arrêté mais pas cadenassé ou encore sous pression : même départ que le R-55, énergie coupée et air vidé
        { titre: 'Mettre le sectionneur 1000 V à OFF', cmd: 'sect', fait: s => !s.sect || !!s.verifs.boyaux, pourquoi: 'Les vérifications se font énergie coupée.' },
        { titre: 'Poser votre cadenas', cmd: 'cadenas', fait: s => s.cadenas || !!s.verifs.boyaux, pourquoi: 'Un cadenas par travailleur : personne ne peut démarrer pendant la vérification.' },
        { titre: 'Vérifier le niveau d\'huile', cmd: 'v_huile', fait: s => s.verifs.huile },
        { titre: 'Ouvrir la purge HP : vider l\'air', cmd: 'purge', garde: true, fait: s => s.p < 5 || s.purge > 0.5 || !!s.verifs.boyaux, pourquoi: 'On ne touche pas à un boyau sous pression.' },
        { titre: 'Attendre 0 psi en sortie', attente: true, fait: s => s.p < 5 || !!s.verifs.boyaux },
        { titre: 'Vérifier les boyaux HP et les câbles anti-fouet', cmd: 'v_boyaux', fait: s => s.verifs.boyaux, pourquoi: 'À 350 psi, un boyau qui se détache tue : câble anti-fouet à chaque raccord.' },
        { titre: 'Fermer la sortie HP', cmd: 'sortie', garde: true, fait: s => s.moteur !== 'arret' || s.sortie < 0.02 && s.sortieCible === undefined },
        { titre: 'Refermer la purge HP', cmd: 'purge', garde: true, fait: s => s.purge < 0.5, pourquoi: 'Purge ouverte (dernier cadenassage), la pression de service n\'est jamais atteinte.' },
        { titre: 'R-55 en marche, sa vanne de sortie ouverte (au moins 90 psi)', attente: true, equipement: 'r55', garde: true, fait: (s, env) => (env.arriveeR55 ?? 0) >= 90, pourquoi: 'Le surcompresseur ne produit pas d\'air seul : il reçoit celui du R-55.' },
        { titre: 'Ouvrir la vanne d\'entrée BP', cmd: 'entree', garde: true, fait: s => s.entree > 0.5 },
        { titre: `Lire la pression d'entrée : au moins ${SEUIL_BP} psi`, attente: true, fait: s => assez(s.pe), pourquoi: 'Le cadran Entrée (BP) confirme que l\'air du R-55 arrive.' },
        { titre: 'Retirer votre cadenas', cmd: 'cadenas', garde: true, fait: s => !s.cadenas },
        { titre: 'Mettre le sectionneur 1000 V à ON', cmd: 'sect', garde: true, fait: s => s.sect },
        ...REMISE,
        { titre: 'Démarrer', cmd: 'demarrer', garde: true, fait: s => s.moteur !== 'arret' },
        { titre: 'Attendre au moins 300 psi en sortie', attente: true, fait: s => s.p >= 300 && s.moteur === 'marche' },
        { titre: 'Ouvrir lentement la sortie HP vers la foreuse', cmd: 'sortie', fait: s => s.sortie > 0.98, pourquoi: 'Le foreur est avisé : l\'air haute pression arrive à la console de la Cubex.' },
      ] },
    { id: 'booster-arreter', titre: 'Arrêter et cadenasser', but: 'Fermer la sortie HP, arrêter, couper le 1000 V, cadenasser, fermer l\'entrée, vider l\'air haute pression de la machine.',
      depart: s => s.moteur !== 'arret' || s.p > 5 || !s.cadenas, departTxt: 'Le surcompresseur est déjà arrêté, cadenassé et vide.',
      etapes: [
        { titre: 'Fermer la sortie HP', cmd: 'sortie', garde: true, fait: s => s.sortie < 0.02 && s.sortieCible === undefined, pourquoi: 'Le foreur ferme l\'air à la console avant : on ne coupe pas l\'air sous un marteau qui fore.' },
        { titre: 'Arrêter avec le bouton Arrêt', cmd: 'arret', garde: true, fait: s => s.moteur === 'arret' },
        { titre: 'Mettre le sectionneur 1000 V à OFF', cmd: 'sect', garde: true, fait: s => !s.sect },
        { titre: 'Poser votre cadenas', cmd: 'cadenas', garde: true, fait: s => s.cadenas },
        { titre: 'Fermer la vanne d\'entrée BP', cmd: 'entree', garde: true, fait: s => s.entree < 0.5 },
        { titre: 'Ouvrir la purge HP', cmd: 'purge', garde: true, fait: s => s.purge > 0.5 || s.p < 1 },
        { titre: 'Attendre 0 psi en sortie', attente: true, fait: s => s.p < 1, pourquoi: 'La purge vide la machine, pas le boyau de l\'autre côté d\'une vanne fermée.' },
        { titre: 'Essayer de démarrer (vérifier l\'énergie zéro)', cmd: 'demarrer', fait: s => s.essai },
      ],
      reste: (s, env) => reste(s.ligne >= 5 && 'le boyau vers la foreuse', env.pressionLigneR55 >= 5 && 'le boyau qui vient du R-55') },
  ],
};

export const MACHINES = [R55, BOOSTER];

/**
 * Étape en cours d'un scénario : passe ce qui est fait, et revient à une étape « garde » qu'on a défaite depuis (cadenas
 * retiré, sectionneur remis à ON, purge refermée avant 0 psi) : la panne se terminait « machine cadenassée » sans cadenas.
 */
export function etapeCourante(S, i, s, env) {
  const d = S.etapes.findIndex((e, k) => k < i && e.garde && !e.fait(s, env));
  if (d >= 0) i = d;
  while (i < S.etapes.length && S.etapes[i].fait(s, env)) i++;
  return i;
}

// ligne d'air entre les machines : R-55 → surcompresseur (entrée BP) → foreuse (sortie HP)
export function majEnv(env, etats, { r55 = true, booster = true, demandeHP = 0 } = {}) {
  const a = etats.r55, b = etats.surcompresseur;
  env.pressionLigneR55 = r55 ? a.ligne : 0;            // dans le boyau : elle reste, vanne du R-55 fermée
  env.arriveeR55 = r55 ? a.p * a.sortie : 0;           // ce que le R-55 y envoie
  // le surcompresseur vide le boyau : il tourne, ou sa purge est ouverte
  env.tireR55 = booster && b.entree > 0.5 && (b.moteur !== 'arret' || b.purge > 0.5 && b.p < a.ligne);
  env.ligneR55Ouverte = booster;
  // le surcompresseur tire de la ligne du R-55 quand il est en charge, entrée ouverte
  env.demandeR55 = booster && b.entree > 0.5 && b.moteur === 'marche' && b.charge ? 4 : booster && b.entree > 0.5 ? 0.3 : 0;
  env.aval = booster && b.entree > 0.5 && b.moteur !== 'arret'; env.avalLibre = booster && b.p > 5 && !b.cadenas;
  env.boyauFixe = !!b.verifs.boyaux;
  env.demandeHP = booster ? demandeHP : 0;
  return env;
}
