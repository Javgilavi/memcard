import encodeQR from "qr";
import { absoluteUrl } from "@/lib/site";

/** Blank squares on every side, as the standard asks: a camera finds the code by them. */
const MARGIN = 4;

/**
 * An address of the site for a phone's camera to read. Dark on white in the dark theme too: not
 * every phone reads them the other way round.
 */
export function QrCode({ path, label }: { path: string; label: string }) {
  const rows = encodeQR(absoluteUrl(path), "raw", { border: MARGIN }).map((row) =>
    row.map(Number).join(""),
  );
  const dark = rows.flatMap((row, y) =>
    [...row.matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1H${run.index}z`),
  );
  return (
    <svg
      viewBox={`0 0 ${rows.length} ${rows.length}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className="size-52 border border-line"
    >
      <rect width={rows.length} height={rows.length} fill="#fff" />
      <path d={dark.join("")} fill="#151412" />
    </svg>
  );
}
