// JobDrop's service worker. It exists only so phones can install JobDrop as an app
// (which lets other apps, like LinkedIn, share a job post to it).
// It caches nothing: every request goes to the network as usual, so jobs are never stale.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
