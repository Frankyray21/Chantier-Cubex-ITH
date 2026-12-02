# Chantier Cubex ITH

Jeu navigateur de formation SST : forage long-trou ITH avec la Cubex MRI 5200 (PRO-OP-ITH-004).
Projet étudiant non commercial. Page : https://frankyray21.github.io/Chantier-Cubex-ITH/

## Aménager la place de travail (v28)

Menu « Aménager la place de travail » ou bouton « Équipements » en visite libre : catalogue des équipements
(js/amenagement.js). Ajouter, choisir (toucher), glisser au sol, tourner de 15°, amener devant soi, retirer.
Bouton « Supprimer de la scène » au-dessus de l'équipement choisi (v29). Une seule foreuse par scène. Un équipement retiré est rangé, pas détruit. L'aménagement est gardé dans le navigateur
(« Remettre le chantier d'origine » l'efface). RodBot LP v6 et R-110 : modeles/SM_RodBot_LP_v6.glb (allégé, 144 k triangles)
et modeles/SM_Compresseur_R110.glb, chargés seulement quand on les ajoute.
Boyaux au sol (v30) : ils suivent en temps réel une machine déplacée (bouts rigides sur 0,9 m, le reste glisse au sol) et sont débranchés (cachés) avec une machine retirée. RodBot (v30) : axe de pivotement, axe du bras et zone balayée ± 165°, portée 1,9 m (rentré) à 3,02 m (sorti) tracés au sol.
