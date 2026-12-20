import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { User, IUser } from '../models/User';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt';
import { AppError } from '../utils/AppError';
import { env } from '../config/env';
import type { RegisterInput, LoginInput } from '../types/authSchemas';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

function issueTokenPair(user: IUser): TokenPair {
  const accessToken = signAccessToken({ sub: user._id.toString(), role: user.role });
  const refreshToken = signRefreshToken({ sub: user._id.toString(), tokenId: uuidv4() });
  return { accessToken, refreshToken };
}

export async function registerUser(input: RegisterInput): Promise<{ user: IUser; tokens: TokenPair }> {
  const existing = await User.findOne({ email: input.email });
  if (existing) {
    throw new AppError('An account with this email already exists', 409);
  }

  const user = await User.create({
    name: input.name,
    email: input.email,
    password: input.password,
  });

  const tokens = issueTokenPair(user);
  user.refreshTokens = [tokens.refreshToken];
  await user.save();

  return { user, tokens };
}

export async function loginUser(input: LoginInput): Promise<{ user: IUser; tokens: TokenPair }> {
  const user = await User.findOne({ email: input.email }).select('+password +refreshTokens');
  if (!user || user.disabled) {
    throw new AppError('Invalid email or password', 401);
  }

  const isMatch = await user.comparePassword(input.password);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401);
  }

  const tokens = issueTokenPair(user);
  // Cap stored refresh tokens to avoid unbounded growth (max 5 concurrent sessions)
  user.refreshTokens = [...user.refreshTokens.slice(-4), tokens.refreshToken];
  await user.save();

  return { user, tokens };
}

export async function refreshTokens(oldRefreshToken: string): Promise<TokenPair> {
  let payload;
  try {
    payload = verifyRefreshToken(oldRefreshToken);
  } catch {
    throw new AppError('Invalid or expired refresh token', 401);
  }

  const user = await User.findById(payload.sub).select('+refreshTokens');
  if (!user || user.disabled || !user.refreshTokens.includes(oldRefreshToken)) {
    throw new AppError('Refresh token has been revoked', 401);
  }

  const tokens = issueTokenPair(user);
  user.refreshTokens = user.refreshTokens.filter((t) => t !== oldRefreshToken);
  user.refreshTokens.push(tokens.refreshToken);
  await user.save();

  return tokens;
}

export async function logoutUser(userId: string, refreshToken: string): Promise<void> {
  const user = await User.findById(userId).select('+refreshTokens');
  if (!user) return;
  user.refreshTokens = user.refreshTokens.filter((t) => t !== refreshToken);
  await user.save();
}

export async function requestPasswordReset(email: string): Promise<{ user: IUser; rawToken: string } | null> {
  const user = await User.findOne({ email });
  if (!user || user.disabled) {
    // Do not reveal whether the email exists
    return null;
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  user.passwordResetTokenHash = tokenHash;
  user.passwordResetExpiresAt = new Date(Date.now() + parseDurationMs(env.PASSWORD_RESET_EXPIRES_IN));
  await user.save();

  return { user, rawToken };
}

export async function resetPassword(rawToken: string, newPassword: string): Promise<void> {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select('+passwordResetTokenHash +passwordResetExpiresAt +refreshTokens');

  if (!user || user.disabled) {
    throw new AppError('Password reset token is invalid or has expired', 400);
  }

  user.password = newPassword;
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  user.refreshTokens = []; // force re-login everywhere after a password reset
  await user.save();
}

/** Parses simple duration strings like "1h", "15m", "7d" into milliseconds. */
function parseDurationMs(duration: string): number {
  const match = duration.match(/^(\d+)(ms|s|m|h|d)$/);
  if (!match) return 60 * 60 * 1000; // default 1h
  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers: Record<string, number> = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * multipliers[unit];
}
