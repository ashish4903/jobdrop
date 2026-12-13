import { useEffect, useState } from 'react';
import Link from '../components/Link.jsx';
import { deleteFeedback, listFeedback } from './adminApi.js';
import { KINDS, RATINGS } from '../lib/feedback.js';
import { postedLabel } from '../lib/jobs.js';

// Ways to reply to someone who left contact details.
function replyLinks(contact) {
  if (!contact) return [];
  if (contact.includes('@')) {
    return [['Reply by email', `mailto:${contact}?subject=${encodeURIComponent('Your JobDrop feedback')}`]];
  }
  const digits = contact.replace(/\D/g, '');
  // WhatsApp needs the country code; assume India for 10-digit numbers.
  const wa = digits.length === 10 ? `91${digits}` : digits;
  return [['Call', `tel:+${wa}`], ['WhatsApp', `https://wa.me/${wa}`]];
}

export default function AdminFeedback() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    listFeedback().then(setItems).catch(e => setError(e.message));
  }, []);

  const remove = async item => {
    if (!window.confirm('Delete this feedback, including any contact details?')) return;
    setBusy(item.id);
    try {
      await deleteFeedback(item.id);
      setItems(list => list.filter(i => i.id !== item.id));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="admin admin-feedback">
      <div className="admin-head">
        <h2>Feedback {items?.length > 0 && <span className="badge">{items.length} new</span>}</h2>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!items && !error && <p className="muted">Loading…</p>}
      {items?.length === 0 && <p className="muted empty-tab">No feedback yet.</p>}
      <ul className="admin-list">
        {(items || []).map(item => {
          const [kindEmoji, kindLabel] = KINDS[item.kind] || KINDS.other;
          const rating = RATINGS.find(([n]) => n === item.rating);
          return (
            <li key={item.id} className="card admin-row feedback-row">
              <div>
                <p className="admin-title">
                  <span className="state kind">{kindEmoji} {kindLabel}</span>
                  {rating && <span className="feedback-rating" title={rating[2]}>{rating[1]} {rating[2]}</span>}
                </p>
                <p className="feedback-message">{item.message}</p>
                <p className="muted small">
                  {postedLabel(item.created_at)}
                  {item.page && <> · from <Link to={item.page}>{item.page.startsWith('/job/') ? 'a job page' : item.page}</Link></>}
                  {item.contact && <> · <span className="contact">{item.contact}</span></>}
                </p>
              </div>
              <div className="row-actions">
                {replyLinks(item.contact).map(([label, href]) => (
                  <a key={label} className={label === 'WhatsApp' ? 'button small whatsapp' : 'button small'} href={href}
                    target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">{label}</a>
                ))}
                <button type="button" className="button small ghost" disabled={busy === item.id} onClick={() => remove(item)}>Delete</button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
