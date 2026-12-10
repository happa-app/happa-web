"use client";
// Qué tipos de avisos llegan al móvil (en la app siempre se ven todos) y cuántos avisos de tareas de la
// mañana quieres (estos valen también para la app).
import { useTranslations } from "next-intl";
import { useActionState, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/Button";
import { submitWithoutReset } from "@/utils/forms";
import { savePreferences } from "../actions";
import {
  CHORE_REMINDER_LEVELS,
  initialNotificationsActionState,
  NOTIFICATION_CATEGORIES,
  type ChoreReminderLevel,
  type NotificationPreferences,
} from "../types";
import styles from "./Notifications.module.css";

export function PreferencesForm({
  preferences,
  choreReminders,
}: {
  preferences: NotificationPreferences;
  choreReminders: ChoreReminderLevel;
}) {
  const t = useTranslations("Notifications");
  const [state, formAction, isPending] = useActionState(savePreferences, initialNotificationsActionState);
  const [values, setValues] = useState(preferences);
  const [level, setLevel] = useState(choreReminders);
  // ¿Se ha cambiado algo desde la última respuesta? (entonces no se enseña "Guardado")
  const [edited, setEdited] = useState({ state, changed: false });
  const changedSinceSave = edited.state === state && edited.changed;

  return (
    <form onSubmit={submitWithoutReset(formAction)} className={styles.card}>
      <h2 className={styles.sectionTitle}>{t("settings.categoriesTitle")}</h2>
      <p className={styles.muted}>{t("settings.categoriesHint")}</p>
      <div>
        {NOTIFICATION_CATEGORIES.map((category) => (
          <label key={category} className={styles.switchRow}>
            <span>{t(`categories.${category}`)}</span>
            <input
              type="checkbox"
              name={category}
              checked={values[category]}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setEdited({ state, changed: true });
                setValues({ ...values, [category]: e.target.checked });
              }}
            />
          </label>
        ))}
      </div>
      <h2 className={styles.sectionTitle}>{t("settings.choreRemindersTitle")}</h2>
      <p className={styles.muted}>{t("settings.choreRemindersHint")}</p>
      <div role="radiogroup" aria-label={t("settings.choreRemindersTitle")}>
        {CHORE_REMINDER_LEVELS.map((option) => (
          <label key={option} className={styles.switchRow}>
            <span className={styles.optionText}>
              <span>{t(`settings.choreReminderLevels.${option}`)}</span>
              <span className={styles.optionHint}>{t(`settings.choreReminderLevels.${option}Hint`)}</span>
            </span>
            <input
              type="radio"
              name="choreReminders"
              value={option}
              checked={level === option}
              onChange={() => {
                setEdited({ state, changed: true });
                setLevel(option);
              }}
            />
          </label>
        ))}
      </div>
      <Button type="submit" variant="secondary" disabled={isPending}>
        {isPending ? t("settings.saving") : t("settings.save")}
      </Button>
      {state.status === "done" && !changedSinceSave ? (
        <p className={styles.saved} role="status">
          {t("settings.saved")}
        </p>
      ) : null}
      {state.status === "error" ? (
        <p className={styles.error} role="alert">
          {t("errors.generic")}
        </p>
      ) : null}
    </form>
  );
}
