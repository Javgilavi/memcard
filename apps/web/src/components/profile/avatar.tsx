import { avatarPresetFor, presetUrl } from "@memcard/core/avatars";

/**
 * A user's picture: an uploaded photo or a pixel sprite. The notched square
 * echoes the memory-card shape.
 *
 * Their name is nearly always written next to it, so screen readers skip the picture instead of
 * saying the name twice. Where it stands for them by itself, it's `named`.
 */
export function Avatar({
  user,
  size = 40,
  className = "",
  named = false,
}: {
  user: { name: string; image: string | null };
  size?: number;
  className?: string;
  named?: boolean;
}) {
  const preset = avatarPresetFor(user.image);
  return (
    // biome-ignore lint/performance/noImgElement: a small SVG or an already 256px WebP
    <img
      src={preset ? presetUrl(preset) : (user.image ?? "")}
      alt={named ? user.name : ""}
      width={size}
      height={size}
      className={`notch-sm inline-block shrink-0 overflow-hidden rounded-[3px] bg-line object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
