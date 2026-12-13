# Cahier de critères d'ergonomie et d'interaction homme-machine

Ce cahier fixe ce que chaque page de TradeHelper doit respecter pour être lisible, compréhensible
et agréable à utiliser. Il sert à concevoir une page, puis à la vérifier avant mise en ligne.

- **Périmètre :** ordinateur, de 1280 à 1920 px de large (référence 1440 × 900) ; mobile, de 320
  à 430 px (référence 375 × 812), avec les critères supplémentaires de la famille M.
- **Public visé :** particuliers curieux de la bourse, du débutant complet à l'investisseur
  régulier. Le site doit être compréhensible sans connaissance préalable, sans ralentir
  l'habitué.
- **Priorités :**
  - **P1, bloquant :** empêche une tâche, ou exclut des utilisateurs (accessibilité de base).
  - **P2, majeur :** ralentit, trompe ou fatigue l'utilisateur.
  - **P3, mineur :** finition, cohérence, confort.

## 1. Sur quoi reposent ces critères

Chaque critère cite sa ou ses sources. Les cadres utilisés se recoupent largement ; ils sont
combinés plutôt qu'appliqués un par un.

| Cadre | Apport principal |
|---|---|
| **Bastien & Scapin (INRIA, 1993), critères ergonomiques** | La grille de référence en France : 8 critères et 18 sous-critères (guidage, charge de travail, contrôle explicite, adaptabilité, gestion des erreurs, homogénéité, signifiance des codes, compatibilité). Validée expérimentalement : des évaluateurs l'utilisant trouvent plus de problèmes que sans grille (Bastien & Scapin, 1995). |
| **Nielsen (1994), 10 heuristiques d'utilisabilité** | Visibilité de l'état du système, correspondance avec le monde réel, contrôle et liberté, cohérence, prévention des erreurs, reconnaissance plutôt que rappel, flexibilité, design minimaliste, aide à la récupération d'erreurs, aide et documentation. |
| **Shneiderman (1986, 2016), 8 règles d'or** | Cohérence, raccourcis pour les habitués, retour informatif, dialogues qui se concluent, prévention des erreurs, retour arrière facile, contrôle laissé à l'utilisateur, réduction de la charge de mémoire à court terme. |
| **Norman (1988, 2013), *The Design of Everyday Things*** | Affordances et signifiants, correspondance (*mapping*), retour (*feedback*), contraintes, modèle conceptuel ; les deux « gouffres » d'exécution et d'évaluation. |
| **ISO 9241-110:2020, principes d'interaction** | Adaptation à la tâche, autodescription, conformité aux attentes, facilité d'apprentissage, contrôlabilité, robustesse face aux erreurs d'usage, engagement de l'utilisateur. |
| **ISO 9241-11:2018, définition de l'utilisabilité** | Efficacité, efficience et satisfaction, dans un contexte d'usage donné. |
| **WCAG 2.2 (W3C, 2023), niveau AA, et RGAA 4.1** | Exigences mesurables d'accessibilité : contrastes, clavier, focus, taille des cibles, titres, messages d'état. Le RGAA est la déclinaison française des WCAG. |
| **Psychologie cognitive et perception** | Loi de Fitts (1954) : temps de pointage selon distance et taille de la cible. Loi de Hick-Hyman (1952) : temps de choix selon le nombre d'options. Mémoire de travail limitée à environ 4 éléments (Cowan, 2001 ; Miller, 1956 en donnait 7 ± 2). Lois de la Gestalt (Wertheimer, 1923) : proximité, similarité, région commune, continuité. Effet Von Restorff (1933) : l'élément qui diffère est retenu. |
| **Temps de réponse** | Miller (1968), Card, Robertson & Mackinlay (1991), Nielsen (1993) : 0,1 s paraît instantané, 1 s garde le fil de la pensée, 10 s est la limite de l'attention. Doherty & Thadani (1982) : la productivité chute au-delà de 400 ms. |
| **Lecture à l'écran** | Les internautes balayent plutôt qu'ils ne lisent : schéma en F (Nielsen, 2006, oculométrie), lecture en « gâteau en couches » des titres (Pernice, 2017). Les majuscules se lisent plus lentement que les minuscules (Tinker, 1963). Lignes de 45 à 75 caractères (Bringhurst, 1992) ; à l'écran, des lignes plus longues se lisent plus vite mais se retiennent moins bien (Dyson, 2004). |
| **Visualisation de données** | Tufte (1983) : rapport encre-données, pas de décor inutile. Cleveland & McGill (1984) : précision des encodages, de la position (la plus précise) à la longueur, l'angle, l'aire, puis la couleur. Few (2006) : tableaux de bord lisibles d'un coup d'œil. Brewer (ColorBrewer, 2003) : palettes divergentes et sûres pour les daltoniens. |
| **Daltonisme** | Environ 8 % des hommes et 0,5 % des femmes d'ascendance européenne distinguent mal le rouge et le vert (Birch, 2012). C'est déterminant pour un site boursier, où hausse et baisse sont codées ainsi. |
| **Guides professionnels** | Nielsen Norman Group, Apple Human Interface Guidelines, Material Design 3, GOV.UK Design System, Opquast (bonnes pratiques qualité web), Baymard Institute (tableaux, filtres, recherche), Core Web Vitals de Google (performance perçue). |

## 2. Critères

Chaque critère a un identifiant, une règle, et un moyen de vérification.

### A. Orientation et navigation

*Sources : Bastien & Scapin (guidage, homogénéité) ; Nielsen 1, 4 et 6 ; WCAG 2.4 et 3.2.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| A1 | Chaque page a un titre d'onglet propre, du plus précis au plus général : « L'Oréal (OR.PA) · TradeHelper ». | WCAG 2.4.2 : `document.title` change à chaque page. | P2 |
| A2 | Une seule `h1` par page, qui dit où l'on est. Les titres suivent la hiérarchie sans sauter de niveau. | WCAG 1.3.1 ; script de contrôle des titres. | P2 |
| A3 | Le menu montre la page courante, autrement que par la seule couleur, et la signale aux lecteurs d'écran (`aria-current`). | Visuel et attribut. | P2 |
| A4 | Le menu et l'en-tête sont identiques partout, à la même place. | WCAG 3.2.3. | P1 |
| A5 | Un lien annonce sa destination par son texte seul : « Voir tout le secteur », pas « Cliquez ici ». | WCAG 2.4.4. | P2 |
| A6 | Un lien d'évitement « Aller au contenu » est le premier élément atteint au clavier. Les zones sont balisées : `header`, `nav`, `main`, `footer`. | WCAG 2.4.1. | P2 |
| A7 | L'adresse reflète l'état utile : filtres, tri, onglets, actions comparées. Le bouton Précédent du navigateur ramène à l'état d'avant, et un lien partagé rouvre la même vue. | Nielsen 3 (contrôle et liberté). | P2 |
| A8 | Depuis une page profonde, on sait d'où l'on vient et comment repartir : liens vers la catégorie, le secteur, la liste. | Bastien & Scapin, incitation. | P3 |
| A9 | Les éléments de même nature sont aux mêmes endroits d'une page à l'autre : actions principales en haut à droite de l'en-tête de page, filtres à gauche, résultats à droite. | Homogénéité. | P2 |

### B. Lisibilité et hiérarchie visuelle

*Sources : Bastien & Scapin (lisibilité, groupement) ; WCAG 1.4 ; Tinker ; Bringhurst ; Gestalt.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| B1 | Contraste du texte au moins 4,5:1, 3:1 pour le texte de 24 px et plus (ou 18,7 px gras). | WCAG 1.4.3 ; script de mesure sur tous les textes visibles. | P1 |
| B2 | Contraste d'au moins 3:1 pour les composants d'interface (bords de champs, boutons secondaires, cases) et les éléments de graphique nécessaires à la compréhension. | WCAG 1.4.11. | P1 |
| B3 | Taille du texte courant d'au moins 15 px sur ordinateur, et jamais moins de 12 px, même pour une étiquette. Interligne de 1,4 à 1,6 pour les paragraphes. | Script de mesure des tailles. | P2 |
| B4 | Paragraphes de 45 à 80 caractères par ligne au plus. | Largeur maximale des blocs de texte. | P3 |
| B5 | Majuscules réservées aux étiquettes courtes (3 mots au plus), jamais pour une phrase ou un nom propre long. | Tinker (1963). | P3 |
| B6 | Une seule action principale mise en avant par zone. Les actions secondaires sont visiblement moins fortes. | Von Restorff ; Material, emphasis. | P2 |
| B7 | La proximité dit l'appartenance : un libellé est plus près de sa valeur que du bloc voisin. Les espacements suivent une échelle régulière (multiples de 4 px). | Gestalt, proximité. | P3 |
| B8 | L'information clé est en haut à gauche de chaque bloc, là où le regard commence (schéma en F) : nom, prix et variation avant le reste. | Nielsen (2006). | P2 |
| B9 | Chiffres alignés à droite dans les tableaux, en chasse fixe (`tabular-nums`), au format français : virgule décimale, espace insécable pour les milliers, symbole € après le nombre. | Lecture et comparaison verticale des nombres. | P2 |
| B10 | Toute valeur a son unité ou sa devise, et toute variation a son signe (+ ou −). | Signifiance. | P1 |

### C. Retour d'information et état du système

*Sources : Nielsen 1 ; Shneiderman 3 et 4 ; Norman (feedback) ; temps de réponse ; WCAG 4.1.3.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| C1 | Toute action produit un retour visible en moins de 100 ms : changement d'état du bouton, ligne surlignée. | Observation. | P1 |
| C2 | Au-delà d'une seconde d'attente, un indicateur de chargement occupe la place du contenu attendu. Au-delà de 10 s, une phrase explique pourquoi (serveur qui se réveille…). | Nielsen (1993). | P2 |
| C3 | Les messages d'état (ajouté, erreur, chargement) sont annoncés aux lecteurs d'écran sans déplacer le focus. | WCAG 4.1.3 : `role="status"` ou `aria-live`. | P2 |
| C4 | La fraîcheur des données est indiquée : date de séance, heure du dernier cours, retard éventuel. | Autodescription (ISO 9241-110). | P1 |
| C5 | Tout élément interactif a des états survol, focus, actif et désactivé distincts. Un élément désactivé explique pourquoi (infobulle ou texte). | Norman, signifiants. | P2 |
| C6 | Un état sélectionné (onglet, filtre, bascule) se voit autrement que par la seule couleur, et est exposé (`aria-pressed`, `aria-selected`, `aria-current`). | WCAG 1.4.1 et 4.1.2. | P2 |
| C7 | La mise en page ne saute pas quand les données arrivent : la place est réservée. | Core Web Vitals, CLS < 0,1. | P3 |

### D. Charge de travail

*Sources : Bastien & Scapin (brièveté, densité informationnelle) ; Fitts ; Hick ; Cowan ; Nielsen 6 et 8.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| D1 | Cibles cliquables d'au moins 24 × 24 px (WCAG 2.5.8), et d'au moins 32 px de haut pour les actions fréquentes sur ordinateur. | Script de mesure des cibles. | P2 |
| D2 | Les actions fréquentes sont près de l'objet qu'elles concernent (Fitts) : suivre ou comparer sur la ligne de l'action, pas en haut de page. | Observation. | P2 |
| D3 | Pas plus de 7 choix de même niveau dans un groupe. Au-delà, regrouper ou dévoiler progressivement. | Hick ; Cowan. | P3 |
| D4 | Reconnaître plutôt que se rappeler : suggestions, exemples, listes de choix, historique. On ne demande jamais de taper un symbole sans aide. | Nielsen 6. | P2 |
| D5 | Valeurs par défaut sensées : un tri utile, une période d'un an, les plus grosses capitalisations d'abord. | Charge minimale. | P3 |
| D6 | Pas d'information répétée sans raison sur un même écran. Chaque élément affiché sert une tâche. | Nielsen 8 ; Tufte. | P3 |
| D7 | Raccourcis pour les habitués (touche « / » pour chercher, flèches dans les listes), sans gêner les débutants. | Shneiderman 2 ; Bastien & Scapin, flexibilité. | P3 |

### E. Contrôle explicite et liberté

*Sources : Bastien & Scapin (contrôle explicite) ; Nielsen 3 ; Shneiderman 6 et 7 ; WCAG 3.2.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| E1 | Rien ne change de contexte sans action explicite : pas de navigation au simple focus, pas de rechargement en tapant. | WCAG 3.2.1 et 3.2.2. | P1 |
| E2 | Toute action est réversible depuis le même endroit (suivre et ne plus suivre, ajouter et retirer), ou confirmée si elle ne l'est pas (passer un ordre, réinitialiser le portefeuille). | Shneiderman 6. | P1 |
| E3 | L'utilisateur garde la main sur le tri, les filtres et l'affichage, et peut tout réinitialiser en un clic. | Contrôlabilité (ISO 9241-110). | P2 |
| E4 | Les liens qui ouvrent un nouvel onglet ou quittent le site l'annoncent (icône ↗ et texte pour les lecteurs d'écran). | WCAG 3.2.5 (AAA) ; Opquast. | P3 |
| E5 | Les préférences d'affichage (onglet, période, vue) sont retenues quand c'est attendu, et jamais au point de surprendre. | Prise en compte de l'expérience. | P3 |

### F. Gestion des erreurs

*Sources : Bastien & Scapin (protection, qualité des messages, correction) ; Nielsen 5 et 9 ; WCAG 3.3.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| F1 | Prévenir plutôt que corriger : bornes sur les champs, bouton désactivé tant que la saisie est invalide, avec la raison. | Nielsen 5. | P2 |
| F2 | Un message d'erreur dit, en français courant, ce qui s'est passé et quoi faire. Jamais de code brut seul. | WCAG 3.3.1 et 3.3.3. | P1 |
| F3 | L'erreur s'affiche près de sa cause (sous le champ) et la saisie est conservée. | Bastien & Scapin, correction. | P2 |
| F4 | Une page sans résultat ou introuvable propose une sortie : élargir la recherche, effacer les filtres, retourner au catalogue. | Nielsen 9. | P2 |

### G. Homogénéité et cohérence

*Sources : Bastien & Scapin (homogénéité) ; Nielsen 4 ; Shneiderman 1 ; WCAG 3.2.4.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| G1 | Un même composant a partout le même aspect et le même comportement (boutons Suivre et Comparer, onglets, tableaux, cartes). | Inventaire des composants. | P2 |
| G2 | Un même concept porte partout le même nom : « Ma liste », « Comparer », « Variation ». | WCAG 3.2.4 ; glossaire ci-dessous. | P2 |
| G3 | La langue de la page est déclarée (`lang="fr"`). Les contenus en anglais (articles, descriptions Yahoo) sont marqués `lang="en"`. | WCAG 3.1.1 et 3.1.2. | P2 |
| G4 | Une seule façon de vouvoyer, une seule ponctuation : espaces insécables avant « : ; ! ? », guillemets « », apostrophe typographique ’. | Typographie française. | P3 |

### H. Signifiance des codes et des dénominations

*Sources : Bastien & Scapin (signifiance, compatibilité) ; Nielsen 2 ; Norman (signifiants) ; WCAG 1.4.1.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| H1 | Le vocabulaire est celui de l'utilisateur. Un terme technique (PER, ROE, VIX, capitalisation) est expliqué sur place, au survol ou au focus. | Nielsen 2. | P2 |
| H2 | Une icône seule n'est pas comprise de tous : elle est accompagnée d'un texte, ou d'une infobulle et d'un nom accessible. Une icône a toujours le même sens. | NN/g, *icon usability*. | P2 |
| H3 | Une couleur n'est jamais le seul porteur d'information : hausse et baisse ont un signe, les séries d'un graphique ont une légende nommée, et un état sélectionné a une forme. | WCAG 1.4.1 ; daltonisme. | P1 |
| H4 | Ce qui est cliquable en a l'air : lien distinct du texte (couleur et soulignement au survol), ligne cliquable avec curseur main et survol, bouton avec bord ou fond. Ce qui ne l'est pas n'en a pas l'air. | Norman, affordances. | P2 |

### I. Clavier et technologies d'assistance

*Sources : WCAG 2.1, 2.4, 4.1 ; RGAA.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| I1 | Tout se fait au clavier : liens, boutons, onglets, tri, filtres, cases, fermeture des fenêtres. | WCAG 2.1.1 ; parcours au Tab. | P1 |
| I2 | Le focus est toujours visible, avec un contraste d'au moins 3:1 (contour de 2 px). | WCAG 2.4.7 et 2.4.13. | P1 |
| I3 | L'ordre du focus suit l'ordre visuel. | WCAG 2.4.3. | P2 |
| I4 | Un élément qui reçoit le focus n'est pas caché par l'en-tête collant ou le bandeau « À comparer ». | WCAG 2.4.11. | P2 |
| I5 | Chaque contrôle a un nom, un rôle et un état exposés : boutons-icônes nommés, champs étiquetés, tableaux avec en-têtes. | WCAG 4.1.2 et 1.3.1. | P1 |
| I6 | Les animations respectent `prefers-reduced-motion`. | WCAG 2.3.3. | P3 |

### J. Visualisation de données

*Sources : Tufte ; Cleveland & McGill ; Few ; Brewer ; WCAG 1.1.1.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| J1 | Un graphique a un titre qui dit ce qu'il montre, des axes gradués avec leur unité, et une période explicite. | Autodescription. | P2 |
| J2 | La légende est au plus près des données, et nomme les séries par le nom de l'action, pas seulement le symbole. | Charge de mémoire. | P2 |
| J3 | Au survol, la valeur exacte et la date s'affichent. | Précision. | P2 |
| J4 | Encodage le plus précis disponible pour la question posée : position et longueur pour comparer des valeurs, la couleur seulement en complément. | Cleveland & McGill. | P3 |
| J5 | Palette divergente centrée sur zéro pour les variations, et distinguable par les daltoniens. | Brewer. | P2 |
| J6 | Pas d'encre inutile : quadrillage léger, pas d'ombres ni de 3D. | Tufte. | P3 |
| J7 | Un équivalent textuel existe pour l'information essentielle du graphique : résumé chiffré à côté (« −37,3 % sur 1 an ») ou tableau. | WCAG 1.1.1. | P2 |

### K. Mise en page et compatibilité (ordinateur)

*Sources : WCAG 1.4.4 et 1.4.10 ; Core Web Vitals ; Bastien & Scapin (compatibilité).*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| K1 | Aucun défilement horizontal de la page entre 1280 et 1920 px de large. Un tableau large défile dans son propre cadre. | Mesure de `scrollWidth`. | P1 |
| K2 | Le site reste utilisable avec un zoom à 200 %. | WCAG 1.4.4. | P2 |
| K3 | Le contenu ne s'étire pas sans limite sur grand écran : largeur maximale du contenu, et des colonnes de texte bornées. | Lecture (B4). | P3 |
| K4 | Les éléments collants (en-tête, bandeau) occupent moins de 20 % de la hauteur de la fenêtre. | Mesure. | P2 |
| K5 | Le contenu principal s'affiche en moins de 2,5 s, et une page chargée ne réagit pas en plus de 200 ms à une interaction. | Core Web Vitals (LCP, INP). | P3 |

### L. Confiance et engagement

*Sources : ISO 9241-110 (engagement) ; Fogg (2003), crédibilité web ; Opquast.*

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| L1 | Les sources des données et leurs limites sont affichées (Massive, Yahoo, BCE ; différé de 15 min ; pas un conseil en investissement). | Fogg. | P1 |
| L2 | L'argent fictif est toujours désigné comme tel près de chaque montant du portefeuille et de chaque ordre. | Prévention des méprises. | P1 |
| L3 | Aucun motif trompeur : pas d'urgence artificielle, pas de case précochée, pas de bouton de refus déguisé. | Éthique (Gray et al., 2018). | P1 |

### M. Mobile et tactile

*S'applique aux écrans de moins de 768 px de large, en plus des familles A à L, qui restent
valables. Référence : 375 × 812 ; vérifié de 320 à 430 px.*

*Sources :*
- Hoober (2013) : observation de 1 333 personnes dans la rue ; 49 % tiennent leur téléphone d'une
  seule main, et le pouce atteint mal le haut de l'écran.
- Parhi, Karlson & Bederson (2006) : les erreurs de toucher chutent à partir de cibles d'environ
  9,6 mm.
- Apple Human Interface Guidelines (44 × 44 pt), Material Design (48 × 48 dp), WCAG 2.5.5 (44 px,
  niveau AAA).
- Nielsen Norman Group : Budiu (2015) sur l'écran mobile, Pernice & Budiu (2016) sur la
  navigation cachée, qui réduit nettement sa découverte.
- Wroblewski (2011), *Mobile First*.
- WCAG 2.2 : 1.3.4 (orientation), 1.4.10 (reflow à 320 px), 2.5.1 (gestes simples),
  2.5.7 (alternatives au glisser).

| Id | Règle | Vérification | Priorité |
|---|---|---|---|
| M1 | Aucune page ne défile horizontalement à 320 px. Un tableau ou une rangée large défile dans son propre cadre, avec un indice visible qu'il continue (bord estompé, élément coupé). | WCAG 1.4.10 ; mesure de `scrollWidth` à 320, 360, 375, 390 et 430 px. | P1 |
| M2 | Cibles tactiles d'au moins 44 × 44 px pour les actions principales et fréquentes, 24 px au strict minimum pour les autres, avec 8 px d'écart entre deux cibles voisines. | Apple, Material ; Parhi et al. (2006) ; script. | P1 |
| M3 | Les sections principales restent visibles sans ouvrir de menu, ou au plus à un geste. La page courante est visible dans la navigation. | Pernice & Budiu (2016). | P2 |
| M4 | Les actions fréquentes sont à portée de pouce (moitié basse de l'écran ou barre fixe en bas), les actions destructrices loin des zones de passage. | Hoober (2013). | P3 |
| M5 | Le contenu propre à la page apparaît dans le premier écran : l'en-tête collant et les bandeaux occupent moins de 25 % de la hauteur. | Budiu (2015) ; mesure. | P2 |
| M6 | Texte courant d'au moins 15 px, et champs de saisie à 16 px au moins, sinon iOS zoome la page à la saisie. | Apple HIG ; comportement de Safari iOS. | P2 |
| M7 | Le bon clavier s'ouvre : `inputmode="decimal"` pour une quantité ou un prix, `type="search"` et `enterkeyhint="search"` pour une recherche ; pas de correction automatique sur un symbole. | Material ; WHATWG HTML. | P3 |
| M8 | Rien ne dépend du survol : toute information affichée au survol est aussi accessible d'un toucher (infobulles, valeurs des graphiques, noms tronqués). | Pas de survol sur écran tactile. | P1 |
| M9 | Toute action faite en glissant (graphiques, rangées) a une alternative par simple toucher : boutons, flèches. | WCAG 2.5.1 et 2.5.7. | P2 |
| M10 | Les tableaux ne gardent que les colonnes utiles à la décision sur petit écran. Le reste est accessible sur la page de détail. | Densité informationnelle (Bastien & Scapin). | P2 |
| M11 | Les éléments fixés (en-tête, bandeau « À comparer ») ne masquent pas le contenu ni les champs quand le clavier virtuel est ouvert, et respectent les zones sûres (encoche, barre d'accueil). | `env(safe-area-inset-*)` ; WCAG 2.4.11. | P2 |
| M12 | L'affichage fonctionne en portrait comme en paysage. | WCAG 1.3.4. | P2 |
| M13 | Le premier affichage reste rapide sur réseau mobile : pas de bloc lourd au-dessus de la ligne de flottaison qui retarde le contenu. | Core Web Vitals (LCP < 2,5 s). | P3 |
| M14 | Les filtres et options volumineux sont repliables, et repliés par défaut s'ils repoussent les résultats sous le premier écran. | Divulgation progressive (Nielsen, 2006). | P2 |

## 3. Glossaire du site

Pour respecter G2, voici les termes à employer partout :

| Terme employé | À éviter | Sens |
|---|---|---|
| Ma liste | Suivies, watchlist, favoris (pour la liste entière) | Les actions que l'utilisateur suit. |
| Suivre / Ne plus suivre | Ajouter aux favoris, retirer | Ajouter une action à Ma liste, ou l'en retirer. |
| Favori (étoile) | Épingle | Une action de Ma liste mise en avant sur l'accueil. |
| Comparer, comparateur | Benchmark | La page qui met des actions côte à côte. |
| Variation | Change, évolution du jour | Variation en % depuis la clôture précédente. |
| Cours | Prix, close | Dernier prix connu, en euros. |
| Prix local | Prix en devise | Le cours dans la devise de cotation. |
| Capitalisation | Market cap | Valeur boursière totale de l'entreprise. |
| Portefeuille, argent fictif | Compte, cash | Le portefeuille d'entraînement, doté de 10 000 € fictifs. |

## 4. Méthode d'audit

1. **Inspection heuristique** de chaque page avec la grille ci-dessus, à 1440 × 900, puis à 1280 × 800 et
   1920 × 1080, comme le recommandent Nielsen et Molich (1990) : plusieurs passages, de
   préférence à quelques jours d'écart, chacun trouvant des problèmes que l'autre a manqués.
2. **Mesures outillées**, par un script lancé dans la page : contrastes réels de chaque texte
   visible, taille des cibles cliquables, hiérarchie des titres, contrôles sans nom accessible,
   défilement horizontal.
3. **Parcours au clavier seul** : de l'arrivée sur l'accueil jusqu'à la comparaison de deux
   actions, sans souris.
4. **Parcours de tâches** d'un nouveau visiteur : trouver une action par son nom, comprendre sa
   performance sur un an, la comparer à une concurrente, la suivre, passer un ordre fictif.
5. **Sur mobile**, les mêmes mesures à 320, 360, 375, 390 et 430 px de large, puis la
   lecture de chaque page au pouce : ce qui est atteignable, ce qui demande un survol, ce que
   cachent les éléments fixés.
6. Chaque écart est noté dans la grille (section 5) avec sa priorité, corrigé, puis revérifié.

## 5. Grille d'audit

La grille est remplie à chaque passage. ✓ : respecté. ✗ : écart à corriger. — : sans objet.

*Voir les rapports d'audit : [ordinateur](audit-ergonomie.md) et [mobile](audit-ergonomie-mobile.md).*

## Références

- Bastien, J. M. C., & Scapin, D. L. (1993). *Ergonomic criteria for the evaluation of
  human-computer interfaces* (Rapport technique n° 156). INRIA.
- Bastien, J. M. C., & Scapin, D. L. (1995). Evaluating a user interface with ergonomic criteria.
  *International Journal of Human-Computer Interaction*, 7(2), 105-121.
- Birch, J. (2012). Worldwide prevalence of red-green color deficiency. *Journal of the Optical
  Society of America A*, 29(3), 313-320.
- Brewer, C. A., Hatchard, G. W., & Harrower, M. A. (2003). ColorBrewer in print. *Cartography
  and Geographic Information Science*, 30(1), 5-32.
- Bringhurst, R. (1992). *The Elements of Typographic Style*. Hartley & Marks.
- Card, S. K., Robertson, G. G., & Mackinlay, J. D. (1991). The information visualizer.
  *Proceedings of CHI '91*, 181-188.
- Cleveland, W. S., & McGill, R. (1984). Graphical perception. *Journal of the American
  Statistical Association*, 79(387), 531-554.
- Cowan, N. (2001). The magical number 4 in short-term memory. *Behavioral and Brain Sciences*,
  24(1), 87-114.
- Doherty, W. J., & Thadani, A. J. (1982). *The economic value of rapid response time*. IBM.
- Dyson, M. C. (2004). How physical text layout affects reading from screen. *Behaviour &
  Information Technology*, 23(6), 377-393.
- Few, S. (2006). *Information Dashboard Design*. O'Reilly.
- Fitts, P. M. (1954). The information capacity of the human motor system in controlling the
  amplitude of movement. *Journal of Experimental Psychology*, 47(6), 381-391.
- Fogg, B. J. (2003). *Persuasive Technology*. Morgan Kaufmann.
- Gray, C. M., Kou, Y., Battles, B., Hoggatt, J., & Toombs, A. L. (2018). The dark (patterns)
  side of UX design. *Proceedings of CHI '18*.
- Hick, W. E. (1952). On the rate of gain of information. *Quarterly Journal of Experimental
  Psychology*, 4(1), 11-26.
- ISO 9241-11:2018. *Ergonomie de l'interaction homme-système : utilisabilité, définitions et
  concepts*.
- ISO 9241-110:2020. *Ergonomie de l'interaction homme-système : principes d'interaction*.
- Miller, G. A. (1956). The magical number seven, plus or minus two. *Psychological Review*,
  63(2), 81-97.
- Miller, R. B. (1968). Response time in man-computer conversational transactions. *AFIPS Fall
  Joint Computer Conference*, 267-277.
- Nielsen, J. (1993). *Usability Engineering*. Academic Press.
- Nielsen, J. (1994). Enhancing the explanatory power of usability heuristics. *Proceedings of
  CHI '94*, 152-158.
- Nielsen, J. (2006). F-shaped pattern for reading web content. Nielsen Norman Group.
- Nielsen, J., & Molich, R. (1990). Heuristic evaluation of user interfaces. *Proceedings of
  CHI '90*, 249-256.
- Norman, D. A. (2013). *The Design of Everyday Things* (édition révisée). Basic Books.
- Pernice, K. (2017). F-shaped pattern of reading on the web: misunderstood, but still relevant.
  Nielsen Norman Group.
- Shneiderman, B., Plaisant, C., Cohen, M., Jacobs, S., & Elmqvist, N. (2016). *Designing the
  User Interface* (6ᵉ éd.). Pearson.
- Tinker, M. A. (1963). *Legibility of Print*. Iowa State University Press.
- Tufte, E. R. (1983). *The Visual Display of Quantitative Information*. Graphics Press.
- W3C (2023). *Web Content Accessibility Guidelines (WCAG) 2.2*.
- DINUM (2021). *Référentiel général d'amélioration de l'accessibilité (RGAA) 4.1*.
- Wertheimer, M. (1923). Untersuchungen zur Lehre von der Gestalt II. *Psychologische
  Forschung*, 4, 301-350.
- Budiu, R. (2015). Mobile User Experience: limitations and strengths. Nielsen Norman Group.
- Hoober, S. (2013). How do users really hold mobile devices? *UXmatters*.
- Parhi, P., Karlson, A. K., & Bederson, B. B. (2006). Target size study for one-handed thumb use
  on small touchscreen devices. *Proceedings of MobileHCI '06*, 203-210.
- Pernice, K., & Budiu, R. (2016). Hamburger menus and hidden navigation hurt UX metrics. Nielsen
  Norman Group.
- Wroblewski, L. (2011). *Mobile First*. A Book Apart.
