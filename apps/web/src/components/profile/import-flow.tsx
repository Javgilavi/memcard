"use client";

import type { ConfirmedImportRow, ImportResult } from "@memcard/core";
import { formatBlocks } from "@memcard/core/ratings";
import Link from "next/link";
import { useActionState, useMemo, useState, useTransition } from "react";
import type {
  ImportPreview,
  ImportPreviewRow,
  ImportPreviewState,
} from "@/app/settings/import/types";
import { t } from "@/lib/i18n";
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

function Preview({
  preview,
  importRows,
  handle,
}: {
  preview: ImportPreview;
  importRows: (rows: ConfirmedImportRow[]) => Promise<ImportOutcome>;
  handle: string;
}) {
  const matched = useMemo(() => preview.rows.filter((r) => r.match), [preview]);
  const unmatched = preview.rows.length - matched.length;
  // Ticked by default: everything matched that isn't already in the player's games.
  const [picked, setPicked] = useState(
    () => new Set(matched.filter((r) => !r.match?.owned).map((r) => r.line)),
  );
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  if (outcome?.ok)
    return (
      <div role="status" className="space-y-3 border border-line bg-surface p-4">
        <p className="font-semibold">
          {t("import.done", {
            saved: outcome.result.saved,
            listed: outcome.result.listed,
          })}
        </p>
        {outcome.result.alreadyThere > 0 ? (
          <p className="text-sm text-ink-muted">
            {t("import.doneKept", { count: outcome.result.alreadyThere })}
          </p>
        ) : null}
        <Link href={`/u/${handle}/diary`} className={buttonClass("primary")}>
          {t("import.openDiary")}
        </Link>
      </div>
    );

  const toggle = (line: number) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });

  const submit = () =>
    startTransition(async () => {
      const rows = matched
        .filter((r) => picked.has(r.line) && r.match)
        .map((r) => ({
          gameId: r.match?.id as string,
          status: r.status,
          platform: r.platform,
          rating: r.rating,
          startedOn: r.startedOn,
          finishedOn: r.finishedOn,
          review: r.review,
        }));
      setOutcome(await importRows(rows));
    });

  return (
    <div className="space-y-4">
      <p>
        {t("import.found", { matched: matched.length, total: preview.rows.length })}
        {unmatched > 0 ? ` ${t("import.notFound", { count: unmatched })}` : ""}
      </p>
      {matched.length > 0 ? (
        <fieldset className="border border-line bg-surface">
          <legend className="sr-only">{t("import.choose")}</legend>
          <ul className="divide-y divide-line">
            {matched.map((row) => {
              const match = row.match;
              if (!match) return null;
              const id = `import-row-${row.line}`;
              return (
                <li key={row.line} className="flex items-start gap-3 px-4 py-3">
                  <input
                    id={id}
                    type="checkbox"
                    className="mt-1 size-5 shrink-0 accent-signal"
                    checked={picked.has(row.line)}
                    onChange={() => toggle(row.line)}
                  />
                  <div className="min-w-0 flex-1">
                    <Label htmlFor={id}>
                      <span className="font-semibold break-words">
                        {match.title}
                        {match.year ? ` (${match.year})` : ""}
                      </span>
                    </Label>
                    <p className="text-sm text-ink-muted">{summary(row)}</p>
                    {!match.exact ? (
                      <p className="text-sm text-signal-text">
                        {t("import.closeMatch", { title: row.title })}{" "}
                        <Link
                          href={`/games/${match.slug}`}
                          target="_blank"
                          className="underline hover:text-ink"
                        >
                          {t("import.checkGame")}
                        </Link>
                      </p>
                    ) : null}
                    {match.owned ? (
                      <p className="text-sm text-ink-muted">{t("import.owned")}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}
      {unmatched > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-muted hover:text-ink">
            {t("import.notFoundList", { count: unmatched })}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {preview.rows
              .filter((r) => !r.match)
              .map((r) => (
                <li key={r.line}>
                  {r.title}{" "}
                  <span className="text-ink-muted">{t("import.line", { line: r.line })}</span>
                </li>
              ))}
          </ul>
          <p className="mt-2 text-ink-muted">{t("import.notFoundHint")}</p>
        </details>
      ) : null}
      {outcome && !outcome.ok ? (
        <p role="alert" className="text-sm text-signal-text">
          {outcome.message}
        </p>
      ) : null}
      <button
        type="button"
        onClick={submit}
        disabled={pending || picked.size === 0}
        className={buttonClass("primary")}
      >
        {pending ? t("import.importing") : t("import.submit", { count: picked.size })}
      </button>
    </div>
  );
}

/** Upload a CSV, check what was found, then import it. */
export function ImportFlow({
  previewAction,
  importAction,
  handle,
}: {
  previewAction: (state: ImportPreviewState, data: FormData) => Promise<ImportPreviewState>;
  importAction: (rows: ConfirmedImportRow[]) => Promise<ImportOutcome>;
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
        <SubmitButton pendingLabel={t("import.reading")}>{t("import.read")}</SubmitButton>
      </form>
      {state?.ok ? (
        <section aria-label={t("import.previewTitle")}>
          {/* A new file starts a fresh preview (and fresh ticks). */}
          <Preview
            key={`${state.preview.fileName}-${state.preview.rows.length}`}
            preview={state.preview}
            importRows={importAction}
            handle={handle}
          />
        </section>
      ) : null}
    </div>
  );
}
