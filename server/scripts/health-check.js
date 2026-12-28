import 'dotenv/config';
import mongoose from 'mongoose';
import axios from 'axios';
import fs from 'fs';
import { connetDB } from '../lib/db.js';

const CHECKS = [];
const results = { pass: 0, fail: 0, warn: 0 };

const log = (status, message) => {
  const icons = { pass: '✅', fail: '❌', warn: '⚠️ ' };
  console.log(`${icons[status]} ${message}`);
  results[status]++;
};

/* ═══════════════════════════════════════════════════════════════════
   CHECKS
   ═══════════════════════════════════════════════════════════════════ */

/* 1. Environment variables */
CHECKS.push({
  name: 'Environment variables',
  async run() {
    const required = [
      'MONGO_URI',
      'JWT_SECRET',
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
    ];
    const missing = required.filter((k) => !process.env[k]);

    if (missing.length > 0) {
      log('fail', `Missing env vars: ${missing.join(', ')}`);
      return false;
    }
    log('pass', `All ${required.length} required env vars present`);
    return true;
  },
});

/* 2. MongoDB connection */
CHECKS.push({
  name: 'MongoDB connection',
  async run() {
    try {
      await connetDB();
      const state = mongoose.connection.readyState;
      if (state !== 1) {
        log('fail', `MongoDB not connected (state=${state})`);
        return false;
      }
      log('pass', `Connected to ${mongoose.connection.host}/${mongoose.connection.name}`);
      return true;
    } catch (err) {
      log('fail', `MongoDB connection failed: ${err.message}`);
      return false;
    }
  },
});

/* 3. Database collections */
CHECKS.push({
  name: 'Database collections',
  async run() {
    try {
      const collections = await mongoose.connection.db.listCollections().toArray();
      const names = collections.map((c) => c.name);
      log('pass', `Found ${collections.length} collections: ${names.slice(0, 5).join(', ')}${names.length > 5 ? '...' : ''}`);
      return true;
    } catch (err) {
      log('fail', `Cannot list collections: ${err.message}`);
      return false;
    }
  },
});

/* 4. Cloudinary credentials */
CHECKS.push({
  name: 'Cloudinary credentials',
  async run() {
    try {
      const { v2: cloudinary } = await import('cloudinary');
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
      });
      await cloudinary.api.ping();
      log('pass', 'Cloudinary reachable');
      return true;
    } catch (err) {
      log('warn', `Cloudinary check failed: ${err.message}`);
      return false;
    }
  },
});

/* 5. Backup directory writable */
CHECKS.push({
  name: 'Backup directory writable',
  async run() {
    try {
      const dir = './backups';
      if (!fs.existsSync(dir)) fs.mkdirSync(dir);
      const testFile = `${dir}/.test-${Date.now()}`;
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);
      log('pass', 'Backup directory writable');
      return true;
    } catch (err) {
      log('warn', `Cannot write to backups/: ${err.message}`);
      return false;
    }
  },
});

/* 6. SMTP configuration */
CHECKS.push({
  name: 'SMTP configuration',
  async run() {
    if (!process.env.SMTP_USER) {
      log('warn', 'SMTP not configured (dev mode — emails will log to console)');
      return true;
    }
    log('pass', `SMTP configured: ${process.env.SMTP_USER}`);
    return true;
  },
});

/* 7. Server status endpoint */
CHECKS.push({
  name: 'Server API (if running)',
  async run() {
    try {
      const url = `http://localhost:${process.env.PORT || 8080}/api/status`;
      const { data } = await axios.get(url, { timeout: 3000 });
      if (data?.success) {
        log('pass', `Server running (v${data.version || 'unknown'})`);
        return true;
      }
      log('warn', 'Server responded but not healthy');
      return false;
    } catch (err) {
      log('warn', `Server not reachable at localhost:${process.env.PORT || 8080} (not started yet?)`);
      return false;
    }
  },
});

/* ═══════════════════════════════════════════════════════════════════
   RUNNER
   ═══════════════════════════════════════════════════════════════════ */
async function runChecks() {
  console.log('\n🔍 Running health checks...\n');

  for (const check of CHECKS) {
    console.log(`\n▶️  ${check.name}`);
    try {
      await check.run();
    } catch (err) {
      log('fail', `Crash: ${err.message}`);
    }
  }

  /* Summary */
  console.log('\n' + '═'.repeat(50));
  console.log('📊 Health Check Summary:');
  console.log('═'.repeat(50));
  console.log(`   ✅ Passed: ${results.pass}`);
  console.log(`   ⚠️  Warnings: ${results.warn}`);
  console.log(`   ❌ Failed: ${results.fail}`);
  console.log('═'.repeat(50) + '\n');

  const exitCode = results.fail > 0 ? 1 : 0;

  await mongoose.connection.close().catch(() => {});
  process.exit(exitCode);
}

runChecks();