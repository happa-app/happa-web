import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTranslator } from "next-intl";
import { notificationPhrase } from "./text.ts";
import type { NotificationData } from "./types.ts";

const digest = (data: NotificationData) => ({ type: "chore_digest" as const, data });

test("chore_digest: junta las tareas de hoy entre comillas", () => {
  const { key, values } = notificationPhrase(digest({ today: ["Baño", "Basura"] }), "es", "Alguien");
  assert.equal(key, "types.chore_digest");
  assert.equal(values.today, "«Baño» y «Basura»");
  assert.equal(values.hasToday, "true");
  assert.equal(values.hasWeek, "false");
});

test("chore_digest: recordatorio y atrasada van en su sitio", () => {
  const { values } = notificationPhrase(digest({ remind_week: ["Cocina"], overdue: ["Baño"] }), "es", "Alguien");
  assert.equal(values.remindWeek, "«Cocina»");
  assert.equal(values.hasRemindWeek, "true");
  assert.equal(values.overdue, "«Baño»");
  assert.equal(values.hasOverdue, "true");
  assert.equal(values.hasToday, "false");
});

test("chore_digest: en inglés une con «and» y comillas inglesas", () => {
  const { values } = notificationPhrase(digest({ today: ["Baño", "Basura"] }), "en", "Someone");
  assert.equal(values.today, "“Baño” and “Basura”");
});

test("chore_digest: el texto en español junta las frases", () => {
  const messages = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const t = createTranslator({ locale: "es", messages, namespace: "Notifications" });
  const { key, values } = notificationPhrase(digest({ today: ["Baño"], remind_week: ["Cocina"] }), "es", "Alguien");
  assert.equal(t(key as "types.chore_digest", values).trimEnd(), "Hoy te toca «Baño». No te olvides: esta semana te toca «Cocina».");
});

test("chore_digest: el texto en inglés", () => {
  const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));
  const t = createTranslator({ locale: "en", messages, namespace: "Notifications" });
  const { key, values } = notificationPhrase(digest({ month: ["Nevera"], overdue: ["Baño"] }), "en", "Someone");
  assert.equal(t(key as "types.chore_digest", values).trimEnd(), "This month it's your turn for “Nevera”. You didn't get to “Baño”.");
});

test("chore_digest: en español, varias atrasadas van en plural", () => {
  const messages = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const t = createTranslator({ locale: "es", messages, namespace: "Notifications" });
  const one = notificationPhrase(digest({ overdue: ["Baño"] }), "es", "Alguien");
  const two = notificationPhrase(digest({ overdue: ["Baño", "Basura"] }), "es", "Alguien");
  assert.equal(t(one.key as "types.chore_digest", one.values).trimEnd(), "Se te quedó sin hacer «Baño».");
  assert.equal(t(two.key as "types.chore_digest", two.values).trimEnd(), "Se te quedaron sin hacer «Baño» y «Basura».");
});
