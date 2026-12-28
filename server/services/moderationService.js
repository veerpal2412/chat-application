import Report from '../models/Report.js';
import logger from '../lib/logger.js';

const BANNED_WORDS = (process.env.BANNED_WORDS || '').split(',').filter(Boolean);

/* Simple profanity / content filter */
class ModerationService {
  /* ─────── Check text for banned words ─────── */
  checkText(text) {
    if (!text || typeof text !== 'string') return { clean: true };

    const lower = text.toLowerCase();
    const found = [];

    for (const word of BANNED_WORDS) {
      if (lower.includes(word.toLowerCase())) {
        found.push(word);
      }
    }

    return {
      clean: found.length === 0,
      found,
      severity: found.length > 2 ? 'high' : found.length > 0 ? 'low' : 'none',
    };
  }

  /* ─────── Auto-report if content is bad ─────── */
  async autoReport({ userId, reportedUserId, messageId, reason, description }) {
    try {
      const report = await Report.create({
        reporterId: userId,
        reportedUserId,
        messageId,
        reason,
        description,
        status: 'pending',
      });
      logger.warn(`[moderation] auto-report: ${report._id}`);
      return report;
    } catch (err) {
      logger.error('[moderation.autoReport]', err.message);
      return null;
    }
  }

  /* ─────── Check if user can send ─────── */
  async canSend(userId, text) {
    const check = this.checkText(text);
    if (!check.clean) {
      return {
        allowed: false,
        reason: 'Message contains prohibited content',
      };
    }
    return { allowed: true };
  }

  /* ─────── Rate-based spam detection ─────── */
  async checkSpam(userId, recentMessageCount) {
    if (recentMessageCount > 100) {
      return { spam: true, reason: 'Too many messages in short time' };
    }
    return { spam: false };
  }
}

export default new ModerationService();