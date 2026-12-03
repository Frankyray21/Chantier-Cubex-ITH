# Chantier Cubex ITH

Jeu navigateur de formation SST : forage long-trou ITH avec la Cubex MRI 5200 (PRO-OP-ITH-004).
Projet étudiant non commercial. Page : https://frankyray21.github.io/Chantier-Cubex-ITH/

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
