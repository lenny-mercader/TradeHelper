import { expect, it } from 'vitest'
import { tradingViewSymbol } from './tradingview'

it('maps Yahoo symbols to TradingView', () => {
  expect(tradingViewSymbol('AAPL')).toBe('AAPL')
  expect(tradingViewSymbol('TTE.PA')).toBe('EURONEXT:TTE')
  expect(tradingViewSymbol('SXR8.DE')).toBe('XETR:SXR8')
  expect(tradingViewSymbol('BTC-USD')).toBe('CRYPTO:BTCUSD')
})
