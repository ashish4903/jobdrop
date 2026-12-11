import { beforeEach, describe, expect, it } from 'vitest';
import { getSaved, parseSaved, removeSaved, setAdminHint, toggleSaved } from './saved.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('saved jobs', () => {
  beforeEach(() => localStorage.clear());

  it('saves and unsaves, newest first', () => {
    expect(toggleSaved(A)).toBe(true);
    expect(toggleSaved(B)).toBe(true);
    expect(getSaved()).toEqual([B, A]);
    expect(toggleSaved(A)).toBe(false);
    expect(getSaved()).toEqual([B]);
  });

  it('removes several at once', () => {
    toggleSaved(A); toggleSaved(B);
    removeSaved([A, B]);
    expect(getSaved()).toEqual([]);
  });

  it('ignores broken or foreign data', () => {
    expect(parseSaved('not json')).toEqual([]);
    expect(parseSaved('{"a":1}')).toEqual([]);
    expect(parseSaved(JSON.stringify([A, A, 'x', 42, '<script>']))).toEqual([A]);
  });

  it('keeps the admin hint in this browser only', () => {
    setAdminHint(true);
    expect(localStorage.getItem('jobdrop:admin')).toBe('1');
    setAdminHint(false);
    expect(localStorage.getItem('jobdrop:admin')).toBeNull();
  });
});
