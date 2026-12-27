/**
 * A player's picture for other sites: how much they've played and their last games, in light and
 * dark. It's drawn at twice the size it's meant to be seen at.
 */
export const SHOWCASE = { width: 500, height: 140 };

/** Forums want an address that ends like a picture's. */
export const showcasePath = (handle: string, theme: "light" | "dark" = "light") =>
  `/u/${encodeURIComponent(handle)}/${theme === "dark" ? "card-dark" : "card"}.png`;
