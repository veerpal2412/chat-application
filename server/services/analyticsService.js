import logger from '../lib/logger.js';

/* Simple event tracker — replace with PostHog/Mixpanel in production */
const events = new Map();
const counters = new Map();

class AnalyticsService {
  /* ─────── Track event ─────── */
  track(event, properties = {}, userId = null) {
    const entry = {
      event,
      properties,
      userId,
      timestamp: new Date().toISOString(),
    };

    events.set(entry.timestamp + Math.random(), entry);
    logger.info('[analytics]', { event, userId, ...properties });

    /* Keep only last 1000 events in memory */
    if (events.size > 1000) {
      const firstKey = events.keys().next().value;
      events.delete(firstKey);
    }

    /* Increment counter */
    counters.set(event, (counters.get(event) || 0) + 1);
  }

  /* ─────── User actions ─────── */
  userSignedUp(userId) {
    this.track('user_signed_up', {}, userId);
  }

  userLoggedIn(userId, method = 'password') {
    this.track('user_logged_in', { method }, userId);
  }

  messageSent(userId, { type = 'text', recipientType = 'user' }) {
    this.track('message_sent', { type, recipientType }, userId);
  }

  groupCreated(userId, memberCount) {
    this.track('group_created', { memberCount }, userId);
  }

  callInitiated(userId, type) {
    this.track('call_initiated', { type }, userId);
  }

  /* ─────── Metrics ─────── */
  getCounters() {
    return Object.fromEntries(counters);
  }

  getRecentEvents(limit = 100) {
    return Array.from(events.values()).slice(-limit);
  }

  reset() {
    events.clear();
    counters.clear();
  }
}

export default new AnalyticsService();