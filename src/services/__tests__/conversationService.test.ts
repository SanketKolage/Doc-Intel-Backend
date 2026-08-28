import { deriveTitle } from '../conversationService';

describe('deriveTitle', () => {
  it('returns short messages unchanged', () => {
    expect(deriveTitle('Should I take this job offer?')).toBe('Should I take this job offer?');
  });

  it('truncates long messages to 60 chars with ellipsis', () => {
    const long = 'a'.repeat(100);
    const result = deriveTitle(long);
    expect(result.length).toBe(60);
    expect(result.endsWith('...')).toBe(true);
  });

  it('collapses internal whitespace', () => {
    expect(deriveTitle('hello    world\n\nfoo')).toBe('hello world foo');
  });

  it('falls back to a default title for empty input', () => {
    expect(deriveTitle('   ')).toBe('New conversation');
  });
});
