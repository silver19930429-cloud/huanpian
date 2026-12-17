import { describe, it, expect } from 'vitest';
import { normalizeSocial, socialView, cleanSocials } from '../../src/logic/socials.js';

describe('社群帳號', () => {
  it('去掉 @ 和貼上的網址', () => {
    expect(normalizeSocial('instagram', '@huan.pian')).toEqual({ handle: 'huan.pian' });
    expect(normalizeSocial('instagram', 'https://www.instagram.com/huan.pian/?hl=zh-tw')).toEqual({ handle: 'huan.pian' });
    expect(normalizeSocial('threads', 'https://www.threads.net/@huan_pian')).toEqual({ handle: 'huan_pian' });
  });
  it('擋掉空白和怪字元', () => {
    expect(normalizeSocial('x', '').error).toBeTruthy();
    expect(normalizeSocial('x', 'a b').error).toBeTruthy();
    expect(normalizeSocial('nope', 'abc').error).toBeTruthy();
  });
  it('「其他」可以填中文', () => {
    expect(normalizeSocial('other', '小紅書：幻片')).toEqual({ handle: '小紅書：幻片' });
  });
  it('有網址的平台產生連結，PTT 和 LINE 不產生', () => {
    expect(socialView({ platform: 'instagram', handle: 'abc' }).href).toBe('https://www.instagram.com/abc');
    expect(socialView({ platform: 'ptt', handle: 'abc' })).toEqual({ label: 'PTT', text: 'PTT：abc', href: null });
    expect(socialView({ platform: 'line', handle: 'abc' }).href).toBeNull();
  });
  it('清掉不合法與重複的', () => {
    expect(cleanSocials([
      { platform: 'ptt', handle: 'Abc' }, { platform: 'ptt', handle: 'abc' }, { platform: 'x', handle: '' },
    ])).toEqual([{ platform: 'ptt', handle: 'Abc' }]);
  });
});
