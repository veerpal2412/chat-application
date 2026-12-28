import 'dotenv/config';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import User from '../models/User.js';
import Message from '../models/Message.js';
import Group from '../models/Group.js';
import Notification from '../models/Notification.js';
import Report from '../models/Report.js';
import Call from '../models/Call.js';
import Story from '../models/Story.js';
import AuditLog from '../models/AuditLog.js';
import { connetDB } from '../lib/db.js';

const BACKUP_DIR = path.join(process.cwd(), 'backups');

const COLLECTIONS = [
  { name: 'users', model: User },
  { name: 'messages', model: Message },
  { name: 'groups', model: Group },
  { name: 'notifications', model: Notification },
  { name: 'reports', model: Report },
  { name: 'calls', model: Call },
  { name: 'stories', model: Story },
  { name: 'auditlogs', model: AuditLog },
];

const askQuestion = (query) => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) =>
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer);
    })
  );
};

async function restore() {
  /* ─────── Find available backups ─────── */
  if (!fs.existsSync(BACKUP_DIR)) {
    console.log('❌ No backups folder found. Run backup.js first.');
    process.exit(1);
  }

  const backups = fs.readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith('backup-'))
    .sort()
    .reverse();

  if (backups.length === 0) {
    console.log('❌ No backups found.');
    process.exit(1);
  }

  console.log('📦 Available backups:');
  backups.forEach((b, i) => console.log(`   ${i + 1}. ${b}`));

  const choice = await askQuestion('\nSelect backup number (or 1 for latest): ');
  const index = (parseInt(choice) || 1) - 1;
  const selectedBackup = backups[index];

  if (!selectedBackup) {
    console.log('❌ Invalid selection.');
    process.exit(1);
  }

  const backupPath = path.join(BACKUP_DIR, selectedBackup);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(backupPath, '_manifest.json'), 'utf8')
  );

  console.log(`\n⚠️  This will REPLACE all data in "${mongoose.connection.name}"`);
  console.log(`   Backup: ${selectedBackup}`);
  console.log(`   Created: ${manifest.backupAt}`);

  const confirm = await askQuestion('\nType "RESTORE" to confirm: ');
  if (confirm !== 'RESTORE') {
    console.log('❌ Cancelled.');
    process.exit(0);
  }

  await connetDB();

  /* ─────── Restore ─────── */
  let totalRestored = 0;
  for (const { name, model } of COLLECTIONS) {
    const filePath = path.join(backupPath, `${name}.json`);
    if (!fs.existsSync(filePath)) {
      console.log(`⏭️  Skipping ${name} (not found in backup)`);
      continue;
    }

    try {
      console.log(`📥 Restoring ${name}...`);
      await model.deleteMany({});
      const docs = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (docs.length > 0) {
        await model.insertMany(docs, { ordered: false });
      }
      totalRestored += docs.length;
      console.log(`   ✅ Restored ${docs.length} docs`);
    } catch (err) {
      console.log(`   ❌ Failed ${name}: ${err.message}`);
    }
  }

  console.log(`\n✅ Restore complete! Total: ${totalRestored} docs\n`);

  await mongoose.connection.close();
  process.exit(0);
}

restore().catch((err) => {
  console.error('❌ Restore failed:', err);
  process.exit(1);
});