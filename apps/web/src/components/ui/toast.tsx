"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";

type Tone = "success" | "error";
interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
  leaving?: boolean;
}

/** What went wrong is longer to read, and what to do about it. */
const SHOWN_MS = { success: 3000, error: 6000 };
const LEAVE_MS = 220; // matches .toast-leaving in globals.css

const ToastContext = createContext<((message: string, tone?: Tone) => void) | null>(null);

/** Shows short confirmations ("Added to your queue") without moving the page. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const show = useCallback((message: string, tone: Tone = "success") => {
    const id = ++nextId.current;
    // The same message again, from another tap, takes the place of the one that's there.
    setItems((current) => [
      ...current.filter((t) => t.message !== message).slice(-2),
      { id, message, tone },
    ]);
    // Slide out first, then remove, so it leaves instead of vanishing.
    setTimeout(
      () => setItems((current) => current.map((t) => (t.id === id ? { ...t, leaving: true } : t))),
      SHOWN_MS[tone],
    );
    setTimeout(
      () => setItems((current) => current.filter((t) => t.id !== id)),
      SHOWN_MS[tone] + LEAVE_MS,
    );
  }, []);

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={`toast pointer-events-auto rounded-sm px-4 py-2.5 text-sm font-semibold shadow-lg ${
              item.leaving ? "toast-leaving" : ""
            } ${item.tone === "error" ? "bg-signal text-on-signal" : "bg-ink text-paper"}`}
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast must be used inside <ToastProvider>");
  return show;
}
