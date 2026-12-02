"use client";
// Lista de la compra en vivo: añadir, marcar como comprado, borrar y (en la personal) pedir en casa.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Section } from "@/components/ui/Section";
import { useShoppingList } from "../hooks/useShoppingList";
import { MAX_QUANTITY } from "../schemas";
import { canEditItem, shownQuantity } from "../rules";
import { ShareSheet } from "./ShareSheet";
import type { ShareTarget, ShoppingItem, ShoppingScope } from "../types";
import styles from "./ShoppingList.module.css";

type Props = {
  scope: ShoppingScope;
  initialItems: ShoppingItem[];
  currentUserId: string;
  // Adultos del hogar (o tu lista personal): gestionan todo. Menores: solo lo que pidieron.
  canManageAll: boolean;
  // Solo en la lista personal: hogares a los que puedes pedir un producto
  shareTargets?: ShareTarget[];
  // Solo en la lista común, para adultos: página para pasar lo comprado a gastos
  toExpensesHref?: string;
};

export function ShoppingList({
  scope,
  initialItems,
  currentUserId,
  canManageAll,
  shareTargets = [],
  toExpensesHref,
}: Props) {
  const t = useTranslations("Shopping");
  const { items, error, dismissError, add, toggle, remove, clearChecked, share } = useShoppingList(
    scope,
    initialItems,
  );
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  // Id del producto con la hoja de "pedir en casa" abierta (solo con dos hogares o más)
  const [sheetItemId, setSheetItemId] = useState<string | null>(null);
  const [sharedTo, setSharedTo] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  // Se acaba de pedir un producto: su fila desaparece y con ella el botón que tenía el foco.
  // Lo pasamos al aviso "Enviado a…", que los lectores de pantalla leen (al campo de texto no,
  // que en el móvil abriría el teclado). Va en un efecto sin lista de dependencias, que se
  // ejecuta después de cada pintado: hasta entonces el aviso está vacío y oculto, y no se
  // puede enfocar. Corre después del efecto de la hoja que la cierra, así que gana al foco
  // que el <dialog> intenta devolver al botón.
  const justShared = useRef(false);
  useEffect(() => {
    if (justShared.current && sharedTo) {
      justShared.current = false;
      statusRef.current?.focus();
    }
  });

  const isHousehold = scope.type === "household";
  const pendingItems = items.filter((i) => !i.checkedAt);
  const boughtItems = items
    .filter((i) => i.checkedAt)
    .sort((a, b) => (b.checkedAt ?? "").localeCompare(a.checkedAt ?? ""));

  // El producto se busca en la lista en vivo: si alguien lo compra o lo borra con la hoja
  // abierta, deja de estar y la hoja se cierra sola. También si te quedas con un solo hogar.
  const sheetItem =
    shareTargets.length > 1 ? (pendingItems.find((i) => i.id === sheetItemId) ?? null) : null;

  const canEdit = (item: ShoppingItem) => canEditItem(item, currentUserId, canManageAll);
  const clearable = boughtItems.filter((i) => canEdit(i) && !i.pending);

  function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSharedTo(null);
    // Se vacía al momento para poder escribir el siguiente producto sin esperar.
    if (add({ name, quantity })) {
      setName("");
      setQuantity("");
      nameInput.current?.focus();
    }
  }

  async function onShare(item: ShoppingItem, target: ShareTarget) {
    setSheetItemId(null);
    setSharedTo(target.name);
    justShared.current = true;
    await share(item, target.id);
  }

  // Texto del icono para lectores de pantalla (y al pasar el ratón)
  const shareLabel = (item: ShoppingItem) =>
    shareTargets.length === 1
      ? t("shareItemTo", { item: item.name, name: shareTargets[0].name })
      : t("shareItem", { item: item.name });

  function onClearBought() {
    if (window.confirm(t("clearBoughtConfirm"))) void clearChecked(clearable);
  }

  const renderItem = (item: ShoppingItem) => {
    const checked = Boolean(item.checkedAt);
    const editable = canEdit(item) && !item.pending;
    const quantity = shownQuantity(item);
    const requester =
      item.requestedBy === currentUserId
        ? t("requestedByYou")
        : t("requestedBy", { name: item.requestedByName ?? t("someone") });

    return (
      <li key={item.id} className={`${styles.item} ${item.pending ? styles.saving : ""}`}>
        <div className={styles.row}>
          <span className={styles.checkWrap}>
            {/* El input real sigue ahí (teclado y lectores de pantalla); el círculo es solo el dibujo */}
            <input
              type="checkbox"
              className={styles.check}
              checked={checked}
              disabled={!editable}
              onChange={() => void toggle(item)}
              aria-label={checked ? t("markPending", { name: item.name }) : t("markBought", { name: item.name })}
            />
            <span className={styles.checkCircle} aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </span>
          <div className={styles.text}>
            <span>
              <span className={checked ? styles.nameDone : styles.name}>{item.name}</span>
              {quantity ? <span className={styles.quantity}>{quantity}</span> : null}
            </span>
            {isHousehold && item.requestedBy ? <span className={styles.meta}>{requester}</span> : null}
          </div>
          {!isHousehold && !checked && shareTargets.length > 0 && editable ? (
            // Con un hogar se pide directamente; con varios se abre la hoja para elegir
            <button
              type="button"
              className={styles.iconButton}
              aria-label={shareLabel(item)}
              title={shareLabel(item)}
              aria-haspopup={shareTargets.length > 1 ? "dialog" : undefined}
              onClick={() =>
                shareTargets.length === 1 ? void onShare(item, shareTargets[0]) : setSheetItemId(item.id)
              }
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M3.5 11 12 4l8.5 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M5.5 9.5V20h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M15 17h6m-2.5-2.5L21 17l-2.5 2.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : null}
          {editable ? (
            <button
              type="button"
              className={styles.remove}
              onClick={() => void remove(item)}
              aria-label={t("remove", { name: item.name })}
            >
              ×
            </button>
          ) : null}
        </div>
      </li>
    );
  };

  return (
    <div className={styles.wrapper}>
      <p className={styles.subtitle}>
        {t("pendingCount", { count: pendingItems.length })}
        {scope.type === "personal" ? ` · ${t("onlyYou")}` : null}
      </p>
      <form className={styles.addForm} onSubmit={onAdd} noValidate>
        <label className="visually-hidden" htmlFor="shopping-name">
          {t("add.name")}
        </label>
        <input
          id="shopping-name"
          ref={nameInput}
          className={styles.nameInput}
          value={name}
          maxLength={80}
          placeholder={t("add.namePlaceholder")}
          autoComplete="off"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            setName(e.target.value);
            if (error) dismissError();
          }}
        />
        <label className="visually-hidden" htmlFor="shopping-quantity">
          {t("add.quantity")}
        </label>
        <input
          id="shopping-quantity"
          className={styles.quantityInput}
          value={quantity}
          // Solo cifras, como mucho 2 (también al pegar); el teclado del móvil sale numérico.
          // Sin maxLength: el navegador cortaría lo pegado antes de quitar las letras.
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder={t("add.quantityPlaceholder")}
          autoComplete="off"
          onChange={(e: ChangeEvent<HTMLInputElement>) =>
            setQuantity(e.target.value.replace(/\D/g, "").slice(0, String(MAX_QUANTITY).length))
          }
        />
        <button type="submit" className={styles.addButton} aria-label={t("add.submit")}>
          <span aria-hidden="true">+</span>
        </button>
      </form>

      {error ? <Alert tone="error">{t(`errors.${error}`)}</Alert> : null}
      <p ref={statusRef} tabIndex={-1} className={styles.status} role="status" aria-live="polite">
        {sharedTo ? t("shared", { name: sharedTo }) : ""}
      </p>

      <Section title={t("pending")} meta={pendingItems.length > 0 ? String(pendingItems.length) : undefined}>
        {pendingItems.length > 0 ? (
          <ul className={styles.list}>{pendingItems.map(renderItem)}</ul>
        ) : (
          <p className={styles.empty}>{t("empty")}</p>
        )}
      </Section>

      {boughtItems.length > 0 ? (
        <Section title={t("bought")} meta={String(boughtItems.length)}>
          {(toExpensesHref && boughtItems.some((i) => !i.pending)) || clearable.length > 0 ? (
            <div className={styles.boughtActions}>
              {toExpensesHref && boughtItems.some((i) => !i.pending) ? (
                <ButtonLink href={toExpensesHref} variant="secondary" size="sm">
                  {t("toExpenses")}
                </ButtonLink>
              ) : null}
              {clearable.length > 0 ? (
                <button type="button" className={styles.textButton} onClick={onClearBought}>
                  {t("clearBought")}
                </button>
              ) : null}
            </div>
          ) : null}
          <ul className={styles.list}>{boughtItems.map(renderItem)}</ul>
        </Section>
      ) : null}

      {shareTargets.length > 1 ? (
        <ShareSheet
          item={sheetItem}
          targets={shareTargets}
          onPick={(item, target) => void onShare(item, target)}
          onClose={() => setSheetItemId(null)}
        />
      ) : null}
    </div>
  );
}
