/** A light that breathes, like a console's: somebody is playing right now. The text beside it says so. */
export function LiveDot() {
  return (
    <span
      aria-hidden="true"
      className="live-dot relative inline-block size-2 shrink-0 rounded-full bg-teal"
    />
  );
}
