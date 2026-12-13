import { promptInstall, useInstallState } from '../lib/install.js';

// Lets the owner add jobs straight from the LinkedIn app: install JobDrop, then share a post to it.
export default function InstallApp() {
  const state = useInstallState();

  return (
    <section className="admin admin-install">
      <div className="admin-head"><h2>Share from the LinkedIn app</h2></div>
      <div className="card usage-card">
        <ol className="install-steps">
          <li>
            {state === 'installed' && <><strong>JobDrop is installed</strong> on this device.</>}
            {state === 'ready' && (
              <>
                <button type="button" className="button small" onClick={promptInstall}>Install JobDrop app</button>
                <span className="muted small"> on this phone.</span>
              </>
            )}
            {state === 'manual' && (
              <>Install JobDrop: in Chrome on Android, open the <strong>⋮</strong> menu and tap <strong>Add to Home screen</strong>, then <strong>Install</strong>.</>
            )}
          </li>
          <li>In LinkedIn, open a job post and tap <strong>Share</strong> (or <strong>Send</strong>), then pick <strong>JobDrop</strong>.</li>
          <li>The <strong>Add a job</strong> form opens, filled in from what LinkedIn shares. Check it and publish.</li>
        </ol>
        <p className="muted small">
          Sharing to apps works on Android. LinkedIn sends the post's link and sometimes a line of text; for the
          full details, select the post's text and share that to JobDrop instead. Stay signed in to Admin on the
          phone, or shares go to the public "Share a job" form.
        </p>
      </div>
    </section>
  );
}
