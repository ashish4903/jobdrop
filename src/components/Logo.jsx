// The JobDrop mark: a drop with a small briefcase handle.
export default function Logo({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M16 2.5C16 2.5 6 13.2 6 19.8a10 10 0 0 0 20 0C26 13.2 16 2.5 16 2.5z" fill="var(--brand)" />
      <rect x="10.5" y="17" width="11" height="7.5" rx="1.8" fill="var(--on-brand)" />
      <path d="M13.5 17v-1.6a1.4 1.4 0 0 1 1.4-1.4h2.2a1.4 1.4 0 0 1 1.4 1.4V17" fill="none" stroke="var(--on-brand)" strokeWidth="1.6" />
    </svg>
  );
}
