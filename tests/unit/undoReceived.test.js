import { describe, it, expect } from 'vitest';
import { canUndoReceived } from '../../src/logic/slots.js';

const got = { status: 'received', sentAt: '2026-12-01', receivedAt: '2026-12-05' };
const sent = { status: 'sent', sentAt: '2026-12-06' };

describe('撤回「已收到」', () => {
  it('已收到才能撤回', () => {
    expect(canUndoReceived({ kind: 'styles' }, { 'A1-h2m': got }, 'A1-h2m')).toBe(true);
    expect(canUndoReceived({ kind: 'styles' }, { 'A1-h2m': sent }, 'A1-h2m')).toBe(false);
    expect(canUndoReceived({ kind: 'styles' }, {}, 'A1-h2m')).toBe(false);
  });
  it('一般換片：自己寄出了也還能撤回收到的', () => {
    expect(canUndoReceived({ kind: 'styles' }, { 'A1-h2m': got, 'A1-m2h': sent }, 'A1-h2m')).toBe(true);
  });
  it('代寫片：空白片還沒寄回可以撤回，寄回後不行；主揪收到的可以撤回', () => {
    const plan = { kind: 'write' };
    expect(canUndoReceived(plan, { 'A1-h2m': got }, 'A1-h2m')).toBe(true);
    expect(canUndoReceived(plan, { 'A1-h2m': got, 'A1-m2h': sent }, 'A1-h2m')).toBe(false);
    expect(canUndoReceived(plan, { 'A1-h2m': got, 'A1-m2h': got }, 'A1-m2h')).toBe(true);
  });
});
