import { t } from "@/lib/i18n";
import { REASONS } from "./labels";

/** The reasons to choose from, for a select: when reporting something, and when suspending an account. */
export const ReasonOptions = () =>
  Object.entries(REASONS).map(([reason, label]) => (
    <option key={reason} value={reason}>
      {t(label)}
    </option>
  ));
