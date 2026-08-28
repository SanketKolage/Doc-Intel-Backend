import { signAccessToken, verifyAccessToken, signRefreshToken, verifyRefreshToken } from '../jwt';

describe('jwt utils', () => {
  it('signs and verifies an access token round-trip', () => {
    const token = signAccessToken({ sub: 'user123', role: 'user' });
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe('user123');
    expect(payload.role).toBe('user');
  });

  it('signs and verifies a refresh token round-trip', () => {
    const token = signRefreshToken({ sub: 'user123', tokenId: 'abc-123' });
    const payload = verifyRefreshToken(token);
    expect(payload.sub).toBe('user123');
    expect(payload.tokenId).toBe('abc-123');
  });

  it('throws when verifying a garbage token', () => {
    expect(() => verifyAccessToken('not-a-real-token')).toThrow();
  });

  it('access and refresh tokens are not interchangeable (different secrets)', () => {
    const accessToken = signAccessToken({ sub: 'user123', role: 'admin' });
    expect(() => verifyRefreshToken(accessToken)).toThrow();
  });
});
