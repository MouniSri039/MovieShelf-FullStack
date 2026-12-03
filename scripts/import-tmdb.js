'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const { createTmdbClient } = require('../importer/tmdbClient');
const { runCatalogImport } = require('../importer/catalogImporter');

function parseArgs(argv) {
  const options = { mode: 'dry-run', manifest: null, help: false };
  let sawApply = false;
  let sawDryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') { options.mode = 'apply'; sawApply = true; }
    else if (arg === '--dry-run') { options.mode = 'dry-run'; sawDryRun = true; }
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--manifest') options.manifest = argv[++i];
    else if (arg.startsWith('--manifest=')) options.manifest = arg.slice('--manifest='.length);
    else throw new Error(`Unknown importer option: ${arg}`);
  }
  if (sawApply && sawDryRun) {
    throw new Error('Choose either the default dry-run mode or --apply, not both.');
  }
  return options;
}

function usage() {
  return [
    'Usage: node scripts/import-tmdb.js --manifest <path> [--dry-run | --apply]',
    'Dry-run is the default. --apply is required before any database write.',
    'TMDB_READ_ACCESS_TOKEN must be configured in the environment or .env.'
  ].join('\n');
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(usage());
    return null;
  }
  if (!options.manifest) throw new Error('--manifest <path> is required.');
  const manifestPath = path.resolve(options.manifest);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const tmdbClient = createTmdbClient({ token: process.env.TMDB_READ_ACCESS_TOKEN });
  try {
    const report = await runCatalogImport({ manifest, tmdbClient, pool: db, dryRun: options.mode === 'dry-run' });
    console.log(JSON.stringify(report, null, 2));
    if (report.errors.length) process.exitCode = 1;
    return report;
  } finally {
    await db.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('TMDB catalogue import failed:', err.message);
    console.error(usage());
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, usage, main };
