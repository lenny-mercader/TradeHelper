/** TradingView's name for a Yahoo symbol, to open the same chart there (no account needed). */
const EXCHANGES: Record<string, string> = {
  PA: 'EURONEXT',
  AS: 'EURONEXT',
  BR: 'EURONEXT',
  LS: 'EURONEXT',
  DE: 'XETR',
  F: 'FWB',
  MI: 'MIL',
  MC: 'BME',
  L: 'LSE',
  SW: 'SIX',
  ST: 'OMXSTO',
  CO: 'OMXCOP',
  HE: 'OMXHEX',
  OL: 'OSL',
  TO: 'TSX',
  AX: 'ASX',
  HK: 'HKEX',
  T: 'TSE',
  KS: 'KRX',
  TW: 'TWSE',
}

export function tradingViewSymbol(symbol: string): string {
  const crypto = symbol.match(/^([A-Z0-9]+)-(USD|EUR)$/)
  if (crypto) return `CRYPTO:${crypto[1]}${crypto[2]}`
  const dot = symbol.lastIndexOf('.')
  if (dot < 0) return symbol // US listings: TradingView finds them by ticker alone
  const exchange = EXCHANGES[symbol.slice(dot + 1)]
  const ticker = symbol.slice(0, dot).replace('-', '_')
  return exchange ? `${exchange}:${ticker}` : ticker
}

export const tradingViewUrl = (symbol: string) =>
  `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tradingViewSymbol(symbol))}`
