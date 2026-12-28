import { z } from 'zod';

/* ═══════════════════════════════════════════════════════════════════
   VALIDATE MIDDLEWARE
   Express 5 compatible — req.query/params are getter-only
   Zod v3 + v4 compatible — handles both `.issues` and `.errors`
   ═══════════════════════════════════════════════════════════════════ */
export const validate = (schema) => (req, res, next) => {
  try {
    const parsed = schema.parse({
      body: req.body ?? {},
      query: req.query ?? {},
      params: req.params ?? {},
    });

    /* ✅ req.body is a normal settable property */
    if (parsed.body !== undefined) {
      req.body = parsed.body;
    }

    /* ✅ Express 5: req.query is getter-only → use defineProperty */
    if (parsed.query !== undefined) {
      Object.defineProperty(req, 'query', {
        value: parsed.query,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }

    /* ✅ Express 5: req.params is getter-only → use defineProperty */
    if (parsed.params !== undefined) {
      Object.defineProperty(req, 'params', {
        value: parsed.params,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }

    return next();
  } catch (err) {
    /* ── Full diagnostic logs ── */
    console.error('\n══════════════════════════════════════════════════');
    console.error('[validate] FAILED');
    console.error('[validate] name   :', err?.name);
    console.error('[validate] message:', err?.message);
    console.error('[validate] issues :', JSON.stringify(err?.issues, null, 2));
    console.error('══════════════════════════════════════════════════\n');

    /* Extract issues — Zod v4 = .issues, v3 = .issues/.errors */
    const issues =
      (Array.isArray(err?.issues) && err.issues) ||
      (Array.isArray(err?.errors) && err.errors) ||
      [];

    /* Build readable message */
    const message = issues.length
      ? issues
          .map((e) => {
            const path = (e.path || [])
              .filter((p) => !['body', 'query', 'params'].includes(p))
              .join('.');
            return path ? `${path}: ${e.message}` : e.message;
          })
          .join('; ')
      : err?.message || 'Validation failed';

    return res.status(400).json({
      success: false,
      message,
      details: issues.map((e) => ({
        path: e.path || [],
        message: e.message,
        code: e.code,
      })),
    });
  }
};

/* ═══════════════════════════════════════════════════════════════════
   REUSABLE PRIMITIVES
   ═══════════════════════════════════════════════════════════════════ */
const emailField = z
  .string()
  .trim()
  .email('Invalid email')
  .transform((v) => v.toLowerCase());

const passwordField = z
  .string()
  .min(6, 'Password must be at least 6 chars')
  .max(100);

const usernameField = z
  .string()
  .trim()
  .regex(/^[a-z0-9_.]{3,30}$/, 'Invalid username');

/* ═══════════════════════════════════════════════════════════════════
   SCHEMAS
   ═══════════════════════════════════════════════════════════════════ */
export const schemas = {
  /* ═════════ Auth ═════════ */

  signup: z.object({
    body: z
      .object({
        email: emailField,
        fullName: z.string().trim().min(2).max(50).optional(),
        fullname: z.string().trim().min(2).max(50).optional(),
        password: passwordField,
        bio: z.string().max(200).optional(),
        username: usernameField.optional(),
      })
      .refine((d) => Boolean(d.fullName || d.fullname), {
        message: 'fullName is required',
        path: ['fullName'],
      })
      .transform((d) => ({
        email: d.email,
        fullName: d.fullName || d.fullname,
        password: d.password,
        bio: d.bio,
        username: d.username,
      })),
  }),

  login: z.object({
    body: z.object({
      email: emailField,
      password: z.string().min(1, 'Password required'),
    }),
  }),

  updateProfile: z.object({
    body: z.object({
      fullName: z.string().trim().min(2).max(50).optional(),
      bio: z.string().max(200).optional(),
      username: usernameField.optional(),
      phone: z.string().trim().optional(),
      location: z.string().trim().max(100).optional(),
      website: z.string().trim().url().optional().or(z.literal('')),
      statusMessage: z.string().trim().max(80).optional(),
      statusEmoji: z.string().max(8).optional(),
      profilePic: z.string().optional(),
      preferences: z.any().optional(),
      language: z.string().optional(),
      timezone: z.string().optional(),
      notifSound: z.boolean().optional(),
      notifDesktop: z.boolean().optional(),
      notifEmail: z.boolean().optional(),
      loginAlerts: z.boolean().optional(),
      recoveryEmail: z.string().trim().email().optional(),
    }),
  }),

  changePassword: z.object({
    body: z.object({
      currentPassword: z.string().min(1, 'Current password required'),
      newPassword: passwordField,
    }),
  }),

  /* ═════════ Messages ═════════ */

  sendMessage: z.object({
    params: z.object({ id: z.string() }),
    body: z.object({
      text: z.string().max(5000).optional(),
      image: z.string().optional(),
      file: z.string().optional(),
      fileName: z.string().optional(),
      fileSize: z.number().optional(),
      audio: z.string().optional(),
      duration: z.number().optional(),
      video: z.string().optional(),
      replyTo: z.string().optional(),
      clientId: z.string().optional(),
      priority: z.enum(['normal', 'high', 'urgent']).optional(),
    }),
  }),

  react: z.object({
    params: z.object({ id: z.string() }),
    body: z.object({ emoji: z.string().min(1).max(8) }),
  }),

  editMessage: z.object({
    params: z.object({ id: z.string() }),
    body: z.object({ text: z.string().min(1).max(5000) }),
  }),

  /* ═════════ Groups ═════════ */

  createGroup: z.object({
    body: z.object({
      name: z.string().trim().min(1).max(100),
      description: z.string().max(500).optional(),
      memberIds: z.array(z.string()).optional(),
      isPublic: z.boolean().optional(),
    }),
  }),

  /* ═════════ Report ═════════ */

  report: z.object({
    body: z.object({
      userId: z.string().min(1, 'userId is required'),
      messageId: z.string().nullable().optional(),
      reason: z.enum([
        'spam',
        'harassment',
        'hate_speech',
        'violence',
        'inappropriate',
        'impersonation',
        'other',
      ]),
      description: z.string().max(1000).optional(),
    }),
  }),

  /* ═════════ Calls ═════════ */

  initiateCall: z.object({
    body: z.object({
      receiverId: z.string().min(1),
      type: z.enum(['voice', 'video']),
    }),
  }),
};