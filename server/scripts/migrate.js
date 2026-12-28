import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Message from '../models/Message.js';
import { connetDB } from '../lib/db.js';

/* ═══════════════════════════════════════════════════════════════════
   MIGRATIONS — Each runs once, tracked in a migrations collection
   ═══════════════════════════════════════════════════════════════════ */

const migrationSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  appliedAt: { type: Date, default: Date.now },
});

const Migration = mongoose.model('Migration', migrationSchema);

const migrations = [
  /* ─────── Migration 1: Add emailVerified to existing users ─────── */
  {
    name: '2024-add-email-verified-field',
    async up() {
      const result = await User.updateMany(
        { emailVerified: { $exists: false } },
        { $set: { emailVerified: false } }
      );
      return { modified: result.modifiedCount };
    },
  },

  /* ─────── Migration 2: Initialize presence for existing users ─────── */
  {
    name: '2024-add-presence-field',
    async up() {
      const result = await User.updateMany(
        { presence: { $exists: false } },
        { $set: { presence: 'available' } }
      );
      return { modified: result.modifiedCount };
    },
  },

  /* ─────── Migration 3: Add preferences to users ─────── */
  {
    name: '2024-add-preferences',
    async up() {
      const result = await User.updateMany(
        { preferences: { $exists: false } },
        {
          $set: {
            preferences: {
              theme: 'dark',
              language: 'en',
              timezone: 'UTC',
              notifications: { sound: true, desktop: true, email: false },
            },
          },
        }
      );
      return { modified: result.modifiedCount };
    },
  },

  /* ─────── Migration 4: Add empty arrays for group fields ─────── */
  {
    name: '2024-add-group-arrays',
    async up() {
      const result = await User.updateMany(
        { pinnedGroups: { $exists: false } },
        {
          $set: {
            pinnedGroups: [],
            mutedGroups: [],
            archivedGroups: [],
          },
        }
      );
      return { modified: result.modifiedCount };
    },
  },

  /* ─────── Migration 5: Add new message fields ─────── */
  {
    name: '2024-add-message-fields',
    async up() {
      const result = await Message.updateMany(
        { type: { $exists: false } },
        {
          $set: {
            type: 'text',
            reactions: [],
            deliveredTo: [],
            readBy: [],
            status: 'sent',
          },
        }
      );
      return { modified: result.modifiedCount };
    },
  },

  /* ─────── Migration 6: Convert old `seen` to `readBy` ─────── */
  {
    name: '2024-seen-to-readby',
    async up() {
      const oldMessages = await Message.find({
        seen: true,
        readBy: { $size: 0 },
      }).lean();

      let converted = 0;
      for (const msg of oldMessages) {
        await Message.updateOne(
          { _id: msg._id },
          {
            $set: { status: 'read' },
            $push: { readBy: msg.receiverId },
            $unset: { seen: '' },
          }
        );
        converted++;
      }
      return { converted };
    },
  },

  /* ─────── Migration 7: Generate referral codes ─────── */
  {
    name: '2024-generate-referral-codes',
    async up() {
      const users = await User.find({
        $or: [
          { referralCode: { $exists: false } },
          { referralCode: '' },
        ],
      }).lean();

      let generated = 0;
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      for (const user of users) {
        let code;
        let attempts = 0;
        do {
          code = '';
          for (let i = 0; i < 8; i++) {
            code += chars[Math.floor(Math.random() * chars.length)];
          }
          attempts++;
        } while (
          (await User.findOne({ referralCode: code })) &&
          attempts < 10
        );

        await User.updateOne(
          { _id: user._id },
          { $set: { referralCode: code } }
        );
        generated++;
      }
      return { generated };
    },
  },

  /* ─────── Migration 8: Add subscription default ─────── */
  {
    name: '2024-add-subscription',
    async up() {
      const result = await User.updateMany(
        { subscription: { $exists: false } },
        { $set: { subscription: { tier: 'free' } } }
      );
      return { modified: result.modifiedCount };
    },
  },
];

/* ═══════════════════════════════════════════════════════════════════
   RUNNER
   ═══════════════════════════════════════════════════════════════════ */
async function migrate() {
  console.log('🔄 Starting migrations...\n');
  await connetDB();

  const applied = await Migration.find().select('name').lean();
  const appliedNames = new Set(applied.map((m) => m.name));

  let ran = 0;
  let skipped = 0;

  for (const migration of migrations) {
    if (appliedNames.has(migration.name)) {
      console.log(`⏭️  Skipping: ${migration.name} (already applied)`);
      skipped++;
      continue;
    }

    console.log(`▶️  Running: ${migration.name}`);
    try {
      const result = await migration.up();
      await Migration.create({ name: migration.name });
      console.log(`   ✅ Done:`, result);
      ran++;
    } catch (err) {
      console.error(`   ❌ Failed: ${err.message}`);
      console.log('\n⚠️  Migration stopped. Fix the error and try again.');
      await mongoose.connection.close();
      process.exit(1);
    }
  }

  console.log(`\n✅ Migrations complete!`);
  console.log(`   Ran: ${ran}`);
  console.log(`   Skipped: ${skipped}\n`);

  await mongoose.connection.close();
  process.exit(0);
}

migrate().catch((err) => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});