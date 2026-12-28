import nodemailer from 'nodemailer';
import config from './config.js';
import logger from './logger.js';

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

const sendMail = async ({ to, subject, html, text }) => {
  // Dev fallback — log to console if no SMTP
  if (!transporter) {
    logger.info('[email] DEV fallback (no SMTP configured)', {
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
    });
    logger.info(`[email] Sent to ${to}: ${subject}`);
    return { success: true };
  } catch (err) {
    logger.error('[email] Send failed:', err.message);
    return { success: false, error: err.message };
  }
};

/* ─── Templates ─── */
const wrap = (body) => `
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; background: #f9fafb;">
    <div style="background: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.05);">
      ${body}
    </div>
    <p style="color: #9ca3af; font-size: 12px; text-align: center; margin-top: 20px;">
      This is an automated message from ChatApp. Please don't reply.
    </p>
  </div>
`;

export const sendOtpEmail = async (email, otp) => {
  return sendMail({
    to: email,
    subject: `Your verification code: ${otp}`,
    html: wrap(`
      <h2 style="color: #059669;">Verify your email</h2>
      <p>Enter this code to verify your email address:</p>
      <div style="font-size: 36px; font-weight: bold; letter-spacing: 8px; padding: 20px; background: #ecfdf5; text-align: center; border-radius: 8px; color: #059669; margin: 20px 0;">
        ${otp}
      </div>
      <p style="color: #666; font-size: 14px;">This code expires in 10 minutes.</p>
    `),
    text: `Your ChatApp verification code is: ${otp}`,
  });
};

export const sendPasswordResetEmail = async (email, resetUrl) => {
  return sendMail({
    to: email,
    subject: 'Reset your password',
    html: wrap(`
      <h2 style="color: #059669;">Reset your password</h2>
      <p>Click the button below to reset your password. This link expires in 30 minutes.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${resetUrl}" style="display: inline-block; padding: 12px 32px; background: #10b981; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Reset Password
        </a>
      </div>
      <p style="color: #666; font-size: 13px;">Or copy this link: ${resetUrl}</p>
      <p style="color: #999; font-size: 12px;">If you didn't request this, ignore this email.</p>
    `),
    text: `Reset your ChatApp password: ${resetUrl}`,
  });
};

export const sendMagicLinkEmail = async (email, loginUrl) => {
  return sendMail({
    to: email,
    subject: 'Your sign-in link',
    html: wrap(`
      <h2 style="color: #059669;">Sign in to ChatApp</h2>
      <p>Click below to sign in instantly. This link expires in 15 minutes.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${loginUrl}" style="display: inline-block; padding: 12px 32px; background: #10b981; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Sign In
        </a>
      </div>
      <p style="color: #666; font-size: 13px;">${loginUrl}</p>
    `),
    text: `Sign in to ChatApp: ${loginUrl}`,
  });
};

export const sendWelcomeEmail = async (email, fullName) => {
  return sendMail({
    to: email,
    subject: `Welcome to ChatApp, ${fullName}!`,
    html: wrap(`
      <h2 style="color: #059669;">Welcome, ${fullName}! 👋</h2>
      <p>Your account is ready. Start chatting with friends today.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${config.clientUrl}" style="display: inline-block; padding: 12px 32px; background: #10b981; color: white; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Open ChatApp
        </a>
      </div>
    `),
  });
};

export const sendNewDeviceAlert = async (email, deviceInfo) => {
  return sendMail({
    to: email,
    subject: '⚠️ New sign-in from unknown device',
    html: wrap(`
      <h2 style="color: #f59e0b;">New sign-in detected</h2>
      <p>We noticed a sign-in from a new device:</p>
      <div style="background: #fef3c7; padding: 15px; border-radius: 6px; margin: 15px 0;">
        <p><strong>Device:</strong> ${deviceInfo.os} · ${deviceInfo.browser}</p>
        <p><strong>IP:</strong> ${deviceInfo.ip}</p>
        <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
      </div>
      <p>If this was you, no action needed. Otherwise, change your password immediately.</p>
    `),
  });
};