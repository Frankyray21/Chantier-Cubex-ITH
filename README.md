# Chantier Cubex ITH

Jeu navigateur de formation SST : forage long-trou ITH avec la Cubex MRI 5200 (PRO-OP-ITH-004).
Projet étudiant non commercial. Page : https://frankyray21.github.io/Chantier-Cubex-ITH/

## Sol du chantier de forage (v36)

Sol d'après les photos et vidéos de terrain (js/sol.js, tout calculé dans le shader, aucun fichier de plus) :
résidus de forage gris pâle, éclats de roc anguleux (le marteau ITH fracasse la roche, il ne la gruge pas comme le
forage au diamant), boue grise autour des collets, eau grise laiteuse dans les creux et les ornières, croûte fissurée,
ornières des chenilles de la Cubex et des pneus de la chargeuse-navette. Dénivelé : seule la chargeuse-navette nettoie
le chantier (pas de niveleuse), donc le sol ondule, un cordon de déblais longe les parois, la lame du godet laisse des
bourrelets et des tas. Le relief est mis à zéro sous et autour de tout ce qui touche le sol (masque vu de dessus,
Chantier.majReliefSol, refait quand un objet bouge). Chaque trou déjà foré porte un cône à l'envers, base à ras du sol.

v38 : la hauteur du sol est cuite dans une carte (5 cm) lue par le vertex shader ET par la marche du visiteur, qui
monte sur les tas et descend dans les creux. L'eau de forage sort du collet en cours de forage, descend la pente en
filets et s'accumule en flaque au point bas (Chantier.carteEau). Traces de bottes crantées dans la boue autour de la
foreuse et de la console. L'ancien sol de galerie.glb est descendu de 15 cm pour ne plus percer dans les creux.

v39 : éclats de roc en 3D (Chantier.semeEclats, 4 formes anguleuses en InstancedMesh, 5 200 sur ordinateur, 1 600 sur
téléphone), 1 à 7 cm, plus serrés près des collets et au pied des parois, posés sur le relief, jamais sous un objet.

v40 : ornières des pneus de la chargeuse creusées dans le relief (4,5 cm, bourrelet de bord), l'eau s'y accumule ;
les éclats 3D se posent exactement sur le maillage du sol (hauteur relevée en cases de 10 cm), à demi enfoncés.

v41 : poussière de forage grise pâle déposée sur les bosses sèches, creux plus humides et plus foncés (selon le relief).

v42 : gros blocs de 10 à 25 cm dans le cordon de déblais au pied des parois.

## Démarrage fluide (v31, v32)

Après le téléchargement, l'écran de chargement prépare l'affichage (js/main.js, prepareAffichage) : shaders compilés
en parallèle (compileAsync), textures envoyées à la carte graphique, une passe qui prépare toutes les géométries et
les ombres, puis quelques images au point de départ jusqu'à un rendu régulier. On entre dans la scène seulement
quand elle est fluide. Aucune qualité réduite ; les états de visibilité sont remis à l'identique. Mesure dans la
console : window.__cubex.preparation. v32 : la préparation continue aussi dans un onglet caché.

## Aménager la place de travail (v28)

Menu « Aménager la place de travail » ou bouton « Équipements » en visite libre : catalogue des équipements
(js/amenagement.js). Ajouter, choisir (toucher), glisser au sol, tourner de 15°, amener devant soi, retirer.
Bouton « Supprimer de la scène » au-dessus de l'équipement choisi (v29). Une seule foreuse par scène. Un équipement retiré est rangé, pas détruit. L'aménagement est gardé dans le navigateur
(« Remettre le chantier d'origine » l'efface). RodBot LP v6 et R-110 : modeles/SM_RodBot_LP_v6.glb (allégé, 144 k triangles)
et modeles/SM_Compresseur_R110.glb, chargés seulement quand on les ajoute.
Boyaux au sol (v30) : ils suivent en temps réel une machine déplacée (bouts rigides sur 0,9 m, le reste glisse au sol) et sont débranchés (cachés) avec une machine retirée. RodBot (v33) : zones au sol sans texte — rouge = atteint par le bras télescope rentré (1,9 m), orange = télescope sorti (3,02 m), limite rayée rouge et blanc, rien dans les 30° hors butées (± 165°) ; axe du bras en tirets blancs, axe de pivot jaune et noir.

Chariot à marteau (v35, js/chariot.js) : en visite libre, une icône jaune flotte au-dessus du chariot (ou toucher le chariot
lui-même). Elle ouvre une fiche de sécurité — marteau 6 po 211 lb (95,7 kg) + driver sub 13 lb, jamais déplacé à bras,
toujours avec le chariot, chaîne attachée (PRO-OP-ITH-016 ; port à bras seulement en dernier recours, à deux : PRO-OP-ITH-004
point 23) — et permet de glisser le chariot au sol. Pendant qu'on le roule, il bascule de 24° sur ses roues (le marteau,
le driver sub et la chaîne basculent avec lui) et les roues tournent ; lâché, il se repose sur sa plaque. Sa place est gardée
comme le reste de l'aménagement.

Collisions à pied (v37, js/solides.js) : chaque machine a une emprise au sol orientée, dans son propre repère, qui
la suit quand on la déplace ou la tourne (aménagement) et disparaît quand on la retire. Avant la v37, celles du R-55 et
du surcompresseur restaient à leur place de départ (mur invisible) et ne suivaient pas la machine. Seules les parties
entre 0,45 m et 1,9 m comptent. Le visiteur peut longer les parois jusqu'à 0,25 m du treillis (couloir de 0,85 m entre
le R-55 et la paroi) ; les tas de roche font obstacle.
