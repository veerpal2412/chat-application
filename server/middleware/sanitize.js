import { sanitizeMessage, sanitizeUserInput, stripHtml } from '../lib/sanitizers.js';

/* Sanitize all string fields in req.body */
export const sanitizeBody = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeUserInput(req.body);
  }
  next();
};

/* Sanitize message text specifically */
export const sanitizeMessageText = (req, res, next) => {
  if (req.body?.text) {
    req.body.text = sanitizeMessage(req.body.text);
  }
  next();
};

/* Sanitize query params */
export const sanitizeQuery = (req, res, next) => {
  if (req.query) {
    for (const key in req.query) {
      if (typeof req.query[key] === 'string') {
        req.query[key] = stripHtml(req.query[key]).trim();
      }
    }
  }
  next();
};