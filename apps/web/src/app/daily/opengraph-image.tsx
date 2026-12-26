import { t } from "@/lib/i18n";
import { CARD_SIZE, CardLayout, Muted, renderCard } from "@/lib/share-card";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("daily.cardAlt");

/** The tiles of a word puzzle: not in it, elsewhere in it, in its place. */
const ABSENT = "#565b60";
const PRESENT = "#946510";
const CORRECT = "#287d63";
const ROWS = [
  { word: "DAILY", tiles: [ABSENT, PRESENT, CORRECT, PRESENT, ABSENT] },
  { word: "GAMES", tiles: [CORRECT, CORRECT, CORRECT, CORRECT, CORRECT] },
];

/** The card for the daily puzzle, whatever today's is: its name in the tiles of a word puzzle. */
export default function Image() {
  return renderCard(() => (
    <CardLayout>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {ROWS.map(({ word, tiles }) => (
          <div key={word} style={{ display: "flex", gap: 16 }}>
            {tiles.map((colour, i) => (
              <div
                key={word[i]}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 136,
                  height: 136,
                  borderRadius: 14,
                  background: colour,
                  color: "#fff",
                  fontFamily: "Pixelify",
                  fontSize: 92,
                }}
              >
                {word[i]}
              </div>
            ))}
          </div>
        ))}
      </div>
      <Muted size={34}>{t("daily.cardLine")}</Muted>
    </CardLayout>
  ));
}
