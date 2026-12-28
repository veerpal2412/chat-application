import 'dotenv/config';
import mongoose from 'mongoose';
import readline from 'readline';
import User from '../models/User.js';
import { connetDB } from '../lib/db.js';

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

const ROLES = ['user', 'moderator', 'admin'];

async function makeAdmin() {
  console.log('\n👑 Make Admin Script\n');
  await connetDB();

  /* Get email from CLI or prompt */
  let email = process.argv[2];
  if (!email) {
    email = await askQuestion('Enter user email: ');
  }

  if (!email) {
    console.log('❌ Email required');
    process.exit(1);
  }

  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) {
    console.log(`❌ User not found: ${email}`);
    console.log('\n📋 Available users:');
    const users = await User.find().select('email fullName role').limit(20);
    users.forEach((u) => {
      console.log(`   • ${u.email} (${u.fullName}) — ${u.role}`);
    });
    process.exit(1);
  }

  console.log(`\n👤 User found:`);
  console.log(`   Name: ${user.fullName}`);
  console.log(`   Email: ${user.email}`);
  console.log(`   Current role: ${user.role}`);

  let role = process.argv[3];
  if (!role) {
    const input = await askQuestion(`\nNew role (${ROLES.join('/')}) [admin]: `);
    role = input || 'admin';
  }

  if (!ROLES.includes(role)) {
    console.log(`❌ Invalid role: ${role}`);
    process.exit(1);
  }

  const confirm = await askQuestion(`\nChange "${user.email}" from "${user.role}" to "${role}"? (y/N): `);
  if (confirm.toLowerCase() !== 'y') {
    console.log('❌ Cancelled.');
    process.exit(0);
  }

  user.role = role;
  await user.save();

  console.log(`\n✅ Success! ${user.email} is now a ${role}\n`);

  await mongoose.connection.close();
  process.exit(0);
}

makeAdmin().catch((err) => {
  console.error('❌ Failed:', err);
  process.exit(1);
});