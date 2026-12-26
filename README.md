# Chantier Cubex ITH

Jeu navigateur de formation SST : forage long-trou ITH avec la Cubex MRI 5200 (PRO-OP-ITH-004).
Projet étudiant non commercial. Page : https://frankyray21.github.io/Chantier-Cubex-ITH/

## Rondes d'améliorations (v82)

- Place de travail : le R-55 et le surcompresseur sont à 7 m au moins de la foreuse (Standard de positionnement des
  équipements ; PRO-OP-ITH-007, point 6), le R-55 derrière le surcompresseur, le conteneur, les barils et le coffre contre la
  paroi. « Aménager » mesure ces 7 m. Erreur D01 : le ruban est vraiment à 1 m du R-55, et à plus de 3 m du coffre et des barils.
- Messages et bilans : un geste hors de l'ordre est dit sur le moment, avec l'étape à faire et sa raison (équipements,
  entretien) ; « Procédures à revoir » donne aussi le point ; les messages partent avec l'activité qu'on quitte ; un appareil
  plein le dit en mots simples. « Sortir la tige » est refusé quand le rack coince l'aide-foreur, avec ce qui gêne.
- Bouton Retour du téléphone, geste du bord de l'écran et Retour du navigateur (`js/retour.js`), en ligne et dans l'appli
  Android : un appui ferme une seule chose, celle du dessus (aide, plan, « Hors ligne », ⋯, bilan, fiche, carte de
  l'entretien, écran de la console, panneau), puis l'activité, puis on est au menu ; au menu, il quitte la page. Une partie
  de « Repérer » ou des étapes déplacées seraient perdues : le premier Retour le dit, le second sort. Avant, le premier
  Retour fermait le jeu au milieu d'une partie. Une fenêtre ajoutée au jeu doit entrer dans la liste `COUCHES` (un essai le
  vérifie), et l'on n'ajoute jamais d'entrée à l'historique en réponse à Retour : Chrome la sauterait.
- Lampes (`js/halos.js`) : plus de cône blanc dessiné dans l'air sous les projecteurs, ni de boule de lumière autour des
  ampoules et des casques. La lampe allumée et son éblouissement restent, pareils sur téléphone, tablette et ordinateur.
  Le verre des projecteurs dépasse du boîtier de 2 cm : vu de côté, il reste une ligne de lumière, et non trois points.
- Messages brefs : ils restent à gauche d'un panneau ouvert et au-dessus de la commande de la foreuse ; toucher un message
  l'enlève (une faute garde le temps d'être lue). Texte grand au petit téléphone couché : « Réglages » reste à l'écran.
- Acier et peinture neufs, un peu sales, jamais orangés (`js/acier.js`) : le rack à tiges, la plaque jaune au front de la
  foreuse (couvercle de monterie), les casings, le couvercle de trou, la boîte de cadenassage, le trépied de balisage, les
  casse-bits, les bits, le marteau et le train de tiges, le treillis et les plaques de boulon. Les tiges restent jaunes ; au
  rack, leur ocre et ses taches brunes tiraient sur l'orange sous les ampoules, plus maintenant.
  Les textures rouillées des modèles sont remplacées au chargement par une petite image par teinte, faite sur place ; les
  fichiers des modèles ne changent pas. Un nouveau modèle rouillé s'ajoute à la liste `TEINTES` ou `EN_GRIS`.

## Rondes d'améliorations (v81)

- Deux activités de plus : « Ajouter une tige » (à la console, du début à la fin) et « Changer le marteau » (45 gestes à
  choisir dans l'ordre de la procédure, avec le refus, la raison et la page). Après le mât levé, le bilan mène à la suite.
- Piloter : après une fausse manœuvre, la consigne ramène toujours au bout du travail ; le Hold Back retient le train ; sans
  eau, la foreuse s'arrête et dit pourquoi ; la tête tourne à droite pour visser et forer, à gauche pour dévisser.
- L'aide-foreur contourne la foreuse au lieu de la traverser ; à pied, on ne passe plus au travers des gens, du rack, de la
  console ni du chariot, et le chemin de l'entrée jusqu'à la foreuse est libre.
- Scène : câble 600 V et fil de l'arrêt d'urgence sans bout coupé, lampes tenues à quelque chose, harnais et longe portés,
  dangers D07, D19 et D20 fidèles à leur fiche, trou descendant identifié.
- Premier chargement : le poids se lit avant tout téléchargement, et sur données cellulaires rien ne part sans un oui. Une
  mise à jour coupée reprend où elle en était ; un jeu qui ne démarre pas dit pourquoi et offre de recharger.
- Démonstration sur tablette : l'écran reste allumé pendant une activité, un chargement et un téléchargement.
- « Recommencer » sans réseau : la page n'est rechargée que si elle peut rouvrir ; sinon la partie reste en cours.

## Rondes d'améliorations (v80)

- Console de pilotage : au téléphone et à la tablette, touches de 44 points au moins et textes de 12 à 14 points ; la
  touche demandée est cerclée de bleu ; un message d'alarme reste jusqu'à ce qu'on touche l'écran.
- Scène : boyaux qui ne se croisent plus et tiennent à leurs raccords, whip checks aux raccords des machines, câble 600 V à
  plus de 1,3 m du sol, dangers D03, D08, D09, D10, D17 et D20 fidèles à leur fiche, éclats du forage de moins de 5 mm.
- Premier chargement : 62,6 Mo au lieu de 76,5 (images communes aux travailleurs rangées une seule fois, pièces jamais
  affichées retirées des modèles ; géométrie, matières et images identiques).

### Logique et textes du jeu

- Piloter : « Que faire ? » fait fermer l'air, l'eau et la pompe à eau avant d'envoyer l'aide-foreur, et ne demande plus un
  geste impossible ; un train lâché se reprend juste avant l'erreur ; but affiché et bilan (gestes, fautes, bon geste, règle).
- Équipements : cadenas, essai de démarrage et purge avant les vérifications ; le bouton à toucher n'est montré qu'après une
  erreur ou à la demande : 100 / 100 veut dire qu'on sait. Le R-55 ne s'arrête plus sous un surcompresseur en marche sans
  que ce soit signalé (sauf surchauffe ou arrêt d'urgence).
- Repérer : les erreurs jamais trouvées, ou manquées, sortent en premier (8 parties pour voir les vingt au lieu de 21) ; le
  menu les compte (`chantierCubex.reperer.v1`) ; un objet signalé sans raison enlève un point. Le bilan nomme la procédure et
  le point de chaque règle manquée (les fiches n'ont pas de numéro de page : aucun n'est inventé).
- Ordonner : une carte déplacée, une seule signalée, avec où elle va et pourquoi ; ordre offert après trois essais.
- Entretien : fiche gardée, remise en service, explication de chaque pièce ; pression des Jaw de 1 000 à 2 000 PSI
  (PRO-OP-ITH-001) ; zéro n'est jamais une bonne lecture.
- Mât : relevé seulement si personne n'est à moins de 1,5 m de l'endroit où il se pose debout.

## Notation et rondes d'améliorations (v79)

- Repérer : le taillant et le marteau des dangers D11 et D12 sont dans l'axe du trou ; l'adaptateur de tête reste en D13.
- Piloter : la foreuse s'arrête au contact d'un compresseur, de l'aide ou du visiteur, avec un message ; l'extension du mât
  s'arrête au toit quand un stinger est sorti ; le mât ne se relève plus au-dessus de quelqu'un (1,5 m, PRO-OP-ITH-004, point 15).
- R-55 : la courroie ne se vérifie qu'une fois la machine cadenassée.
- Entretien : trois fuites décrites par la fiche coulent sur leur pièce ; au téléphone, chaque carte défile jusqu'à son bouton.
- Hors ligne : la page et le code sont gardés dès la première visite ; une nouvelle version ne remplace l'ancienne qu'une fois
  complète.
- Téléphone et clavier : cibles de 44 points, Échap et focus dans les fiches, messages plus longs à l'écran.

## Revue complète (v78)

- Hors ligne : une mise à jour coupée en route ne touche plus au jeu installé. Tout est téléchargé à part, vérifié
  (SHA-256), puis échangé d'un coup.
- Équipements : redémarrage après cadenassage, arrêt d'urgence ou défaut faisable jusqu'au bout ; panne « haute
  température » qui arrive vraiment.
- Entretien : cadenassage aligné sur la fiche CUBEX (juillet 2023), ordre des énergies imposé.
- Pilotage : aucun mouvement si quelqu'un, joueur à pied compris, est à moins de 1,5 m du mât (PRO-OP-ITH-004, point 15) ; la foreuse ne
  traverse plus la paroi ; les manettes reviennent au neutre quand on quitte la console.
- Repérer : une erreur dont l'équipement est rangé n'est plus tirée ; la partie peut avoir moins de 5 erreurs.
- « Ordonner » : au doigt, carte prise par sa poignée ; au clavier, flèches haut et bas.

## Démarrage plus court aux visites suivantes (v77)

Suite du plan « expérience, réalisme, appareils », choix de François : « Démarrage encore plus court ». Trois calculs
du lancement donnent toujours le même résultat pour une même version du jeu : l'usure de la Cubex (arêtes et hauteur de
ses 2,5 millions de sommets), la galerie (roc, treillis, boulons) et la mise en place des boyaux du mât. Après une
visite saine, leurs résultats sont gardés dans l'appareil (IndexedDB, base `cubex-calculs`, 26 Mo dont 20 pour
l'usure) et relus aux visites suivantes au lieu d'être refaits. La scène est la même, au bit près.

| Phase « Chargement du chantier » | v76 | v77, visites suivantes |
| --- | --- | --- |
| Tablette simulée, 4 fois plus lente | 23,4 s | 18,0 s (− 23 %) |
| Téléphone simulé, 4 fois plus lent | 22,8 s | 18,2 s (− 20 %) |
| Ordinateur (ce banc, sans carte graphique) | 7,6 s | 6,4 s (− 15 %) |

Mesuré par `outils/mesure/demarrage.cjs`, un navigateur à la fois, à la troisième visite des deux versions (servies
par le service worker toutes les deux). Le reste du lancement (préparation de l'affichage : shaders, textures, ombres)
ne change pas. Reprise avec le code final, dans une autre série : tablette 25,0 s (v76) contre 19,7 s (v77). La
deuxième visite, celle qui calcule et garde, dure à peu près comme en v76 (23,4 contre 23,4 s dans une série, 26,4
contre 25,0 s dans l'autre) : le hachage des entrées et l'écriture des 26 Mo coûtent au plus une seconde et demie sur
tablette lente simulée.

- **Quand ça sert.** Première visite (la page n'est pas encore servie par le service worker) : tout est calculé, rien
  n'est gardé, comme avant. Deuxième visite : calculé, puis gardé si la séance passe la vérification. Visites
  suivantes : relu. Après une nouvelle publication, la visite pendant laquelle la mise à jour arrive arrête de relire
  dès qu'elle la voit et ne garde rien ; la suivante calcule et garde sous le nouveau code ; les autres relisent.
  Seulement dans un navigateur où tourne le service worker (le site en https) ou dans l'appli Android. Un
  rechargement forcé, ou `?sw=0`, calcule tout sans rien garder. `?reserve=0` coupe la réserve (comparaisons).
- **La clé d'un résultat** (`js/reserve.js`) : `nom|code|arithmétique|entrées`. Le code est l'empreinte des noms et
  des SHA-256 de tous les fichiers de `js/` et de `vendor/` de `hors-ligne.json` : tout changement de code change
  toutes les clés. L'arithmétique est l'empreinte des résultats des fonctions de `Math` du navigateur : un navigateur
  dont le sinus rend un autre dernier bit a d'autres clés. Les entrées sont hachées nombre par nombre (64 bits, deux
  chaînes indépendantes, tous les NaN comptés pareil) : sommets, normales et matrice de chacune des 957 cuissons de
  l'usure ; pas, forage et boîtes des objets accrochés pour la galerie ; tout l'état des boyaux, leurs réglages et la
  place de leurs porteurs pour la mise en place. La clé ne dépend pas de l'ordre d'arrivée des modèles.
- **Règles de confiance** (`js/reserve-garde.js`). Le danger : une page prise dans une mise à jour, qui tourne avec un
  mélange de vieux et de nouveaux fichiers, dont le calcul serait rangé sous l'empreinte du nouveau code puis relu à
  toutes les visites. 1) Seule écrit une page servie par le service worker depuis son tout début, sans mise à jour en
  vue : un petit script en tête de `index.html` le relève avant le premier module (`window.__depart`). 2) Ce qu'elle a
  écrit ne sert qu'une fois la séance confirmée, à la fin du chargement : même service worker, aucune mise à jour vue,
  même liste, chaque fichier de code du cache conforme à la liste (SHA-256), aucun script chargé hors de la liste.
  Sinon tout ce qu'elle a écrit est effacé. La liste des chargements est relevée au début de cette vérification : ce
  que la page charge ensuite n'a servi à aucun calcul gardé. 3) Une lecture n'a lieu que si la page est toujours dans
  cet état : c'est revu avant chaque lecture.
- **Service worker** (`sw.js`) : un fichier demandé au réseau est revalidé (`cache: 'no-cache'`). Jusqu'à la v76,
  dans les dix minutes qui suivaient une publication, le cache HTTP du navigateur pouvait rendre l'ancien fichier, qui
  restait alors pour de bon dans « cubex-site », mêlé à la nouvelle version. Un tel reste est maintenant repéré à la
  vérification et remplacé par le fichier de la liste (redemandé avec `?hl=`, empreinte vérifiée) : la séance suivante
  est confirmée, et le jeu ne tourne plus avec ce reste.
- **Place et ménage** : 192 Mo au plus ; un résultat sans usage depuis 30 jours est retiré ; ceux d'une version
  précédente partent à la première séance confirmée de la nouvelle ; une séance jamais confirmée est effacée, tout de
  suite ou une heure plus tard si la page a été fermée avant la fin. Une lecture qui tarde plus de 2,5 s est
  abandonnée : on calcule. L'ouverture de la base a 4 s, comptées quand la page est libre.
- **Pas gardé** : la construction de la Cubex et la fusion du décor (elles font des objets three.js qu'il faudrait
  reconstruire de toute façon), le pointage, les normales, le relief, la préparation de l'arrosage et de la saleté,
  l'usure des pièces de détail.
- **Mesure** : la case « Images par seconde » du menu affiche une ligne de plus, par exemple « calculs du lancement : 4 relus ».
  `window.__cubex.calculs` (`fin`, `etat`, `ligne`) sert aux bancs.
- **La preuve** : `outils/mesure/empreinte-scene.cjs <port> <profil> <sortie> 200 '' 3` fait trois visites de suite
  dans le même navigateur (par http://localhost, service worker compris). Les empreintes de la v76 et celles de la v77
  à la première visite (calcul), à la deuxième (calcul et écriture) et à la troisième (lecture) sont identiques sur
  ordinateur (2 415 objets, 903 géométries), tablette et téléphone (2 479 objets, 959 géométries), au lancement et
  après 200 images. `outils/mesure/demarrage.cjs <port> <profil> <ralenti> '' '' 3` mesure la troisième visite.
- **Essayé dans un vrai navigateur**, visite après visite : calculé, gardé, relu ; résultat abîmé dans la base
  (écarté, recalculé, remplacé) ; vieux fichier de code dans le cache (rien gardé, fichier remplacé, visite suivante
  confirmée) ; nouvelle publication arrivée en plein chargement (lectures arrêtées, rien gardé ; la visite suivante
  garde sous le nouveau code et retire les anciens résultats) ; passage de la v76 à la v77 ; hors réseau ;
  `?reserve=0`. Piège du banc : `python3 -m http.server` répond « pas changé » (304) à un fichier dont la date ne
  change pas d'une seconde ; une publication simulée doit dater ses fichiers changés (GitHub Pages compare le contenu).
- **Deux défauts trouvés sur appareil lent simulé, corrigés avant la publication.** 1) La liste des chargements était
  relevée à la fin de la vérification : sur tablette 4 fois plus lente, le fil de calcul des ombres (lancé après la
  préparation de l'affichage) avait déjà chargé ses fichiers, pas encore rangés par le service worker, et la séance
  n'était jamais confirmée (« fichier de code absent : js/allege-calcul.js »). La liste est maintenant relevée au début
  de la vérification, quand tous les calculs gardés sont faits ; un fichier chargé à la toute fin, pas encore rangé,
  est relu une fois 2 s plus tard. 2) L'ouverture de la base avait 4 s comptées à l'horloge : une longue tâche du
  lancement (plus de 5 s sur tablette lente) retenait en file la réponse de la base, et le délai expirait avant elle.
  Les 4 s ne comptent plus que le temps où la page était libre (un tic en retard compte pour 0,2 s au plus ; une base
  qui ne répond jamais est quand même lâchée, même si la page reste occupée). Après correction, sur tablette et
  téléphone 4 fois plus lents : deuxième visite « 4 gardés (code conforme à la liste) », troisième « 4 relus ».
- **Essais** : `essais/reserve.test.mjs` (34), `essais/reserve-garde.test.mjs` (25), `essais/calculs-gardes.test.mjs`
  (14), `essais/sw.test.mjs` (7) et la ligne « Mesure » dans `essais/mesure.test.mjs` ; 326 essais en tout. Fautes
  glissées exprès dans le code, pour vérifier que les essais les voient : 161, toutes repérées sauf trois sans effet
  (une condition déjà assurée par une autre, des numéros de version de géométrie tous à zéro aujourd'hui, un temps
  négatif impossible avec l'horloge monotone du navigateur).
- **Limites.** Vérifié en émulation seulement, jamais sur les Samsung de François. Le gain vient à la troisième visite
  d'un navigateur neuf, et à la deuxième visite après chaque mise à jour du jeu. Si une mise à jour arrive pendant
  qu'un calcul est déjà relu, la page finit avec ce résultat de l'ancienne version (une visite, rien de gardé).

## Entretien mensuel (v76)

Demande de François (2026-12-15) : rendre interactif le programme d'entretien mensuel de la foreuse ITH (fiche Excel
Machines Roger de 5 pages). Il a confirmé que la fiche vaut pour la Cubex 5200, qu'on peut la montrer dans le jeu public
et qu'on en corrige l'orthographe. Nouveau choix du menu : « Entretien mensuel ».

- **Fiche en données** (`donnees/entretien_mensuel.json`) : 76 lignes réparties en 5 zones (Tram 9, Hydraulique 18,
  Eau et Rockdrill 11, Pneumatique 20, Mât 18), orthographe corrigée. Deux lignes conditionnelles de l'original sont
  fondues dans la ligne qu'elles suivent (nettoyage du réservoir après un flush ; filtre à huile avec l'huile du
  compresseur). « Enlever shims », écrit dans la colonne des specs du gearbox, va avec le Slideover.
- **Chaque ligne sur sa pièce** : 42 points reliés aux pièces du manuel P15125-MRI (pages F04 à F18 : planétaire F05
  n° 7, filtres haute pression F13 n° 17, valve Load / Unload F09 n° 18, soupape de sûreté F08 n° 11…). Leurs repères
  sont pris pendant la construction de la scène, avant la fusion du décor (`resoutReperes`, `js/entretien.js`), et
  suivent le mât quand il bouge. À l'écran, un repère numéroté par pièce, vu au travers de la machine.
- **Déroulement** : essais foreuse en marche (réglages et essais de fonctions), puis cadenassage des cinq énergies (600 V
  d'abord, essai de démarrage en dernier ; air, hydraulique et eau au choix : la personne trouve l'ordre, un mauvais ordre
  est refusé avec sa raison), puis inspection foreuse cadenassée, puis remise en service (personne sur la foreuse, son
  cadenas retiré, énergies remises). Le poste de vue de chaque étape est choisi le long des parois ou aux bouts de la foreuse, là où le
  plus de repères sont dans le champ sans obstacle.
- **Trois sortes de lignes** (`js/entretien-logique.js`) :
  - *inspecter* : un constat écrit (normal, ou un défaut tiré au hasard, environ un tiers des lignes, au moins 2) ;
    « Vérifié » ou « À faire ». Les essais (freins Ausco, Pull Down, Holdback, ASCO, arrêts automatiques…) se lancent
    d'un bouton avant le constat.
  - *régler* : un cadran avec la zone verte de la spec (500 et 2 800 PSI des pompes, 2 200 PSI de la Slip Plate,
    80 PSI d'air, 2 à 5 GPM…) et une vis − / + ; valider hors spec est une faute.
  - *changer* : choisir la pièce ou le réglage parmi trois (401037, 417051, 3180142, 80W90, TPS 500 / ON 12…) ; la spec
    n'est pas montrée avant la réponse, qui dit à quoi sert la pièce et où lire son numéro (page et repère du manuel
    P15125-MRI ; 3148005, 80W90, le cran 2 et TPS / ON n'y sont pas : fiche mensuelle).
- **Lexique** : 34 mots du terrain (lousse, Holdback, Slideover, châteaux et plongeurs…) touchables sur chaque ligne.
- **Fiche gardée** : « Menu » au milieu ne perd plus rien. Une fiche en cours par zone est gardée dans l'appareil
  (`localStorage`, `chantierCubex.entretien.v1`) et se reprend où on l'a laissée ; « Terminer » demande avant de corriger
  une fiche incomplète.
- **Fin** : la fiche remplie, en-tête Machines Roger, corrigée ligne par ligne (défauts manqués, fausses alertes,
  lectures hors spec), avec la note attendue. Le bilan dit aussi chaque geste de cadenassage fait trop tôt, celui qui passe
  avant et pourquoi, puis les pièces et réglages à revoir, avec l'endroit où les lire.
- Menu : une 8e activité. Il tient toujours sans défiler sur les 29 tailles d'écran où il tenait (descriptions retirées
  sur téléphone tenu à la verticale sous 680 points de haut, cinq colonnes à l'horizontale).
- `essais/entretien.test.mjs` : fiche complète et cohérente, plus aucune faute de l'original, lectures de
  défaut toujours hors spec, tirage rejouable, verdicts, vis de réglage, ordre du cadenassage, bilan.

**Limites.** Les constats sont écrits. Trois fuites se voient aussi sur la machine (pompe Rockdrill, vérin de Dump, gearbox) ;
les autres défauts (chenille lâche, boulon desserré) ne se voient pas encore. Les essais
ne passent pas par la console simulée (« Piloter la Cubex »). Les seuils des défauts sans spec dans la fiche (usure
des sprockets en %, tension de chenille) sont décrits par leurs signes, sans chiffre inventé.

## Moteurs de la tête de rotation dégagés (v75)

François (2026-12-15), capture de la tête à l'appui : « retire ce qui couvre le moteur ». La coque rouge en tôle
cintrée (`Cubex_Tete_Rouge_v2`, détail ajouté dans Unreal) entourait la tête de rotation et cachait ses moteurs.
Elle n'est pas dans le manuel de la Cubex : retirée de la scène et gardée dans `archive/` (voir `archive/LISEZMOI.md`).
La tête du modèle pieces-3d (carter, deux moteurs de rotation, joint tournant) est maintenant visible telle quelle.
Le jeu télécharge 19 Ko de moins.

## Reprise après une mise en veille (v74)

Suite du plan « expérience, réalisme, appareils », côté téléphone et tablette. Quand le navigateur retire la carte
graphique à la page (événement `webglcontextlost`), le jeu rechargeait toujours un cran de qualité plus bas, avec le
message « Mémoire graphique pleine ». Or la cause la plus courante n'est pas un manque de mémoire : le jeu était à
l'arrière-plan (autre appli, autre onglet, écran éteint, ordinateur en veille) et le système a repris la carte
graphique. Passer voir une procédure puis revenir suffisait donc à baisser la qualité pour le reste de la séance,
et au second passage le dernier cran finissait sur un message sans issue (« pas assez de mémoire graphique »).

| La carte graphique lâche… | v73 | v74 |
| --- | --- | --- |
| en plein jeu (mémoire pleine) | un cran plus bas | un cran plus bas (inchangé) |
| à l'arrière-plan, ou dans les 5 s qui suivent le retour | un cran plus bas | même qualité, au retour devant l'écran |
| à l'arrière-plan, déjà au dernier cran | message sans issue | même qualité, au retour devant l'écran |
| en plein jeu, déjà au dernier cran | message | message (inchangé) |

Le rechargement attend le retour devant l'écran : relancer le chantier pendant que le système réclame de la mémoire
pour une autre appli ferait perdre la carte graphique une seconde fois. Le message affiché dit ce qui se passe
(« Le jeu était en veille : reprise du chantier à la même qualité… »), sans parler de mémoire.

- `js/contexte.js` (nouveau, sans dépendance) : `decidePerte()` dit quoi faire (reprendre, descendre, s'arrêter) et
  `installePerteContexte()` le branche sur la page ; `js/main.js` ne garde que les trois actions.
- `js/demarrage.js` : le message de perte reste à l'écran. Quand la carte graphique lâchait pendant le chargement,
  la suite du chargement pouvait l'effacer (on lisait « Chargement du chantier… 12 / 35 » à la place).
- `essais/contexte.test.mjs` (8 essais, sur une page simulée) : chaque cas du tableau, une seule suite par perte,
  aucun rechargement tant que la page est cachée ; un essai de plus dans `essais/interface.test.mjs` pour le message.
  21 fautes glissées exprès dans une copie du code font toutes échouer un essai. En tout : 237 essais
  (`node --test essais/*.test.mjs`).
- Au navigateur (Chromium, perte provoquée par l'extension d'essai `WEBGL_lose_context`, arrière-plan simulé),
  14 scénarios conformes sur ordinateur, tablette et téléphone simulés : en plein jeu, à l'arrière-plan (rien ne
  bouge tant que la page est cachée, puis même adresse et même qualité au retour), 1 s et 6 s après le retour,
  pendant le chargement, au dernier cran, en qualité maximale.

**Limites.** La vraie reprise de la carte graphique par Android ou par un ordinateur qui s'endort ne se provoque pas
ici : elle est simulée. Pas essayé sur un vrai téléphone ni une vraie tablette. Le jeu reprend au début de la
séance, comme après tout rechargement : l'aménagement de la place de travail est gardé, l'avancement du forage et
du lavage ne l'est pas.

## Compresseurs neufs et un peu sales (v73)

Suite du plan « expérience, réalisme, appareils ». Un tour complet de la v72 (36 captures, ordinateur et tablette) a
montré que les trois compresseurs n'avaient pas suivi la règle des machines (François, 2026-12-04) : « pas de
peinture usée, écaillée ou rouillée ; la machine doit être NEUVE et un peu sale ». La Cubex est neuve depuis la v63.
Le R-55 et le surcompresseur R-55 Booster (dans la scène de départ) et le R-110 (catalogue « Aménager ») avaient
encore une peinture délavée, des éclats et des rayures, de la rouille, des plaques grises de boue séchée sur les
toits et les timons, et un logo « MRI » écaillé.

| | v72 | v73 |
| --- | --- | --- |
| Peinture | délavée, éclats, rayures, rouille | intacte, encore lustrée |
| Saleté | croûtes de boue séchée, coulées marquées | voile de poussière sur les dessus, éclaboussures de boue en bas |
| Logo « MRI » peint | écaillé et rayé | entier, un peu de boue dans le bas des lettres |
| Les trois modèles à télécharger | 28,4 Mo | 16,9 Mo |
| Jeu complet hors ligne | 103,8 Mo | 92,4 Mo |
| Textures en mémoire graphique, ordinateur | 192 Mo | 163 Mo |
| Textures en mémoire graphique, tablette et téléphone | 141 Mo | 114 Mo |

Rien d'autre ne change : mêmes pièces, mêmes formes, mêmes matériaux, mêmes cadrans, plaques et étiquettes, même
mode « Simuler les équipements ». Seules des images de textures sont remplacées (73 sur 81 pour le R-55, 57 sur 63
pour le surcompresseur, 73 sur 79 pour le R-110), à la même taille, avec le même nombre de niveaux et le même
codage. Les chiffres de mémoire graphique sont ceux que le jeu compte lui-même.

**Comment.** L'aspect des compresseurs ne vient pas d'un calcul du jeu : il est cuit dans les textures de leurs
modèles (`modeles/r55.glb`, `modeles/surcompresseur_r55_booster.glb`, `modeles/SM_Compresseur_R110.glb`), dessinées
par les outils de pieces-3d (`tools/compresseur-r55`, `tools/surcompresseur`, `tools/compresseur-r110`,
`src/salissure.js`), un jeu de trois images (couleur, relief, occlusion et rugosité) par matériau. Le nom du
matériau dit ses réglages : `M_rouge_bas` est la famille « rouge » au palier « bas » (tables `FAM` et `TIERS` de
`src/main.js`), `M_moteur` un matériau simple (table `SINGLE`).

`outils/compresseurs-neufs.mjs` redessine ces images avec le générateur d'origine, non modifié, et les mêmes
graines, mais avec les réglages « neuf » de `outils/compresseurs-reglages.mjs` :

- décoloration, éclats et rayures, rouille, croûtes de boue séchée : zéro (de loin, les croûtes grises se lisent
  comme de la peinture partie) ;
- rugosité de la peinture × 0,75 (les métaux nus et le caoutchouc gardent la leur) ;
- poussière de roc × 0,45, éclaboussures de boue × 0,6, coulées et huile × 0,3 : la poussière reste plus forte sur
  les dessus, la boue plus forte en bas.

Puis il remet chaque image à la place de l'ancienne, matériau par matériau, et repasse le fichier par
`outils/ktx2-modeles.mjs` (KTX2, mêmes réglages que le reste du jeu). Le logo « MRI » (`M_Logo_MRI`) est redessiné
entier, à la même place et avec le même dessin de lettres (les lettres d'origine tombent toutes dans les nouvelles),
avec 40 taches de boue claire à graine fixe.

    cd outils && npm i
    node outils/compresseurs-neufs.mjs <dossier du dépôt pieces-3d>
    node outils/manifeste-hors-ligne.mjs

**Preuves.**
- Le script compare chaque modèle avant et après, avant et après la conversion KTX2 : nœuds, maillages (empreinte de
  chaque tableau de sommets, d'index et d'attributs), matériaux et réglages des textures sont identiques, sinon il
  n'écrit rien. Relancé sur ses propres fichiers, il redonne les mêmes octets.
- Empreinte de toute la scène (`outils/mesure/empreinte-scene.cjs`), v72 contre v73, au lancement et après
  200 images. Ordinateur : 2 437 lignes sur 2 481 identiques, les 44 autres sont les pièces des deux compresseurs et
  ne diffèrent que par l'empreinte de leurs textures. Tablette et téléphone : 2 543 lignes sur 2 545 identiques, les
  deux autres ne diffèrent que par la taille d'une texture (voir ci-dessous).
- `essais/compresseurs-neufs.test.mjs` (5 essais) : aucune usure dans aucun réglage, salissures toujours plus
  légères qu'à l'origine, boue plus forte en bas et poussière plus forte en haut, couleur de base, graine et taille
  gardées, et dans les trois modèles chaque matériau peint a ses trois images en KTX2. En tout : 228 essais
  (`node --test essais/*.test.mjs`).

**Pourquoi la mémoire graphique baisse.** Le R-55 et le surcompresseur partagent le même générateur. Leurs
matériaux de même nom donnent maintenant des images égales à l'octet près, que `js/qualite.js` n'envoie qu'une fois
à la carte graphique : 55 images communes aux deux machines au lieu de 8, 161 images distinctes pour les
équipements au lieu de 208. Sur tablette et téléphone, une image partagée garde la taille demandée par la plus
grosse des pièces qui la portent : deux matériaux du R-55 (zinc du haut, caoutchouc) gardent ainsi des images de
512 points au lieu de 128 et 256.

**À savoir pour la suite.**
- Le générateur n'est pas copié dans ce dépôt : il faut une copie de pieces-3d à côté (vérifié avec son commit
  447bd4c). Si ses tables ou son `salissure.js` changent, relancer le script.
- Tout nouveau modèle venu de ces outils doit passer par le script avant d'entrer dans `modeles/` (ajouter son
  fichier à `MACHINES` dans `outils/compresseurs-reglages.mjs`).
- three.js retourne les images de haut en bas à l'export : le script retourne donc chaque image avant de la ranger
  dans le modèle. Sans cela les salissures sont à l'envers (vérifié contre les textures du catalogue de pieces-3d).
- Le catalogue de pieces-3d garde sa propre variante « neuve », moins stricte (fines rayures et croûtes de boue
  encore visibles) : les deux sites ne montrent donc pas exactement le même état.
- Les lettres du logo sont dessinées avec la police installée là où le script tourne (Arial Black, ou la police de
  remplacement) ; les autres images ne dépendent que du navigateur qui les dessine.

**Limite.** Vérifié en émulation seulement (ordinateur, tablette et téléphone simulés), pas sur un vrai appareil.

## Démarrage plus court (v72)

Suite du plan « expérience, réalisme, appareils ». Une fois les fichiers arrivés (ou déjà gardés pour le jeu hors
ligne), l'écran « Chargement du chantier » n'attend plus le réseau : il calcule. Sur une tablette simulée (processeur
ralenti 4 fois), cette phase durait 36 s, dont 26 s de calcul sur le fil principal de la page. Dans la v72
elle dure 21 s. Rien n'est retiré, simplifié ni reporté : ce sont les mêmes calculs, écrits pour ne pas
refaire deux fois le même travail, et la scène qui en sort est la même au sommet près.

| Phase « Chargement du chantier » | v71 | v72 |
| --- | --- | --- |
| Tablette simulée (processeur ralenti 4 fois) | 36 s | 21 s |
| Téléphone simulé (processeur ralenti 4 fois) | 35 s | 22 s |
| Ordinateur (sans ralentissement) | 10,9 s | 7,3 s |

Mesures en émulation (Chromium sans carte graphique), un navigateur à la fois, deux passes. Les phases suivantes
(« Préparation de l'affichage ») sont du travail de la carte graphique et ne changent pas.

- **La preuve : l'empreinte de toute la scène** (`outils/mesure/empreinte-scene.cjs`). Une fois le jeu prêt, et
  avant la première image, l'outil écrit une ligne par objet : pose, chaque tableau de sommets (empreinte de ses
  octets), index, matériau, textures, puis les états de l'arrosage et de la saleté. Il fait ensuite avancer le jeu de
  200 images à horloge figée et recommence. Les fichiers de la v71 et de la v72 sont identiques sur ordinateur
  (2 419 objets, 905 géométries), tablette et téléphone (2 483 objets, 961 géométries), au lancement et après les
  200 images. Seule diffère la ligne de bilan : l'ordre de sa liste de textures suit l'ordre d'arrivée des modèles et
  change d'un lancement à l'autre de la même version.
- **Galerie** (`js/galerie.js`) : 1,2 s → 0,45 s. La galerie se calcule point par point ; d'un point au suivant on
  retombe presque toujours dans la même cellule de bruit, dont les sinus étaient recalculés chaque fois (près de
  70 millions de sinus par lancement). Ils sont gardés par cellule, le temps de la construction
  (`bruit`, `facettes`, mémoire rendue par `libereMemoires`). Le minimum glissant de l'enveloppe du treillis se prend
  le long de la galerie puis le long du profil (`minimumCarre` : 18 lectures par point au lieu de 81) et les boulons
  sont rangés par anneau (`serrageBoulons` : chaque point ne regarde que ses voisins au lieu des 292). Les 23 tableaux
  de la galerie (roc, treillis, plaques, écrous) sont les mêmes à l'octet près.
- **Usure de la Cubex** (`js/p3d/viewer/usure.js`, `cuireUsure`) : 2,7 fois plus courte. Les sommets soudés et les
  arêtes passaient par deux `Map` de 2,5 millions d'entrées et un tableau par arête ; ils passent par des tables à
  adressage ouvert dans des tableaux typés, repris d'une pièce à l'autre. La version d'origine reste dans le fichier
  (`cuireUsureReference`) : c'est elle que les essais comparent, sur les 986 pièces de la vraie Cubex.
- **Textures en double** (`js/qualite.js`). Pour réunir les images identiques, chaque octet de chaque texture était
  haché à chaque lancement (180 Mo). Une empreinte d'un échantillon régulier range maintenant les textures par
  familles, puis les membres d'une famille sont comparés en entier, par mots de 32 bits. L'échantillon seul ne
  suffirait pas (c'est le piège de la v61 : les textures des deux travailleurs confondues) ; il ne fait que désigner
  qui comparer. Deux textures ne sont réunies que si tous leurs octets sont égaux.
- **Calculs par sommet de three.js** (`js/rapide.js`, importé en premier par `js/main.js`). Au lancement, three
  calcule des boîtes et des sphères englobantes, déplace, copie et recalcule les normales de plus de dix millions de
  sommets, en lisant et en écrivant chacun par trois ou quatre appels de méthode. Le module remplace ces boucles par
  les mêmes opérations, dans le même ordre, écrites sur les tableaux : `Box3.setFromBufferAttribute`,
  `computeBoundingSphere`, `applyMatrix4`, `applyNormalMatrix`, `transformDirection`, `computeVertexNormals`,
  `toNonIndexed`. Ce qu'il ne connaît pas (attributs entrelacés, demi-flottants, morphologie, méthodes redéfinies)
  repasse par la méthode d'origine, gardée dans `ORIGINE`. Le jeu s'en sert aussi directement : `enFloat32`
  (fusion du décor, `js/scene.js`), `positionsPar` (saleté de la foreuse et sol de l'arrosage, `js/arrosage.js`),
  `diviseur` et `lit` (obstacles du visiteur, `js/solides.js`).
- **Images des modèles** (`vendor/GLTFLoader.js`, `loadImageSource`). Chacune des 460 images KTX2 rangées dans les
  fichiers des modèles devenait un Blob, recevait une adresse, puis était retéléchargée : trois copies des octets et
  un aller-retour par le navigateur. Ses octets vont maintenant droit au décodeur (`KTX2Loader.parse`, la fonction
  qu'appelait déjà le téléchargement). Le décodeur cède ces octets à un processus de travail : il reçoit donc une
  tranche à lui, jamais celle que l'analyseur garde.
- **Fusion des index** (`vendor/BufferGeometryUtils.js`, `mergeGeometries`) : écrits directement dans un tableau
  typé, sans la liste JavaScript d'un nombre par index ; même choix entre 16 et 32 bits que three.
- **Usure des tiges** (`js/p3d/models/train-forage-ith/forme.js`, `tour`) : calculée une fois par cercle de points
  et non à chaque point (elle ne dépend que de la place le long du profil).

**Essais.** 40 nouveaux essais, chacun contre le calcul d'origine, valeurs spéciales comprises (non numériques,
infinis, zéro négatif, bornes des entiers) : `essais/rapide.test.mjs` (12), `essais/usure.test.mjs` (5),
`essais/galerie-rapide.test.mjs` (5), `essais/textures-doubles.test.mjs` (4), `essais/fusion-index.test.mjs` (5),
`essais/solides.test.mjs` (4), `essais/images-directes.test.mjs` (3), `essais/train-forage.test.mjs` (2). 26 fautes
glissées exprès dans une copie du code (une constante, un indice, une comparaison) font toutes échouer l'essai qui
les surveille. En tout : 223 essais (`node --test essais/*.test.mjs`).

**Outils de mesure** (`outils/mesure/`, hors du jeu ; il faut Playwright) : `demarrage.cjs` (durée de chaque phase,
téléchargements, profil du fil principal, processeur ralenti au choix), `profil.cjs` et `profil-phase.cjs` (lecture
d'un profil), `empreinte-scene.cjs` (la preuve ci-dessus), `avec-serveurs.sh` (sert un dossier le temps d'une
commande).

**À savoir pour la suite.**
- Trois fichiers de `vendor/` sont retouchés : `GLTFLoader.js` (v72), `BufferGeometryUtils.js` (v72) et
  `KTX2Loader.js` (v65). À refaire si three.js est mis à jour ; `js/rapide.js` est alors à repasser par
  `essais/rapide.test.mjs`, qui compare chaque fonction à la méthode d'origine de la version installée.
- Toute retouche de `cuireUsure` doit être portée dans `cuireUsureReference`, ou l'essai échoue (c'est son rôle).
- `longueur()` (usure) refait `Math.hypot` tel que le calcule le moteur V8 (Chrome, Edge, Samsung Internet, appli
  Android) : même valeur au bit près, vérifiée par essai. Sur un autre moteur (Firefox, Safari), l'usure d'un sommet
  peut différer d'un cran sur 65 535 par rapport à la v71 : sans effet visible.
- Ce qui reste des 21 s sur la tablette simulée : la construction de la Cubex (3,2 s, étalées sur des centaines de
  petites fonctions), son usure (2 s), la préparation de l'arrosage (2,1 s), la galerie (1,7 s), la mise en place des
  boyaux (1,5 s), la fusion du décor (1,2 s), et l'attente des fichiers. L'usure pourrait se calculer dans un
  processus de travail, comme les formes d'ombre de la v70.

**Limite.** Vérifié en émulation seulement (pas sur un vrai téléphone ni une vraie tablette). Le gain réel dépend du
processeur de l'appareil ; le temps de téléchargement, lui, ne change pas.

## Téléphone et tablette : console de pilotage, panneaux, menu pendant le chargement (v71)

Suite du plan « expérience, réalisme, appareils » : deuxième passe sur l'interface, écran par écran. Les 22 écrans du
jeu ont été capturés sur un téléphone à l'horizontale (658 × 320 points), le même à la verticale et une tablette, puis
relus un à un. Rien ne change dans la scène ni dans l'image : seulement ce qui se pose par-dessus.

**Depuis la version 80, la console ne rapetisse plus.** Touches et textes gardent leur taille (44 points au moins au doigt ;
textes de 12 points au moins, 14 sur tablette) et c'est la disposition qui change avec l'écran (`formeConsole`,
`js/console-echelle.js`) : deux moitiés sous les pouces au téléphone couché, une colonne au téléphone droit, claviers l'un
sous l'autre ou côte à côte sur tablette et ordinateur. La consigne nomme chaque touche par ce qui est écrit dessus
(`nommeTouches`), et la vue montre la coche à la table, ses slips compris, dans ce que la console laisse libre (`placeTable`, `visee`). Un message
bref ne couvre ni cette table ni la consigne. Les réductions en pour cent citées ci-dessous sont celles de la version 71.

- **Console de pilotage sur téléphone** (`js/console.js`, `js/console-echelle.js`). À l'horizontale, la console IP67
  était réduite à 54 % (touches de 37 × 16 points) et la consigne « Que faire ? » se posait sur elle. La consigne tient
  maintenant dans une bande d'une ligne en haut de l'écran (un toucher la déplie en entier) et la console prend toute
  la hauteur qui reste : 68 % sur un écran de 658 × 320, 79 % sur 800 × 360, soit des touches 28 à 30 % plus grandes.
  Tablette et ordinateur gardent leur disposition.
- **Le décalque fait partie de sa touche.** Toucher l'étiquette rouge ou noire au-dessus ou au-dessous d'une touche du
  clavier 12 tient cette touche (cible de 49 × 53 points au lieu de 37 × 16) ; au clavier 8, toucher START ou STOP
  appuie sur la touche d'à côté. Deux doigts sur la même touche, ou un doigt qui glisse hors d'elle : elle reste tenue
  jusqu'au lever.
- **Rien ne reste enfoncé tout seul.** Une touche tenue est relâchée si on change de mode, si la console se masque, si
  la fenêtre perd la main ou si l'onglet passe à l'arrière-plan (appel reçu, autre appli). Avant, une touche du clavier
  de l'ordinateur tenue au moment de quitter la fenêtre laissait sa fonction en marche.
- **Défaut corrigé : les messages du pilotage étaient cachés par la console.** « Groupe hydraulique en marche », l'arrêt
  d'urgence, les refus de manœuvre : sur tablette et sur téléphone à l'horizontale, ces messages brefs s'affichaient
  derrière la console (même plan, console plus tard dans la page). Ils se posent maintenant au-dessus d'elle, ou sur la
  bande de la consigne, sans prendre le toucher des touches.
- **Téléphone à la verticale.** La console dépassait de 12 points de chaque côté de l'écran (échelle plancher) : elle
  tient maintenant dans la largeur, et la consigne rappelle de tourner le téléphone (la console y est presque deux
  fois plus grande).
- **Consignes sans rappels de clavier sur écran tactile** (`sansClavier`, `js/console-echelle.js`). La consigne « Que
  faire ? » disait « touche 0 », « Maj+1 » ou « Espace » même sur une tablette, qui n'a pas de clavier : sur écran
  tactile, ces rappels sont retirés et le reste de la phrase ne change pas (43 textes de consigne relus par un essai,
  16 récrits). Sur ordinateur, les consignes gardent leurs touches.
- **Languette et repli.** Le bouton « Console » rapetissait avec la console (49 × 15 points sur téléphone) : il garde
  sa taille à l'écran (92 × 40). En disposition compacte, le repli est dans la bande.
- **Barre du haut** (`index.html`, `js/interface.js`). Sur téléphone, plan, plein écran et aide sont regroupés sous un
  bouton « ⋯ » : la barre tient sur une rangée au lieu de deux ou trois, y compris sur un téléphone de 320 points de
  large tenu à la verticale (boutons un peu resserrés sous 350 points). Sur tablette et ordinateur, les trois boutons
  restent côte à côte.
- **Panneaux sur téléphone à l'horizontale.** « Simuler » s'ouvrait en petite boîte en haut à gauche (deux règles
  d'écran étroit se mélangeaient) et le catalogue d'« Aménager » n'avait plus de place : les deux sont maintenant des
  panneaux à droite sur toute la hauteur, comme sur tablette. À la verticale, la rangée de l'équipement choisi ne
  déborde plus (le bouton × était coupé).
- **Menu sur téléphone à l'horizontale.** Quatre colonnes au lieu de trois : le menu tient sans défiler sur des écrans
  de 280 à 412 points de haut (essais à 658 × 320, 740 × 360, 780 × 280, 780 × 300 et 915 × 412), et le lien Unreal
  comme le numéro de version ne passent plus sous lui ou par-dessus.
- **Menu pendant le chargement** (`js/demarrage.js`). Le menu s'affiche dès l'ouverture de la page (un peu plus d'une
  seconde) au lieu d'attendre la fin du chargement, avec l'avancement dans le menu. On peut déjà changer la qualité
  (la page se recharge sans avoir attendu pour rien), préparer le hors-ligne, et toucher une activité : elle est
  retenue (contour jaune, sablier) et démarre toute seule dès que le chantier est prêt ; un second toucher l'annule.
  Rien ne se charge plus vite : l'attente se passe après le choix au lieu d'avant. Le temps du chargement,
  l'avancement prend la place de la phrase d'introduction : le menu garde à peu près sa hauteur et ne défile pas plus
  qu'une fois chargé. Si le chargement échoue, le message est dans le menu et les activités sont grisées.
- **Premiers pas.** Sur téléphone à l'horizontale, la carte couvrait le bouton d'action de la foreuse : elle se place
  entre la manette et ce bouton. Elle se retire d'elle-même quand on quitte la visite (elle restait posée sur le menu
  ou sur une fiche), et sa troisième étape nomme le bouton « ⋯ » quand il est là.
- **Cibles tactiles.** Sur écran tactile, plus aucun bouton de la barre du haut, du menu, des panneaux et des fenêtres
  sous 40 points de haut. Sur le plan du chantier, chaque pastille a une cible invisible plus large.
- **Numéro de version.** Il ne se pose plus sur le contenu d'une fenêtre ouverte (fiche, bilan, plan, aide, hors
  ligne) ni sur les décalques de la console.
- **Mesure à l'écran** (`?mesure=1`) : elle passait derrière la console de pilotage sur téléphone ; elle reste devant.
- **Menu sur tablette à la verticale et sur écran bas.** Sur une tablette tenue à la verticale (712 × 1138 points), le
  menu dépassait de quelques points et défilait : il est resserré sous 1180 points de haut, et passe à deux colonnes
  sans descriptions sous 960. Sur un écran d'ordinateur bas (portable de 1366 × 768 dans un navigateur, tablette à
  l'horizontale dans Chrome), il est resserré sous 680 points de haut et perd ses descriptions sous 620 : il ne
  défile plus et laisse en bas la place du numéro de version. Mesuré sur 30 tailles d'écran, de 320 × 658 à
  1920 × 1080.
- **Note du clavier.** La note du menu « Ordinateur : cliquez dans la scène… » ne s'affiche plus sur un écran tactile.

Vérifié dans Chromium en émulation seulement (écrans de téléphone et de tablette, doigts simulés par les événements
tactiles du navigateur lui-même : captures de pointeur et touchers brefs compris), pas encore sur un vrai téléphone.
`essais/interface.test.mjs` : 17 essais (taille de la console selon l'écran, menu pendant le chargement, consignes
sans rappels de clavier).

### Image noire d'un instant : protection ajoutée (v71, ordinateur)

Dans pieces-3d, un carré noir clignotait pendant une animation de la Cubex affichée avec les mêmes effets d'image
(corrigé là-bas, version 883). La cause est dans le modèle, que le jeu construit avec le même code : sur 844 530
triangles, 72 730 sont aplatis (deux sommets confondus, ou trois sommets alignés), et leurs 67 356 sommets ont une
normale nulle. Un triangle sans aire ne devrait rien dessiner, mais une carte graphique en remplit parfois un point ;
le shader normalise alors un vecteur nul et la couleur du point n'est plus un nombre. Le halo des effets d'image
(ordinateur) étale ce point sur toute l'image, qui devient noire le temps d'une image.

Dans le jeu, le défaut ne s'est pas produit de lui-même pendant les essais : 800 images sous Mesa (le moteur de rendu
qui le montre dans pieces-3d), caméra immobile puis en mouvement autour de la tête pendant le dévissage, sans une
seule valeur invalide. Le jeu dessine la scène sans anticrénelage matériel, donc avec quatre fois moins de points
d'échantillonnage que pieces-3d : la rencontre est plus rare, pas impossible. Et la chaîne d'effets y est aussi
fragile : un seul point fautif posé exprès devant la caméra noircit 97 % de l'image. Deux protections, donc.

- **Normales réparées au chargement** (`js/normales.js`), sur toute la scène une fois les pièces fusionnées, puis sur
  chaque équipement ajouté en cours de jeu. Les triangles aplatis ne sont PAS retirés (pieces-3d les retire) :
  l'occlusion cuite, l'usure et les formes d'ombre de la v70 suivent les sommets un à un. Un sommet à normale nulle
  prend la normale de sa face si le triangle a une aire, sinon celle du sommet valide qui le précède. Ces triangles
  n'ont pas d'aire : l'image ne change pas. Tablette et téléphone en profitent aussi. `__cubex.ch.statNormales`
  donne le bilan (sommets réparés, maillages, durée).
- **Garde avant le halo** (`js/effets.js`, passe `GardeNombres`, entre l'occlusion et le halo). Un point qui n'est pas
  une couleur (non numérique, infini, franchement négatif) prend la moyenne de ses voisins valides, et les couleurs
  sortent entre 0 et 16 384. Ce plafond laisse passer les lampes (la plus forte valeur mesurée dans la scène est
  1 541 : une lampe de casque vue de face à 35 cm) et garantit que l'addition du halo ne déborde pas de l'image
  demi-flottante (scène + halo ≤ 1,66 fois la valeur d'un point). La garde couvre ce que la réparation ne voit pas :
  normales récrites à chaque image (boyaux simulés, jet d'eau), os des travailleurs.

Règle pour la suite : **tout flou ou halo sur une image demi-flottante passe après la garde**, et un nouveau maillage
aux sommets fixes n'a pas besoin d'autre précaution (la réparation le voit au chargement ou à l'ajout).

Essais : `essais/normales.test.mjs` (12 essais, dont la vraie Cubex construite sans navigateur : plus une normale
nulle, pas un sommet ni un triangle de moins). Dans la page, sous SwiftShader et sous Mesa : garde coupée (chaîne de
la v70) et garde active donnent la même image au point près sur cinq vues et sur les lampes à faisceau vues de face à
35 cm ; avec un point fautif posé exprès (non numérique ou infini), la garde coupée donne une image noire, la garde
active l'image de la scène à 6 à 8 points près ; un pavé fautif de 5 × 5 points laisse une tache de 4 points au plus.

## Recalcul des ombres allégé (v70)

Suite du plan « expérience, réalisme, appareils », côté fluidité cette fois. Seuls les projecteurs portent ombre, et
leurs ombres ne sont recalculées que quand quelque chose bouge : jusqu'à 4 fois par seconde pendant une manœuvre.
Chaque recalcul redessine, dans la carte de chaque projecteur, tout ce qui porte ombre : 3,7 millions de triangles sur
tablette, 7,1 millions sur ordinateur, plus que l'image elle-même. Or une carte d'ombre ne voit pas les détails : un
point de cette carte couvre 1 à 3 cm au sol. Dans la v70, les cartes d'ombre sont dessinées avec des formes allégées :
1,6 million de triangles sur tablette, 3,8 millions sur ordinateur. Rien n'est retiré de la scène et l'image, elle,
est dessinée exactement comme avant, avec les maillages complets.

- **Des formes allégées dans la passe d'ombres seulement** (`js/allege.js`). Chaque maillage rigide qui porte ombre
  reçoit une liste de triangles plus courte, sur ses propres sommets : rien n'est recopié ni déplacé, c'est le même
  tableau de sommets sur la carte graphique. Cette forme n'est posée sur le maillage que le temps de l'appel de three
  qui dessine les cartes d'ombre, puis retirée, même si cet appel échoue. Le pointage, le dénivelé du sol, les
  obstacles de l'eau et l'aménagement ne la voient jamais.
- **Pourquoi pas dans l'image.** Sur la Cubex, les normales, l'occlusion cuite et l'usure sont notées pour les
  triangles d'origine : une forme allégée dans la vue changerait l'aspect de la foreuse. Une ombre ne lit que les
  positions.
- **Un écart mesuré, pas estimé** (`js/allege-calcul.js`). L'allègement est fait par meshoptimizer 0.22
  (`vendor/meshopt_simplifier.module.js`, licence MIT). L'écart qu'on lui demande n'est qu'une estimation : sur un
  gros cylindre, l'écart réel la dépasse jusqu'à 3,6 fois. Chaque morceau d'un seul tenant est donc allégé à part,
  puis mesuré dans les deux sens contre la forme d'origine : aucun point retiré ne doit se trouver à plus de 5 mm de
  la forme allégée, aucun point d'un triangle nouveau à plus de 5 mm de la forme d'origine. Le sens des faces est
  vérifié aussi (la passe d'ombres ne dessine que les faces qui tournent le dos à la lampe : une face retournée
  percerait l'ombre). Si une mesure échoue, la demande est divisée par deux et le morceau est refait ; au bout de cinq
  demandes, il garde sa forme. Une forme n'est gardée que si elle retire au moins 30 % des triangles.
- **Défaut trouvé en chemin : les pièces minces s'amincissaient.** L'écart seul laisse amincir tout ce qui est plus
  mince que deux fois l'écart permis : une barre de 7 mm réduite à la moitié de sa section, un petit boyau aplati en
  ruban, et l'ombre d'une pièce mince se voit quand elle est près d'un projecteur. Chaque morceau doit donc aussi
  garder son volume, à un quart près ; un morceau ouvert (boyau sans bouts) est fermé pour la mesure.
- **Calcul en arrière-plan** (`js/allege-travail.js`). Les formes sont calculées hors du fil d'affichage, un maillage
  à la fois, le plus lourd d'abord : le jeu ne ralentit pas pendant le calcul, et chaque forme sert dès qu'elle est
  prête. Au premier lancement, tout est prêt après 11 à 15 secondes de jeu sur la machine d'essai (sans doute plus sur
  un téléphone) ; d'ici là, les ombres sont simplement calculées comme en v69.
- **Calculé une seule fois par appareil** (`js/allege-reserve.js`). Les formes sont gardées dans le navigateur
  (IndexedDB, 3,4 Mo sur tablette, 6,1 Mo sur ordinateur) et relues aux lancements suivants : tout est prêt en 2 à 3
  secondes. La clé est une empreinte des sommets, des triangles, de l'écart permis et de la révision du calcul : un
  maillage qui change avec une nouvelle version du jeu est recalculé, et ce qui n'a plus servi depuis 45 jours est
  retiré. Sans réserve (navigation privée, espace plein), les formes sont recalculées à chaque lancement. Hors ligne,
  tout marche : le fil de calcul et meshoptimizer font partie des fichiers téléchargés.
- **Ce qui n'est pas allégé** : les travailleurs (maillages à os : un triangle qui enjamberait une articulation
  couperait un coude plié), les boyaux simulés (leurs sommets bougent), les objets de moins de 300 triangles (boulons),
  ceux dont l'ombre est découpée par une texture. Si les sommets d'un autre maillage changent, sa forme est abandonnée
  et il est redessiné en entier. Les patins de chenille (une géométrie, une copie par patin) sont allégés.
- **Repli.** Si le fil de calcul ne démarre pas (navigateur ancien), un avertissement est écrit une fois dans la
  console et les ombres sont calculées comme avant. `?allege=0` : sans formes allégées, pour comparer ;
  `__cubex.allege.etat()` dans la console : formes prêtes, triangles d'origine et allégés, temps de calcul.

Ce que l'ombre y perd : son bord peut se déplacer de 5 mm au plus, une fraction de point de la carte d'ombre. Mesuré
dans la même page, avec et sans formes, sur 27 points de vue de tablette : autour de la Cubex, 1 à 12 niveaux d'écart
au plus sur 255 ; près du R-55 et du surcompresseur, 290 à 480 pixels sur 144 000 changent de plus de 8 niveaux (180
à 290 sur ordinateur), en points épars le long des bords d'ombre. Pour comparaison, déplacer les projecteurs de 1 mm
(tablette) ou de 1 à 3 mm (ordinateur) change l'image autant ou davantage.

Essais ajoutés : `essais/allege.test.mjs` (22 essais sur le calcul : cylindres, sphères et tores de 1 à 30 cm de rayon
dont l'écart mesuré ne dépasse jamais l'écart permis, câble mince et boyau sans bouts qui gardent leur section, tôle
de 3 mm, faces retournées, fentes d'un peigne qui ne se bouchent pas, outil d'allègement qui triche refusé, forme de
référence qui ne change pas sans que la révision du calcul monte), `essais/allege-reserve.test.mjs` (9 essais : clé,
relecture, péremption, fiche abîmée, réserve absente ou en panne) et `essais/allege-gestion.test.mjs` (32 essais avec
un faux moteur de rendu et un faux fil de calcul : forme posée seulement pendant la passe et toujours retirée, ce qui
n'est jamais allégé, sommets changés avant, pendant ou après le calcul, maillages partagés, instanciés, agrandis, fil
de calcul qui ne démarre pas ou tombe en panne). Chacun a été vérifié en glissant des erreurs volontaires dans le
code : 30 détectées sur 31 dans le calcul, 41 sur 41 dans la réserve, 117 sur 120 dans la gestion ; les 4 qui passent
ne changent rien au résultat. `node --test essais/*.test.mjs` : 154 essais.

Mesures (Chromium sans carte graphique, profils Galaxy Tab et ordinateur, les deux versions sur la même machine) :

| | v69 | v70 |
|---|---|---|
| Tablette : triangles redessinés à chaque recalcul des ombres | 3,66 M | 1,58 M |
| Ordinateur : triangles redessinés à chaque recalcul des ombres | 7,06 M | 3,82 M |
| Appels de dessin d'un recalcul des ombres, tablette et ordinateur | 886 et 1 146 | 886 et 1 146 |
| Tablette : appels de dessin et triangles par image, 15 vues de contrôle | 345 et 1,83 M | 345 et 1,83 M |
| Ordinateur : appels de dessin et triangles par image | 419 et 3,03 M | 419 et 3,03 M |
| Tablette : temps d'un recalcul des ombres, sans carte graphique (deux passes) | 323 et 326 ms | 255 et 204 ms |
| Ordinateur : temps d'un recalcul des ombres | 506 ms | 358 ms |
| Téléphone : temps d'un recalcul des ombres | 322 ms | 192 ms |
| Tablette : calcul d'une image hors recalcul, 9 vues dont 3 face à une lampe | 1,55 s | 1,56 s |

Le temps d'un recalcul est la différence entre une image calculée avec et sans recalcul des ombres (médiane de 9
images, trois points de vue, fenêtre de 480 × 300). D'un point de vue à l'autre, cette différence bouge de plusieurs
dizaines de millisecondes ; la moyenne des trois est plus stable (323 et 326 ms en v69). Sans carte graphique, le
processeur remplit aussi les cartes d'ombre point par point, un travail qui ne dépend pas du nombre de triangles :
c'est sans doute pourquoi le temps baisse moins que le nombre de triangles. Sur une vraie puce graphique, le gain peut
être différent : il n'a pas été mesuré. Poser et retirer les formes coûte 0,5 ms par recalcul au fil d'affichage ;
hors recalcul, le temps d'une image ne change pas.

Vérifications, avec le code publié : sans formes allégées (`?allege=0`), les 15 vues de contrôle sont identiques à la
v69 au pixel près sur tablette, à 1 pixel près sur ordinateur ; avec les formes, les appels de dessin et les triangles
de chaque vue sont ceux de la v69 et les images ne diffèrent que le long des bords d'ombre (0,16 % des pixels au plus
sur tablette, 0,07 % sur ordinateur) ; objets pointés identiques à la v69 sur 7 728 points d'écran (tablette et
ordinateur, les deux versions prises au même moment du jeu) ; dénivelé du sol, obstacles et lit de l'eau identiques à
la v69 à 8 étapes ; tous les modes de jeu sur les profils tablette, téléphone et ordinateur sans erreur de page ni de
console ; pendant un dévissage, un arrosage, un aménagement (compresseur tourné, déplacé, retiré puis remis, trois
objets ajoutés puis retirés, Cubex déplacée) et un transport, aucune forme ne reste posée sur un maillage après la
passe d'ombres, les travailleurs et les boyaux sont toujours dessinés en entier ; hors ligne après « Télécharger le
jeu » : les formes sont relues sans aucune requête en échec, et recalculées si la réserve du navigateur est effacée ;
deux lancements de suite donnent les mêmes formes (tablette, téléphone, ordinateur) ; carte graphique à court de
mémoire (contexte perdu) : comme en v69, le jeu se recharge un cran de qualité plus bas, et il y relit ses formes.
Tout est mesuré en émulation, sans carte graphique : rien n'a encore été essayé sur une vraie tablette ni sur un vrai
téléphone. Dans l'appli Android, le fil de calcul n'a pas pu être essayé : s'il n'y démarre pas, les ombres y sont
calculées comme en v69.

## Parois humides, éblouissement des lampes, gaine de ventilation (v69)

Suite du plan « expérience, réalisme, appareils » : les trois points de réalisme de la galerie qui restaient. Les
références sont les photos de terrain : derrière la Cubex, la paroi est sombre et luit d'eau ; les lampes de travail
éblouissent, elles ne sont pas de simples taches blanches. Rien n'est retiré de la scène, rien ne bouge autrement, et
les machines ne changent pas.

- **Parois humides** (`js/galerie.js` : `humiditeParoi`, `materiauRoc`). Chaque sommet du roc porte un taux d'humidité
  (`aHum`), calculé une fois à la génération de la galerie : le pied des parois est humide partout (l'eau d'arrosage
  et la boue du sol), des venues d'eau descendent de la voûte par tronçons le long de la galerie, différentes sur les
  deux parois, avec des tronçons entièrement secs, et les deux parois sont arrosées sur environ 3 m de part et d'autre
  du trou en cours, jusqu'à 3 m de haut (les foreurs arrosent entre chaque tige). Le shader découpe ce taux au pixel
  avec le relief du roc et des filets verticaux : le roc humide est plus sombre (× 0,55), le roc mouillé est lisse
  (rugosité 0,36, 0,22 dans les filets) et renvoie les lampes, comme sur la photo. L'ancien assombrissement uniforme
  du pied des parois, peint dans les couleurs des sommets, est retiré : il fait partie de la carte.
- **Roc sans points blancs en lumière rasante.** Le grain du roc (six octaves de bruit) donnait des pixels blancs
  isolés qui clignotaient quand on marchait, là où un grain plus fin que le pixel attrapait un reflet. Chaque octave
  s'efface maintenant quand son grain devient plus petit que le pixel, et la pente perdue est rendue à la rugosité (le
  reflet s'élargit au lieu de clignoter). Le bruit donne sa pente par le calcul, sans lecture de voisins. De près, le
  roc sec est le même qu'en v68.
- **Éblouissement des lampes** (`js/halos.js`). Une lampe de travail éblouit : sa lumière déborde autour d'elle, vue de
  face ; de derrière, rien. Neuf lampes : trois projecteurs, quatre ampoules et les lampes de casque des deux
  travailleurs, qui suivent la tête de leur porteur et s'éteignent avec lui quand il est rangé dans « Aménager ». La v69
  dessinait en plus la lumière que l'air poussiéreux renvoie ; on voyait un cône blanc pendre sous chaque projecteur.
  Il est retiré en v82 : plus rien n'est dessiné dans l'air.
- **Même éblouissement sur tous les appareils.** Sur ordinateur, le flou lumineux des effets d'image étale tout ce qui
  dépasse le blanc : `halos.js` n'y dessine rien. Sur tablette et téléphone, la scène est dessinée directement à
  l'écran, déjà en tons d'écran, et rien ne vient après : un carré par lampe, en un seul appel de dessin et sans
  texture, porte l'équivalent de ce flou (quatre niveaux, réglés sur le flou mesuré sur ordinateur, à un cinquième près
  de 12 à 120 points de la source) et calcule ce que la courbe de tons donne sur un fond sombre de galerie.
- **Lampes de casque des travailleurs sur tablette et téléphone** : leur lentille s'allumait sans rien autour ; elles
  éblouissent maintenant de face, comme sur ordinateur (elles n'éclairent la scène que sur ordinateur).
- **Défaut corrigé : verre des projecteurs.** Le verre allumé des projecteurs regardait la voûte ; d'en bas, on ne
  voyait qu'une boîte noire. Le boîtier est maintenant orienté comme son faisceau et son verre se voit depuis la zone
  qu'il éclaire. Les verres et les ampoules sont plus clairs que le blanc d'une surface éclairée.
- **Gaine de ventilation** (`js/scene.js`). De près, la toile jaune portait des taches sombres déchiquetées : sa propre
  ombre, lue dans une carte d'ombres trop grossière pour ses plis. La toile ne reçoit plus d'ombres (rien ne passe
  entre elle et les lampes) et les plis de la version détaillée sont adoucis de moitié : une toile gonflée par le
  ventilateur a des plis mous, pas des écailles.

Essais ajoutés : `essais/halos.test.mjs` (l'éblouissement est comparé aux valeurs mesurées sur les captures
d'ordinateur et aux propriétés d'un flou, qui ne crée pas de lumière ; aucun cône dans l'air ; lampes portées, lampe
d'un porteur rangé, les deux chemins de rendu) et `essais/galerie.test.mjs` (5 essais sur la carte d'humidité : pied
des parois, tronçons secs, zone arrosée autour du trou, coulées vers le bas, parois différentes). Chacun a été vérifié
en glissant des erreurs volontaires dans le code, toutes détectées.
`node --test essais/*.test.mjs` : 91 essais.

Mesures (Chromium sans carte graphique, profils Galaxy Tab et ordinateur, les deux versions sur la même machine) :

| | v68 | v69 |
|---|---|---|
| Tablette : appels de dessin par image, 15 vues de contrôle | 344 | 345 |
| Tablette : triangles par image | 1,83 M | 1,83 M |
| Ordinateur : appels de dessin par image | 417 | 419 |
| Ordinateur : triangles par image | 3,03 M | 3,03 M |
| Tablette : calcul d'une image sans carte graphique, 9 vues dont 3 face à une lampe | 1,72 s | 1,75 s |

Le temps par image est dans la marge de la mesure (trois passes : 1,59 / 1,63 / 1,72 s en v68, 1,61 / 1,63 / 1,75 s en
v69). Depuis la v82, l'ordinateur ne dessine plus rien pour les lampes (deux appels de dessin de moins par image).

Vérifications, avec le code publié : objets pointés identiques à la v68 sur 7 728 points d'écran (tablette et
ordinateur) ; dénivelé du sol, obstacles et lit de l'eau identiques à la v68 à 8 étapes (dévissage, compresseur
déplacé, tourné, retiré, travailleur déplacé) ; tous les modes de jeu sur les profils tablette, téléphone et
ordinateur sans erreur de page ni de console ; garde-fou des pièces regroupées ; travailleur retiré puis remis dans
« Aménager » (sa lampe s'éteint, se rallume et le suit) ; scintillement (deux images prises à 3 cm d'écart) inchangé
sur le roc sec, un peu plus élevé sur le roc mouillé, dont les reflets bougent avec le visiteur. Tout est mesuré en
émulation, sans carte graphique : rien n'a encore été essayé sur une vraie tablette ni sur un vrai téléphone.

## Pièces du mât regroupées, pointage allégé, mesure à l'écran (v68)

Suite du plan « expérience, réalisme, appareils ». Rien n'est retiré de la scène et l'image ne change pas : les 15 points
de vue de contrôle sont comparés pixel par pixel avec la v67, sur tablette et sur ordinateur (boyaux simulés cachés,
ils ne se posent jamais deux fois pareil : 1 pixel d'écart sur une vue de tablette, 2 à 4 pixels sur trois vues
d'ordinateur, sur des arêtes fines).

- **Pièces mobiles de la Cubex regroupées par corps rigide** (`js/scene.js` : `corpsCubex`, `fusionneCorps`). Le mât,
  la tête, le chariot, les tables, les vérins et les stingers comptaient plus de 260 pièces dessinées une à une. Les
  pièces qui bougent toujours du même mouvement et partagent un matériau sont réunies en un maillage `corps_<matériau>`
  posé sur le repère de leur corps : 261 pièces en 64 maillages sur tablette, 266 en 61 sur ordinateur. Les pièces
  d'origine restent dans la scène, sur une couche qui n'est pas dessinée : elles servent toujours au dénivelé du sol,
  aux obstacles de l'eau et de témoins au garde-fou. `?corps=0` : sans regroupement, pour comparer.
- **Chaque pièce garde son repère.** La saleté lavable et le grain sont calculés dans le repère de chaque pièce. Un
  maillage regroupé porte donc, par sommet, le numéro du repère de sa pièce (`aSurfI`) et lit la matrice dans une
  texture (`uSurfRep`, `js/p3d/viewer/materials.js`). Les numéros commencent à 16 : la valeur que le pilote graphique
  donne à un attribut absent ne peut pas passer pour un repère.
- **Garde-fou** (`surveilleCorps`). Si une pièce d'un corps regroupé est déplacée, cachée ou repeinte (erreur à repérer,
  aménagement), les pièces d'origine de ce corps sont redessinées une à une, et le regroupement reprend quand tout est
  revenu en place. Le contrôle se fait une fois par image du jeu : les effets d'image redessinent la scène plusieurs
  fois par image, maillages opaques cachés, ce qui défaisait et refaisait tous les regroupements à chaque image.
- **Défaut corrigé (depuis la v61)** : au pilotage, le support coulissant du mât (glissière latérale, F08 rep. 25) ne
  suivait plus la glissière, ses pièces ayant été fondues dans le décor fixe.
- **Mémoire** : les index qui ne servaient à rien sont retirés des pièces fusionnées, et les maillages regroupés
  partagent les tableaux de sommets au lieu de les copier (25 Mo sur tablette, 27 Mo sur ordinateur).
- **Pointer un objet** (survol à la souris, clic, toucher ; `js/pointage.js`). three essayait le rayon sur chaque
  triangle de chaque gros maillage frôlé : le roc de la galerie à chaque fois (on est dedans), le décor et les pièces
  réunis, et les travailleurs, dont chaque sommet était d'abord déplacé par ses os. Sur ordinateur, ce calcul se
  refaisait à chaque mouvement de la souris. Les triangles sont maintenant pris par blocs de 256 dont la boîte est
  connue d'avance, et three n'essaie que ceux des blocs traversés, à la portée du rayon. Pour un travailleur, les
  boîtes sont gardées dans le repère de chaque os et replacées seulement quand un os a bougé. Les triangles du roc,
  générés anneau par anneau, sont rangés par voisinage (`rangeTriangles`). Mêmes objets pointés, même distance, même
  face : vérifié contre three sur 4 185 rayons par profil (les 15 vues de contrôle et 16 vues de près sur les
  travailleurs, debout puis dans d'autres postures) et contre la v67 sur 7 728 points d'écran, sans aucun écart.
  Essais : `node --test essais/pointage.test.mjs` (15 essais).
- **Mesure à l'écran** (`js/mesure.js`). La case « Mesure » du menu d'accueil (ou `?mesure=1`) affiche pendant le jeu,
  sous la barre du haut : images par seconde et pire image, netteté et qualité, appels de dessin et triangles, taille
  de l'image et puce graphique. Rien n'est envoyé nulle part. C'est ce qui permettra de régler le jeu sur un vrai
  appareil : jusqu'ici tout est mesuré en émulation.
- **Menu d'accueil sur téléphone** : les réglages (qualité, texte, son, mesure) sont repliés derrière un bouton
  « Réglages ». Le menu tient sans défiler sur un écran de 320 × 658 et de 360 × 640, où il défilait de 45 et de 15
  pixels ; à 658 × 320 il défile de 12 pixels au lieu de 52. Le lien vers la version Unreal ne passe plus par-dessus
  le bas du menu.
- **Appli Android** : les réglages Texte et Son reviennent dans le menu. Ils étaient cachés avec le choix de qualité
  depuis les v62 et v64.

Mesures (Chromium sans carte graphique, profils Galaxy Tab et ordinateur, 15 points de vue, les deux versions dans la
même passe, fenêtre de 480 × 300) :

| | v67 | v68 |
|---|---|---|
| Tablette : appels de dessin par image, en moyenne | 443 | 355 |
| Tablette : triangles par image, en moyenne | 1,86 M | 1,87 M |
| Ordinateur : appels de dessin par image | 519 | 415 |
| Ordinateur : triangles par image | 3,08 M | 3,09 M |
| Tablette : calcul d'un pointage (survol, clic, toucher), en moyenne | 22,9 ms | 1,3 ms |
| Ordinateur : calcul d'un pointage | 55,2 ms | 1,2 ms |

Un corps regroupé est dessiné en entier dès qu'une de ses pièces est dans le champ : quelques vues où l'on ne voyait
qu'un bout du mât comptent donc un peu plus d'appels et de triangles qu'avant (console sur ordinateur : 260 appels au
lieu de 223), les vues où la foreuse est entière en comptent jusqu'à 200 de moins.

Vérifications, avec le code publié : image comparée à la v67 sur les 15 vues (tablette et ordinateur) ; dénivelé du sol,
obstacles de l'eau et sol dur identiques à 8 étapes (dévissage, équipement déplacé, tourné, retiré) ; pilotage complet,
mât replié puis déplié, pilotage mât couché, six manœuvres de tiges : les sommets des maillages regroupés restent à
0,1 µm de ceux des pièces d'origine et aucun regroupement n'est défait ; garde-fou sur quatre corps, sur tablette et sur
ordinateur avec les effets d'image ; les 20 erreurs à repérer ; tous les modes sur les trois profils (visite, dévissage,
arrosage, repérer, ordonner, aménager, équipements, pilotage, transport), sans erreur de page ni de console ; la mesure
à l'écran en visite et au pilotage sur téléphone, appli Android et ordinateur.

Essais : `node --test essais/*.test.mjs` (73 essais, dont 15 pour le pointage et 8 pour la mesure à l'écran).
Pas encore essayé sur les Samsung de François : ces chiffres viennent d'une émulation. Avec la case « Mesure », quatre
lignes lues sur l'appareil suffiront pour savoir où il en est.

## Plus fluide sur tablette et téléphone (v67)

Suite du plan « expérience, réalisme, appareils ». Rien n'est retiré de la scène. Les 15 points de vue de contrôle sont
comparés pixel par pixel avec la v66, sur tablette et sur ordinateur. Écarts sur tablette : les plaques de boulons et
les chenilles revenues à distance. Écarts sur les deux : les boyaux simulés, qui ne se posent pas au même instant d'une
passe à l'autre, et quelques dizaines de pixels (bord des tubes d'embouts réunis, une surface qui scintillait déjà).

- **Défaut corrigé (tablette et téléphone, depuis la v59)** : la distance de rendu prenait un maillage instancié pour une
  seule petite pièce posée à l'origine. Les 295 plaques et écrous des boulons de paroi disparaissaient tous ensemble à
  plus de 14 m du fond de la galerie (donc presque partout), et les chenilles de la Cubex à plus de 14 m d'elle.
- **Moins d'appels de dessin** (`js/scene.js`) : les primitives d'un même maillage glTF qui partagent un matériau sont
  réunies au chargement (`fusionnePrimitives` : les raccords des lignes d'air et d'eau comptaient jusqu'à 13 morceaux du
  même acier chacun) ; les tubes des neuf embouts de la tête ne font plus qu'un maillage.
- **Tablette et téléphone, on ne dessine que ce qui est devant soi** : le sol, ses éclats, la paroi, le treillis et les
  boulons sont découpés en tranches le long de la galerie (`decoupeFixes`, mêmes sommets et mêmes triangles) ; le semis
  d'éclats et de roches devient un maillage par tranche (`figeSemis`) ; les travailleurs et la couche de lavage ne sont
  plus dessinés hors du champ ; à plus de 9 m, la couche de lavage est dessinée avec un sommet sur deux. Les éclats de
  moins de 3 cm ne sont plus dessinés au-delà de 9 m, les autres au-delà de 22 m, les petites roches et les écrous au-delà
  de 16 m : distances réglées sur des captures à 1280 × 800, où les cacher change moins de 0,1 % des pixels.
- **Pendant une manœuvre** (les ombres sont recalculées 4 fois par seconde) :
  les petites pièces lointaines, remises à l'écran pour le calcul des ombres, y restaient presque tout le temps ; elles
  sont retriées dès l'image suivante. Le dénivelé du sol et les obstacles de l'eau étaient refaits à chaque fois, avec
  une clé en texte par maillage : la pose est comparée nombre à nombre, les sommets des pièces qui bougent sont lus
  directement, et rien n'est refait si l'empreinte au sol n'a pas changé (`majReliefSol`, `js/arrosage.js`). Résultat
  identique à la v66 : dénivelé, obstacles et sol dur comparés à 8 étapes (dévissage, équipement déplacé, tourné, retiré).
- **Boyaux du mât** (`js/boyaux.js`) : raccords placés une fois par pas au lieu de neuf, distances écrites sur place,
  anneaux des tubes sans vecteur intermédiaire. Positions identiques au bit près (600 pas comparés hors du navigateur) ;
  le pas de calcul passe de 1,19 à 1,00 ms et la mise à jour des tubes de 1,07 à 0,63 ms sur l'ordinateur d'essai.
  Essais : `node --test essais/boyaux.test.mjs` (5 essais : raccords, longueur, sol, répétabilité, anneaux).

Mesures (Chromium sans carte graphique, profils Galaxy Tab et ordinateur, 15 points de vue) :

| | v66 | v67 |
|---|---|---|
| Tablette : appels de dessin par image, en moyenne | 548 | 443 |
| Tablette : triangles par image, en moyenne | 2,46 M | 1,86 M |
| Ordinateur : appels de dessin par image | 690 | 547 |
| Ordinateur : triangles par image | 3,41 M | 3,09 M |

Tous les modes passent sans erreur sur les trois profils (visite, dévissage, arrosage, les 20 erreurs à repérer,
ordonner, aménager, équipements, pilotage, transport). Pas encore essayé sur les Samsung de François : ces chiffres
viennent d'une émulation, la fluidité réelle reste à constater sur l'appareil.

## Cubex plus réaliste d'après les photos de terrain (v66)

Demande de François (2026-12-12) : la Cubex la plus réaliste possible. Comparée aux photos de la Cubex sous terre
(2026-08-26 et 2026-09-15) :

- **Peinture rouge lustrée** : la Cubex recevait une rugosité minimale de 0,62 sur toutes ses peintures, ce qui
  effaçait les reflets du vernis et la rendait plate comme du plastique. Rouge Machines Roger plus profond, vernis neuf
  (règle « machine neuve et un peu sale ») ; la salissure lavable au boyau ne change pas.
- **Chenilles en acier forgé brut** au lieu de jaunes, **moteur électrique vert-gris** au lieu de bleu, boîtes
  électriques gris pâle (`PALETTE_CUBEX` dans `js/scene.js`, appliquée par nom de matériau ; le code de pieces-3d
  n'est pas touché).
- **Presse-étoupes et câbles sous gaine gris** sur le dessus des deux boîtes de jonction, comme sur les photos
  (`cablesBoitesJonction`, ajoutés après la cuisson de l'occlusion pour la garder valide).

## Revérification des v61 à v64 : cinq défauts corrigés (v65)

Chaque point a été reproduit avant d'être corrigé, puis revérifié dans le navigateur (ordinateur, tablette et téléphone
Galaxy émulés).

- **Étiquettes de cadenassage noires sur ordinateur** (depuis la v61). Les formats compressés d'ordinateur (BC7, BC1,
  BC3) refusent une texture dont la largeur ou la hauteur n'est pas un multiple de 4 : 22 petites textures restaient
  noires (étiquettes « DANGER » 256 × 490, marque de l'extincteur 128 × 150, cartes d'occlusion 1 × 2 des travailleurs).
  `vendor/KTX2Loader.js` passe maintenant ces textures au format suivant (ETC2, sinon RGBA non compressé) ;
  `js/qualite.js` ne réduit plus une texture d'ordinateur à une taille refusée ; `outils/ktx2-modeles.mjs` arrondit
  les tailles au multiple de 4 pour les prochaines conversions. Tablettes et téléphones (ASTC, ETC2) n'étaient pas
  touchés. Essais : `?formats=bureau` et `?formats=mobile` font jouer les deux chemins sur la même machine.
- **Netteté qui ne remontait plus** (`js/cadence.js`, essais `essais/cadence.test.mjs`). L'ancienne boucle ne savait
  que baisser la définition : après un ralentissement passager l'image restait adoucie, et elle baissait pour rien
  quand la géométrie était le frein. Le nouveau régulateur essaie chaque baisse et l'annule si elle n'apporte pas 7 %,
  remonte dès que l'appareil a de la marge (attente doublée après un échec), ne descend jamais sous la définition de
  l'écran sur ordinateur, et coupe les effets d'image s'ils coûtent la fluidité (un seul nouvel essai ensuite).
- **Clic sans effet quand la souris est verrouillée** (`js/controles.js`) : le navigateur refuse la capture du pointeur
  dans ce cas et l'erreur arrêtait le clic. La durée d'un toucher se mesure aussi à l'heure des événements : sur un
  appareil lent, un toucher bref ne passe plus pour un appui long.
- **Touches du pilotage** : M ouvrait le plan en plus de changer le mode de la console ; le plan et la touche E ne
  servent plus qu'en marche libre, et les « premiers pas » ne s'affichent plus au pilotage.
- **Plan du chantier** (`js/plan.js`) : « Rack à tiges » amenait au fond de la galerie (le rack est fusionné dans le
  décor, sa boîte était vide). Chaque poste a maintenant un point de vue choisi : endroit libre, distance selon la taille
  de la machine, rien ni personne entre le visiteur et le poste, regard à la hauteur de la machine.
- Chargement : les shaders du chemin de rendu qui sert sont préparés derrière l'écran de chargement, ceux de l'autre
  chemin en arrière-plan une fois le jeu lancé (plus d'à-coup en se retournant vers un objet pas encore vu).

## Son, plan du chantier et manette de jeu (v64)

Plan « expérience, réalisme et appareils », lot 4 :

- **Son d'ambiance spatial** (`js/sons.js`) : synthétisé dans le navigateur (aucun fichier, marche hors ligne). Chaque
  son suit l'état de la simulation : R-55 (démarrage, marche, en charge), surcompresseur (pistons), groupe hydraulique
  de la Cubex quand la pompe tourne, marteau ITH pendant la foration, ventilation, jet du boyau quand l'eau est
  ouverte, pas sur le gravier. Placé sur chaque machine (HRTF) : distance et direction. Interrupteur « Son » à
  l'accueil (`localStorage` « cubex-son »). Le son démarre au premier geste (règle des navigateurs).
- **Plan du chantier** (`js/plan.js`, bouton carte ou touche **M**) : vue de dessus de la galerie avec les postes à leur
  place réelle (y compris après un aménagement) ; toucher un poste y amène le visiteur, tourné vers lui, sur un endroit libre.
- **Manette de jeu** (API Gamepad, `js/controles.js`) : stick gauche marcher, stick droit regarder, A agir, gâchette
  droite plus vite.
- Sol du collet : le gravier de cuttings qui s'accumule au collet et se lave au boyau est en place depuis les v46–v55.

## Réalisme visuel (v63)

Plan « expérience, réalisme et appareils », lot 3 :

- **Effets d'image sur ordinateur** (`js/effets.js`, qualité haute ou maximale) : occlusion ambiante N8AO (ombres de
  contact sous les machines, au pied des parois, dans les recoins ; d'après la profondeur seule, à demi-définition),
  halo léger autour des lampes et projecteurs, anticrénelage SMAA. Environ +20 % de temps par image (mesure sans carte
  graphique), compensé par la définition adaptative. `?effets=0` pour comparer sans. Tablette, téléphone et économie :
  rendu direct, inchangé. Bibliothèques : `vendor/postprocessing/` (three.js r169, N8AO 1.10.3, licence MIT).
- **Cubex neuve et un peu sale** (règle de François) : l'usure du shader passe en mode `neuve` (peinture intacte, ni
  éclats ni rouille), la saleté et la boue de forage restent, lavables au boyau comme avant.

## Interface selon l'appareil (v62)

Plan « expérience, réalisme et appareils », lot 2 (`js/interface.js`) :

- **Ordinateur** : un clic dans le vide verrouille la souris (on regarde en la bougeant, sans tenir le bouton ; Échap
  la libère, elle se libère aussi d'elle-même quand un panneau s'ouvre) ; clic ou **E** agit sur l'objet visé par le
  point blanc ; **Maj** pour marcher vite ; **H** ou « ? » ouvre l'aide des commandes ; **F** plein écran.
- **Tablette et téléphone** : bouton plein écran ⛶ (le téléphone passe à l'horizontale quand Android le permet),
  petite vibration au toucher d'un objet et à une erreur trouvée, lien Unreal seulement sur l'accueil (il était sous la
  manette), conseil de tourner le téléphone à l'horizontale.
- **Accueil sans défilement** : tuiles sur deux colonnes au téléphone (descriptions masquées), deux colonnes sur
  ordinateur et tablette, trois au téléphone en paysage.
- **Premiers pas** guidés en trois cartes (regarder, marcher, agir) à la première entrée dans le chantier, propres à
  l'appareil ; « Revoir les premiers pas » dans l'aide. **Texte : Normal / Grand** à l'accueil (panneaux à 115 %).

## Fluidité selon l'appareil (v61)

Plan « expérience, réalisme et appareils », lot 1 :

- **Textures compressées pour la carte graphique (KTX2 / Basis Universal)** : les images des modèles GLB sont gardées
  compressées par la carte graphique (BC7/BC1 sur ordinateur, ASTC/ETC2 sur tablette et téléphone Samsung) avec leurs
  mipmaps déjà faites : environ 4 fois moins de mémoire graphique qu'en v60 (748 Mo de textures sur ordinateur), envoi
  plus rapide, moins de chaleur. Couleur et variations douces en ETC1S, relief (normales) en UASTC. Rendu vérifié à
  l'œil contre la v60 (même scène, mêmes vues). Les modèles passent de 51 à 99 Mo (téléchargement hors ligne et APK
  plus gros). Outil : `outils/ktx2-modeles.mjs` (`cd outils && npm i`), lecteur : `vendor/KTX2Loader.js` + `vendor/basis/`.
- `js/qualite.js` traite aussi les textures compressées : copies identiques partagées (empreinte de tous les octets),
  sur tablette et téléphone premiers niveaux de mipmaps sautés selon la taille de l'objet, copies en mémoire vive
  libérées une fois sur la carte graphique.
- **Cubex regroupée** : ses pièces fixes sans index (code procédural de pieces-3d) sont maintenant fusionnées par
  matériau comme le reste : 1 668 → 1 041 appels de dessin par image au point de départ. Les pièces mobiles ne bougent pas.
- **Définition d'écran adaptative partout** (ordinateur compris), plancher relevé de 0,6× à 0,75× (image plus nette sur
  tablette) ; **30 images/s au plus sur téléphone** (batterie, chaleur).
- **Qualité** au menu d'accueil : Auto, Maximale, Haute, Tablette, Économie ; gardée dans le navigateur
  (`localStorage` « cubex-qualite »), appliquée au rechargement. `?qualite=` dans l'adresse passe avant.

## Équipements simulés et jeu hors ligne (v60)

**Simuler les équipements** (accueil, bouton « Simuler » de la visite libre, ou toucher un compresseur) : panneau de
commande du compresseur R-55 et du surcompresseur R-55 Booster, à droite sur ordinateur, en bas sur téléphone et tablette
en portrait. Cadrans (réservoir, entrée BP, sortie HP, température) et voyants vivants ; vérifications avant démarrage,
cadenas personnel, sectionneur, démarrage étoile-triangle, arrêt, arrêt d'urgence, réarmement, vannes de sortie, d'entrée
et de purge. Ligne d'air couplée : le R-55 alimente le surcompresseur, qui alimente la Cubex (l'air ouvert à la console
tire sur la pression HP). Simulation continue : les machines gardent leur état en changeant de mode.

Scénarios notés (fautes graves −25, fautes −10, gestes hors de l'ordre −3) : R-55 « Démarrer et mettre en pression »,
« Arrêter et cadenasser », « Panne : haute température » ; surcompresseur « Démarrer et alimenter la foreuse » (démarre le
R-55 d'abord), « Arrêter et cadenasser ». « ▶ Démonstration » : le jeu prend les commandes et montre chaque geste du
doigt avec une bulle d'explication ; toucher une commande rend la main. À la main, le bouton à toucher n'est entouré
qu'après une erreur ou avec « Montrer le bouton ». Un geste hors de l'ordre est dit sur le moment, avec l'étape à faire et sa
raison ; le bilan nomme les deux gestes. Code : `js/equipements/machines.js` (logique),
`js/equipements/simulateur.js` (panneau, scénarios, démonstration, vues). Essais : `node --test essais/equipements.test.mjs`.
Au téléphone, seuls l'étape et son titre restent collés en haut du panneau (et « Reprendre les commandes » pendant la
démonstration) ; la raison et les autres boutons défilent avec les commandes, sinon ils les cachent.

Espaces et traits insécables (« 100 psi », « 3 / 17 », « R-55 », « PRO-OP-ITH-004 ») : `fr()` de `js/typo.js`, à l'affichage
seulement ; le code compare les textes d'origine. Le texte fixe de `index.html` les porte déjà : `essais/typo.test.mjs` le vérifie.

Choix à confirmer (pas dans les documents : manuel du booster F03–F05, plans du R-55) : régulation du R-55 100–125 psi,
soupape 150 psi ; booster 300–350 psi, soupape 380 psi, au moins 80 psi d'entrée pour démarrer,
arrêt sous 45 psi d'entrée ; ordre des boutons du panneau ;
arrêt d'urgence sur chaque panneau ; temps accéléré environ ×4. Une vanne fermée garde la pression du boyau qui la suit, et le
bilan de « Arrêter et cadenasser » dit qu'il est encore plein ; où le vider : aucun document ne le montre, le jeu ne le dit pas.

**Hors ligne** : `sw.js` (service worker) garde chaque fichier du jeu chargé en ligne. Le bouton « Hors ligne : télécharger
et valider » de l'accueil télécharge tout le reste (≈ 77 Mo, sans la version Unreal ni quatre modèles archivés) et valide chaque fichier par son
empreinte SHA-256 (`hors-ligne.json`). À une nouvelle version, seuls les fichiers changés sont retéléchargés. Dans l'appli
Android, tout est déjà dans l'APK : « Valider » relit les fichiers de l'appli.
**Avant chaque publication** : `node outils/manifeste-hors-ligne.mjs` (le workflow de l'APK échoue si la liste n'est pas à jour).
Après l'ajout ou la reprise d'un modèle, `node outils/allege-modeles.mjs` d'abord : il sort de `modeles/` les pièces que
le jeu ne montre pas (gardées dans `archive/`) et les données qu'aucun shader ne lit, et range dans `modeles/images/` les
images communes à plusieurs modèles, sans rien recompresser. L'essai `essais/modeles-legers.test.mjs` échoue si on l'oublie.

## Tablette et téléphone (v56)

Le jeu ne marchait pas sur la tablette de François : il demandait ~920 Mo de textures et ~240 Mo de géométrie à la carte
graphique, plus une copie de chaque image en mémoire vive (sur tablette et téléphone, c'est la même mémoire). Le
navigateur perdait le contexte WebGL ou rechargeait la page. `js/qualite.js` :

- **Partout** : une image identique chargée par plusieurs modèles (mêmes pixels) n'est envoyée qu'une fois (69 images,
  920 → 750 Mo). Aucun changement visible ; l'ordinateur garde toutes ses textures en pleine résolution.
- **Tablette et téléphone** (écran tactile, iPad compris) : chaque texture garde la résolution que l'écran peut montrer
  pour l'objet qui la porte (≈ 1000 texels par mètre d'objet, un cran de moins pour occlusion et rugosité), dans un budget
  de 480 Mo : 750 → 425 Mo. Les grands objets gardent leurs 1024 ; une botte, un œil, un petit outil descendent.
  Une fois envoyées à la carte graphique, les copies des images (≈ 330 Mo) sont libérées.
- **Repli** : si la carte graphique manque quand même de mémoire, la page se recharge seule en `?qualite=legere`
  (budget 220 Mo, définition d'écran 1×) au lieu de rester noire.
- Le lien de la version Unreal (390 Mo) indique sur tablette qu'elle est faite pour l'ordinateur.

## Version Unreal (lavage)

Page : https://frankyray21.github.io/Chantier-Cubex-ITH/unreal/ (lien « Version Unreal (lavage) » en bas à gauche du jeu).

Chantier Cubex rendu par Unreal Engine 5.9 en WebAssembly (build web « Version 6 ») : sol mouillé et rigole, boue sur la Cubex, déblais au collet, boyau jaune. Sans travailleur ni jet.

- Taille : 390 Mo (premier chargement long, ensuite en cache). PlancherWeb59.wasm (202 Mo) et PlancherWeb59-Wasm.ucas (185 Mo) sont coupés en morceaux de 90 Mo, recollés par le service worker (sw.js).
- L’isolation COOP/COEP exigée par Unreal est ajoutée par le service worker (GitHub Pages ne permet pas d’en-têtes) : la page se recharge une fois au premier accès.
- Ordinateur avec navigateur récent (Chrome/Edge) conseillé ; WebGPU ou WebGL2 requis.

## Roches variées sur la place de travail (v52)

Demande de François, avec 12 photos de places de travail : il manquait de roches et de variété. Le sol de cuttings fins
est maintenant semé de roches scannées de toutes tailles (`js/scene.js : semeRoches`, modèle `modeles/roches_ith.glb`,
scans 3D Poly Haven CC0 allégés dans Blender, les mêmes que le simulateur DU de pieces-3d, v719) :

- cordon de blocs anguleux de 15 à 45 cm au pied des parois, par groupes, un gros entouré de plus petits ;
- blocs moyens isolés et éclats plats de 8 à 18 cm, hors du passage central ;
- cailloux de 3 à 12 cm semés sur toute la place, plus serrés vers les parois ;
- teintes variées : roc gris foncé, gris moyen poussiéreux, blocs clairs de quartz, quelques faces rouillées ;
- rien sous un objet posé, ni sur le trou en cours, les collets ou le boyau lové ; jamais d'amas au milieu.

Les gros blocs noirs à facettes de la v42 sont retirés ; les petits éclats générés ne dépassent plus 3 cm et prennent
eux aussi des teintes variées. Environ 940 roches sur ordinateur, 300 sur téléphone, en `InstancedMesh` (14 appels de dessin).

## Eau grise, roc lavé, ruissellement sur le relief (v55)

- **Eau qui ne sort pas claire tout de suite** : l'eau se charge des fines (silt de forage) des surfaces encore sales et
  sort grise laiteuse ; chaque case garde combien elle est déjà lavée, l'eau s'éclaircit donc à mesure que l'endroit se
  lave (« premier flot »). Les fines suivent le courant et décantent en une trentaine de secondes en eau calme ; du
  gravier frais resalit la surface. Même calcul que le simulateur DU (`js/lavage.js`, champs `f` et `lave`).
- **Roc lavé** : là où le jet a emporté les cuttings, le sol montre un scan de roc gris (Poly Haven « Rock Boulder Dry »,
  CC0, `textures/roc_lave_*.jpg`), désaturé, avec ses creux où restent un peu de fines.
- **Ruissellement** : le relief fin du sol que l'on voit (éclats, fissures, ornières) est maintenant moyenné case par
  case dans le sol de la simulation ; l'eau file dans les creux du relief au lieu de couler sur un sol lissé.

## Grain des roches (v54)

Les roches scannées paraissaient lisses de près. Leur matériau reçoit maintenant, sur ordinateur, un relief calculé
dans le shader (`grainRoche` dans `js/scene.js`) : cupules et bosses douces, grains minéraux d'environ 14 mm avec
leurs joints, grain fin de 1 à 4 mm, quelques fissures sinueuses, mouchetures claires et sombres, rugosité variable.
Les détails trop petits pour l'écran s'estompent selon la distance (pas de scintillement). Le téléphone garde le scan seul.

## Le jet déplace les éclats de roc (v53)

`js/cailloux.js` (même code que le simulateur DU, pieces-3d v721) : gravier rejeté au collet par le forage (rien
n'apparaît : il sort du trou), poussé par le jet et le courant de la nappe ; il roule, glisse, bute sur la foreuse et
reste où il s'arrête. Taille : moins de 5 mm, comme les cuttings du marteau ITH (François, 2026-12-04) ; jusqu'à la
v79, c'étaient des éclats de 10 à 45 mm. Le simulateur DU garde l'ancienne taille.

## Eau encore plus réaliste (v51)

Jet plus épais, clair près de la buse puis blanc et aéré ; couronne d'éclaboussure à l'impact (nappe mince qui jaillit
en éventail au sol, en corolle sur une pièce, et se déchire en doigts) ; gouttes plus nombreuses et plus brillantes ;
eau de lavage moins laiteuse ; sol arrosé plus foncé et luisant. Même `js/rendu-jet.js` que le simulateur DU
(pieces-3d v718).

## Eau plus réaliste : jet, ruissellement, lavage (v50)

Demande : voir l'eau ruisseler et mieux voir le nettoyage. Le calcul des v46 et v47 ne change presque pas ; c'est ce
qu'on en montre qui change.

- `js/rendu-jet.js` (`JetLance`) : le jet garde la mémoire du geste. Chaque tranche d'eau quitte la buse avec la visée
  du moment et suit sa propre trajectoire : le filet se courbe quand on balaie, son front avance quand on ouvre la vanne,
  sa queue finit de tomber quand on la ferme. L'eau n'arrive au sol (et ne lave la foreuse) qu'après son temps de vol :
  `maj()` renvoie où elle arrive. Filet lisse à la buse, blanc et défait plus loin ; gouttes étirées par leur vitesse,
  éclaboussures et brume à l'arrivée, grains de gravier arrachés qui giclent puis rejoignent la couche du calcul.
  Les particules reçoivent la lumière de toutes les lampes de la scène.
- `js/rendu-lavage.js` : nappe d'eau relue. Lecture lissée du calcul (plus de bords en escalier), pellicule fine qui
  remplit les creux du relief peint du sol (cuit une fois, vu de dessus, par `arrosage.js : _cuitReliefFin`), rides
  emportées par le courant, eau laiteuse dont les traînées suivent le courant, écume en amas de bulles sous le jet et
  dans l'eau rapide, anneaux à l'impact.
- `js/lavage.js` : champ d'écume (`m`) produit sous le jet et par l'eau rapide, qui crève en une demi-seconde ;
  compteurs `arrache` et `charrie` (le gravier arraché devient les grains du jet).
- `js/sol.js` : le relief peint est partagé entre le sol affiché et le relief fin lu par l'eau (`RELIEF_PEINT`,
  `materiauReliefFin`) ; bord du mouillé irrégulier (il ne suit plus les cases du calcul) ; l'arrosage ne peint plus de
  flaque, l'eau visible est celle du calcul ; bords des flaques adoucis selon la taille du pixel. Les reflets en
  escalier au bord des flaques venaient du relief des reflets (`solH`), dont la pente se calcule par blocs de
  2 × 2 pixels : la hauteur tombait à zéro en quelques pixels au bord de l'eau. La flaque atténue maintenant la pente
  (`solK`) sans creuser de marche, et les détails plus fins que le pixel (grain, fissures, biseau des éclats) s'effacent
  avec la distance au lieu de fourmiller. Les cartes cuites (hauteur du sol, eau de forage) se lisent lissées
  (`carteLisse`).
- Foreuse (`js/salete.js`, shader `USURE_SALETE`) : au-dessus de 200, l'octet « mouillé » veut dire que l'eau coule
  encore (5 s après le jet). Le shader montre alors l'eau : étoile blanche au point frappé et rideau qui tombe
  (`uSalJet`), nappe à fronts de vagues, traînées d'eau sale tant qu'il reste de la saleté à emporter, filets qui
  serpentent avec des gouttes qui glissent (`uSalTemps`), puis gouttes accrochées jusqu'au séchage. `egouts()` donne les
  points d'où l'eau s'égoutte sous les pièces : des gouttes en tombent pendant le jet et quelques secondes après.
- Rien n'apparaît ni ne disparaît : l'eau et la saleté suivent toujours le même inventaire (`arro.bilanTotal()`,
  écart nul) ; les gouttes et les grains ne font que montrer ce que le calcul porte déjà.
- Essais : `node --test essais/lavage.test.mjs essais/salete.test.mjs` (15 et 11 essais).
- Vérifié seulement en rendu logiciel : à regarder sur une vraie carte graphique et sur téléphone.
- À confirmer sur le terrain : forme du jet de la lance (jet plein ou en pluie), débit, ce que les foreurs lavent en
  premier.

## Zone du RodBot seulement à l'installation (v49)

La zone de travail du RodBot tracée au sol (disques rouge et orange, limite rayée, axe de pivot jaune et noir) ne
s'affiche plus que pendant « Aménager la place de travail », pour installer la machine. En visite libre, en pilotage
et à l'arrosage, elle est cachée ; le RodBot reste en place.

## Saleté lavable de la foreuse (v47)

Le jet du boyau d'arrosage lave maintenant la foreuse elle-même, et le forage la salit de nouveau.

- `js/salete.js` : cœur du calcul, sans dépendance. Un volume de petites cases (5 cm, 8 cm sur téléphone) entoure la
  machine ; chaque case porte quatre octets, qui sont aussi la texture 3D lue par le shader d'usure : fond de saleté
  restant (crasse, boue séchée, poussière de roc), cuttings frais collés par le forage, mouillé, et présence d'une
  surface de la machine (seules ces cases comptent dans l'inventaire).
- Le jet (`lave`) nettoie et mouille autour de son point d'impact : les cuttings frais partent en une passe, la boue
  séchée demande d'insister ; l'eau dégouline sous l'impact et rince lentement ce qui est dessous. Ce qui est arraché
  tombe au sol avec l'eau, dans la simulation de la v46. La surface lavée brille tant qu'elle est mouillée, puis sèche
  en 4 minutes environ.
- Le forage (`depose`) recolle des cuttings sur tout ce qui entoure le collet (tables, pied du mât, capot), jusqu'à
  1,9 m du trou et 1,7 m de haut : 5 % de la roche forée est offerte à la machine, ce qui ne colle pas tombe en couronne.
- Rien n'apparaît ni ne disparaît : `arro.bilanTotal()` donne sol + machine + en attente = départ + roche forée.
- Les chenilles vivent dans la boue : le jet les mouille mais n'enlève que 15 % de leur croûte (shader et inventaire).
- La saleté est attachée à la machine : elle la suit quand on déplace la Cubex en aménageant le chantier. Les pièces
  qui bougent dans la machine (tête de rotation, tiges) prennent la saleté de l'endroit où elles passent.
- Shader : `js/p3d/viewer/usure-shader.js`, option `USURE_SALETE` (sans elle, rien ne change). Les trois fichiers
  `usure-shader.js`, `usure.js` et `materials.js` sont de nouveau ceux du site pieces-3d, plus l'occlusion cuite du jeu.
- Essais du calcul : `node --test essais/salete.test.mjs` (9 essais : occupation, arrachage, ruissellement, bords,
  dépôt, saturation, séchage, boue tenace, conservation).
- À confirmer sur le terrain : ce que les foreurs lavent en premier, le temps qu'ils y passent, et la couleur réelle
  des patins de chenille (ceux du modèle sont jaunes sous la boue).

## Arrosage des cuttings (v46)

Les foreurs arrosent entre chaque tige : ils nettoient la foreuse et chassent les cuttings du collet. En visite libre, le
boyau d'arrosage (1 po, 15 m) est lové au pied de la paroi, vissé à son piquage sur le réseau d'eau ; la pastille jaune le
met en main, « Ouvrir l'eau » (ou Espace) ouvre la vanne de la lance, « Poser le boyau » le laisse où l'on est.

- `js/lavage.js` : cœur de simulation sans dépendance. Le sol autour de la Cubex (9,2 × 5,2 m) est découpé en cases de
  2,5 cm (4 cm sur téléphone) : sol dur, couche de cuttings, eau, gravier en suspension. L'eau coule sur le relief du sol,
  le jet arrache et chasse le gravier devant lui, l'eau le porte tant qu'elle va vite et le redépose où elle ralentit, le
  gravier sec s'éboule à son angle de talus. Rien n'apparaît ni ne disparaît : `sim.bilan()` donne total = apports.
- `js/rendu-lavage.js` : couche de gravier posée par-dessus le sol du jeu, eau laiteuse, jet de la lance, gerbe de forage.
- `js/arrosage.js` : lien avec le jeu. Le bourrelet de cuttings du trou en cours (17 L), qui faisait partie du sol fixe,
  devient la couche lavable ; le collet est ramené sous la tige (il était 17 cm à côté) ; tout objet à moins de 7,5 cm du
  sol barre l'eau (patins des chenilles, pieds des tables) ; le jet s'arrête sur la machine et son eau retombe au sol ;
  le sol mouillé fonce puis sèche en un quart d'heure ; boyau en corde simulée (il se déroule, contourne les machines).
- Forage (« Piloter la Cubex ») : toute la roche forée ressort au collet, foisonnée (trou de 6 ½ po : 50 L par tige de
  5 pi). 55 % retombent en couronne au bord du trou, le reste est soufflé jusqu'à 2,8 m du côté ouvert des tables ;
  mouillés et sans poussière si l'eau est ouverte.
- Essais du calcul : `node --test essais/lavage.test.mjs` (15 essais : conservation, obstacles, talus, bords, budget).
- À confirmer sur le terrain : type de lance et piquage du boyau d'arrosage, part des cuttings qui reste au collet,
  où les foreurs poussent le matériel en arrosant.

## Remontée des tiges, révision complète (v44)

- Mécanique unique pour les manœuvres jouées (bouton) et le pilotage : les mâchoires des tables prennent la coche juste
  sous le joint, qui reste à 10 cm au-dessus des tables (`X_JOINT`, js/cycle.js) ; filet conique, 7 tours par joint
  (calcul tiré du filet : aucun manuel fourni ne le dit, donc jamais écrit à l'écran, qui montre un pourcentage).
- Ordre : fermer les tables sur la tige du haut, casser le saver sub, remonter le train d'une tige, dévisser le joint
  tige sur tige ; l'aide-foreur dévisse ensuite la tige à la main et la range au rack (js/manoeuvre.js). Les tiges
  suivantes : « Tige suivante » (saver sub vissé sans serrer), « Dévisser la tige », « Sortir la tige », jusqu'au rack plein.
- La tête ne descend plus dans les tables (glissières et tiges du vérin d'avance prolongées jusqu'au bloc de pied).
- Les tiges rangées font partie du rack (elles le suivent s'il est déplacé) ; chaque tige suivante est une copie neuve.
- Les mains de l'aide tiennent la tige (bras calculés, js/scene.js `mainsSur`) ; le foreur est à la console, mains sur
  les commandes ; les travailleurs sont posés sur le relief du sol.
- Manœuvres en visite libre seulement ; refusées si le foreur, l'aide ou le rack manquent, ou si quelqu'un est à moins
  de 1,5 m du mât. Quelqu'un entre dans cette zone pendant que la machine dévisse ou que le mât bouge : tout s'arrête, avec la
  distance, et reprend quand il recule. « Sortir la tige » est refusée aussi quand la place devant le rack est prise (foreur,
  machine, paroi), ici comme à la console : l'aide-foreur s'y tient pour ranger la tige. Aménagement bloqué pendant une manœuvre.

## Piloter la Cubex par ses commandes (v43)

Menu « Piloter la Cubex » : la foreuse se commande depuis sa vraie console IP67 (js/console.js), dessinée d'après la photo
du manuel (F22, P15125-MRI) : potentiomètres Hold Back et Pull-Down, écran couleur Danfoss (4 pages : principal, train,
alarmes, touches), clavier 8 boutons (marche / arrêt du groupe), arrêt d'urgence, sélecteur TRAM / SET-UP / Drilling,
joysticks gauche et droit, clavier 12 boutons à double décalque (bande rouge = mise en place, bande noire = forage).
Fonctions tirées du schéma hydraulique F19 : mise en place = stinger haut, stinger bas, glissière (slide over), bascule du
mât (mast dump), pivot (mast swing), extension d'avance ; chenilles gauche et droite ; forage = air, eau, pompe à eau,
avance rapide, centreur, slips, avance lente (joystick gauche) et rotation (joystick droit).

La machine (js/pilotage.js) est une simulation continue : chaque joint du train garde son engagement (7 tours, filet
conique, `TOURS` dans js/cycle.js), les slips ne prennent la tige que par sa coche à la table, la tête suit le filet quand elle dévisse, un train
lâché tombe au fond du trou (alarme), le marteau fore seulement avec l'air, la rotation et la poussée (0,7 m/min au plus). Le Pull-Down pousse, le
Hold Back retient (F19, avance lente). Forer sans eau arrête la foreuse toute seule (F21, repère 1 ; entretien P20).
Cycle de remontée (ordre validé par François, v44) : slips fermés sur la coche de la tige du haut, la rotation inverse casse
le joint du saver sub ; slips ouverts, monter le train d'une longueur de tige ; slips fermés sur la tige du dessous, la tête
dévisse le joint tige sur tige ; relever, neutre, faire signe à l'aide-foreur : il finit de dévisser à la main et range la
tige au rack (manoeuvre.js) ; puis descendre la tête, visser le saver sub, tige suivante. Verrouillages : pas de bascule
avec des tiges dans le mât ni le pied au sol, pas de chenilles mât levé, air, eau et pompe à eau fermés avant d'envoyer
l'aide, aucune commande pendant qu'il est au mât. Le panneau « Que faire ? » guide chaque étape ; un train lâché dans le
trou se reprend juste avant l'erreur. Le but de la partie (sortir trois tiges sans faute, ou relever le mât et poser son
pied) est écrit dessous, et un bilan dit à la fin les gestes réussis, les fautes, le bon geste et la règle.
Vues : opérateur (derrière le foreur), table (à 2,2 m de l'axe), libre. Clavier : W / S, flèches ↑ / ↓, 1 à 6 (Maj = rangée
du bas), 7 à 0, M, Espace, G. Une fois la console prise, les boutons de manœuvre jouée disparaissent (la foreuse garde son
état). Restent à confirmer : les trois premières colonnes du clavier 8, le sens des joysticks, les courses (pivot ± 30°,
glissière ± 20 cm, stingers).

Ajouter une tige en forant (js/ajout-tige.js, départ « Ajouter une tige ») : la course est finie. Slips fermés sur la coche,
la machine dévisse la tête du train ; la tête remonte de la longueur d'une tige, air et eau fermés, tout au neutre
(PRO-OP-ITH-004, point 22) ; au signe, l'aide-foreur prend une tige au rack, la porte au mât et l'engage à la main dans le
saver sub, puis recule à plus de 1,5 m (point 15) ; la machine serre le saver sub, puis le joint du bas ; slips ouverts, on
refore. La tige est une vraie tige du rack (les quatre du bout restent à part de la fusion du décor, js/rack.js) : le rack en a
une de moins, et l'écran dit, après la quatrième, que celles qui restent font partie du décor. Au rack, l'aide redresse la tige
bras tendus, fléchit les genoux, la reprend plus bas et la soulève, sans bouger les pieds (`gesteRack`, js/manoeuvre.js).
Mêmes refus que la remontée ; en plus, la rotation inverse sur la tige qu'on visse est une faute, et l'aide n'y va pas si la
place devant le rack est prise (foreur, machine, paroi) : la consigne dit de déplacer le rack. « Que faire ? »
suit l'état de la machine, quel que soit le chemin (slips rouverts trop tôt, joint pas serré, tête trop haute…). Le bilan compte
quatre étapes. « Mât couché » ne finit plus en impasse : son bilan offre « Suite : visser le marteau » (geste par geste) et
« Suite : ajouter une tige ».
À confirmer : l'endroit où l'aide engage la tige. PRO-OP-ITH-016 (page 2) dit que les petits marteaux s'installent « sur le gear box
manuellement de la même manière que les tiges de forage » : le jeu l'engage donc au saver sub. La page Simulation de pieces-3d
la pose d'abord sur la tige du bas. Le nombre de tours faits à la main n'est écrit nulle part pour une tige (2 dans le calcul,
jamais affiché). L'ordre du geste au rack (redresser, fléchir, soulever) n'est écrit dans aucune procédure du dossier.

### Changer le marteau, geste par geste

Menu « Changer le marteau » (js/pas-a-pas.js) : à chaque étape, trois ou quatre cartes, une seule est le prochain geste. Les
deux suivantes y sont toujours : ce sont les gestes qu'on ferait en sautant une étape. Une carte choisie trop tôt est refusée,
avec la raison, le point et la page de ce qui doit être fait avant. Le bilan donne les gestes trouvés du premier coup, ceux à
revoir et les pages à relire. Séries : changement complet (34 gestes : on enlève la bit et le marteau, on pose les nouveaux),
ses quatre parties, la bit installée à la main et le nettoyage du collet.
Une série commencée est gardée dans l'appareil (`localStorage`, `chantierCubex.marteau.v1`), avec ses fautes : « Menu » ou
« Autre série » au milieu ne perd rien. Avant de reprendre, le jeu demande toujours (la tablette sert à plusieurs personnes) ;
aucun nom n'est gardé. Un écran neuf attend 0,4 s avant de répondre, ici et dans l'entretien : un double toucher ne répond pas
à la question d'après.
Tout est dans donnees/gestes_pas_a_pas.json : PRO-OP-ITH-016 (novembre 2021), points 1 à 34, pages 2 à 7 ; PRO-OP-ITH-001
(février 2025), points 6 à 11, pages 3 et 4 ; PRO-OP-ITH-014, points 3 g à k, d'après la fiche D12 (page inconnue). Les gestes
sont ceux de la procédure ; les raisons sont déduites de l'ordre des points, la procédure ne les écrit pas toutes. Aucune
pression, aucun couple ni aucun poids n'y est écrit. Manquent : PRO-OP-ITH-001, pages 5 à 9, et le texte complet de
PRO-OP-ITH-014. Essais : `node --test essais/pas-a-pas.test.mjs` (14 essais, écran joué avec une erreur à chaque geste).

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

Menu « Aménager la place de travail » ou bouton « Aménager » en visite libre : catalogue des équipements
(js/amenagement.js). Ajouter, choisir (toucher), glisser au sol, tourner de 15°, amener devant soi, retirer.
Bouton « Supprimer de la scène » au-dessus de l'équipement choisi (v29). Une seule foreuse par scène. Un équipement retiré est rangé, pas détruit. L'aménagement est gardé dans le navigateur
(« Remettre le chantier d'origine » l'efface). RodBot LP v6 et R-110 : modeles/SM_RodBot_LP_v6.glb (allégé, 144 k triangles)
et modeles/SM_Compresseur_R110.glb, chargés seulement quand on les ajoute.
Places d'origine (v82) : le R-55 et le surcompresseur sont à 7 m au moins de la foreuse (10,4 et 7,4 m de carrosserie à carrosserie ; 7,1 m
entre le surcompresseur et la boucle de boyau du mât), comme le demandent le Standard de positionnement des équipements (surcompresseur) et PRO-OP-ITH-007, point 6
(compresseur) ; ils étaient à 5,2 et 5,9 m de cette boucle. Le R-55 est derrière le surcompresseur ; le conteneur, les barils et le coffre à outils sont contre la
paroi, à côté du surcompresseur ; le ruban, l'extincteur, la trousse et l'arrivée du visiteur ont avancé de 3,1 m vers l'entrée. Le projecteur du fond
de l'entrée est maintenant devant le bout du R-55, la première machine qu'on voit en arrivant. Le ruban est à 3,1 m du R-55 ;
l'erreur D01 le met à 1 m du R-55, comme le dit sa fiche, à 6 m du coffre. « Aménager » mesure et dit la distance d'un compresseur à la foreuse (7 m), comme
celle d'une personne au mât (1,5 m). Un chantier gardé avant la v82 : les compresseurs, le ruban, l'extincteur, la trousse et le bidon prennent
leur nouvelle place d'origine, et « Aménager » le dit une fois s'ils avaient été déplacés ; le reste garde la sienne, glissé le long de la
galerie s'il se trouvait dans une machine. Essais : `node --test essais/places.test.mjs`.
Erreurs à repérer dans un chantier aménagé (js/dangers.js) : ce qu'une erreur pose (l'aide-foreur, le chariot, le casing) va à la place libre la plus
proche de la sienne (`placeLibre`) ; sans place, l'erreur n'est pas tirée (`possible`). RodBot garé entre le rack et le mât : D13, D14 et D17 vont
à côté de lui, et D08, D10, D11, D12 et D20 ne sortent pas. Chantier d'origine : les vingt erreurs gardent leur place. Essai : `essais/dangers.test.mjs`.
Boyaux au sol (v30) : ils suivent en temps réel une machine déplacée (bouts rigides sur 0,9 m, le reste glisse au sol) et sont débranchés (cachés) avec une machine retirée. Trajets : `donnees/boyaux_sol.json`, faits par `python3 outils/routes_boyaux_sol.py donnees/boyaux_sol.json bouts` (`hp`, `bp` : lignes à redraper, plusieurs minutes chacune ; `bouts` : rien n'est redrapé). Après la v81, les bouts des boyaux d'air et tout le boyau d'eau sont des courbes souples, redessinées à chaque passage : aucun coude de moins de 16,5 cm de rayon (choisi à l'oeil, le minimum du fabricant n'est pas dans nos sources), aucun bout droit qui pend. Après la v79, le boyau basse pression ne passe plus à travers lui-même ni à travers le joint haute pression, et le long boyau haute pression n'a plus de petit zigzag (`deplisse`). RodBot (v33) : zones au sol sans texte — rouge = atteint par le bras télescope rentré (1,9 m), orange = télescope sorti (3,02 m), limite rayée rouge et blanc, rien dans les 30° hors butées (± 165°) ; axe du bras en tirets blancs, axe de pivot jaune et noir.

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
