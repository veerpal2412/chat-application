import 'dotenv/config';
import mongoose from 'mongoose';
import Message from '../models/Message.js';
import Report from '../models/Report.js';
import Notification from '../models/Notification.js';
import Call from '../models/Call.js';
import Story from '../models/Story.js';
import { connetDB } from '../lib/db.js';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG — cleanup windows (in days)
   ═══════════════════════════════════════════════════════════════════ */
const CLEANUP = {
  softDeletedMessages: 30,   // messages soft-deleted for > 30 days → hard delete
  dismissedReports: 90,      // resolved/dismissed reports > 90 days → delete
  oldNotifications: 30,      // read notifications > 30 days → delete
  oldCalls: 180,             // call logs > 180 days → delete
  expiredStories: 7,         // expired stories > 7 days → delete
  staleSessions: true,       // remove expired sessions from users
};

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

async function cleanup() {
  console.log('🧹 Starting cleanup...\n');
  await connetDB();

  const results = {};

  /* ─────── 1. Hard-delete soft-deleted messages ─────── */
  console.log(`1. Deleting messages soft-deleted > ${CLEANUP.softDeletedMessages} days...`);
  try {
    const r = await Message.deleteMany({
      deleted: true,
      deletedAt: { $lt: daysAgo(CLEANUP.softDeletedMessages) },
    });
    results.softDeletedMessages = r.deletedCount;
    console.log(`   ✅ Deleted ${r.deletedCount} messages`);
  } catch (err) {
    console.log(`   ⚠️  Skipped: ${err.message}`);
  }

  /* ─────── 2. Delete dismissed reports ─────── */
  console.log(`2. Deleting dismissed reports > ${CLEANUP.dismissedReports} days...`);
  try {
    const r = await Report.deleteMany({
      status: { $in: ['dismissed', 'resolved'] },
      createdAt: { $lt: daysAgo(CLEANUP.dismissedReports) },
    });
    results.dismissedReports = r.deletedCount;
    console.log(`   ✅ Deleted ${r.deletedCount} reports`);
  } catch (err) {
    console.log(`   ⚠️  Skipped: ${err.message}`);
  }

  /* ─────── 3. Delete old read notifications ─────── */
  console.log(`3. Deleting read notifications > ${CLEANUP.oldNotifications} days...`);
  try {
    const r = await Notification.deleteMany({
      isRead: true,
      readAt: { $lt: daysAgo(CLEANUP.oldNotifications) },
    });
    results.oldNotifications = r.deletedCount;
    console.log(`   ✅ Deleted ${r.deletedCount} notifications`);
  } catch (err) {
    console.log(`   ⚠️  Skipped: ${err.message}`);
  }

  /* ─────── 4. Delete old call logs ─────── */
  console.log(`4. Deleting call logs > ${CLEANUP.oldCalls} days...`);
  try {
    const r = await Call.deleteMany({
      createdAt: { $lt: daysAgo(CLEANUP.oldCalls) },
    });
    results.oldCalls = r.deletedCount;
    console.log(`   ✅ Deleted ${r.deletedCount} call logs`);
  } catch (err) {
    console.log(`   ⚠️  Skipped: ${err.message}`);
  }

  /* ─────── 5. Delete expired stories ─────── */
  console.log(`5. Deleting expired stories > ${CLEANUP.expiredStories} days...`);
  try {
    const r = await Story.deleteMany({
      expiresAt: { $lt: daysAgo(CLEANUP.expiredStories) },
    });
    results.expiredStories = r.deletedCount;
    console.log(`   ✅ Deleted ${r.deletedCount} stories`);
  } catch (err) {
    console.log(`   ⚠️  Skipped: ${err.message}`);
  }

  /* ─────── 6. Remove expired sessions ─────── */
  if (CLEANUP.staleSessions) {
    console.log('6. Removing expired sessions from users...');
    try {
      const r = await User.updateMany(
        { 'activeSessions.expiresAt': { $lt: new Date() } },
        {
          $pull: {
            activeSessions: { expiresAt: { $lt: new Date() } },
          },
        }
      );
      results.expiredSessions = r.modifiedCount;
      console.log(`   ✅ Cleaned sessions for ${r.modifiedCount} users`);
    } catch (err) {
      console.log(`   ⚠️  Skipped: ${err.message}`);
    }
  }

  /* ─────── Summary ─────── */
  console.log('\n✅ Cleanup complete!\n');
  console.log('📊 Summary:');
  console.log('   ┌─────────────────────────┬───────┐');
  Object.entries(results).forEach(([key, value]) => {
    console.log(`   │ ${key.padEnd(23)} │ ${String(value).padStart(5)} │`);
  });
  console.log('   └─────────────────────────┴───────┘\n');

  await mongoose.connection.close();
  process.exit(0);
}

cleanup().catch((err) => {
  console.error('❌ Cleanup failed:', err);
  process.exit(1);
});