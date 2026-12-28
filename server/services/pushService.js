import webpush from 'web-push';
import config from '../lib/config.js';
import logger from '../lib/logger.js';

const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@chatapp.local';

const isConfigured = Boolean(VAPID_PUBLIC && VAPID_PRIVATE);

if (isConfigured) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
  logger.info('[push] VAPID configured');
} else {
  logger.info('[push] VAPID not configured — push notifications disabled');
}

/* Store subscriptions per user (in production, use DB) */
const subscriptions = new Map();

class PushService {
  isAvailable() {
    return isConfigured;
  }

  getPublicKey() {
    return VAPID_PUBLIC;
  }

  subscribe(userId, subscription) {
    const uid = userId.toString();
    if (!subscriptions.has(uid)) {
      subscriptions.set(uid, new Map());
    }
    const key = subscription.endpoint;
    subscriptions.get(uid).set(key, subscription);
    return true;
  }

  unsubscribe(userId, endpoint) {
    const uid = userId.toString();
    const userSubs = subscriptions.get(uid);
    if (!userSubs) return false;
    return userSubs.delete(endpoint);
  }

  unsubscribeAll(userId) {
    return subscriptions.delete(userId.toString());
  }

  getUserSubscriptions(userId) {
    return Array.from(subscriptions.get(userId.toString())?.values() || []);
  }

  async send(userId, payload) {
    if (!isConfigured) return { success: false, reason: 'not_configured' };

    const subs = this.getUserSubscriptions(userId);
    if (subs.length === 0) return { success: false, reason: 'no_subscriptions' };

    const results = [];
    for (const sub of subs) {
      try {
        await webpush.sendNotification(sub, JSON.stringify(payload));
        results.push({ endpoint: sub.endpoint, success: true });
      } catch (err) {
        logger.warn(`[push] send failed: ${err.message}`);
        results.push({ endpoint: sub.endpoint, success: false, error: err.message });
        /* Remove invalid subscriptions */
        if (err.statusCode === 410 || err.statusCode === 404) {
          this.unsubscribe(userId, sub.endpoint);
        }
      }
    }
    return { success: true, results };
  }

  async sendToAll(payload) {
    if (!isConfigured) return { success: false };
    const allResults = [];
    for (const userId of subscriptions.keys()) {
      const r = await this.send(userId, payload);
      allResults.push({ userId, ...r });
    }
    return { success: true, results: allResults };
  }
}

export default new PushService();