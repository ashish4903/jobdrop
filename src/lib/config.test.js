import { describe, expect, it } from 'vitest';
import { channelUrl } from './config.js';

describe('channelUrl', () => {
  it('accepts a WhatsApp Channel link', () => {
    expect(channelUrl('https://whatsapp.com/channel/0029VaAbCdEf')).toBe('https://whatsapp.com/channel/0029VaAbCdEf');
  });

  it('hides the banner for anything else', () => {
    expect(channelUrl('')).toBe('');
    expect(channelUrl(undefined)).toBe('');
    expect(channelUrl('http://whatsapp.com/channel/x')).toBe('');
    expect(channelUrl('https://chat.whatsapp.com/abc')).toBe('');
    expect(channelUrl('https://evil.example/channel/x')).toBe('');
    expect(channelUrl('javascript:alert(1)')).toBe('');
  });
});
