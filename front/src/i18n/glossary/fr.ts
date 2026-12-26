/**
 * The glossary: every term a beginner meets on the site, explained in one or two plain
 * sentences. French is the reference: the other languages must have the same terms.
 */
export const fr = {
  stock: {
    term: 'Action',
    text: 'Une part d’une entreprise. En l’achetant, vous devenez un petit propriétaire de l’entreprise : sa valeur monte ou baisse avec ce que les investisseurs pensent de son avenir.',
  },
  price: {
    term: 'Cours',
    text: 'Le prix auquel une action s’échange en ce moment, fixé par l’offre et la demande des acheteurs et des vendeurs.',
  },
  close: {
    term: 'Cours de clôture',
    text: 'Le dernier prix d’une séance, quand la bourse ferme. C’est le prix de référence du jour.',
  },
  change: {
    term: 'Variation',
    text: 'L’évolution du cours depuis la clôture de la séance précédente, en pourcentage. +2 % : l’action vaut 2 % de plus qu’hier soir.',
  },
  session: {
    term: 'Séance',
    text: 'Une journée de cotation, de l’ouverture à la fermeture de la bourse (de 9 h à 17 h 30 à Paris, de 15 h 30 à 22 h heure de Paris à New York).',
  },
  preMarket: {
    term: 'Pré-ouverture',
    text: 'Le moment avant l’ouverture officielle d’une bourse, où quelques échanges ont déjà lieu. Les cours y bougent avec peu de volume.',
  },
  delayed: {
    term: 'Cours différé',
    text: 'Un cours affiché avec un retard (ici jusqu’à 15 minutes). Les cours en temps réel sont payants : le différé suffit pour apprendre.',
  },
  volume: {
    term: 'Volume',
    text: 'Le nombre d’actions échangées pendant une séance. Un gros volume montre que beaucoup d’investisseurs s’intéressent à l’action ce jour-là.',
  },
  marketCap: {
    term: 'Capitalisation',
    text: 'La valeur en bourse de toute l’entreprise : le cours multiplié par le nombre d’actions. Elle sert à comparer la taille des entreprises.',
  },
  enterpriseValue: {
    term: 'Valeur d’entreprise',
    text: 'La capitalisation, plus les dettes, moins la trésorerie : ce qu’il faudrait payer pour racheter toute l’entreprise.',
  },
  pe: {
    term: 'PER (cours / bénéfice)',
    text: 'Le cours divisé par le bénéfice par action des 12 derniers mois. Un PER de 20 : vous payez 20 ans de bénéfices actuels. Élevé, il signale que le marché attend une forte croissance.',
  },
  forwardPe: {
    term: 'PER prévisionnel',
    text: 'Le même calcul que le PER, mais avec le bénéfice attendu par les analystes pour les 12 prochains mois.',
  },
  eps: {
    term: 'Bénéfice par action (BPA)',
    text: 'Le bénéfice de l’entreprise sur 12 mois divisé par son nombre d’actions : la part du bénéfice qui revient à chaque action.',
  },
  priceToBook: {
    term: 'Prix / valeur comptable',
    text: 'Le cours comparé à ce que l’entreprise possède, une fois ses dettes payées. Sous 1, la bourse la valorise moins que ses actifs.',
  },
  margin: {
    term: 'Marge bénéficiaire',
    text: 'La part du chiffre d’affaires qui reste en bénéfice. 20 % : sur 100 € de ventes, l’entreprise gagne 20 €.',
  },
  roe: {
    term: 'Rentabilité des capitaux propres (ROE)',
    text: 'Le bénéfice comparé à l’argent apporté par les actionnaires. Il mesure si l’entreprise utilise bien cet argent.',
  },
  debtToEquity: {
    term: 'Dette / fonds propres',
    text: 'Les dettes comparées à l’argent des actionnaires. Plus il est élevé, plus l’entreprise est endettée et sensible à une mauvaise passe.',
  },
  dividendYield: {
    term: 'Rendement du dividende',
    text: 'Le dividende annuel (la part du bénéfice versée aux actionnaires) divisé par le cours. 3 % : 3 € par an pour 100 € investis.',
  },
  range52: {
    term: 'Plus haut / plus bas sur 1 an',
    text: 'Le cours le plus élevé et le plus bas des 12 derniers mois. Ils montrent où se situe le cours actuel dans sa fourchette récente.',
  },
  volatility: {
    term: 'Volatilité',
    text: 'L’ampleur habituelle des variations d’un cours. Une action très volatile peut beaucoup monter ou beaucoup baisser en peu de temps : c’est une mesure du risque, ni bonne ni mauvaise.',
  },
  candle: {
    term: 'Chandelier (bougie)',
    text: 'Une façon de dessiner une séance : le corps va du cours d’ouverture au cours de clôture (vert si le cours a monté, rouge s’il a baissé), les traits fins montrent le plus haut et le plus bas.',
  },
  sector: {
    term: 'Secteur',
    text: 'Le domaine d’activité d’une entreprise (technologie, santé, énergie…). Les actions d’un même secteur réagissent souvent aux mêmes nouvelles.',
  },
  index: {
    term: 'Indice boursier',
    text: 'Un panier d’actions qui résume un marché : le S&P 500 suit les 500 plus grandes entreprises américaines, le CAC 40 les 40 plus grandes françaises.',
  },
  vix: {
    term: 'VIX',
    text: 'L’« indice de la peur » : la volatilité que les investisseurs attendent sur le S&P 500 dans les 30 prochains jours. Au-dessus de 30, le marché est nerveux.',
  },
  adr: {
    term: 'Certificat américain (ADR)',
    text: 'Un titre coté à New York qui représente des actions d’une entreprise étrangère (TSM pour TSMC, à Taïwan). Il permet d’acheter cette entreprise en dollars.',
  },
  crypto: {
    term: 'Cryptomonnaie',
    text: 'Une monnaie numérique échangée sur internet sans banque centrale (Bitcoin, Ether…). Elle s’échange 24 h/24, 7 j/7, et son cours varie beaucoup plus que celui d’une action.',
  },
  stablecoin: {
    term: 'Stablecoin',
    text: 'Une cryptomonnaie conçue pour garder une valeur fixe, en général 1 dollar. Elle sert à garder de l’argent sans quitter le monde des cryptos.',
  },
  etf: {
    term: 'ETF',
    text: 'Un fonds qui s’achète en bourse comme une action et contient des dizaines ou des milliers de titres d’un coup, le plus souvent ceux d’un indice comme le CAC 40.',
  },
  expenseRatio: {
    term: 'Frais courants',
    text: 'Ce que le gestionnaire d’un ETF prélève chaque année, déjà déduit de son cours. 0,20 % : 2 € par an pour 1 000 € investis.',
  },
  leverage: {
    term: 'Effet de levier',
    text: 'Un ETF à levier 2x vise deux fois la variation de l’indice chaque jour, un ETF inverse son contraire. Les pertes sont amplifiées elles aussi, et sur plusieurs jours le résultat s’écarte de l’indice.',
  },
  marketOrder: {
    term: 'Ordre au marché',
    text: 'Un ordre d’achat ou de vente sans prix fixé : il s’exécute au prochain cours disponible. Il passe toujours, mais vous ne choisissez pas le prix.',
  },
  limitOrder: {
    term: 'Ordre à cours limité',
    text: 'Un ordre avec un prix maximum à l’achat ou minimum à la vente. Vous maîtrisez le prix, mais l’ordre peut ne jamais s’exécuter si le cours ne l’atteint pas.',
  },
  stopLoss: {
    term: 'Stop-loss',
    text: 'Un ordre de vente automatique si le cours descend jusqu’à un seuil choisi. Il sert à limiter une perte sans surveiller l’écran.',
  },
  costBasis: {
    term: 'Prix de revient',
    text: 'Le prix moyen payé pour une action que vous détenez. Vous gagnez de l’argent si le cours passe au-dessus.',
  },
  pnl: {
    term: 'Plus-value / moins-value',
    text: 'Ce que vous gagnez (plus-value) ou perdez (moins-value) : la différence entre la valeur actuelle de vos actions et ce que vous les avez payées.',
  },
  realized: {
    term: 'Plus-value réalisée',
    text: 'Un gain ou une perte devenu définitif parce que vous avez vendu. Tant que vous gardez l’action, le gain reste « latent » et peut encore changer.',
  },
  weight: {
    term: 'Poids',
    text: 'La part d’une position dans la valeur totale du portefeuille. Une position qui pèse 50 % fait beaucoup bouger tout le portefeuille.',
  },
  cash: {
    term: 'Liquidités',
    text: 'L’argent du portefeuille qui n’est pas investi. Une partie peut être réservée par des ordres d’achat en attente.',
  },
  points: {
    term: 'Point de pourcentage',
    text: 'L’écart entre deux pourcentages. Passer de 5 % à 8 %, c’est 3 points de plus (et non 3 % de plus).',
  },
  diversification: {
    term: 'Diversification',
    text: 'Répartir son argent entre plusieurs actions, secteurs et pays, pour qu’une mauvaise nouvelle sur l’une ne pèse pas sur tout le portefeuille.',
  },
  fees: {
    term: 'Frais de courtage',
    text: 'Ce que le courtier prend sur chaque ordre. Ici, ils sont simulés : 0,1 % du montant (1 € minimum) pour une action, 0,25 % pour une cryptomonnaie. Acheter et revendre souvent les fait vite grimper.',
  },
  takeProfit: {
    term: 'Prise de bénéfice',
    text: 'Vendre quand le cours atteint un objectif fixé à l’avance, pour encaisser le gain. Sur le site, c’est un ordre de vente à cours limité au-dessus du cours actuel.',
  },
  winRate: {
    term: 'Taux de réussite',
    text: 'La part de vos ventes faites avec un gain. Un taux de 40 % peut suffire si vos gains moyens sont bien plus grands que vos pertes moyennes.',
  },
} satisfies Record<string, { term: string; text: string }>

export type TermId = keyof typeof fr
export type Glossary = Record<TermId, { term: string; text: string }>
