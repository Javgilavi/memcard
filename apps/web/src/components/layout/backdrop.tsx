/**
 * The page's ambient layer, behind everything: pixels in the brand colours
 * drifting up like dust in a CRT, in three layers at different speeds, over
 * slow glows (its ::before and ::after, decoration only). Each layer is one element whose pixels are box-shadows, so it
 * stays cheap and never sits under text as an element of its own. Positions
 * are fixed (no randomness), so server and client agree. CSS only; still for
 * people who ask for less motion.
 */
const TONES = ["var(--signal)", "var(--teal)", "var(--amber)"];

function layer(seed: number, count: number) {
  // Each pixel twice, a screen apart, so the layer loops seamlessly as it rises.
  return Array.from({ length: count }, (_, i) => {
    const x = (i * 37 + seed * 23) % 100;
    const y = (i * 53 + seed * 31) % 100;
    const tone = TONES[(i + seed) % TONES.length];
    return `${x}vw ${y}vh 0 ${tone}, ${x}vw ${y + 100}vh 0 ${tone}`;
  }).join(", ");
}

const LAYERS = [
  { shadows: layer(1, 7), size: 4, duration: 90 },
  { shadows: layer(2, 6), size: 6, duration: 70 },
  { shadows: layer(3, 4), size: 8, duration: 55 },
];

export function Backdrop() {
  return (
    <div aria-hidden="true" className="backdrop">
      {LAYERS.map((l) => (
        <span
          key={l.duration}
          className="backdrop-pixels"
          style={{
            width: l.size,
            height: l.size,
            boxShadow: l.shadows,
            animationDuration: `${l.duration}s`,
          }}
        />
      ))}
    </div>
  );
}
