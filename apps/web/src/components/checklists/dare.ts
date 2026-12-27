import { t } from "@/lib/i18n";
import { useHash } from "../ui/use-hash";

/** What a shared link says: how many games its sender had played, and who they are, if they said. */
export interface Dare {
  from?: string;
  count: number;
}

/** What `checklistPath` (path.ts) writes: `/checklists/100-games#ana-37`. */
const HASH = /^#(?:([a-z0-9_]{3,20})-)?([1-9]\d{0,2})$/;

/** The dare in the page's address, unless it's the reader's own. */
export function useDare(total: number, me?: string): Dare | null {
  const [found, from, count] = HASH.exec(useHash()) ?? [];
  if (!found || Number(count) > total || (from && from === me)) return null;
  return { from, count: Number(count) };
}

export const nameOf = ({ from }: Dare) => (from ? `@${from}` : t("checklists.friend"));
