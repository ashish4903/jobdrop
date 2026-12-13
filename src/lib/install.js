// "Install JobDrop app": Chrome and Edge offer the install prompt once (beforeinstallprompt),
// often before the Admin page has loaded, so it's caught here at start-up and kept for later.
import { useSyncExternalStore } from 'react';

let deferred = null;
let installed = false;
const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

export function listenForInstall(win = window) {
  win.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); // no mini-infobar for visitors; the owner installs from Admin
    deferred = e;
    notify();
  });
  win.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    notify();
  });
}

const standalone = () =>
  installed || window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

/** 'installed' | 'ready' (the browser can install it now) | 'manual' (use the browser menu) */
const snapshot = () => (standalone() ? 'installed' : deferred ? 'ready' : 'manual');

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const useInstallState = () => useSyncExternalStore(subscribe, snapshot, () => 'manual');

/** Shows the browser's install dialog. -> true if the app was installed. */
export async function promptInstall() {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  e.prompt();
  const { outcome } = await e.userChoice;
  notify();
  return outcome === 'accepted';
}

export function resetInstallForTests() {
  deferred = null;
  installed = false;
  notify();
}
