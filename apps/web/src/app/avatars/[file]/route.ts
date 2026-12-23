import { AVATAR_PRESETS, presetSvg } from "@memcard/core/avatars";

/** The built-in avatars as images, made at build time: a list of people needs each only once. */
export const dynamic = "force-static";
export const dynamicParams = false;

export const generateStaticParams = () =>
  AVATAR_PRESETS.map((preset) => ({ file: `${preset.id}.svg` }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const preset = AVATAR_PRESETS.find((p) => `${p.id}.svg` === file);
  if (!preset) return new Response("Not found", { status: 404 });
  return new Response(presetSvg(preset), {
    headers: {
      "Content-Type": "image/svg+xml",
      // The address changes with the drawing (presetUrl).
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
