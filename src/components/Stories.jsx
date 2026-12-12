import StoryCard from './StoryCard.jsx';
import StoryForm from './StoryForm.jsx';
import { useStories } from '../lib/useStories.js';

export default function Stories() {
  const stories = useStories();

  return (
    <div className="wrap stories-page">
      <header className="page-hero">
        <p className="eyebrow"><span aria-hidden="true">🎉</span> Success stories</p>
        <h1>They found <span className="glow">work.</span></h1>
        <p className="lead">Real people who found a job through JobDrop, shared with their permission.</p>
      </header>
      <div className="content">
        {stories === null && <p className="muted">Loading…</p>}
        {stories?.length === 0 && (
          <p className="muted">No stories yet. Yours could be the first!</p>
        )}
        {stories?.length > 0 && (
          <ul className="story-list">{stories.map((s, i) => <StoryCard key={s.id} story={s} index={i} />)}</ul>
        )}
        <StoryForm />
      </div>
    </div>
  );
}
