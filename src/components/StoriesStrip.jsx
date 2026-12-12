import Link from './Link.jsx';
import StoryCard from './StoryCard.jsx';
import { useStories } from '../lib/useStories.js';

// Home page: a few approved stories, and an invitation to share one.
export default function StoriesStrip() {
  const stories = useStories();

  return (
    <section className="stories-strip" aria-label="Success stories">
      {stories?.length > 0 && (
        <>
          <h2>They found work 🎉</h2>
          <ul className="story-list">{stories.slice(0, 3).map((s, i) => <StoryCard key={s.id} story={s} index={i} />)}</ul>
        </>
      )}
      <Link to="/stories" className="tell-us card">
        <span className="tell-us-emoji" aria-hidden="true">💌</span>
        <span>
          <strong>Got a job through JobDrop?</strong>
          <span className="muted"> Tell us, and give the next person hope.</span>
        </span>
        <span className="tell-us-arrow" aria-hidden="true">→</span>
      </Link>
    </section>
  );
}
