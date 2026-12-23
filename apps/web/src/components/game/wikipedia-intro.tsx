import { cachedWikipediaIntro } from "@/lib/catalogue-cache";
import { t } from "@/lib/i18n";

/** Wikipedia's introduction to a game nobody else describes, with the credit its licence asks for. */
export async function WikipediaIntro({ gameId }: { gameId: string }) {
  const intro = await cachedWikipediaIntro(gameId).catch((error) => {
    // The page is fine without it, and the next visit asks again.
    console.warn("Reading a Wikipedia introduction failed:", error);
    return null;
  });
  if (!intro) return null;
  const link = "underline hover:text-signal-text";
  return (
    <div className="appear">
      <p className="prose-review">{intro.text}</p>
      <p className="mt-2 text-xs text-ink-muted">
        {t("game.wikipediaFrom")}{" "}
        <a href={intro.url} className={link}>
          {t("game.wikipediaArticle")}
        </a>
        {", "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" className={link} rel="license">
          CC BY-SA 4.0
        </a>
        {t("game.wikipediaShortened")}
      </p>
    </div>
  );
}
