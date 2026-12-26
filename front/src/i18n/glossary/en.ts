import type { Glossary } from './fr'

export const en: Glossary = {
  stock: {
    term: 'Share',
    text: 'A piece of a company. Buying one makes you a small owner of the company: its value rises or falls with what investors think of its future.',
  },
  price: {
    term: 'Price',
    text: 'What a share trades for right now, set by the supply and demand of buyers and sellers.',
  },
  close: {
    term: 'Closing price',
    text: 'The last price of a session, when the exchange closes. It is the day’s reference price.',
  },
  change: {
    term: 'Change',
    text: 'How the price moved since the previous session’s close, in percent. +2%: the share is worth 2% more than last night.',
  },
  session: {
    term: 'Session',
    text: 'One trading day, from the exchange’s opening to its close (9:00 to 17:30 in Paris, 9:30 to 16:00 in New York, local time).',
  },
  preMarket: {
    term: 'Pre-market',
    text: 'The time before an exchange officially opens, when some trades already happen. Prices move there on little volume.',
  },
  delayed: {
    term: 'Delayed price',
    text: 'A price shown with a lag (here up to 15 minutes). Real-time prices cost money: delayed ones are enough to learn.',
  },
  volume: {
    term: 'Volume',
    text: 'The number of shares traded in a session. High volume shows that many investors cared about the stock that day.',
  },
  marketCap: {
    term: 'Market cap',
    text: 'What the whole company is worth on the market: the price times the number of shares. It is how companies’ sizes are compared.',
  },
  enterpriseValue: {
    term: 'Enterprise value',
    text: 'The market cap, plus debts, minus cash: what it would cost to buy the whole company.',
  },
  pe: {
    term: 'P/E (price / earnings)',
    text: 'The price divided by the last 12 months’ earnings per share. A P/E of 20: you pay 20 years of current earnings. A high one means the market expects strong growth.',
  },
  forwardPe: {
    term: 'Forward P/E',
    text: 'The same as the P/E, with the earnings analysts expect over the next 12 months.',
  },
  eps: {
    term: 'Earnings per share (EPS)',
    text: 'The company’s profit over 12 months divided by its number of shares: each share’s part of the profit.',
  },
  priceToBook: {
    term: 'Price to book',
    text: 'The price compared to what the company owns once its debts are paid. Below 1, the market values it at less than its assets.',
  },
  margin: {
    term: 'Profit margin',
    text: 'The part of revenue left as profit. 20%: out of 100 of sales, the company earns 20.',
  },
  roe: {
    term: 'Return on equity (ROE)',
    text: 'Profit compared to the money shareholders put in. It shows whether the company makes good use of that money.',
  },
  debtToEquity: {
    term: 'Debt to equity',
    text: 'Debts compared to shareholders’ money. The higher it is, the more indebted the company and the more a bad patch would hurt.',
  },
  dividendYield: {
    term: 'Dividend yield',
    text: 'The yearly dividend (the part of profit paid to shareholders) divided by the price. 3%: 3 a year for 100 invested.',
  },
  range52: {
    term: '1-year high / low',
    text: 'The highest and lowest price of the last 12 months. They show where today’s price sits in its recent range.',
  },
  volatility: {
    term: 'Volatility',
    text: 'The usual size of a price’s moves. A very volatile stock can rise or fall a lot in little time: it measures risk, neither good nor bad.',
  },
  candle: {
    term: 'Candlestick',
    text: 'A way to draw a session: the body runs from the opening to the closing price (green if the price rose, red if it fell), the thin lines show the high and the low.',
  },
  sector: {
    term: 'Sector',
    text: 'A company’s line of business (technology, healthcare, energy…). Stocks of one sector often react to the same news.',
  },
  index: {
    term: 'Stock index',
    text: 'A basket of shares that sums up a market: the S&P 500 follows the 500 largest US companies, the CAC 40 the 40 largest French ones.',
  },
  vix: {
    term: 'VIX',
    text: 'The “fear index”: the volatility investors expect from the S&P 500 over the next 30 days. Above 30, the market is nervous.',
  },
  adr: {
    term: 'American depositary receipt (ADR)',
    text: 'A security listed in New York that stands for shares of a foreign company (TSM for Taiwan’s TSMC). It lets you buy that company in dollars.',
  },
  crypto: {
    term: 'Cryptocurrency',
    text: 'A digital currency traded online without a central bank (Bitcoin, Ether…). It trades around the clock, every day, and moves far more than a share.',
  },
  stablecoin: {
    term: 'Stablecoin',
    text: 'A cryptocurrency built to keep a fixed value, usually 1 dollar. It holds money without leaving the crypto world.',
  },
  etf: {
    term: 'ETF',
    text: 'A fund bought on an exchange like a stock, holding dozens or thousands of securities at once, most often those of an index such as the S&P 500.',
  },
  expenseRatio: {
    term: 'Ongoing fee',
    text: 'What an ETF’s manager takes each year, already deducted from its price. 0.20%: €2 a year per €1,000 invested.',
  },
  leverage: {
    term: 'Leverage',
    text: 'A 2x leveraged ETF aims for twice the index’s move each day, an inverse ETF for the opposite. Losses are amplified too, and over several days the result drifts away from the index.',
  },
  marketOrder: {
    term: 'Market order',
    text: 'An order to buy or sell with no set price: it fills at the next available price. It always goes through, but you don’t choose the price.',
  },
  limitOrder: {
    term: 'Limit order',
    text: 'An order with a highest buying or lowest selling price. You control the price, but the order may never fill if the price doesn’t reach it.',
  },
  stopLoss: {
    term: 'Stop-loss',
    text: 'An automatic sell order if the price falls to a threshold you chose. It limits a loss without watching the screen.',
  },
  costBasis: {
    term: 'Cost basis',
    text: 'The average price paid for a share you hold. You make money if the price goes above it.',
  },
  pnl: {
    term: 'Gain / loss',
    text: 'What you make or lose: the difference between what your shares are worth now and what you paid for them.',
  },
  realized: {
    term: 'Realized gain',
    text: 'A gain or loss made final because you sold. While you keep the share, the gain is “unrealized” and can still change.',
  },
  weight: {
    term: 'Weight',
    text: 'A position’s part of the portfolio’s total value. A position weighing 50% moves the whole portfolio a lot.',
  },
  cash: {
    term: 'Cash',
    text: 'The portfolio’s money that is not invested. Part of it may be set aside by pending buy orders.',
  },
  points: {
    term: 'Percentage point',
    text: 'The gap between two percentages. Going from 5% to 8% is 3 points more (not 3% more).',
  },
  diversification: {
    term: 'Diversification',
    text: 'Spreading money over several stocks, sectors and countries, so that bad news about one doesn’t weigh on the whole portfolio.',
  },
  fees: {
    term: 'Brokerage fees',
    text: 'What the broker takes on each order. Here they are simulated: 0.1% of the amount (at least €1) for a stock, 0.25% for a cryptocurrency. Buying and selling often makes them add up fast.',
  },
  takeProfit: {
    term: 'Taking profit',
    text: 'Selling when the price reaches a target set in advance, to lock in the gain. On the site, it is a limit sell order above the current price.',
  },
  winRate: {
    term: 'Win rate',
    text: 'The share of your sells made at a gain. 40% can be enough if your average gains are much bigger than your average losses.',
  },
}
