import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../utils/logger';

function buildTransport() {
  if (!env.SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: parseInt(env.SMTP_PORT, 10),
    secure: parseInt(env.SMTP_PORT, 10) === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
}

export async function sendPasswordResetEmail(email: string, rawToken: string): Promise<void> {
  const resetUrl = `${env.CLIENT_URL}/reset-password?token=${rawToken}`;
  const transport = buildTransport();

  if (!transport) {
    // No SMTP configured yet (e.g. local dev) — log instead of throwing so the
    // flow is still testable before Module 2 wires up real email delivery.
    logger.warn('SMTP not configured; password reset link logged instead of emailed', {
      email,
      resetUrl,
    });
    return;
  }

  await transport.sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject: 'Reset your DocIntel password',
    html: `
      <p>We received a request to reset your DocIntel password.</p>
      <p><a href="${resetUrl}">Click here to reset your password</a>. This link expires soon.</p>
      <p>If you didn't request this, you can safely ignore this email.</p>
    `,
  });
}
