const mysql = require('mysql2/promise');
const { getDbConfig, getTimeZone } = require('./config');
const TIME_ZONE = getTimeZone();

const dbConfig = getDbConfig();

function parseTargetDate(value) {
  if (!value) {
    return null;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Fecha inválida: ${value}. Usa el formato YYYY-MM-DD.`);
  }

  const date = new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`Fecha inválida: ${value}. Usa una fecha real en formato YYYY-MM-DD.`);
  }

  return value;
}

function getBogotaDateParts(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(value);

  const map = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    date: `${map.year}-${map.month}-${map.day}`
  };
}

function buildChartUrl(sym, targetDate) {
  const encodedSymbol = encodeURIComponent(sym);

  if (!targetDate) {
    return `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSymbol}?range=5d&interval=1d`;
  }

  const day = new Date(`${targetDate}T00:00:00Z`);
  const period1 = Math.floor((day.getTime() - 14 * 24 * 60 * 60 * 1000) / 1000);
  const period2 = Math.floor((day.getTime() + 3 * 24 * 60 * 60 * 1000) / 1000);

  return `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSymbol}?period1=${period1}&period2=${period2}&interval=1d`;
}

function findQuoteIndex(timestamps, closes, targetDate) {
  if (targetDate) {
    return timestamps.findIndex((stamp, index) => {
      return closes[index] != null && getBogotaDateParts(new Date(stamp * 1000)).date === targetDate;
    });
  }

  const latestIndex = closes.map((close, index) => ({ close, index }))
    .reverse()
    .find(({ close }) => close != null);

  return latestIndex ? latestIndex.index : -1;
}

async function getDailyQuote(sym, targetDate = null) {
  const url = buildChartUrl(sym, targetDate);
  const response = await fetch(url);
  const body = await response.text();

  if (!response.ok) {
    throw new Error(`Yahoo chart HTTP ${response.status}: ${body.slice(0, 120)}`);
  }

  const data = JSON.parse(body);
  const result = data.chart && data.chart.result && data.chart.result[0];

  if (!result || !result.indicators || !result.indicators.quote || !result.indicators.quote[0]) {
    const error = data.chart && data.chart.error;
    throw new Error(error ? `Yahoo chart error: ${error.description || error.code}` : 'Yahoo chart sin datos');
  }

  const quote = result.indicators.quote[0];
  const timestamps = result.timestamp || [];
  const closes = quote.close || [];
  const quoteIndex = findQuoteIndex(timestamps, closes, targetDate);

  if (quoteIndex === -1) {
    return null;
  }

  const previousClose = closes
    .slice(0, quoteIndex)
    .reverse()
    .find((close) => close != null);

  const last = closes[quoteIndex];
  const changePercent = previousClose
    ? ((last - previousClose) / previousClose) * 100
    : null;

  return {
    date: timestamps[quoteIndex] ? getBogotaDateParts(new Date(timestamps[quoteIndex] * 1000)).date : targetDate,
    stamp: timestamps[quoteIndex],
    last,
    open: quote.open && quote.open[quoteIndex],
    high: quote.high && quote.high[quoteIndex],
    low: quote.low && quote.low[quoteIndex],
    vol: quote.volume && quote.volume[quoteIndex],
    changePercent
  };
}

async function main() {
  const targetDate = parseTargetDate(process.argv[2]);
  const effectiveDate = targetDate || getBogotaDateParts().date;

  const connection = await mysql.createConnection(dbConfig);

  try {
    // 1. Obtener todos los símbolos desde la tabla symbol
    const [symbols] = await connection.execute('SELECT id, sym FROM symbol');

    for (const { id: symbol_id, sym } of symbols) {
      try {
        // 2. Verificar si ya existe ese registro antes de consultar Yahoo
        const [exists] = await connection.execute(
          'SELECT id FROM quote WHERE symbol_id = ? AND date = ?',
          [symbol_id, effectiveDate]
        );

        if (exists.length > 0) {
          console.log(`Ya existe registro para ${sym} el ${effectiveDate}, se omite`);
          continue;
        }

        // 3. Consultar cotización diaria desde Yahoo Finance usando `sym` directamente
        const quote = await getDailyQuote(sym, effectiveDate);

        if (!quote) {
          console.warn(`Sin cotización válida de Yahoo Finance para ${sym} en ${effectiveDate}, se omite`);
          continue;
        }

        const stamp = quote.stamp;
        const { last, open, high, low, vol, changePercent } = quote;

        // Validar que todos los datos existan
        if (
          last == null || open == null || high == null ||
          low == null || vol == null || changePercent == null
        ) {
          console.warn(`Datos incompletos para ${sym}, se omite`);
          continue;
        }

        // 4. Insertar en base de datos
        await connection.execute(
          `INSERT INTO quote (symbol_id, stamp, date, last, open, max, min, vol, var)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [symbol_id, stamp, effectiveDate, last, open, high, low, vol, changePercent]
        );

        console.log(`Insertado ${sym} (${effectiveDate})`);
      } catch (err) {
        console.error(`Error con ${sym}:`, err.message);
      }
    }
  } finally {
    await connection.end();
  }

  console.log('Proceso finalizado.');
}

main().catch(err => {
  console.error('Error general:', err);
});
