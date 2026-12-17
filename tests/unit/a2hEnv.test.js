import { describe, it, expect } from 'vitest';
import { a2hEnv } from '../../src/logic/a2hEnv.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

describe('a2hEnv', () => {
  it('分得出 LINE、FB/IG、iPhone、Android、電腦', () => {
    expect(a2hEnv(`${IPHONE} Line/14.0.0`)).toBe('line');
    expect(a2hEnv(`${ANDROID} Instagram 300.0`)).toBe('inapp');
    expect(a2hEnv(`${IPHONE} [FBAN/FBIOS;FBAV/450.0]`)).toBe('inapp');
    expect(a2hEnv(IPHONE)).toBe('ios');
    expect(a2hEnv(ANDROID)).toBe('android');
    expect(a2hEnv('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36')).toBe('desktop');
  });
});
