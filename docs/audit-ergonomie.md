# Audit d'ergonomie — affichage ordinateur

Application du [cahier de critères](criteres-ergonomie.md) à toutes les pages du site.

- **Date :** 13 décembre 2026.
- **Largeurs testées :** 1280 × 800, 1440 × 900 et 1920 × 1080.
- **Thèmes :** clair et sombre.
- **Méthode :** deux passages d'inspection, mesures par [audit-page.js](audit-page.js) sur chaque page,
  parcours au clavier.
- **Pages en mode connecté :** « Ma liste » et « Portefeuille » ont été inspectées sur le site en
  ligne, en lecture seule ; leurs corrections ont été vérifiées en mode visiteur et par le code.
- **Hors périmètre :** le mobile, prévu dans un second temps.

## 1. Écarts relevés et corrections

### Communs à tout le site

| Critère | Écart constaté | Correction |
|---|---|---|
| G3 | La page était déclarée en anglais (`lang="en"`). | `lang="fr"` ; les textes anglais (articles, descriptions et industries Yahoo) sont marqués `lang="en"`. |
| A1 | Toutes les pages s'appelaient « TradeHelper » dans l'onglet. | Titre propre à chaque page : « Catalogue des actions · TradeHelper », « L'Oréal S.A. (OR.PA) · TradeHelper »… |
| B1 | En thème clair, le gris secondaire (≈ 4,0:1), le doré (4,2 à 4,8:1) et le vert de hausse (4,3 à 4,9:1) tombaient sous 4,5:1 sur la plupart des fonds. En sombre, le gris tombait à 4,1:1 sur fond surligné. | Teintes assombries ou éclaircies : tous les textes mesurés dépassent 4,5:1 dans les deux thèmes. |
| B2 | Bords des champs et des boutons-icônes à 1,2 à 1,6:1. | Nouvelle teinte `--control-border`, au moins 3:1 sur chaque fond. |
| B3 | 47 règles de taille sous 12 px : menu (11,1 px), étiquettes (10,5 px), boutons (11,7 px), dates, graduations des graphiques. | Plancher de 12 px partout, y compris dans les graphiques et la carte du marché. |
| I2 | Contour de focus de 1 px, peu visible. | 2 px, couleur d'accent. |
| A6 | Pas de lien d'évitement. | « Aller au contenu », premier arrêt du clavier. |
| A7, I3 | Un lien cliqué en bas de page ouvrait la page suivante déjà défilée, avec le focus sur un lien disparu. | Retour en haut et focus placé sur le contenu à chaque changement de page. |
| I4 | Un élément atteint au clavier pouvait passer sous l'en-tête collant ou le bandeau « À comparer ». | Marges de défilement haute et basse de 96 px. |
| K1 | Les textes réservés aux lecteurs d'écran, placés dans des rangées qui défilent, élargissaient la page (jusqu'à 3 394 px de large sur la page Actualité). | Ces textes sont épinglés dans leur bloc. Plus aucun défilement horizontal, de 1280 à 1920 px. |
| K1, D4 | À 1280 px, le champ de recherche de l'en-tête ne laissait voir que « Recherche ». | En-tête resserré sur portable : le champ garde son texte entier. |
| H1, WCAG 1.4.13 | Les explications des termes (PER, ROE, volatilité…) passaient par l'attribut `title` : invisibles au clavier, impossibles à fermer, coupées par les tableaux qui défilent. | Composant `Hint` : bulle au survol et au focus, qui reste quand le pointeur la rejoint, se ferme avec Échap, et n'est jamais coupée. |
| H1, G2 | Les capitalisations au-delà de 1 000 milliards s'affichaient « 4,67 Bn € ». En français, ce « billion » vaut mille milliards, mais il se lit comme l'anglais *bn*, soit un milliard : une erreur de lecture d'un facteur 1 000. | Tout en milliards : « 4 674 Md € ». Tests unitaires ajoutés. |
| I5 | Onglets à moitié implémentés (`role="tab"` sans navigation aux flèches ni `aria-controls`), ce qui est trompeur pour les lecteurs d'écran. | Remplacés par de simples boutons bascules (`aria-pressed`), valides et utilisables au clavier. |
| D1 | Beaucoup de cibles sous 24 px : flèches d'actualité (22 × 18), boutons « Masquer », « Retirer », × du comparateur, en-têtes de tri (18 px de haut), cases à cocher (13 px), pastilles de couleur (18 px), boutons de période des graphiques (20 px de haut). | Toutes portées à 24 px au moins. |

### Accueil (Marché)

| Critère | Écart | Correction |
|---|---|---|
| B1 | Texte blanc des cases vertes de la carte à 3,99:1. | Vert assombri : 5,1:1 au plus clair, toutes les nuances au-dessus. |
| B3 | Libellés des petites cases jusqu'à 8 px. | Libellés seulement quand ils tiennent à 12 px ; le nom complet reste dans l'infobulle. |
| I1, D1 | 150 liens de la carte à traverser au clavier avant d'atteindre la suite. | Lien « Passer la carte du marché ». |
| H1, G2 | « Top US » et « Flop US » : jargon. | « Plus fortes hausses » et « Plus fortes baisses ». |
| B10 | « 2,6 M » sans unité. | « vol. 2,6 M », et une note dit ce que couvre la liste. |
| WCAG 2.2.2 | Le carrousel d'actualité défilait seul pendant la lecture. | Pause au survol et au focus ; arrêt définitif dès qu'on utilise les flèches. |

### Actualité

| Critère | Écart | Correction |
|---|---|---|
| A2 | Aucun titre de section : un lecteur d'écran ne pouvait pas sauter d'une source à l'autre. | Chaque source est un titre de niveau 2. |
| C5 | Flèches actives même quand la rangée ne peut plus avancer. | Flèches désactivées en bout de rangée. |
| E4 | Ouverture dans un nouvel onglet non annoncée aux lecteurs d'écran. | « (article en anglais, nouvel onglet) ». |
| F2 | Erreur technique brute si une source échoue. | « Cette source ne répond pas pour l'instant… ». |

### Catalogue

| Critère | Écart | Correction |
|---|---|---|
| D2, K1 | Même à 1440 px, le tableau débordait de son cadre : les boutons + et ⇄ étaient cachés à droite. | Pays et secteur réunis dans une colonne sur deux lignes, noms bornés : le tableau tient de 1280 à 1920 px. |
| A2 | Titres de filtres de niveau 3 directement sous le titre principal. | Titre « Filtres » de niveau 2, invisible à l'écran. |
| B7, I5 | Champ de filtre sans étiquette (seulement un texte indicatif). | Étiquette accessible « Filtrer par nom ou symbole ». |
| F4 | « Aucune action trouvée » sans issue. | Bouton « Effacer les filtres » dans le message. |
| H2 | Icônes + et ⇄ sans explication visible. | Légende en toutes lettres au-dessus du tableau. |
| B9 | Tiret de « États-Unis » élargi par les chiffres à chasse fixe. | Chasse normale dans les cellules de texte. |

### Fiche action

| Critère | Écart | Correction |
|---|---|---|
| D6 | « Prix local » répétait le cours pour une action en euros. | Carte affichée seulement pour une autre devise, et nommée « Prix en USD ». |
| G3, H1 | Description Yahoo en anglais sans avertissement. | Mention « Description fournie par Yahoo Finance, en anglais », et texte marqué `lang="en"`. |
| E4 | Lien vers le site de l'entreprise sans indication d'ouverture externe. | Flèche ↗ et « (nouvel onglet) ». |
| H4 | Secteur et pays cliquables mais d'aspect identique au texte. | Soulignés, couleur d'accent. |
| B5 | Liens « Comparer avec les 4 premières » en capitales. | Casse normale. |
| B10 | Liste « Même secteur » sans en-têtes de colonnes. | En-têtes « Variation » et « Capitalisation ». |
| A1, A2 | « Action introuvable » sans titre de niveau 1. | Titre de niveau 1 et titre d'onglet. |

### Comparateur

| Critère | Écart | Correction |
|---|---|---|
| H1 | Abréviations « Perf. », « 52 sem. » ; volatilité non expliquée, alors que c'est la plus *faible* qui est surlignée. | « Performance sur 1 an », « Plus haut sur 1 an » ; explication au survol et au focus de chaque critère ambigu. |
| I5 | Tableau sans légende ni en-têtes de lignes et de colonnes déclarés. | Légende, `scope` sur les en-têtes. |
| H3 | La meilleure valeur n'était signalée que visuellement. | « (meilleure valeur) » lu par les lecteurs d'écran. |
| D1 | Bouton × de 17 px, nommé seulement « Retirer ». | Bouton rond de 24 px, « Retirer OR.PA de la comparaison ». |
| F2 | Erreur brute dans une colonne. | « Données indisponibles ». |
| B5 | « Ajouter une action à afficher » en capitales. | Casse normale. |

### Ma liste

| Critère | Écart | Correction |
|---|---|---|
| E2 | « Retirer » agissait en un clic, sans retour possible. | Message « GOOG est retirée de Ma liste. Annuler », qui la remet, favori compris. |
| I5, H2 | Étoile annoncée « étoile blanche » ; colonnes favori et retrait sans en-tête. | « GOOG en favori sur l'accueil » ; en-têtes nommés. |
| G1 | En-tête « Action » aligné à droite au-dessus de noms alignés à gauche. | Aligné à gauche. |
| H1 | Colonne « Date » ambiguë. | « Séance ». |
| F2 | « Erreur : » suivi du message technique. | Phrase en français, message technique au survol. |
| F4 | Liste vide sans piste. | Lien vers le catalogue et rappel du bouton +. |

### Portefeuille

| Critère | Écart | Correction |
|---|---|---|
| L2, G3 | Sur-titre anglais « Paper trading » en mode visiteur, rien en mode connecté. | « Argent fictif », dans les deux cas. |
| H1 | Bouton « Réinitialiser » vague. | « Repartir de 10 000 € » (confirmation conservée). |
| F2 | Un échec de réinitialisation ne produisait aucun message. | Message d'erreur explicite. |

## 2. Grille après corrections

✓ : respecté · ~ : respecté avec une exception justifiée (voir section 3) · — : sans objet.

| Critère | Marché | Actualité | Catalogue | Fiche | Comparateur | Ma liste | Portefeuille | 404 |
|---|---|---|---|---|---|---|---|---|
| A1 Titre d'onglet | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| A2 Titres | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| A3 Page courante | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | — |
| A4 Menu constant | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| A6 Évitement | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| A7 État dans l'adresse | ✓ | — | ✓ | ✓ | ✓ | ~ | — | — |
| B1 Contraste du texte | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| B2 Contraste des composants | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| B3 Taille ≥ 12 px | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| B9 Chiffres | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| B10 Unités et signes | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| C2 Chargement | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| C4 Fraîcheur des données | ✓ | ✓ | ~ | ✓ | ✓ | ✓ | ✓ | — |
| D1 Cibles ≥ 24 px | ~ | ✓ | ✓ | ~ | ✓ | ✓ | ✓ | ✓ |
| D2 Actions près de l'objet | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| E2 Réversibilité | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| E4 Liens externes annoncés | ✓ | ✓ | — | ✓ | — | — | — | — |
| F2 Messages d'erreur | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| F4 Issue sans résultat | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| G3 Langue | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| H1 Termes expliqués | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| H2 Icônes | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| H3 Pas que la couleur | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| I1, I2 Clavier, focus | ✓ | ✓ | ✓ | ✓ | ~ | ✓ | ✓ | ✓ |
| I4 Focus non masqué | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| I5 Noms accessibles | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| K1 Pas de défilement horizontal | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| L1 Sources affichées | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| L2 Argent fictif signalé | — | — | — | ✓ | — | — | ✓ | — |

## 3. Exceptions et points restants

- **Petites cases de la carte du marché (D1)** : leur taille *est* l'information (la
  capitalisation). WCAG 2.5.8 admet l'exception lorsqu'une autre commande donne le même accès :
  chaque action reste accessible par la recherche et le catalogue.
- **Liens dans le texte (D1)** : les liens insérés dans une phrase ou une valeur (secteur, pays)
  relèvent de l'exception « en ligne » de WCAG 2.5.8.
- **Graphiques en chandeliers du comparateur (I1, J7)** : la bibliothèque de graphiques ne se
  pilote pas au clavier. L'information essentielle reste disponible en texte (cours, variation
  sur la période en tête de chaque graphique, et la vue Tableau).
- **Ma liste (A7)** : la vue Liste ou Graphique ne figure pas dans l'adresse, par choix (la page
  s'ouvre toujours sur la liste).
- **Catalogue (C4)** : la date de séance n'est pas rappelée dans le tableau ; elle figure sur
  chaque fiche.
- **Confirmation de la réinitialisation** : fenêtre native du navigateur. Accessible, mais d'un
  style différent du site. À remplacer par une boîte de dialogue maison lors d'un prochain
  passage.
- **Mobile** : à traiter dans un second temps, avec ses propres critères (cibles de 44 px,
  navigation, densité).
