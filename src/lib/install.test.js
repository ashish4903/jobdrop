import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { listenForInstall, promptInstall, resetInstallForTests, useInstallState } from './install.js';

function fakePrompt(outcome) {
  const e = new Event('beforeinstallprompt', { cancelable: true });
  e.prompt = vi.fn();
  e.userChoice = Promise.resolve({ outcome });
  return e;
}

describe('install prompt', () => {
  const target = new EventTarget();
  listenForInstall(target);
  afterEach(() => act(resetInstallForTests));

  it('keeps the browser prompt for the Admin button', async () => {
    const { result } = renderHook(() => useInstallState());
    expect(result.current).toBe('manual');
    const e = fakePrompt('accepted');
    act(() => { target.dispatchEvent(e); });
    expect(e.defaultPrevented).toBe(true);
    expect(result.current).toBe('ready');
    let ok;
    await act(async () => { ok = await promptInstall(); });
    expect(e.prompt).toHaveBeenCalled();
    expect(ok).toBe(true);
    act(() => { target.dispatchEvent(new Event('appinstalled')); });
    expect(result.current).toBe('installed');
  });

  it('does nothing without a prompt, and a dismissed prompt is used up', async () => {
    expect(await promptInstall()).toBe(false);
    const { result } = renderHook(() => useInstallState());
    act(() => { target.dispatchEvent(fakePrompt('dismissed')); });
    let ok;
    await act(async () => { ok = await promptInstall(); });
    expect(ok).toBe(false);
    expect(result.current).toBe('manual');
  });
});
