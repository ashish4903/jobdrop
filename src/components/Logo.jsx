// The JobDrop mark: a sunrise-coloured drop with a small briefcase.
export default function Logo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="jd-drop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff8a5b" />
          <stop offset=".55" stopColor="#e2446a" />
          <stop offset="1" stopColor="#7b35c9" />
        </linearGradient>
      </defs>
      <path d="M16 2.5S6 13.2 6 19.8a10 10 0 0 0 20 0C26 13.2 16 2.5 16 2.5z" fill="url(#jd-drop)" />
      <rect x="10.5" y="17" width="11" height="7.5" rx="1.8" fill="#fff" />
      <path d="M13.5 17v-1.6a1.4 1.4 0 0 1 1.4-1.4h2.2a1.4 1.4 0 0 1 1.4 1.4V17" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="12" cy="11.5" r="1.6" fill="#fff" opacity=".55" />
    </svg>
  );
}
