import { storyMonth, storyName } from '../lib/stories.js';

export default function StoryCard({ story, index = 0 }) {
  return (
    <li className="card story-card" style={{ '--i': index }}>
      <blockquote>
        <p>{story.story}</p>
      </blockquote>
      <p className="story-by">
        <span className="story-name">{storyName(story)}</span>
        {story.role && <span className="muted"> · {story.role}</span>}
        <span className="muted small"> · {storyMonth(story.created_at)}</span>
      </p>
    </li>
  );
}
