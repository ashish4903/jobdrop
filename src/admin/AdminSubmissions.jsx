import { useEffect, useState } from 'react';
import Link from '../components/Link.jsx';
import { deleteSubmission, listSubmissions } from './adminApi.js';
import { postedLabel } from '../lib/jobs.js';

const host = url => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
};

// Jobs shared by visitors. None of this is public: "Add as job" opens the normal
// job form, filled in from the link and note, and the share is cleared on publish.
export default function AdminSubmissions() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    listSubmissions().then(setItems).catch(e => setError(e.message));
  }, []);

  const dismiss = async item => {
    if (!window.confirm('Dismiss this shared job? It will be removed.')) return;
    setBusy(item.id);
    try {
      await deleteSubmission(item.id);
      setItems(list => list.filter(i => i.id !== item.id));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="admin admin-shared">
      <div className="admin-head">
        <h2>Shared with you {items?.length > 0 && <span className="badge">{items.length} to check</span>}</h2>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!items && !error && <p className="muted">Loading…</p>}
      {items?.length === 0 && <p className="muted empty-tab">Nothing shared yet. People can send jobs from the Share a job page.</p>}
      <ul className="admin-list">
        {(items || []).map(item => (
          <li key={item.id} className="card admin-row shared-row">
            <div>
              <p className="admin-title">
                <a href={item.url} target="_blank" rel="noopener noreferrer nofollow">{host(item.url)}</a>
                {item.first_name && <span className="muted small"> · from {item.first_name}{item.credit ? ' (wants credit)' : ''}</span>}
              </p>
              {item.note && <p className="shared-note">{item.note}</p>}
              <p className="muted small">{postedLabel(item.created_at)}</p>
            </div>
            <div className="row-actions">
              <Link className="button small" to={`/admin?new&from=${item.id}`}>Add as job</Link>
              <button type="button" className="button small ghost" disabled={busy === item.id} onClick={() => dismiss(item)}>Dismiss</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
