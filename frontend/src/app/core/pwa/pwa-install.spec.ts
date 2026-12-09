import { platformOf } from './pwa-install';

describe('platformOf', () => {
  it('recognises an iPhone and an iPad that reports a Mac user agent', () => {
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)', 5)).toBe('ios');
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios');
  });

  it('keeps a Mac without touch screen on the desktop path', () => {
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('desktop');
  });

  it('recognises Android', () => {
    expect(platformOf('Mozilla/5.0 (Linux; Android 13; SM-A145F) Chrome/131', 5)).toBe('android');
  });
});
