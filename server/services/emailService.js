import nodemailer from 'nodemailer';
import config from '../lib/config.js';
import logger from '../lib/logger.js';

const transporter = config.smtp.user
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    })
  : null;

class EmailService {
  /* ─────── Base send ─────── */
  async send({ to, subject, html, text, attachments = [], replyTo }) {
    if (!transporter) {
      logger.info('[email] DEV fallback (no SMTP)', {
        to,
        subject,
        preview: (text || html || '').replace(/<[^>]+>/g, ' ').slice(0, 200),
      });
      return { success: true, dev: true };
    }

    try {
      await transporter.sendMail({
        from: `"ChatApp" <${config.smtp.user}>`,
        to,
        subject,
        html,
        text,
        attachments,
        replyTo,
      });
      logger.info(`[email] sent to ${to}: ${subject}`);
      return { success: true };
    } catch (err) {
      logger.error('[email] failed:', err.message);
      return { success: false, error: err.message };
    }
  }

  /* ─────── Templates ─────── */
  _wrap(body) {
    return `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: auto; padding: 20px; background: #f9fafb;">
        <div style="background: white; padding: 30px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.05);">
          ${body}
        </div>
        <p style="color: #9ca3af; font-size: 12px; text-align: center; margin-top: 20px;">
          This is an automated message from ChatApp. Please don't reply.
        </p>
      </div>
    `;
  }

  _button(url, text, color = '#10b981') {
    return `
      <div style="text-align: center; margin: 30px 0;">
        <a href="${url}" style="display: inline-block; padding: 14px 32px; background: ${color}; color: white; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 15px;">
          ${text}
        </a>
      </div>
    `;
  }

  /* ─────── Specific emails ─────── */
  async sendOtp(to, otp, expiresInMin = 10) {
    return this.send({
      to,
      subject: `Your verification code: ${otp}`,
      html: this._wrap(`
        <h2 style="color: #059669; margin-top: 0;">Verify your email</h2>
        <p>Enter this code to verify your email address:</p>
        <div style="font-size: 36px; font-weight: bold; letter-spacing: 8px; padding: 20px; background: #ecfdf5; text-align: center; border-radius: 8px; color: #059669; margin: 20px 0; font-family: monospace;">
          ${otp}
        </div>
        <p style="color: #666; font-size: 14px;">This code expires in ${expiresInMin} minutes.</p>
      `),
      text: `Your ChatApp verification code is: ${otp}`,
    });
  }

  async sendPasswordReset(to, resetUrl, expiresInMin = 30) {
    return this.send({
      to,
      subject: 'Reset your password',
      html: this._wrap(`
        <h2 style="color: #059669; margin-top: 0;">Reset your password</h2>
        <p>Click the button below to reset your password. This link expires in ${expiresInMin} minutes.</p>
        ${this._button(resetUrl, 'Reset Password')}
        <p style="color: #666; font-size: 13px;">Or copy this link: <br><code style="background:#f3f4f6;padding:4px 8px;border-radius:4px;word-break:break-all;">${resetUrl}</code></p>
        <p style="color: #999; font-size: 12px;">If you didn't request this, ignore this email.</p>
      `),
      text: `Reset your ChatApp password: ${resetUrl}`,
    });
  }

  async sendMagicLink(to, loginUrl, expiresInMin = 15) {
    return this.send({
      to,
      subject: 'Your sign-in link',
      html: this._wrap(`
        <h2 style="color: #059669; margin-top: 0;">Sign in to ChatApp</h2>
        <p>Click below to sign in instantly. This link expires in ${expiresInMin} minutes.</p>
        ${this._button(loginUrl, 'Sign In')}
        <p style="color: #666; font-size: 13px;">${loginUrl}</p>
      `),
      text: `Sign in to ChatApp: ${loginUrl}`,
    });
  }

  async sendWelcome(to, fullName) {
    return this.send({
      to,
      subject: `Welcome to ChatApp, ${fullName}!`,
      html: this._wrap(`
        <h2 style="color: #059669; margin-top: 0;">Welcome, ${fullName}! 👋</h2>
        <p>Your account is ready. Start chatting with friends today.</p>
        ${this._button(config.clientUrl, 'Open ChatApp')}
      `),
    });
  }

  async sendNewDeviceAlert(to, deviceInfo) {
    return this.send({
      to,
      subject: '⚠️ New sign-in from unknown device',
      html: this._wrap(`
        <h2 style="color: #f59e0b; margin-top: 0;">New sign-in detected</h2>
        <p>We noticed a sign-in from a new device:</p>
        <div style="background: #fef3c7; padding: 15px; border-radius: 8px; margin: 15px 0;">
          <p style="margin: 5px 0;"><strong>Device:</strong> ${deviceInfo.os} · ${deviceInfo.browser}</p>
          <p style="margin: 5px 0;"><strong>IP:</strong> ${deviceInfo.ip}</p>
          <p style="margin: 5px 0;"><strong>Time:</strong> ${new Date().toLocaleString()}</p>
        </div>
        <p>If this was you, no action needed. Otherwise, change your password immediately.</p>
        ${this._button(`${config.clientUrl}/profile`, 'Review Activity', '#ef4444')}
      `),
    });
  }

  async sendAccountLocked(to, unlockTime) {
    return this.send({
      to,
      subject: '🔒 Account temporarily locked',
      html: this._wrap(`
        <h2 style="color: #ef4444; margin-top: 0;">Account locked</h2>
        <p>Your account has been temporarily locked due to too many failed login attempts.</p>
        <p>You can try again after: <strong>${unlockTime}</strong></p>
        <p>If this wasn't you, reset your password immediately.</p>
      `),
    });
  }

  async sendVerificationSuccess(to, fullName) {
    return this.send({
      to,
      subject: '✅ Email verified successfully',
      html: this._wrap(`
        <h2 style="color: #059669; margin-top: 0;">Email verified</h2>
        <p>Hi ${fullName}, your email is now verified. Enjoy full access to ChatApp.</p>
      `),
    });
  }

  async sendDeactivationConfirmation(to, fullName) {
    return this.send({
      to,
      subject: 'Account deactivated',
      html: this._wrap(`
        <h2 style="color: #f59e0b; margin-top: 0;">Account deactivated</h2>
        <p>Hi ${fullName}, your account has been deactivated. You have 30 days to reactivate by logging back in.</p>
      `),
    });
  }

  async sendDeletionConfirmation(to, fullName) {
    return this.send({
      to,
      subject: 'Account deleted',
      html: this._wrap(`
        <h2 style="color: #ef4444; margin-top: 0;">Account deleted</h2>
        <p>Hi ${fullName}, your account has been permanently deleted. All your data has been removed.</p>
      `),
    });
  }
}

export default new EmailService();