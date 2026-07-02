const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const mysql = require('mysql2/promise');
const { getDbConfig } = require('./config');

// Mapear nombres de archivo con símbolos en la tabla `symbol`
const symbolMap = {
  'BCOLOMBIACL.csv': 'BIC',
  'ECOPETROL.csv': 'EC',
  'CORFICOLOMBIANA.csv': 'CFV'
};

const dbConfig = getDbConfig();

async function main() {
  const connection = await mysql.createConnection(dbConfig);

  for (const file of Object.keys(symbolMap)) {
    const filePath = path.join(__dirname, 'data', file);
    const sym = symbolMap[file];

    // Obtener symbol_id desde la base de datos
    const [rows] = await connection.execute('SELECT id FROM symbol WHERE sym = ?', [sym]);
    if (rows.length === 0) {
      console.error(`Símbolo no encontrado: ${sym}`);
      continue;
    }
    const symbol_id = rows[0].id;

    const records = [];

    // Leer y procesar el CSV
    await new Promise((resolve, reject) => {
      fs.createReadStream(filePath)
        .pipe(csv())
        .on('data', (row) => {
          try {
            records.push([
              symbol_id,
              parseInt(row.Timestamp),
              row.Fecha,
              parseFloat(row.ultimo),
              parseFloat(row.apertura),
              parseFloat(row.maximo),
              parseFloat(row.minimo),
              parseInt(row.volumen),
              parseFloat(row.variacion)
            ]);
          } catch (err) {
            console.error(`Error al procesar fila en ${file}:`, err);
          }
        })
        .on('end', resolve)
        .on('error', reject);
    });

    if (records.length > 0) {
      // Insertar en lote
      const sql = `INSERT INTO quote 
        (symbol_id, stamp, date, last, open, max, min, vol, var) 
        VALUES ?`;
      await connection.query(sql, [records]);
      console.log(`Insertados ${records.length} registros desde ${file}`);
    } else {
      console.log(`No se encontraron registros en ${file}`);
    }
  }

  await connection.end();
  console.log('Proceso terminado.');
}

main().catch(err => {
  console.error('Error general:', err);
});
