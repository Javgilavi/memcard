"use client";

import type { CommunityKind, CommunityTopic } from "@memcard/core";
import { useActionState } from "react";
import Link from "@/components/ui/link";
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
  game: { id: string; title: string; slug: string };
  kind: CommunityKind;
  topic: CommunityTopic;
  title: string;
  body: string;
  hasSpoilers: boolean;
};

export function ThreadEditor({
  action,
  initial,
  editing = false,
  cancelHref = "/community",
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  initial?: Initial;
  editing?: boolean;
  cancelHref?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="community-editor">
      <div className="community-editor-top">
        <span aria-hidden="true">▣</span>
        <span>MEMCARD / COMMUNITY</span>
      </div>
      <div className="community-editor-body">
        {editing && initial ? (
          <div className="community-field">
            <span>{t("community.game")}</span>
            <strong>{initial.game.title}</strong>
            <input type="hidden" name="gameId" value={initial.game.id} />
          </div>
        ) : (
          <CommunityGamePicker initial={initial?.game} />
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
                  defaultChecked={(initial?.kind ?? "debate") === kind.value}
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
          <select id="community-topic" name="topic" defaultValue={initial?.topic ?? "general"}>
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
            defaultValue={initial?.title}
            placeholder="What should people talk about?"
          />
          <p className="community-field-hint">{t("community.titleHint")}</p>
          {state?.fields?.title ? (
            <p className="community-form-error">{state.fields.title}</p>
          ) : null}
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
            defaultValue={initial?.body}
            placeholder="Set the scene, then tell us what you think or what you found…"
          />
          <p className="community-field-hint">{t("community.bodyHint")}</p>
          {state?.fields?.body ? <p className="community-form-error">{state.fields.body}</p> : null}
        </div>
        <label className="community-spoiler-toggle">
          <input type="checkbox" name="hasSpoilers" defaultChecked={initial?.hasSpoilers} />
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
