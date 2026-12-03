'use strict';

require('dotenv').config();

const fs = require('fs');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const { getConnectionOptions, explainDbError } = require('../config/dbOptions');
const migrations = [
  require('./migrations/001_international_catalog'),
  require('./migrations/002_genre_taxonomy')
];

const DB_NAME = process.env.DB_NAME || 'movieshelf';
const LEGACY_TABLES = migrations[0].REQUIRED_TABLES;

function parseArgs(argv) {
  const options = { mode: 'dry-run' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') options.mode = 'dry-run';
    else if (arg === '--apply') options.mode = 'apply';
    else if (arg === '--restore-verified') options.restoreVerified = true;
    else if (arg.startsWith('--target-db=')) options.targetDb = arg.slice('--target-db='.length);
    else if (arg === '--backup-file') options.backupFile = argv[++i];
    else if (arg === '--backup-sha256') options.backupSha256 = argv[++i];
    else throw new Error(`Unknown migration option: ${arg}`);
  }
  return options;
}

function verifyBackup(options) {
  if (!options.restoreVerified) throw new Error('Apply requires --restore-verified after a test restore of the backup.');
  if (!options.backupFile || !options.backupSha256) {
    throw new Error('Apply requires --backup-file <path> and --backup-sha256 <sha256>.');
  }
  if (!/^[a-f0-9]{64}$/i.test(options.backupSha256)) throw new Error('Backup SHA-256 must be 64 hexadecimal characters.');
  const file = fs.readFileSync(options.backupFile);
  if (!file.length) throw new Error('Backup file is empty.');
  const actual = crypto.createHash('sha256').update(file).digest('hex');
  if (actual.toLowerCase() !== options.backupSha256.toLowerCase()) {
    throw new Error('Backup SHA-256 does not match the supplied file.');
  }
}

async function tableCounts(conn) {
  const counts = {};
  for (const table of LEGACY_TABLES) {
    const [[row]] = await conn.query(`SELECT COUNT(*) AS row_count FROM \`${table}\``);
    counts[table] = Number(row.row_count);
  }
  return counts;
}

function assertSameCounts(before, after, allowedCountDeltas = {}) {
  for (const table of LEGACY_TABLES) {
    const expected = before[table] + (allowedCountDeltas[table] || 0);
    if (expected !== after[table]) {
      throw new Error(`Preservation check failed: ${table} row count changed (${before[table]} -> ${after[table]}; expected ${expected}).`);
    }
  }
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (!/^[A-Za-z0-9_]+$/.test(DB_NAME)) throw new Error('DB_NAME may only contain letters, numbers and underscores.');
  if (options.mode === 'apply') {
    if (options.targetDb !== DB_NAME) throw new Error(`Apply requires --target-db=${DB_NAME} to confirm the target.`);
    verifyBackup(options);
  }

  const conn = await mysql.createConnection({ ...getConnectionOptions(), database: DB_NAME });
  try {
    const [[info]] = await conn.query('SELECT DATABASE() AS db');
    if (info.db !== DB_NAME) throw new Error(`Connected to unexpected database "${info.db}".`);
    const before = options.mode === 'apply' ? await tableCounts(conn) : null;
    let migrationPending = false;
    const allowedCountDeltas = {};
    for (const migration of migrations) {
      const result = await migration.runMigration(conn, {
        dryRun: options.mode === 'dry-run',
        onPlan(operations) {
          if (!operations.length) return;
          console.log(`${options.mode === 'dry-run' ? 'Dry run' : 'Applying'} ${migration.MIGRATION_ID} on database "${DB_NAME}":`);
          operations.forEach((sql, index) => console.log(`  ${index + 1}. ${sql.replace(/\s+/g, ' ').trim()}`));
        }
      });
      if (result.applied) console.log(`Migration ${migration.MIGRATION_ID} is already applied.`);
      else {
        migrationPending = true;
        if (migration.MIGRATION_ID === '002_genre_taxonomy') {
          allowedCountDeltas.genres = result.operations.filter((sql) => /^INSERT IGNORE INTO genres\b/.test(sql)).length;
        }
      }
    }
    if (options.mode === 'apply' && migrationPending) {
      const after = await tableCounts(conn);
      assertSameCounts(before, after, allowedCountDeltas);
      console.log('Migration applied. Existing row counts are preserved, allowing only the planned genre additions.');
    }
    if (options.mode === 'dry-run') console.log('Dry run complete. No schema or data was changed.');
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Database migration failed:', err.message);
    const hint = explainDbError(err);
    if (hint) console.error('Hint:', hint);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, verifyBackup, tableCounts, assertSameCounts, main };
