import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Message from '../models/Message.js';
import Group from '../models/Group.js';
import { connetDB } from '../lib/db.js';

async function seedGroups() {
  console.log('👥 Seeding group demo data...\n');
  await connetDB();

  /* Get existing users */
  const users = await User.find().limit(10);
  if (users.length < 3) {
    console.log('❌ Need at least 3 users. Run seed.js first.');
    process.exit(1);
  }

  const [u1, u2, u3] = users;

  /* Clear existing groups */
  await Group.deleteMany({});
  await Message.deleteMany({ groupId: { $ne: null } });

  /* Create multiple groups */
  const groups = await Group.insertMany([
    {
      name: 'Project Alpha',
      description: 'Team Alpha project discussions',
      createdBy: u1._id,
      admins: [u1._id],
      inviteCode: 'ALPHA001',
      isPublic: false,
      members: [
        { userId: u1._id, role: 'admin' },
        { userId: u2._id, role: 'member' },
        { userId: u3._id, role: 'member' },
      ],
    },
    {
      name: 'Dev Team',
      description: 'Engineering team chat',
      createdBy: u2._id,
      admins: [u2._id, u1._id],
      inviteCode: 'DEVTEAM1',
      isPublic: true,
      members: [
        { userId: u2._id, role: 'admin' },
        { userId: u1._id, role: 'admin' },
        { userId: u3._id, role: 'member' },
      ],
    },
    {
      name: 'Casual Chats',
      description: 'Random discussions',
      createdBy: u3._id,
      admins: [u3._id],
      inviteCode: 'CASUAL99',
      isPublic: true,
      members: [
        { userId: u3._id, role: 'admin' },
        { userId: u1._id, role: 'member' },
        { userId: u2._id, role: 'member' },
      ],
    },
  ]);

  console.log(`   ✅ Created ${groups.length} groups`);

  /* Add messages */
  const now = Date.now();
  await Message.insertMany([
    {
      senderId: u1._id,
      groupId: groups[0]._id,
      text: 'Welcome to Project Alpha! 🚀',
      deliveredTo: [u1._id, u2._id, u3._id],
      readBy: [u1._id, u2._id, u3._id],
      status: 'read',
      createdAt: new Date(now - 24 * 60 * 60 * 1000),
    },
    {
      senderId: u2._id,
      groupId: groups[0]._id,
      text: 'Excited to work on this!',
      deliveredTo: [u1._id, u2._id, u3._id],
      readBy: [u1._id, u2._id],
      status: 'read',
      createdAt: new Date(now - 23 * 60 * 60 * 1000),
    },
    {
      senderId: u3._id,
      groupId: groups[1]._id,
      text: 'Standup in 5 minutes',
      deliveredTo: [u1._id, u2._id, u3._id],
      status: 'sent',
      createdAt: new Date(now - 1 * 60 * 60 * 1000),
    },
    {
      senderId: u1._id,
      groupId: groups[2]._id,
      text: 'Anyone up for lunch?',
      deliveredTo: [u1._id, u2._id, u3._id],
      readBy: [u1._id],
      status: 'sent',
      createdAt: new Date(now - 30 * 60 * 1000),
    },
  ]);

  console.log('   ✅ Added group messages');

  console.log('\n✅ Group seed complete!\n');
  console.log('📋 Groups created:');
  groups.forEach((g) => {
    console.log(`   • ${g.name} (${g.inviteCode})`);
  });
  console.log('');

  await mongoose.connection.close();
  process.exit(0);
}

seedGroups().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});