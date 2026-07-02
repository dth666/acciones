# Acciones

Proyecto Node.js para cargar cotizaciones de acciones en una base de datos MySQL.

Incluye dos flujos principales:

- `insert_data.js`: importa datos historicos desde archivos CSV ubicados en `data/`.
- `load_day.js`: consulta la cotizacion diaria desde Yahoo Finance y la inserta si aun no existe para la fecha indicada.

## Requisitos

- Node.js 18 o superior.
- npm.
- MySQL con las tablas esperadas por los scripts (`symbol` y `quote`).

## Configuracion

Instala las dependencias:

```bash
npm install
```

Copia el archivo de ejemplo y completa las credenciales reales:

```bash
cp .env.example .env
```

Variables disponibles:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=
DB_PASSWORD=
DB_NAME=invest
TIME_ZONE=America/Bogota
```

El archivo `.env` contiene credenciales locales y no debe versionarse.

## Uso

Importar los CSV historicos:

```bash
node insert_data.js
```

Cargar la cotizacion del dia actual:

```bash
node load_day.js
```

Cargar una fecha especifica:

```bash
node load_day.js YYYY-MM-DD
```

Ejemplo:

```bash
node load_day.js 2026-07-02
```

## Datos

Los CSV historicos se leen desde `data/`. Actualmente el proyecto mapea estos archivos a simbolos de la tabla `symbol`:

- `BCOLOMBIACL.csv` -> `BIC`
- `ECOPETROL.csv` -> `EC`
- `CORFICOLOMBIANA.csv` -> `CFV`

Antes de ejecutar la importacion, esos simbolos deben existir en la base de datos.
