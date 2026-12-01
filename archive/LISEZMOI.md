# Archive — pièces retirées de la scène du jeu

Ces pièces ne sont plus affichées dans le chantier, mais leur modèle est conservé tel quel
(rien n'a été supprimé). Pour en remettre une, enlever son nom de la liste correspondante
dans `js/scene.js`.

## Armoire électrique 600 V de la console (retirée en version 25, 2026-12-01)

François ne reconnaît pas cette pièce au chantier : retirée de la scène.

- Modèle : `modeles/SM_AEE_P03_Electricite.glb` (lot électricité), nœuds conservés dans le fichier.
  Source : pieces-3d, équipement `air-eau-electricite`, page P03 (électricité 600 V).
- Liste dans le code : `ARCHIVE_P03` (`js/scene.js`), détachée au chargement.
- Pièces :
  - `SM_AEE_P03_03_ARMOIRE_DE_LA_CONSOLE_600_V_1` — armoire rouge
  - `SM_AEE_P03_04_BOITIER_INOX_avec_contacteur_100_D140_1` — panneau 600 V (disjoncteur, DANGER 600 VOLTS)
  - `SM_AEE_P03_05_PORTE_VITREE_du_boitier_1` — porte ouverte du panneau
  - `SM_AEE_P03_06_CONDUIT_coude_galvanise_1` — conduit galvanisé coudé
  - `SM_AEE_P03_07_TRANSFORMATEUR_600_V_120_V_1` — transformateur 600/120 V

Restent dans la scène : câble minier 600 V, crochets, arrêt d'urgence et son câble, boîte de défaut à la terre.
