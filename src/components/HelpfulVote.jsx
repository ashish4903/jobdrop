import { useState } from 'react';
import Link from './Link.jsx';
import { sendVote } from '../lib/api.js';
import { rememberVote, useVote } from '../lib/feedback.js';

// "Was this job helpful?" One anonymous vote per job on this device.
export default function HelpfulVote({ jobId }) {
  const vote = useVote(jobId);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const answer = async helpful => {
    setSending(true);
    setFailed(false);
    try {
      await sendVote(jobId, helpful);
      rememberVote(jobId, helpful);
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card helpful" aria-live="polite">
      {vote === undefined ? (
        <>
          <h2>Was this job helpful?</h2>
          <div className="helpful-buttons">
            <button type="button" className="vote-button" onClick={() => answer(true)} disabled={sending}>
              <span className="chip-emoji" aria-hidden="true">👍</span>Yes
            </button>
            <button type="button" className="vote-button" onClick={() => answer(false)} disabled={sending}>
              <span className="chip-emoji" aria-hidden="true">👎</span>No
            </button>
          </div>
          {failed && <p className="form-error small" role="alert">Couldn't save that. Please try again.</p>}
        </>
      ) : (
        <p className="helpful-thanks">
          <span aria-hidden="true">{vote ? '🙌' : '🙏'}</span>
          <span>Thanks for letting us know. <Link to={`/feedback?from=${encodeURIComponent(`/job/${jobId}`)}`}>Tell us more →</Link></span>
        </p>
      )}
    </section>
  );
}
