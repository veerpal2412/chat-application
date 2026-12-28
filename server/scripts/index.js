#!/usr/bin/env node
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const COMMANDS = {
  seed: 'seed.js',
  'seed-groups': 'seed-groups.js',
  cleanup: 'cleanup.js',
  migrate: 'migrate.js',
  backup: 'backup.js',
  restore: 'restore.js',
  health: 'health-check.js',
  'make-admin': 'make-admin.js',
};

const HELP = `
╔══════════════════════════════════════════════════════════════════╗
║  ChatApp — Script Runner                                         ║
╚══════════════════════════════════════════════════════════════════╝

Usage: node scripts/index.js <command> [args...]

Commands:
  seed          Create demo users, messages, groups
  seed-groups   Create demo groups (needs existing users)
  cleanup       Delete old/deleted records
  migrate       Run pending data migrations
  backup        Export all collections to JSON
  restore       Import from a backup
  health        Run system health checks
  make-admin    Promote a user to admin/mod

Examples:
  npm run seed
  npm run migrate
  npm run backup
  node scripts/index.js make-admin alice@test.com admin
  node scripts/index.js make-admin bob@test.com moderator
`;

const command = process.argv[2];

if (!command || command === 'help' || command === '--help') {
  console.log(HELP);
  process.exit(0);
}

const scriptFile = COMMANDS[command];
if (!scriptFile) {
  console.log(`❌ Unknown command: ${command}`);
  console.log(HELP);
  process.exit(1);
}

const scriptPath = path.join(__dirname, scriptFile);
const child = spawn('node', [scriptPath, ...process.argv.slice(3)], {
  stdio: 'inherit',
  cwd: path.join(__dirname, '..'),
});

child.on('exit', (code) => process.exit(code));