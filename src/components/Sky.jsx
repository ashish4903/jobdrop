// The sunrise behind the top of every page: gradient sky, a glowing sun and soft hills.
// Purely decorative.
export default function Sky({ page }) {
  return (
    <div className={`sky sky-${page}`} aria-hidden="true">
      <div className="sun" />
      <svg className="hills" viewBox="0 0 1440 120" preserveAspectRatio="none">
        <path className="hill-back" d="M0 70 C 240 20 420 30 640 62 S 1080 10 1440 48 V120 H0z" />
        <path className="hill-front" d="M0 96 C 300 58 520 70 760 92 S 1180 62 1440 84 V120 H0z" />
      </svg>
    </div>
  );
}
