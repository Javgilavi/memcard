"use client";

import type { CommunityKind, CommunityTopic } from "@memcard/core";
import { DraftNotice } from "@/components/ui/draft-notice";
import Link from "@/components/ui/link";
import { useForm } from "@/components/ui/use-form";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { CommunityGamePicker } from "./game-picker";

const kinds = [
  { value: "debate", label: t("community.kindDebate"), icon: "◈" },
  { value: "question", label: t("community.kindQuestion"), icon: "?" },
  { value: "guide", label: t("community.kindGuide"), icon: "▤" },
  { value: "discovery", label: t("community.kindDiscovery"), icon: "✦" },
] as const;
const topics = [
  ["general", "community.topicGeneral"],
  ["lore", "community.topicLore"],
  ["tips", "community.topicTips"],
  ["easter_egg", "community.topicEasterEgg"],
  ["builds", "community.topicBuilds"],
  ["achievements", "community.topicAchievements"],
] as const;

type Initial = {
  game: { id: string; title: string };
  kind: CommunityKind;
  topic: CommunityTopic;
  title: string;
  body: string;
  hasSpoilers: boolean;
};

export function ThreadEditor({
  action,
  draftName,
  initial,
  editing = false,
  cancelHref = "/community",
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  /** What a post that's left half written is kept as. */
  draftName: string;
  initial?: Initial;
  editing?: boolean;
  cancelHref?: string;
}) {
  const { form, state, pending, errors, draft } = useForm(action, draftName);
  const { typed, ticked } = draft;
  return (
    <form {...form} className="community-editor">
      <div className="community-editor-top">
        <span aria-hidden="true">▣</span>
        <span>MEMCARD / COMMUNITY</span>
      </div>
      <div key={draft.key} className="community-editor-body">
        <DraftNotice draft={draft} />
        {editing && initial ? (
          <div className="community-field">
            <span>{t("community.game")}</span>
            <strong>{initial.game.title}</strong>
            <input type="hidden" name="gameId" value={initial.game.id} />
          </div>
        ) : (
          <CommunityGamePicker
            initial={{
              id: typed("gameId", initial?.game.id),
              title: typed("gameTitle", initial?.game.title),
            }}
          />
        )}
        <fieldset className="community-field">
          <legend>{t("community.kind")}</legend>
          <div className="community-kind-picker">
            {kinds.map((kind) => (
              <label key={kind.value}>
                <input
                  type="radio"
                  name="kind"
                  value={kind.value}
                  defaultChecked={typed("kind", initial?.kind ?? "debate") === kind.value}
                />
                <span>
                  <b aria-hidden="true">{kind.icon}</b>
                  {kind.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="community-field">
          <label htmlFor="community-topic">{t("community.topic")}</label>
          <select
            id="community-topic"
            name="topic"
            defaultValue={typed("topic", initial?.topic ?? "general")}
          >
            {topics.map(([value, label]) => (
              <option value={value} key={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </div>
        <div className="community-field">
          <label htmlFor="community-title">{t("community.titleLabel")}</label>
          <input
            id="community-title"
            name="title"
            required
            minLength={8}
            maxLength={140}
            defaultValue={typed("title", initial?.title)}
            placeholder={t("community.titlePlaceholder")}
          />
          <p className="community-field-hint">{t("community.titleHint")}</p>
          {errors.title ? <p className="community-form-error">{errors.title}</p> : null}
        </div>
        <div className="community-field">
          <label htmlFor="community-body">{t("community.bodyLabel")}</label>
          <textarea
            id="community-body"
            name="body"
            required
            minLength={20}
            maxLength={20000}
            rows={10}
            defaultValue={typed("body", initial?.body)}
            placeholder={t("community.bodyPlaceholder")}
          />
          <p className="community-field-hint">{t("community.bodyHint")}</p>
          {errors.body ? <p className="community-form-error">{errors.body}</p> : null}
        </div>
        <label className="community-spoiler-toggle">
          <input
            type="checkbox"
            name="hasSpoilers"
            defaultChecked={ticked("hasSpoilers", initial?.hasSpoilers)}
          />
          <span>
            <strong>{t("community.spoilerLabel")}</strong>
            <small>{t("community.spoilerHint")}</small>
          </span>
        </label>
        {state && !state.ok ? (
          <p className="community-form-error" role="alert">
            {state.message}
          </p>
        ) : null}
        <div className="community-editor-actions">
          <Link href={cancelHref} className="community-quiet-button">
            {t("community.cancel")}
          </Link>
          <button type="submit" disabled={pending} className="community-primary-button">
            {editing ? t("community.saveChanges") : t("community.publish")}{" "}
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      </div>
    </form>
  );
}
