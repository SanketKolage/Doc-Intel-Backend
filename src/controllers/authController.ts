import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../utils/AppError';
import { env } from '../config/env';
import { AuthenticatedRequest } from '../middleware/auth';
import {
  registerUser,
  loginUser,
  refreshTokens,
  logoutUser,
  requestPasswordReset,
  resetPassword,
} from '../services/authService';
import { User } from '../models/User';
import { sendPasswordResetEmail } from '../services/emailService';

const REFRESH_COOKIE_NAME = 'pados_refresh_token';

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
}

export const register = asyncHandler(async (req: Request, res: Response) => {
  const { user, tokens } = await registerUser(req.body);
  setRefreshCookie(res, tokens.refreshToken);
  res.status(201).json({
    success: true,
    message: 'Account created successfully',
    data: { user, accessToken: tokens.accessToken },
  });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { user, tokens } = await loginUser(req.body);
  setRefreshCookie(res, tokens.refreshToken);
  res.status(200).json({
    success: true,
    message: 'Logged in successfully',
    data: { user, accessToken: tokens.accessToken },
  });
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME] ?? req.body.refreshToken;
  if (!token) throw new AppError('Refresh token missing', 401);

  const tokens = await refreshTokens(token);
  setRefreshCookie(res, tokens.refreshToken);
  res.status(200).json({
    success: true,
    data: { accessToken: tokens.accessToken },
  });
});

export const logout = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME] ?? req.body.refreshToken;
  if (req.user && token) {
    await logoutUser(req.user.id, token);
  }
  clearRefreshCookie(res);
  res.status(200).json({ success: true, message: 'Logged out successfully' });
});

export const getMe = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const user = await User.findById(req.user!.id);
  if (!user) throw new AppError('User not found', 404);
  res.status(200).json({ success: true, data: { user } });
});

export const updateMe = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const user = await User.findById(req.user!.id);
  if (!user) throw new AppError('User not found', 404);

  const { name, preferences } = req.body;
  if (name) user.name = name;
  if (preferences) user.preferences = { ...user.preferences, ...preferences };
  await user.save();

  res.status(200).json({ success: true, data: { user } });
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const result = await requestPasswordReset(req.body.email);

  // Always return a generic success response so we never reveal account existence
  if (result) {
    await sendPasswordResetEmail(result.user.email, result.rawToken);
  }

  res.status(200).json({
    success: true,
    message: 'If an account with that email exists, a password reset link has been sent.',
  });
});

export const resetPasswordHandler = asyncHandler(async (req: Request, res: Response) => {
  await resetPassword(req.body.token, req.body.newPassword);
  res.status(200).json({
    success: true,
    message: 'Password has been reset. Please log in with your new password.',
  });
});
