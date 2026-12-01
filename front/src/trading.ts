import type { OrderSide, OrderStatus, OrderType } from './api'

export const SIDE_LABEL: Record<OrderSide, string> = { buy: 'Achat', sell: 'Vente' }

export const TYPE_LABEL: Record<OrderType, string> = {
  market: 'Au marché',
  limit: 'À cours limité',
  stop: 'Stop-loss',
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'En attente',
  filled: 'Exécuté',
  cancelled: 'Annulé',
  rejected: 'Refusé',
}

/** How each order type fills, in the order form's own words. */
export const TYPE_HELP: Record<OrderType, string> = {
  market: "Exécuté au cours d'ouverture de la prochaine séance.",
  limit:
    'Exécuté dès que le cours atteint ton prix (ou mieux, si la séance ouvre déjà au-delà).',
  stop: "Vendu dès que le cours descend jusqu'à ton seuil (à l'ouverture si elle est déjà en dessous).",
}

export const DISCLAIMER =
  'Simulation avec de l’argent fictif : pas un conseil en investissement. Valorisation aux ' +
  'cours différés jusqu’à 15 min pendant les séances, ordres exécutés sur les cours ' +
  'journaliers, dividendes non comptés.'
