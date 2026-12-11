// A small sunrise illustration for empty and not-found states.
export default function EmptyArt() {
  return (
    <svg className="empty-art" viewBox="0 0 200 120" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ea-sun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb36b" />
          <stop offset="1" stopColor="#ff6f7d" />
        </linearGradient>
        <linearGradient id="ea-drop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff8a5b" />
          <stop offset="1" stopColor="#7b35c9" />
        </linearGradient>
      </defs>
      <circle className="ea-sun" cx="100" cy="82" r="38" fill="url(#ea-sun)" />
      <path d="M0 92 C 40 76 70 80 100 90 S 160 78 200 86 V120 H0z" fill="#f6c6b8" opacity=".7" />
      <path d="M0 104 C 50 92 90 96 120 104 S 170 96 200 100 V120 H0z" fill="#e9a6c0" opacity=".8" />
      <g className="ea-drop">
        <path d="M150 20s-12 13-12 21a12 12 0 0 0 24 0c0-8-12-21-12-21z" fill="url(#ea-drop)" />
        <rect x="144" y="38" width="12" height="8" rx="2" fill="#fff" />
      </g>
    </svg>
  );
}
