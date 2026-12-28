import 'dotenv/config';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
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

/* Which collections to backup */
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

async function backup() {
  console.log('💾 Starting backup...\n');

  /* ─────── Create backup dir ─────── */
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(BACKUP_DIR, `backup-${timestamp}`);
  fs.mkdirSync(backupPath, { recursive: true });

  await connetDB();

  const stats = {};
  let totalBytes = 0;

  for (const { name, model } of COLLECTIONS) {
    try {
      console.log(`📦 Backing up ${name}...`);
      const docs = await model.find({}).lean();
      const filePath = path.join(backupPath, `${name}.json`);
      const json = JSON.stringify(docs, null, 2);
      fs.writeFileSync(filePath, json);

      const size = Buffer.byteLength(json);
      totalBytes += size;
      stats[name] = { count: docs.length, size };

      console.log(`   ✅ ${docs.length} docs · ${(size / 1024).toFixed(1)} KB`);
    } catch (err) {
      console.log(`   ⚠️  Skipped ${name}: ${err.message}`);
      stats[name] = { error: err.message };
    }
  }

  /* ─────── Write manifest ─────── */
  const manifest = {
    backupAt: new Date().toISOString(),
    database: mongoose.connection.name,
    collections: stats,
    totalBytes,
    version: process.env.APP_VERSION || '1.0.0',
  };
  fs.writeFileSync(
    path.join(backupPath, '_manifest.json'),
    JSON.stringify(manifest, null, 2)
  );

  /* ─────── Summary ─────── */
  console.log('\n✅ Backup complete!\n');
  console.log(`📁 Location: ${backupPath}`);
  console.log(`📊 Total size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB\n`);

  await mongoose.connection.close();
  process.exit(0);
}

backup().catch((err) => {
  console.error('❌ Backup failed:', err);
  process.exit(1);
});