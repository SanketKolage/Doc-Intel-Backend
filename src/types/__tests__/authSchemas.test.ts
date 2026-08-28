import { registerSchema, loginSchema, updateProfileSchema } from '../authSchemas';

describe('registerSchema', () => {
  const valid = { name: 'Ada Lovelace', email: 'ada@example.com', password: 'StrongPass1' };

  it('accepts a valid registration payload', () => {
    expect(registerSchema.safeParse(valid).success).toBe(true);
  });

  it('lowercases and trims email', () => {
    const result = registerSchema.safeParse({ ...valid, email: '  ADA@Example.com  ' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe('ada@example.com');
  });

  it('rejects a password missing an uppercase letter', () => {
    expect(registerSchema.safeParse({ ...valid, password: 'weakpass1' }).success).toBe(false);
  });

  it('rejects a password missing a number', () => {
    expect(registerSchema.safeParse({ ...valid, password: 'WeakPassword' }).success).toBe(false);
  });

  it('rejects a password under 8 characters', () => {
    expect(registerSchema.safeParse({ ...valid, password: 'Sh0rt' }).success).toBe(false);
  });

  it('rejects an invalid email', () => {
    expect(registerSchema.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
  });

  it('rejects a name under 2 characters', () => {
    expect(registerSchema.safeParse({ ...valid, name: 'A' }).success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('accepts any non-empty password (strength only enforced at registration)', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x' }).success).toBe(true);
  });

  it('rejects an empty password', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });
});

describe('updateProfileSchema', () => {
  it('accepts a partial update with only preferences', () => {
    const result = updateProfileSchema.safeParse({ preferences: { riskTolerance: 'high' } });
    expect(result.success).toBe(true);
  });

  it('accepts an empty object (no-op update)', () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(true);
  });

  it('rejects an invalid riskTolerance value', () => {
    const result = updateProfileSchema.safeParse({ preferences: { riskTolerance: 'extreme' } });
    expect(result.success).toBe(false);
  });
});
