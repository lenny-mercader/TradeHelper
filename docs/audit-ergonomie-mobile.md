# Audit d'ergonomie — affichage mobile

Application du [cahier de critères](criteres-ergonomie.md) aux téléphones, avec la famille M
(mobile et tactile), qui s'ajoute aux familles A à L. Ce rapport suit celui de
l'[affichage ordinateur](audit-ergonomie.md).

- **Date :** 13 décembre 2026.
- **Largeurs testées :** 320, 360, 375, 390 et 430 px en portrait ; 812 × 375 en paysage ; 768
  à 1100 px pour les tablettes.
- **Thèmes :** clair et sombre.
- **Méthode :**
  - mesures par [audit-page.js](audit-page.js) sur chaque page à chaque largeur (cibles sous
    44 px, champs sous 16 px, part de l'écran prise par les barres fixes, informations au seul
    survol) ;
  - parcours de chaque page au toucher ;
  - essai des bulles d'explication au toucher.
- **Pages en mode connecté :** « Ma liste » et « Portefeuille » ont été inspectées sur le site en
  ligne, en lecture seule. Leurs corrections ont été vérifiées par le code et par simulation de
  la mise en page, pas en conditions réelles.

## 1. Écarts relevés et corrections

### Communs à tout le site

| Critère | Écart constaté | Correction |
|---|---|---|
| M3 | Le menu défilait de côté : « Portefeuille » et « Ma liste » étaient hors de l'écran, sans autre indice qu'un fondu. | Grille de 3 × 2 rubriques, toutes visibles, page courante surlignée. |
| M2 | Liens du menu de 30 px de haut ; boutons « Se connecter » et « S'inscrire » de 30 px. | 44 px. |
| M6 | Champs à 15 px : iOS zoome la page dès qu'on touche la recherche. | 16 px pour tous les champs, listes déroulantes comprises. |
| M2, M4, M11 | Bandeau « À comparer » : puces de 24 px, et il masquait la fin de chaque page. | Puces et boutons de 40 à 44 px, marge de fin de page réservée, zone sûre du bas respectée. |
| M2 | Boutons de texte du corps des pages (« Créer un compte », « Se connecter », pagination) à 34 px. | 44 px. |
| M8 | Bulles d'explication (volatilité, PER…) masquées par la colonne figée du comparateur. | Bulles rendues au-dessus de toute la page, largeur bornée à l'écran, ouvertes d'un toucher. |
| M5, M12 | En paysage (812 × 375), l'en-tête collant prenait 115 px, soit près d'un tiers de la hauteur. | Sur écran de moins de 500 px de haut, l'en-tête défile avec la page. |

### Accueil (Marché)

| Critère | Écart | Correction |
|---|---|---|
| M1 | La page défilait de côté (386 px pour 375) : la colonne centrale prenait la largeur de son contenu. | Colonnes bornées à l'écran. |
| M1 | Légende des couleurs de la carte coupée à droite (« +3 % » invisible). | Légende resserrée, en-tête qui passe à la ligne. |

### Actualité

| Critère | Écart | Correction |
|---|---|---|
| M2, M9 | Flèches de 30 px, seule alternative au glisser. | 44 px. |
| M2 | Nom de chaque source (lien vers son site) de 24 px de haut. | 44 px. |

### Catalogue

| Critère | Écart | Correction |
|---|---|---|
| M14, M5 | Les filtres pays et secteur repoussaient la première action sous le premier écran. | Repliés derrière « Filtrer par pays et secteur (n actifs) » ; le filtre par nom reste visible. Même chose sur tablette. |
| M1, D2 | Le tableau dépassait son cadre : les boutons + et ⇄ étaient coupés. | Marges resserrées, noms bornés : le tableau tient de 320 à 1100 px, et sur tablette la colonne Cours s'efface. |
| M2 | Boutons + et ⇄ de 30 px, en-têtes de tri de 28 px, triangles des continents de 28 px. | 40 px pour + et ⇄ (deux par ligne), 44 px pour le reste. |
| M2 | « ‹ Précédent » et « Page 1 / 221 » coupés sur deux lignes. | Sur une ligne, boutons de 44 px. |
| M8 | « Cliquez sur un en-tête pour trier » : consigne de souris. | « Triez avec les en-têtes de colonnes ». |

### Fiche action

| Critère | Écart | Correction |
|---|---|---|
| M2, M4 | « Suivre » et « Comparer » de 34 px, de largeurs inégales. | Deux boutons de 44 px sur toute la largeur. |
| M1, M2 | Choix de la période (1J … Max) : 26 px de haut, « 5A » et « Max » hors de l'écran. | Une rangée pleine largeur de segments égaux de 44 px. |
| M2 | Onglets Profil, Valorisation… de 26 px. | Grille de 44 px. |
| M2 | Liens « Lire la suite », « Comparer avec les 4 premières » de 24 px. | 44 px. |
| M2 | Secteur, pays, site web : liens de 19 px. | Zone de toucher de 32 px, sans changer l'aspect. |
| M10, B4 | « Même secteur » : en-tête serré sur une colonne, nom de société sur une ligne de 15 px. | En-tête empilé, symbole puis nom en petit, colonne Capitalisation retirée. |

### Comparateur

| Critère | Écart | Correction |
|---|---|---|
| M1 | Le tableau était illisible : colonne des critères de 230 px, valeurs superposées les unes sur les autres. | Valeurs de 92 px minimum, tableau qui défile dans son cadre, noms des critères figés à gauche. |
| M8 | « Molette pour zoomer » sur un écran sans molette. | « Pincez pour zoomer, glissez pour vous déplacer » sur écran tactile. |
| G2, M8 | Consignes de dessin en « tu » (« clique », « maintiens ») et en termes de souris. | « Vous », et « touchez », « gardez le doigt appuyé » sur écran tactile. |
| M1 | Le menu Indicateurs s'ouvrait sur 545 px de large, hors de l'écran. | Il s'ouvre sur la largeur de la carte. |
| M2 | Unités de temps, type de graphique, Indicateurs, cases d'options, pastilles de couleur : de 24 à 30 px. | 44 px (32 px pour les pastilles). |

### Ma liste

| Critère | Écart | Correction |
|---|---|---|
| M10, M1 | 8 colonnes sur 737 px : la variation était hors de l'écran. | Favori, action, cours et variation (empilés), retrait. Prix local, séance et ⇄ restent sur ordinateur ; « Comparer » reste en haut de page. |
| M2 | « Retirer » : lien de texte de 24 px. | Bouton × de 40 px. Le retrait s'annule (E2), un bouton compact ne présente donc pas de risque. |

### Portefeuille

| Critère | Écart | Correction |
|---|---|---|
| B4 | Chiffres clés sur 3 colonnes : « S&P 500 sur la période » sur 4 lignes. | 2 colonnes. |
| M10, M1 | Positions (7 colonnes) et ordres (7 colonnes) défilaient de côté. | Positions : action, quantité, valeur, plus-value. Ordres : ordre (avec date et prix demandé dessous), statut, montant, annulation. |
| M2 | « Annuler » un ordre : lien de 24 px. | 44 px. |
| D4 | Texte indicatif de la recherche d'ordre coupé (« …acheter ou v »). | « Action à acheter ou à vendre… ». |

## 2. Grille après corrections (mobile)

✓ : respecté · ~ : respecté avec une exception justifiée (voir section 3) · — : sans objet.

| Critère | Marché | Actualité | Catalogue | Fiche | Comparateur | Ma liste | Portefeuille | 404 |
|---|---|---|---|---|---|---|---|---|
| M1 Pas de défilement horizontal (320 px) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| M2 Cibles de 44 px | ~ | ✓ | ~ | ✓ | ~ | ~ | ✓ | ✓ |
| M3 Rubriques visibles | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| M4 Portée du pouce | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| M5 Barres fixes < 25 % | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| M6 Champs à 16 px | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| M7 Bon clavier | ✓ | — | ✓ | — | ✓ | ✓ | ✓ | — |
| M8 Rien au seul survol | ~ | ✓ | ✓ | ✓ | ~ | ✓ | ✓ | ✓ |
| M9 Alternative au glisser | ✓ | ✓ | — | ~ | ~ | — | — | — |
| M10 Colonnes utiles | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| M11 Éléments fixes | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| M12 Paysage | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| M14 Divulgation progressive | ✓ | — | ✓ | ✓ | ✓ | — | — | — |
| B1 Contraste (clair et sombre) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| B3 Taille ≥ 12 px | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

## 3. Exceptions et points restants

- **Carte du marché (M2, M8)** : comme sur ordinateur, la taille des cases *est* l'information.
  Les petites cases restent touchables (elles ouvrent la fiche, qui donne tout), et leur
  infobulle n'est qu'un raccourci.
- **Boutons + et ⇄ du catalogue, × de Ma liste (M2)** : 40 px au lieu de 44, pour tenir deux
  boutons et le nom d'action sur 320 px. Cela reste au-dessus des 9,6 mm de Parhi et al. (2006),
  avec 8 px d'écart entre eux.
- **Choix de la période sur la fiche et les graphiques (M2)** : 44 px de haut, mais 31 à 42 px
  de large selon l'écran (9 segments sur une ligne). Le minimum absolu de 24 px est respecté. Les
  passer sur deux lignes coûterait 50 px de hauteur à chaque graphique.
- **Comparateur (M1)** : le tableau défile de côté au-delà de deux actions, par nature. La
  colonne des critères reste figée, et la colonne suivante, coupée, signale la suite.
- **Graphiques en chandeliers (M9)** : le déplacement et le zoom se font au doigt (glisser,
  pincer). Les unités de temps servent d'alternative par simple toucher, mais il n'y a pas de
  boutons de zoom.
- **Options des graphiques (M8)** : l'explication de « Courbes superposées » et des deux autres
  cases passe encore par l'attribut `title`. Leur libellé se suffit, mais le détail n'est pas
  lisible au toucher.
- **Ordres (M7)** : la quantité ouvre un pavé numérique (`inputmode="numeric"`) et le prix un
  pavé décimal (`inputmode="decimal"`). Reste à vérifier sur iOS la saisie de la virgule
  française.
- **Non vérifié sur appareil réel** : les mesures sont faites dans un navigateur qui émule un
  téléphone. Il faudra un essai sur un iPhone et un Android, au moins pour le zoom des champs, la
  zone sûre du bas et le pincement des graphiques.
