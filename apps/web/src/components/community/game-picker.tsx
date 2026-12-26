"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";

type Game = { id: string; title: string };

export function CommunityGamePicker({ initial }: { initial?: Game }) {
  const [search, setSearch] = useState(initial?.title ?? "");
  const [selected, setSelected] = useState<Game | null>(initial?.id ? initial : null);
  const [results, setResults] = useState<Game[]>([]);

  useEffect(() => {
    if (selected || search.trim().length < 2) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/v1/games/search?q=${encodeURIComponent(search)}&limit=6`,
          { signal: controller.signal },
        );
        const data = (await response.json()) as { games: Game[] };
        setResults(data.games);
      } catch {
        if (!controller.signal.aborted) setResults([]);
      }
    }, 180);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [search, selected]);

  return (
    <div className="community-field">
      <label htmlFor="community-game-search">{t("community.pickGame")}</label>
      <input type="hidden" name="gameId" value={selected?.id ?? ""} />
      <div className="community-game-picker">
        <span aria-hidden="true">⌕</span>
        <input
          id="community-game-search"
          // Not for the server: a draft says with it which game it is about.
          name="gameTitle"
          type="search"
          value={search}
          autoComplete="off"
          placeholder={t("community.searchGame")}
          onChange={(event) => {
            setSearch(event.target.value);
            setSelected(null);
          }}
        />
        {selected ? (
          <span className="community-selected-mark" title={t("community.picked")}>
            ✓
          </span>
        ) : null}
      </div>
      {results.length > 0 ? (
        <ul className="community-picker-results" aria-label={t("community.pickGame")}>
          {results.map((game) => (
            <li key={game.id}>
              <button
                type="button"
                onClick={() => {
                  setSelected(game);
                  setSearch(game.title);
                  setResults([]);
                }}
              >
                {game.title}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {!selected && search ? (
        <p className="community-field-hint">{t("community.gameRequired")}</p>
      ) : null}
    </div>
  );
}
