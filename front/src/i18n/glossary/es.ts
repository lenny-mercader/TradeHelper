import type { Glossary } from './fr'

export const es: Glossary = {
  stock: {
    term: 'Acción',
    text: 'Una parte de una empresa. Al comprarla se convierte en un pequeño propietario: su valor sube o baja según lo que los inversores piensan de su futuro.',
  },
  price: {
    term: 'Cotización',
    text: 'El precio al que se negocia una acción en este momento, fijado por la oferta y la demanda de compradores y vendedores.',
  },
  close: {
    term: 'Precio de cierre',
    text: 'El último precio de una sesión, cuando cierra la bolsa. Es el precio de referencia del día.',
  },
  change: {
    term: 'Variación',
    text: 'La evolución del precio desde el cierre de la sesión anterior, en porcentaje. +2 %: la acción vale un 2 % más que anoche.',
  },
  session: {
    term: 'Sesión',
    text: 'Una jornada bursátil, de la apertura al cierre de la bolsa (de 9:00 a 17:30 en Madrid, de 9:30 a 16:00 hora local en Nueva York).',
  },
  preMarket: {
    term: 'Preapertura',
    text: 'El momento antes de la apertura oficial de una bolsa, en el que ya hay algunas operaciones. Los precios se mueven con poco volumen.',
  },
  delayed: {
    term: 'Precio diferido',
    text: 'Un precio mostrado con retraso (aquí hasta 15 minutos). Los precios en tiempo real son de pago: el diferido basta para aprender.',
  },
  volume: {
    term: 'Volumen',
    text: 'El número de acciones negociadas en una sesión. Un volumen alto muestra que muchos inversores se interesaron por la acción ese día.',
  },
  marketCap: {
    term: 'Capitalización',
    text: 'El valor en bolsa de toda la empresa: el precio por el número de acciones. Sirve para comparar el tamaño de las empresas.',
  },
  enterpriseValue: {
    term: 'Valor de empresa',
    text: 'La capitalización, más las deudas, menos la caja: lo que costaría comprar toda la empresa.',
  },
  pe: {
    term: 'PER (precio / beneficio)',
    text: 'El precio dividido por el beneficio por acción de los últimos 12 meses. Un PER de 20: paga 20 años de beneficios actuales. Alto, indica que el mercado espera un fuerte crecimiento.',
  },
  forwardPe: {
    term: 'PER previsto',
    text: 'El mismo cálculo que el PER, con el beneficio que los analistas esperan para los próximos 12 meses.',
  },
  eps: {
    term: 'Beneficio por acción (BPA)',
    text: 'El beneficio de la empresa en 12 meses dividido por su número de acciones: la parte del beneficio de cada acción.',
  },
  priceToBook: {
    term: 'Precio / valor contable',
    text: 'El precio comparado con lo que posee la empresa una vez pagadas sus deudas. Por debajo de 1, la bolsa la valora por menos que sus activos.',
  },
  margin: {
    term: 'Margen de beneficio',
    text: 'La parte de los ingresos que queda como beneficio. 20 %: de 100 de ventas, la empresa gana 20.',
  },
  roe: {
    term: 'Rentabilidad sobre fondos propios (ROE)',
    text: 'El beneficio comparado con el dinero aportado por los accionistas. Mide si la empresa usa bien ese dinero.',
  },
  debtToEquity: {
    term: 'Deuda / fondos propios',
    text: 'Las deudas comparadas con el dinero de los accionistas. Cuanto más alto, más endeudada está la empresa y más le afectaría una mala racha.',
  },
  dividendYield: {
    term: 'Rentabilidad por dividendo',
    text: 'El dividendo anual (la parte del beneficio pagada a los accionistas) dividido por el precio. 3 %: 3 al año por cada 100 invertidos.',
  },
  range52: {
    term: 'Máximo / mínimo de 1 año',
    text: 'El precio más alto y el más bajo de los últimos 12 meses. Muestran dónde está el precio actual dentro de su rango reciente.',
  },
  volatility: {
    term: 'Volatilidad',
    text: 'La amplitud habitual de los movimientos de un precio. Una acción muy volátil puede subir o bajar mucho en poco tiempo: mide el riesgo, no es ni buena ni mala.',
  },
  candle: {
    term: 'Vela',
    text: 'Una forma de dibujar una sesión: el cuerpo va del precio de apertura al de cierre (verde si subió, rojo si bajó), las líneas finas muestran el máximo y el mínimo.',
  },
  sector: {
    term: 'Sector',
    text: 'La actividad de una empresa (tecnología, salud, energía…). Las acciones de un mismo sector suelen reaccionar a las mismas noticias.',
  },
  index: {
    term: 'Índice bursátil',
    text: 'Una cesta de acciones que resume un mercado: el S&P 500 sigue a las 500 mayores empresas de EE. UU., el IBEX 35 a las 35 más negociadas de España.',
  },
  vix: {
    term: 'VIX',
    text: 'El «índice del miedo»: la volatilidad que los inversores esperan del S&P 500 en los próximos 30 días. Por encima de 30, el mercado está nervioso.',
  },
  adr: {
    term: 'Certificado estadounidense (ADR)',
    text: 'Un título cotizado en Nueva York que representa acciones de una empresa extranjera (TSM para TSMC, de Taiwán). Permite comprar esa empresa en dólares.',
  },
  crypto: {
    term: 'Criptomoneda',
    text: 'Una moneda digital negociada en internet sin banco central (Bitcoin, Ether…). Se negocia las 24 horas, todos los días, y varía mucho más que una acción.',
  },
  stablecoin: {
    term: 'Stablecoin',
    text: 'Una criptomoneda diseñada para mantener un valor fijo, normalmente 1 dólar. Sirve para guardar dinero sin salir del mundo cripto.',
  },
  etf: {
    term: 'ETF',
    text: 'Un fondo que se compra en bolsa como una acción y contiene decenas o miles de títulos a la vez, casi siempre los de un índice como el IBEX 35.',
  },
  expenseRatio: {
    term: 'Gastos corrientes',
    text: 'Lo que la gestora de un ETF cobra cada año, ya descontado de su precio. 0,20 %: 2 € al año por cada 1000 € invertidos.',
  },
  leverage: {
    term: 'Apalancamiento',
    text: 'Un ETF apalancado 2x busca el doble de la variación diaria del índice; uno inverso, lo contrario. Las pérdidas también se amplifican y, en varios días, el resultado se aleja del índice.',
  },
  marketOrder: {
    term: 'Orden a mercado',
    text: 'Una orden de compra o venta sin precio fijado: se ejecuta al siguiente precio disponible. Siempre se ejecuta, pero no elige el precio.',
  },
  limitOrder: {
    term: 'Orden limitada',
    text: 'Una orden con un precio máximo de compra o mínimo de venta. Controla el precio, pero la orden puede no ejecutarse nunca si el precio no lo alcanza.',
  },
  stopLoss: {
    term: 'Stop-loss',
    text: 'Una orden de venta automática si el precio baja hasta un umbral elegido. Sirve para limitar una pérdida sin vigilar la pantalla.',
  },
  costBasis: {
    term: 'Precio medio de compra',
    text: 'El precio medio pagado por una acción que posee. Gana dinero si el precio sube por encima.',
  },
  pnl: {
    term: 'Plusvalía / minusvalía',
    text: 'Lo que gana o pierde: la diferencia entre el valor actual de sus acciones y lo que pagó por ellas.',
  },
  realized: {
    term: 'Plusvalía realizada',
    text: 'Una ganancia o pérdida definitiva porque vendió. Mientras conserve la acción, la ganancia es «latente» y aún puede cambiar.',
  },
  weight: {
    term: 'Peso',
    text: 'La parte de una posición en el valor total de la cartera. Una posición que pesa el 50 % mueve mucho toda la cartera.',
  },
  cash: {
    term: 'Liquidez',
    text: 'El dinero de la cartera que no está invertido. Una parte puede estar reservada por órdenes de compra pendientes.',
  },
  points: {
    term: 'Punto porcentual',
    text: 'La diferencia entre dos porcentajes. Pasar del 5 % al 8 % son 3 puntos más (no un 3 % más).',
  },
  diversification: {
    term: 'Diversificación',
    text: 'Repartir el dinero entre varias acciones, sectores y países, para que una mala noticia sobre una no pese en toda la cartera.',
  },
  fees: {
    term: 'Comisiones de corretaje',
    text: 'Lo que el bróker cobra en cada orden. Aquí son simuladas: 0,1 % del importe (mínimo 1 €) para una acción, 0,25 % para una criptomoneda. Comprar y vender a menudo las hace subir rápido.',
  },
  takeProfit: {
    term: 'Toma de beneficios',
    text: 'Vender cuando el precio alcanza un objetivo fijado de antemano, para asegurar la ganancia. En el sitio es una orden de venta limitada por encima del precio actual.',
  },
  winRate: {
    term: 'Tasa de acierto',
    text: 'La parte de sus ventas hechas con ganancia. Un 40 % puede bastar si sus ganancias medias son mucho mayores que sus pérdidas medias.',
  },
}
