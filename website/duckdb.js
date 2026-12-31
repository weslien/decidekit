import * as duckdb from './vendor/duckdb/duckdb-bundle.mjs';
import { DATASOURCES, buildNodes, compileSQL, sourceRowCount } from './flow.js';

let databasePromise;

async function decompressedModuleURL(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to load DuckDB module ${url}: HTTP ${response.status}`);
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress DuckDB-WASM. Use a current WebGPU-capable browser.');
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const bytes = await new Response(stream).arrayBuffer();
  return URL.createObjectURL(new Blob([bytes], { type: 'application/wasm' }));
}

async function createDatabase() {
  const features = await duckdb.getPlatformFeatures();
  const kind = features.wasmExceptions ? 'eh' : 'mvp';
  const moduleURL = await decompressedModuleURL(new URL(`./vendor/duckdb/duckdb-${kind}.wasm.gz`, import.meta.url));
  const workerURL = new URL(`./vendor/duckdb/duckdb-browser-${kind}.worker.js`, import.meta.url).href;
  const worker = new Worker(workerURL);
  const database = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
  try {
    await database.instantiate(moduleURL, null);
    URL.revokeObjectURL(moduleURL);
    const connection = await database.connect();
    await connection.query('SET autoinstall_known_extensions = false');
    await connection.query('SET autoload_known_extensions = false');
    return { database, connection, kind };
  } catch (error) {
    URL.revokeObjectURL(moduleURL);
    await database.terminate();
    throw error;
  }
}

function getDatabase() {
  if (!databasePromise) {
    databasePromise = createDatabase().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;

function normalize(value, field) {
  const type = String(field?.type || '');
  if (value !== null && value !== undefined && /^Date/.test(type) && (typeof value === 'number' || typeof value === 'bigint')) {
    return new Date(Number(value)).toISOString().slice(0, 10);
  }
  if (value !== null && value !== undefined && /^Timestamp/.test(type) && (typeof value === 'number' || typeof value === 'bigint')) {
    const divisor = /second/i.test(type) ? 0.001 : /microsecond/i.test(type) ? 1000 : /nanosecond/i.test(type) ? 1000000 : 1;
    return new Date(Number(value) / divisor).toISOString();
  }
  if (value && value[Symbol.for('isArrowBigNum')]) {
    const number = Number(value.valueOf(field?.type?.scale || 0));
    return Number.isFinite(number) && Math.abs(number) <= Number.MAX_SAFE_INTEGER ? number : value.toString();
  }
  if (typeof value === 'bigint') {
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : String(value);
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return Array.from(value);
  if (Array.isArray(value)) return value.map((item) => normalize(item, null));
  if (value && typeof value === 'object') {
    if (typeof value.toJSON === 'function') return normalize(value.toJSON(), null);
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item, null)]));
  }
  return value ?? null;
}

function arrowResult(table) {
  const fields = table.schema.fields;
  const columns = fields.map((field) => field.name);
  const rows = table.toArray().map((row) => Object.fromEntries(fields.map((field) => {
    const value = typeof row.get === 'function' ? row.get(field.name) : row[field.name];
    return [field.name, normalize(value, field)];
  })));
  return { columns, rows, types: Object.fromEntries(fields.map((field) => [field.name, String(field.type)])), rowCount: rows.length };
}

export async function inspectCSV(table, csv) {
  const { connection, database, kind } = await getDatabase();
  const filename = `${table}.csv`;
  await connection.query(`DROP TABLE IF EXISTS ${quote(table)}`);
  await database.registerFileBuffer(filename, new TextEncoder().encode(csv));
  await connection.query(`CREATE TABLE ${quote(table)} AS SELECT * FROM read_csv_auto('${filename}', header = true)`);
  const described = arrowResult(await connection.query(`DESCRIBE SELECT * FROM ${quote(table)}`));
  const schema = described.rows.map((row) => [row.column_name, row.column_type]);
  const counted = arrowResult(await connection.query(`SELECT COUNT(*) AS row_count FROM ${quote(table)}`));
  const rowCount = Number(counted.rows[0].row_count);
  const sampled = arrowResult(await connection.query(`SELECT * FROM ${quote(table)} LIMIT 3`));
  return {
    schema,
    rowCount,
    sample: { columns: sampled.columns, rows: sampled.rows.map((row) => sampled.columns.map((column) => row[column])) },
    engine: kind,
  };
}

export async function dropCSV(table) {
  const { connection } = await getDatabase();
  await connection.query(`DROP TABLE IF EXISTS ${quote(table)}`);
}

export async function runPipeline(session, materialize) {
  const { connection, kind, database } = await getDatabase();
  const source = DATASOURCES[session.answers.datasource];
  if (!source) throw new Error('Choose a datasource before running the pipeline');
  for (const source of Object.values(DATASOURCES)) {
    await connection.query(`DROP TABLE IF EXISTS ${quote(source.table)}`);
  }
  const output = buildNodes(session).at(-1).table;
  await connection.query(`DROP TABLE IF EXISTS ${quote(output)}`);
  await database.registerFileBuffer(`${source.table}.csv`, new TextEncoder().encode(source.csv));
  await connection.query(`CREATE TABLE ${quote(source.table)} AS SELECT * FROM read_csv_auto('${source.table}.csv', header = true)`);
  const sql = compileSQL(session, materialize);
  const result = await connection.query(sql);
  const selected = materialize ? await connection.query(`SELECT * FROM ${quote(output)}`) : result;
  return { ...arrowResult(selected), engine: kind, materialized: materialize, outputTable: output, sql, sourceId: source.id, sourceTable: source.table, sourceOrigin: source.origin || 'embedded', inputRowCount: sourceRowCount(source) };
}
