// regles.js : en visite libre, un objet de sécurité dit sa règle en une phrase quand on le touche (js/main.js).
// Ce sont les règles des fiches de « Repérer » (donnees/dangers_ith004.json), en plus court : rien de plus, rien d'autre.
// Essai : essais/remarques.test.mjs (chaque objet existe, chaque procédure et chaque point cités sont dans les fiches).
const MONTERIE = 'Couvercle de monterie enlevé ou remis : on est attaché en tout temps, longe restrictive, ou harnais et bloc rétractable (PRO-OP-ITH-005, point 16).';
const BP = 'Un whip check à chaque joint. On vérifie le câble métallique et le mécanisme de serrage (PRO-OP-ITH-004, point 8).';
const HP = 'Ligne haute pression : un whip check à chacune des connexions (PRO-OP-ITH-004, point 9).';
const CONE = 'Trou foré en descendant : il est identifié, avec un cône rouge au collet (PRO-OP-ITH-004, point 21).';
const ZONE = 'Pièce en mouvement : personne à moins de 1,5 m du mât, de tous les côtés (PRO-OP-ITH-004, point 15).';
export const REGLES = {
  whip_bp: BP, joint_bp: BP, whip_hp: HP, joint_hp: HP,
  barricade: 'La barricade est à 3 m (10 pi) au moins du premier matériel. Seules les personnes autorisées entrent (PRO-OP-ITH-004, point 2).',
  crochets_plastique: 'Câble sous tension à déplacer : avec le crochet de plastique, jamais avec les mains (PRO-OP-ITH-004, point 5).',
  cable_600v: 'Le câble 600 V s\'accroche au mur à hauteur de poitrine, 4 à 5 pi, sans contact avec l\'eau (PRO-OP-ITH-004, points 6 et 12).',
  boyau_tresse: 'Sortie du surcompresseur : seulement le boyau tressé haute température, 800 °F (PRO-OP-ITH-004, point 4).',
  console: 'La console reste à 1,5 m au moins du mât. Leviers au neutre avant de mettre sous tension (PRO-OP-ITH-004, points 4 et 15).',
  cadenassage: 'Avant un travail sur la foreuse : disjoncteur à OFF, pince et cadenas personnel, puis essai de démarrage (fiche de cadenassage CUBEX).',
  extincteur: 'Un extincteur et la trousse de premiers soins à l\'entrée du site (standard d\'installation MRI).',
  cone: CONE, trou_descendant: CONE,
  casing: 'Un tubage qui dépasse du plancher fait trébucher : le trajet des travailleurs en est exempt (PRO-OP-ITH-014, note finale).',
  harnais: MONTERIE, bloc: MONTERIE, couvercle_monterie: MONTERIE, trou_monterie: MONTERIE,
  bit6: 'Jamais les mains dans la ligne de tir des bits ou des rods, et aucune commande pendant qu\'on les manipule (PRO-OP-ITH-001).',
  foreur: ZONE, aide_foreur: ZONE,
};
