"use client";

import { useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";

type Picture = { file: File; url: string };

/**
 * A tall picture to post as a story: opens it in a dialog, to look at before sending it to another
 * app or saving it. It's drawn when the dialog opens, so the tap on "Share" finds it ready:
 * phones only open their share sheet right after a tap.
 */
export function StoryButton({
  src,
  fileName,
  title,
  alt,
}: {
  /**
   * Where the picture is: its address changes with what it shows, so that no old copy is used. Or
   * what draws it here, anew each time.
   */
  src: string | (() => Promise<Blob>);
  fileName: string;
  title: string;
  alt: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [picture, setPicture] = useState<Picture | "drawing" | "failed" | null>(null);
  const toast = useToast();
  const ready = typeof picture === "object" ? picture : null;

  useEffect(() => {
    if (ready) return () => URL.revokeObjectURL(ready.url);
  }, [ready]);

  async function draw() {
    setPicture("drawing");
    try {
      const drawn = typeof src === "string" ? await download(src) : await src();
      const file = new File([drawn], fileName, { type: "image/png" });
      setPicture({ file, url: URL.createObjectURL(file) });
    } catch {
      setPicture("failed");
    }
  }

  function open() {
    dialog.current?.showModal();
    if (picture === null || picture === "failed" || typeof src !== "string") draw();
  }

  async function share(file: File) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // Closing the share sheet isn't a failure.
      if ((error as Error).name !== "AbortError") toast(t("story.notShared"), "error");
    }
  }

  return (
    <>
      <button type="button" onClick={open} className={buttonClass("secondary", "px-3 py-1.5")}>
        <svg
          viewBox="0 0 16 16"
          className="size-4"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <rect x="4" y="1.5" width="8" height="13" rx="1.5" />
          <path d="m4.5 11.5 2.5-3 2 2 1-1 1.5 2" />
        </svg>
        {t("story.button")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="story-title"
        className="m-0 mt-auto max-h-[96dvh] w-full max-w-none overflow-y-auto rounded-t-md bg-surface p-5 text-ink sm:m-auto sm:max-w-md sm:rounded-md"
      >
        <h2 id="story-title" className="text-xl font-bold">
          {title}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">{t("story.body")}</p>
        <div
          className={`mx-auto mt-4 grid aspect-[9/16] h-[min(58dvh,32rem)] place-items-center overflow-hidden border border-line ${picture === "drawing" ? "skeleton" : ""}`}
        >
          {ready ? (
            // biome-ignore lint/performance/noImgElement: a picture this page just received
            <img src={ready.url} alt={alt} width={1080} height={1920} className="size-full" />
          ) : (
            <p role="status" className="px-6 text-center text-sm">
              {picture === "failed" ? t("story.failed") : t("story.drawing")}
            </p>
          )}
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className={buttonClass("ghost")}
          >
            {t("story.close")}
          </button>
          {picture === "failed" ? (
            <button type="button" onClick={draw} className={buttonClass("primary")}>
              {t("errors.retry")}
            </button>
          ) : null}
          {ready ? (
            <>
              <a
                href={ready.url}
                download={fileName}
                className={buttonClass(canShare(ready.file) ? "secondary" : "primary")}
              >
                {t("story.save")}
              </a>
              {canShare(ready.file) ? (
                <button
                  type="button"
                  onClick={() => share(ready.file)}
                  className={buttonClass("primary")}
                >
                  {t("share.button")}
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </dialog>
    </>
  );
}

async function download(src: string) {
  const response = await fetch(src);
  if (!response.ok) throw new Error(`Picture: ${response.status}`);
  return response.blob();
}

const canShare = (file: File) => navigator.canShare?.({ files: [file] }) ?? false;
