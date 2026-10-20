"use client";

import type { ConfirmedImportRow, ImportResult } from "@memcard/core";
import {
  chooseGame as chooseImportGame,
  decisionFor,
  type ImportProgress,
  importProgress,
  leftOut,
  rowsToImport,
} from "@memcard/core/import-choices";
import { formatBlocks } from "@memcard/core/ratings";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type {
  ImportPreview,
  ImportPreviewGame,
  ImportPreviewRow,
  ImportPreviewState,
} from "@/app/settings/import/types";
import { t } from "@/lib/i18n";
import { SearchBox, type SearchHit } from "../layout/search-box";
import { buttonClass, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

type ImportOutcome = { ok: true; result: ImportResult } | { ok: false; message: string };

/** What a row will become, in a few words. */
function summary(row: ImportPreviewRow) {
  const parts: string[] = [t(`status.${row.status}`)];
  if (row.rating) parts.push(t("import.blocks", { blocks: formatBlocks(row.rating) }));
  if (row.finishedOn) parts.push(row.finishedOn);
  else if (row.startedOn) parts.push(row.startedOn);
  if (row.review) parts.push(t("import.withReview"));
  return parts.join(" · ");
}

type Decision = { game?: ImportPreviewGame; skip: boolean };
type ChooseGame = (
  gameId: string,
) => Promise<{ ok: true; game: ImportPreviewGame } | { ok: false; message: string }>;

const gameName = (game: ImportPreviewGame) => `${game.title}${game.year ? ` (${game.year})` : ""}`;

/**
 * One row of the file: the game it will import as (ticked to include it), or,
 * when there's none yet, a search to pick it by hand and a way to skip it.
 */
function PreviewRow({
  row,
  decision,
  onDecide,
  chooseGame,
}: {
  row: ImportPreviewRow;
  decision: Decision;
  onDecide: (decision: Decision | null) => void;
  chooseGame: ChooseGame;
}) {
  const id = `import-row-${row.line}`;
  const game = decision.game ?? row.match;
  const byHand = Boolean(decision.game);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Where focus goes after the row changes shape, so keyboard users aren't dropped on the page.
  const [focusNext, setFocusNext] = useState<string | null>(null);
  useEffect(() => {
    if (!focusNext) return;
    document.getElementById(focusNext)?.focus();
    setFocusNext(null);
  }, [focusNext]);

  const showSearch = searching || (!game && !decision.skip);
  // The last game asked for: a slower answer for an earlier pick mustn't win.
  const latestPick = useRef<string | null>(null);
  const pick = (hit: SearchHit) =>
    startTransition(async () => {
      setError(null);
      latestPick.current = hit.id;
      const result = await chooseGame(hit.id);
      if (latestPick.current !== hit.id) return;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onDecide(chooseImportGame(result.game));
      setSearching(false);
      setFocusNext(id);
    });

  return (
    <li className="space-y-1 px-4 py-3">
      {game ? (
        <div className="flex items-start gap-3">
          <input
            id={id}
            type="checkbox"
            className="mt-1 size-5 shrink-0 accent-signal"
            checked={!decision.skip}
            onChange={() => onDecide({ ...decision, skip: !decision.skip })}
          />
          <Label htmlFor={id}>
            <span className="font-semibold break-words">{gameName(game)}</span>
          </Label>
        </div>
      ) : (
        <p className="font-semibold break-words">
          {row.title}{" "}
          <span className="font-normal text-ink-muted">{t("import.line", { line: row.line })}</span>
        </p>
      )}
      <div className={game ? "space-y-1 pl-8" : "space-y-1"}>
        <p className="text-sm text-ink-muted">{summary(row)}</p>
        {byHand ? (
          <p className="text-sm text-ink-muted">{t("import.pickedFor", { title: row.title })}</p>
        ) : row.match && !row.match.exact ? (
          <p className="text-sm text-signal-text">
            {t("import.closeMatch", { title: row.title })}{" "}
            <Link
              href={`/games/${row.match.slug}`}
              target="_blank"
              className="inline-flex min-h-6 items-center underline hover:text-ink"
            >
              {t("import.checkGame")}
            </Link>
          </p>
        ) : null}
        {game?.owned ? <p className="text-sm text-ink-muted">{t("import.owned")}</p> : null}
        {!game && decision.skip ? (
          <p className="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
            {t("import.skipped")}
            <button
              type="button"
              id={`${id}-undo`}
              onClick={() => {
                onDecide(null);
                setFocusNext(`${id}-search`);
              }}
              className="inline-flex min-h-6 items-center underline hover:text-ink"
            >
              {t("import.undoSkip", { title: row.title })}
            </button>
          </p>
        ) : null}
        {showSearch ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <SearchBox
              inputId={`${id}-search`}
              label={t("import.pickLabel", { title: row.title })}
              onPick={pick}
              autoFocus={searching}
              className="min-w-0 flex-1 basis-56"
            />
            {searching ? (
              <button
                type="button"
                onClick={() => {
                  setSearching(false);
                  setFocusNext(`${id}-change`);
                }}
                className={buttonClass("secondary")}
              >
                {t("import.cancelPick")}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onDecide({ skip: true });
                  setFocusNext(`${id}-undo`);
                }}
                className={buttonClass("secondary")}
                aria-label={t("import.skipLabel", { title: row.title })}
              >
                {t("import.skip")}
              </button>
            )}
          </div>
        ) : game && (byHand || !row.match?.exact) ? (
          <p className="flex flex-wrap gap-3 text-sm">
            <button
              type="button"
              id={`${id}-change`}
              onClick={() => setSearching(true)}
              className="inline-flex min-h-6 items-center underline hover:text-ink"
            >
              {t("import.pickOther", { title: row.title })}
            </button>
            {byHand && row.match ? (
              <button
                type="button"
                onClick={() => {
                  onDecide(null);
                  setFocusNext(id);
                }}
                className="inline-flex min-h-6 items-center underline hover:text-ink"
              >
                {t("import.useSuggestion", { title: row.match.title })}
              </button>
            ) : null}
          </p>
        ) : null}
        {pending ? (
          <p role="status" className="text-sm text-ink-muted">
            {t("import.picking")}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-signal-text">
            {error}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/** Counts of where the file's rows stand, updated as the player decides. */
function Progress({ progress, total }: { progress: ImportProgress; total: number }) {
  const items = [
    ["matched", t("import.progressMatched")],
    ["chosen", t("import.progressChosen")],
    ["skipped", t("import.progressSkipped")],
    ["unresolved", t("import.progressUnresolved")],
  ] as const;
  return (
    <div className="space-y-2">
      <p role="status" className="sr-only">
        {t("import.progress", {
          total,
          matched: progress.matched,
          chosen: progress.chosen,
          skipped: progress.skipped,
          unresolved: progress.unresolved,
        })}
      </p>
      <dl className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
        {items.map(([key, label]) => (
          <div key={key} className="bg-surface px-3 py-2">
            <dt className="text-xs text-ink-muted">{label}</dt>
            <dd className="font-mono text-2xl font-bold">{progress[key]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Preview({
  preview,
  importRows,
  chooseGame,
  handle,
}: {
  preview: ImportPreview;
  importRows: (rows: ConfirmedImportRow[]) => Promise<ImportOutcome>;
  chooseGame: ChooseGame;
  handle: string;
}) {
  // Which list a row sits in never changes, so rows don't jump as the player decides.
  const found = useMemo(() => preview.rows.filter((r) => r.match), [preview]);
  const missing = useMemo(() => preview.rows.filter((r) => !r.match), [preview]);
  const notSearched = missing.filter((r) => r.notSearched).length;
  const [decisions, setDecisions] = useState<ReadonlyMap<number, Decision>>(new Map());
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [leftAtImport, setLeftAtImport] = useState({ owned: 0, leftOut: 0 });
  const [pending, startTransition] = useTransition();
  const progress = importProgress(preview.rows, decisions);
  const rows = rowsToImport(preview.rows, decisions);

  if (outcome?.ok) {
    const result = outcome.result;
    return (
      <div role="status" className="space-y-3 border border-line bg-surface p-4">
        <p className="font-semibold">
          {t("import.done", { saved: result.saved, listed: result.listed })}
        </p>
        {result.reviewsHeld > 0 ? (
          <p className="text-sm text-ink-muted">
            {t("import.reviewsHeld", { count: result.reviewsHeld })}
          </p>
        ) : null}
        {result.byHand > 0 ? (
          <p className="text-sm text-ink-muted">
            {t("import.doneByHand", { count: result.byHand })}
          </p>
        ) : null}
        {result.alreadyThere + leftAtImport.owned > 0 ? (
          <p className="text-sm text-ink-muted">
            {t("import.doneKept", { count: result.alreadyThere + leftAtImport.owned })}
          </p>
        ) : null}
        {leftAtImport.leftOut > 0 ? (
          <p className="text-sm text-ink-muted">
            {t("import.doneSkipped", { count: leftAtImport.leftOut })}
          </p>
        ) : null}
        {result.unknown > 0 ? (
          <p className="text-sm text-ink-muted">
            {t("import.doneUnknown", { count: result.unknown })}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Link href={`/u/${handle}/diary`} className={buttonClass("primary")}>
            {t("import.openDiary")}
          </Link>
          {result.listed > 0 ? (
            <Link href={`/u/${handle}/queue`} className={buttonClass("secondary")}>
              {t("import.openQueue")}
            </Link>
          ) : null}
        </div>
      </div>
    );
  }

  const decide = (line: number, decision: Decision | null) =>
    setDecisions((current) => {
      const next = new Map(current);
      if (decision) next.set(line, decision);
      else next.delete(line);
      return next;
    });

  const submit = () =>
    startTransition(async () => {
      setLeftAtImport(leftOut(preview.rows, decisions));
      setOutcome(await importRows(rows));
    });

  const list = (items: ImportPreviewRow[]) => (
    <ul className="divide-y divide-line border border-line bg-surface">
      {items.map((row) => (
        <PreviewRow
          key={row.line}
          row={row}
          decision={decisionFor(row, decisions)}
          onDecide={(decision) => decide(row.line, decision)}
          chooseGame={chooseGame}
        />
      ))}
    </ul>
  );

  return (
    <div className="space-y-6">
      <Progress progress={progress} total={preview.rows.length} />
      {preview.ratingScale ? (
        <p className="text-sm text-ink-muted">
          {t("import.scaleRead", { scale: preview.ratingScale })}
        </p>
      ) : null}
      {preview.tooMany > 0 ? (
        <p className="text-sm text-signal-text">
          {t("import.tooMany", { count: preview.tooMany })}
        </p>
      ) : null}
      {missing.length > 0 ? (
        <section aria-labelledby="import-missing" className="space-y-2">
          <h2 id="import-missing" className="text-xl font-bold">
            {t("import.notFoundList", { count: missing.length })}
          </h2>
          <p className="text-sm text-ink-muted">{t("import.notFoundHint")}</p>
          {notSearched > 0 ? (
            <p className="text-sm text-signal-text">
              {t("import.notSearched", { count: notSearched })}
            </p>
          ) : null}
          {list(missing)}
        </section>
      ) : null}
      {found.length > 0 ? (
        <section aria-labelledby="import-found" className="space-y-2">
          <h2 id="import-found" className="text-xl font-bold">
            {t("import.foundList", { count: found.length })}
          </h2>
          {list(found)}
        </section>
      ) : null}
      {outcome && !outcome.ok ? (
        <p role="alert" className="text-sm text-signal-text">
          {outcome.message}
        </p>
      ) : null}
      <div className="space-y-2">
        {progress.unresolved > 0 ? (
          <p className="text-sm text-ink-muted">
            {t("import.leftOut", { count: progress.unresolved })}
          </p>
        ) : null}
        <button
          type="button"
          onClick={submit}
          disabled={pending || rows.length === 0}
          className={buttonClass("primary")}
        >
          {pending ? t("import.importing") : t("import.submit", { count: rows.length })}
        </button>
      </div>
    </div>
  );
}

/** Upload a CSV, check what was found, then import it. */
export function ImportFlow({
  previewAction,
  importAction,
  chooseGameAction,
  handle,
}: {
  previewAction: (state: ImportPreviewState, data: FormData) => Promise<ImportPreviewState>;
  importAction: (rows: ConfirmedImportRow[]) => Promise<ImportOutcome>;
  chooseGameAction: ChooseGame;
  handle: string;
}) {
  const [state, formAction] = useActionState(previewAction, null);
  return (
    <div className="space-y-8">
      <form action={formAction} className="space-y-3">
        <Label htmlFor="import-file">{t("import.fileLabel")}</Label>
        <input
          id="import-file"
          name="file"
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
          required
          aria-describedby="import-file-hint"
          className="block w-full text-sm file:mr-3 file:cursor-pointer file:rounded-sm file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:font-semibold"
        />
        <p id="import-file-hint" className="text-sm text-ink-muted">
          {t("import.fileHint")}
        </p>
        {state && !state.ok ? (
          <p role="alert" className="text-sm text-signal-text">
            {state.message}
          </p>
        ) : null}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="import-scale">{t("import.scaleLabel")}</Label>
            <select
              id="import-scale"
              name="scale"
              defaultValue=""
              className="block min-h-9 rounded-sm border border-line bg-surface px-2 text-sm"
            >
              <option value="">{t("import.scaleAuto")}</option>
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="100">100</option>
            </select>
          </div>
          <SubmitButton pendingLabel={t("import.reading")}>{t("import.read")}</SubmitButton>
        </div>
      </form>
      {state?.ok ? (
        <section aria-label={t("import.previewTitle")}>
          {/* A new file starts a fresh preview (and fresh ticks). */}
          <Preview
            key={state.preview.id}
            preview={state.preview}
            importRows={importAction}
            chooseGame={chooseGameAction}
            handle={handle}
          />
        </section>
      ) : null}
    </div>
  );
}
