import { type AvatarPreset, findPreset } from "@memcard/core/avatars";

/** Every filled cell of a sprite, with a stable id. */
function cellsOf(preset: AvatarPreset) {
  return preset.pixels.flatMap((row, y) =>
    [...row].flatMap((cell, x) =>
      cell === "." ? [] : [{ id: `${x}-${y}`, x, y, fill: preset.colors[Number(cell)] }],
    ),
  );
}

/** A preset avatar drawn as crisp pixels. */
export function PixelSprite({ preset, className }: { preset: AvatarPreset; className?: string }) {
  return (
    <svg viewBox="-1 -1 12 12" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="-1" y="-1" width="12" height="12" fill={preset.background} />
      {cellsOf(preset).map((c) => (
        <rect key={c.id} x={c.x} y={c.y} width="1.02" height="1.02" fill={c.fill} />
      ))}
    </svg>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (
    ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase() ||
    "?"
  );
}

/**
 * A user's picture: a pixel preset, an uploaded photo, or their initials.
 * The notched square echoes the memory-card shape.
 */
export function Avatar({
  user,
  size = 40,
  className = "",
}: {
  user: { name: string; image: string | null };
  size?: number;
  className?: string;
}) {
  const preset = findPreset(user.image);
  const frame = `notch-sm inline-block shrink-0 overflow-hidden rounded-[3px] ${className}`;
  const style = { width: size, height: size };
  if (preset) {
    return (
      <span className={frame} style={style} role="img" aria-label={user.name}>
        <PixelSprite preset={preset} className="size-full" />
      </span>
    );
  }
  if (user.image) {
    return (
      // biome-ignore lint/performance/noImgElement: avatars are already 256px WebP
      <img
        src={user.image}
        alt={user.name}
        width={size}
        height={size}
        className={`${frame} object-cover`}
        style={style}
      />
    );
  }
  return (
    <span
      className={`${frame} flex items-center justify-center bg-teal font-display font-bold text-paper`}
      style={{ ...style, fontSize: size * 0.4 }}
      role="img"
      aria-label={user.name}
    >
      {initials(user.name)}
    </span>
  );
}
