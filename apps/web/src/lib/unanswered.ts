import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { t } from "./i18n";

/**
 * What to say when the server's answer to an action never came. `writing`: the page still has
 * something they wrote. Going to another page looks like an error too: that one goes on to Next.
 */
export function whyUnanswered(error: unknown, { writing = false } = {}) {
  unstable_rethrow(error);
  // The page is from before the site changed.
  if (unstable_isUnrecognizedActionError(error))
    return t(writing ? "errors.outdated" : "errors.outdatedPage");
  // What fetch() throws when there's no connection.
  if (error instanceof TypeError) return t(writing ? "errors.offline" : "errors.unreachable");
  return t("errors.generic");
}
