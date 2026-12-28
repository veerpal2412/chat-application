// tests/auth.test.js
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../server.js';

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URI_TEST || 'mongodb://localhost:27017/chatapp_test');
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
});

describe('Auth', () => {
  test('POST /api/auth/signup — creates user', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'test@test.com',
        fullName: 'Test User',
        password: 'password123',
      });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeTruthy();
  });

  test('POST /api/auth/login — wrong password fails', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@test.com', password: 'wrong' });
    expect(res.body.success).toBe(false);
  });
});