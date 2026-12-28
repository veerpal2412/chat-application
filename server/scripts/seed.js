import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Message from '../models/Message.js';
import Group from '../models/Group.js';
import { connetDB } from '../lib/db.js';

async function seed() {
  console.log('🌱 Starting seed...\n');

  await connetDB();

  /* ─────── Clear existing ─────── */
  console.log('🗑️  Clearing existing data...');
  await Promise.all([
    User.deleteMany({}),
    Message.deleteMany({}),
    Group.deleteMany({}),
  ]);

  /* ─────── Create users ─────── */
  console.log('👥 Creating users...');
  const password = await bcrypt.hash('password123', 10);

  const users = await User.insertMany([
    {
      email: 'alice@test.com',
      fullName: 'Alice Johnson',
      username: 'alice',
      password,
      bio: 'Product designer. Coffee lover ☕',
      emailVerified: true,
      presence: 'available',
      lastSeenAt: new Date(),
    },
    {
      email: 'bob@test.com',
      fullName: 'Bob Smith',
      username: 'bob',
      password,
      bio: 'Full-stack developer. Building cool things 🚀',
      emailVerified: true,
      presence: 'available',
      lastSeenAt: new Date(),
    },
    {
      email: 'charlie@test.com',
      fullName: 'Charlie Brown',
      username: 'charlie',
      password,
      bio: 'Just here to chat!',
      emailVerified: false,
      presence: 'away',
      lastSeenAt: new Date(Date.now() - 30 * 60 * 1000),
    },
    {
      email: 'admin@test.com',
      fullName: 'Admin User',
      username: 'admin',
      password,
      role: 'admin',
      bio: 'System administrator',
      emailVerified: true,
      presence: 'available',
      lastSeenAt: new Date(),
    },
  ]);

  console.log(`   ✅ Created ${users.length} users`);

  /* ─────── Create 1:1 messages ─────── */
  console.log('💬 Creating 1:1 messages...');

  const sampleMessages = [
    { from: 0, to: 1, text: 'Hey Bob! How are you?', hoursAgo: 48 },
    { from: 1, to: 0, text: 'Hey Alice! Doing great, thanks!', hoursAgo: 47 },
    { from: 0, to: 1, text: 'Want to grab coffee later?', hoursAgo: 46 },
    { from: 1, to: 0, text: 'Sure! How about 4pm at the usual place?', hoursAgo: 45 },
    { from: 0, to: 1, text: 'Perfect! See you then 👋', hoursAgo: 44 },
    { from: 1, to: 2, text: 'Charlie, you around?', hoursAgo: 24 },
    { from: 2, to: 1, text: 'Yes! What\'s up?', hoursAgo: 23 },
    { from: 0, to: 2, text: 'Hi Charlie, welcome!', hoursAgo: 12 },
    { from: 1, to: 0, text: 'Just finished a new project 🎉', hoursAgo: 3 },
    { from: 0, to: 1, text: 'Awesome! Tell me more', hoursAgo: 2 },
  ];

  const messagesToCreate = sampleMessages.map((m) => {
    const senderId = users[m.from]._id;
    const receiverId = users[m.to]._id;
    const createdAt = new Date(Date.now() - m.hoursAgo * 60 * 60 * 1000);

    return {
      senderId,
      receiverId,
      text: m.text,
      type: 'text',
      deliveredTo: [senderId, receiverId],
      readBy: [senderId, receiverId],
      status: 'read',
      createdAt,
      updatedAt: createdAt,
    };
  });

  await Message.insertMany(messagesToCreate);
  console.log(`   ✅ Created ${messagesToCreate.length} messages`);

  /* ─────── Create reactions ─────── */
  console.log('❤️  Adding reactions...');
  const firstMsg = await Message.findOne({
    senderId: users[0]._id,
    receiverId: users[1]._id,
  });

  if (firstMsg) {
    firstMsg.reactions = [
      { userId: users[1]._id, emoji: '❤️', createdAt: new Date() },
    ];
    firstMsg.reactionCounts = new Map([['❤️', 1]]);
    await firstMsg.save();
    console.log('   ✅ Added reactions');
  }

  /* ─────── Create a group ─────── */
  console.log('👥 Creating group...');
  const group = await Group.create({
    name: 'Test Team',
    description: 'A demo group for testing',
    createdBy: users[0]._id,
    admins: [users[0]._id],
    inviteCode: 'DEMO2024',
    isPublic: false,
    members: [
      { userId: users[0]._id, role: 'admin', joinedAt: new Date() },
      { userId: users[1]._id, role: 'member', joinedAt: new Date() },
      { userId: users[2]._id, role: 'member', joinedAt: new Date() },
    ],
  });

  /* ─────── Group messages ─────── */
  await Message.insertMany([
    {
      senderId: users[0]._id,
      receiverId: null,
      groupId: group._id,
      text: 'Welcome to the team group! 🎉',
      type: 'text',
      deliveredTo: [users[0]._id, users[1]._id, users[2]._id],
      readBy: [users[0]._id, users[1]._id, users[2]._id],
      status: 'read',
      createdAt: new Date(Date.now() - 5 * 60 * 60 * 1000),
    },
    {
      senderId: users[1]._id,
      receiverId: null,
      groupId: group._id,
      text: 'Thanks for creating this!',
      type: 'text',
      deliveredTo: [users[0]._id, users[1]._id, users[2]._id],
      readBy: [users[0]._id, users[1]._id],
      status: 'read',
      createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
    },
  ]);

  console.log('   ✅ Created group + messages');

  /* ─────── Summary ─────── */
  console.log('\n✅ Seed complete!\n');
  console.log('📋 Login credentials:');
  console.log('   ┌────────────────────────┬──────────────┐');
  console.log('   │ Email                  │ Password     │');
  console.log('   ├────────────────────────┼──────────────┤');
  console.log('   │ alice@test.com         │ password123  │');
  console.log('   │ bob@test.com           │ password123  │');
  console.log('   │ charlie@test.com       │ password123  │');
  console.log('   │ admin@test.com         │ password123  │ (admin)');
  console.log('   └────────────────────────┴──────────────┘');
  console.log('\n🔗 Group invite code: DEMO2024\n');

  await mongoose.connection.close();
  process.exit(0);
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});