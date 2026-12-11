import { hueFor, monogram } from '../lib/brand.js';

// A colourful letter badge for a company (we don't copy company logos).
export default function Avatar({ name, size = 'md' }) {
  const hue = hueFor(name);
  return (
    <span className={`avatar ${size}`} style={{ '--h': hue }} aria-hidden="true">
      {monogram(name)}
    </span>
  );
}
