import { coverSources } from "@/lib/cover-image";

/**
 * A game's cover, straight from where it's kept (lib/cover-image.ts). `sizes` says how wide it's
 * drawn, so the browser picks the closest file.
 */
export function CoverImage({
  src,
  alt,
  sizes,
  priority = "lazy",
  className = "",
}: {
  src: string;
  alt: string;
  sizes: string;
  /** `lazy` below the fold, `eager` for the first rows, `high` for the page's main picture. */
  priority?: "lazy" | "eager" | "high";
  className?: string;
}) {
  const sources = coverSources(src);
  return (
    // biome-ignore lint/performance/noImgElement: next/image would have the host resize every cover
    <img
      {...sources}
      sizes={sources.srcSet ? sizes : undefined}
      alt={alt}
      width={600}
      height={900}
      loading={priority === "lazy" ? "lazy" : "eager"}
      fetchPriority={priority === "high" ? "high" : undefined}
      decoding="async"
      // Covers come straight from Steam or IGDB: don't tell them which page someone is reading.
      referrerPolicy="no-referrer"
      // The alt text stays invisible while the picture loads; the frame is dark.
      className={`text-transparent ${className}`}
    />
  );
}
