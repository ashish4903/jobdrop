import { useEffect, useState } from 'react';
import { deleteStory, listStories, setStoryStatus } from './adminApi.js';
import { storyMonth, storyName } from '../lib/stories.js';

// Review success stories: nothing is public until it's approved here.
export default function AdminStories() {
  const [stories, setStories] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    listStories().then(setStories).catch(e => setError(e.message));
  }, []);

  const act = async (story, fn) => {
    setBusy(story.id);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  const setStatus = (story, status) => act(story, async () => {
    const next = await setStoryStatus(story.id, status);
    setStories(list => list.map(s => (s.id === story.id ? next : s)));
  });

  const remove = story => {
    if (!window.confirm('Delete this story for good?')) return;
    act(story, async () => {
      await deleteStory(story.id);
      setStories(list => list.filter(s => s.id !== story.id));
    });
  };

  const pending = (stories || []).filter(s => s.status === 'pending').length;

  return (
    <section className="admin admin-stories">
      <div className="admin-head">
        <h2>Success stories {pending > 0 && <span className="badge">{pending} to review</span>}</h2>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!stories && !error && <p className="muted">Loading…</p>}
      {stories?.length === 0 && <p className="muted empty-tab">No stories yet.</p>}
      <ul className="admin-list">
        {(stories || []).map(story => (
          <li key={story.id} className={`card admin-row story-row ${story.status}`}>
            <div>
              <p className="admin-title">
                {storyName(story)}{story.role && ` · ${story.role}`}
                <span className={`state ${story.status}`}>{story.status === 'pending' ? 'Waiting' : 'Live'}</span>
              </p>
              <p className="story-text">{story.story}</p>
              <p className="muted small">{storyMonth(story.created_at)}</p>
            </div>
            <div className="row-actions">
              {story.status === 'pending'
                ? <button type="button" className="button small" disabled={busy === story.id} onClick={() => setStatus(story, 'approved')}>Approve</button>
                : <button type="button" className="button small ghost" disabled={busy === story.id} onClick={() => setStatus(story, 'pending')}>Unpublish</button>}
              <button type="button" className="button small ghost" disabled={busy === story.id} onClick={() => remove(story)}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
