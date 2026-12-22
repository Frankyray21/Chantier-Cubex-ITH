# Archive — pièces retirées de la scène du jeu

Ces pièces ne sont plus affichées dans le chantier, mais leur modèle est conservé tel quel
(rien n'a été supprimé). Pour en remettre une, enlever son nom de la liste correspondante
dans `js/scene.js`.

## Armoire électrique 600 V de la console (retirée en version 25, 2026-12-01)

François ne reconnaît pas cette pièce au chantier : retirée de la scène.

- Modèle complet : `archive/SM_AEE_P03_Electricite_complet.glb` (lot électricité). Depuis la version 80, le modèle servi
  (`modeles/SM_AEE_P03_Electricite.glb`) ne contient plus ces pièces : 2,6 Mo de moins à télécharger.
  Source : pieces-3d, équipement `air-eau-electricite`, page P03 (électricité 600 V).
- Listes dans le code : `ARCHIVE_P03` (`js/scene.js`) et `RETIRES` (`outils/allege-modeles.mjs`). Pour remettre une pièce :
  l'enlever des deux listes, recopier le modèle complet dans `modeles/`, puis passer les deux outils
  (`node outils/allege-modeles.mjs`, `node outils/manifeste-hors-ligne.mjs`).
- Pièces :
  - `SM_AEE_P03_03_ARMOIRE_DE_LA_CONSOLE_600_V_1` — armoire rouge
  - `SM_AEE_P03_04_BOITIER_INOX_avec_contacteur_100_D140_1` — panneau 600 V (disjoncteur, DANGER 600 VOLTS)
  - `SM_AEE_P03_05_PORTE_VITREE_du_boitier_1` — porte ouverte du panneau
  - `SM_AEE_P03_06_CONDUIT_coude_galvanise_1` — conduit galvanisé coudé
  - `SM_AEE_P03_07_TRANSFORMATEUR_600_V_120_V_1` — transformateur 600/120 V

Restent dans la scène : câble minier 600 V, crochets, arrêt d'urgence et son câble, boîte de défaut à la terre.
Depuis le retrait, le câble et le fil de l'arrêt d'urgence ne vont plus à l'armoire : `js/electricite.js` les retrace, le
câble du fond de la galerie jusqu'au panneau électrique de la Cubex, le fil jusque dans la boîte de défaut à la terre.
Si l'armoire revient un jour, c'est ce tracé qu'il faut reprendre.

## Surcompresseur sur patin ouvert (remplacé en version 26, 2026-12-01)

François : l'ensemble moteur + bloc + réservoir « doit se retrouver dans un chariot comme les autres
compresseurs ». Le manuel CUBEX/MRI R-55 BOOSTER RECIPROCATING (pages F03 à F05) le montre dans une
remorque R-55 : le patin ouvert (pieces-3d v1, fait sans plans) est remplacé par le chariot.

- Ancien modèle conservé : `archive/surcompresseur_v1_patin.glb` (était `modeles/surcompresseur.glb`,
  posé en X 1660, Y -171). Page pieces-3d archivée : https://frankyray21.github.io/pieces-3d/surcompresseur/archive-v1/
- Nouveau : `modeles/surcompresseur_r55_booster.glb` (pieces-3d v2, X 1660, Y -146), bout arrière vers la foreuse ;
  boyaux au sol retracés vers ses raccords (`outils/routes_boyaux_sol.py`).

## Tiges 5 1/2 po accotées au mur et marteau 4 po au sol (retirés en version 34, 2026-12-03)

François : « il ne doit jamais y avoir de tige accotée au mur, et retire celles au sol ».

- Les 6 tiges 5 1/2 po noires (`modeles/SM_Tige_5_1_2po_5pi_Noire.glb`, X 1385 à 1463, Y 228, appuyées
  à la paroi, roulis -8°) ne sont plus posées ; retirées aussi du catalogue d'aménagement.
- Le marteau 4 po couché au sol (`modeles/SM_Marteau_4po.glb`, X 1250, Y 205) n'est plus posé ; retiré du catalogue.
- Les GLB restent dans `modeles/`. Les seules tiges de la scène sont dans le rack autoportant (js/rack.js) et dans le mât.

## Support de panneaux de grillage entreposés au front (retiré en version 48, 2026-12-05)

François : « pas besoin entreposé grillage ».

- Berceau rouge avec 7 panneaux de grillage debout (`supportGrillage()` dans `js/rangee_ith.js`, panneau
  `modeles/panneau_grillage.glb`), posé au front derrière le panier de la Cubex (X 55, Y 180, lacet 90°).
- Il n'est plus posé : `SUPPORT_GRILLAGE = false` dans `poseRangee()` (`js/scene.js`). Le code et le GLB restent.
- Pour le remettre : `SUPPORT_GRILLAGE = true`.

## Coque rouge de la tête de rotation (retirée en version 75, 2026-12-15)

François, capture de la tête à l'appui : « retire ce qui couvre le moteur ». La coque rouge en tôle cintrée,
ajoutée dans Unreal par-dessus la tête de rotation du modèle pieces-3d, cachait les moteurs de rotation (manuel
P15125-MRI, F18 réf. 4). Elle n'est pas dans le manuel : retirée de la scène.

- Modèle conservé : `archive/Cubex_Tete_Rouge_v2.glb` (était `modeles/Cubex_Tete_Rouge_v2.glb`, nœud posé en
  X 6,84, Y 1,915, Z -0,40, suivait le chariot). Il n'est plus téléchargé par le jeu ni gardé hors ligne.
- Liste dans le code : `noms` et `suiveurs` de `detailsCubex()` (`js/scene.js`). Pour la remettre : recopier le
  fichier dans `modeles/`, rajouter son nom aux deux listes, puis relancer `node outils/manifeste-hors-ligne.mjs`.
- Restent : la tête de rotation du modèle pieces-3d (carter, moteurs, joint tournant), la lampe DEL et les boyaux du mât.
- Dix boulons de `modeles/Cubex_Boulonnerie.glb` tenaient cette coque : ils flottaient en cercle autour des tiges. Ils sont
  sortis du modèle servi (restent les seize du panier). Modèle complet : `archive/Cubex_Boulonnerie_complet.glb`.

## Modèles gardés dans le dépôt, plus téléchargés par le jeu (2026-12-22)

`modeles/SM_Marteau_4po.glb`, `modeles/SM_Tige_5_1_2po_5pi_Noire.glb`, `modeles/SM_Tige_5pi_Noire.glb` et
`modeles/galerie_hd.glb` ne sont plus nommés nulle part dans le jeu. Les fichiers restent à leur place, mais ils ne sont
plus dans la liste hors ligne ni dans l'APK (0,9 Mo de moins à télécharger).

- Listes : `ARCHIVES` dans `outils/manifeste-hors-ligne.mjs` et `exclude` dans `android/app/build.gradle`.
- Pour en remettre un en scène : enlever son nom des deux listes, puis relancer `node outils/manifeste-hors-ligne.mjs`
  (`essais/manifeste.test.mjs` le rappelle).

## Roc, grillage et soutènement de `galerie.glb` (sortis du modèle servi en version 80, 2026-12-22)

Le roc, le grillage et les boulons du chantier viennent de `js/galerie.js`. Ceux du modèle étaient téléchargés, puis
retirés aussitôt ; seul son sol sert encore.

- Modèle complet conservé : `archive/galerie_complet.glb` (nœuds `Galerie_Roc`, `Galerie_Grillage`, `Galerie_Soutenement`).
- Liste dans le code : `RETIRES` (`outils/allege-modeles.mjs`).
