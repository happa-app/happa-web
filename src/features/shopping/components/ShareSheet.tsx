// Hoja que sube desde abajo para elegir en qué hogar pedir un producto de la lista personal.
// Sin "use client": solo la usa ShoppingList, que ya es de cliente, así que puede recibir funciones.
// Solo se usa con dos hogares o más: con uno, el producto se pide sin preguntar.
//
// Es un <dialog> nativo: showModal() lo pone por encima de todo (también de la barra de abajo),
// oscurece el resto de la página (::backdrop), deja el foco dentro y lo cierra con Esc. Cada vez
// que se cierra, sea como sea, el navegador lanza el evento "close" y avisamos al padre.
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { shownQuantity } from "../rules";
import type { ShareTarget, ShoppingItem } from "../types";
import styles from "./ShareSheet.module.css";

type Props = {
  // Producto que se va a pedir; null = hoja cerrada
  item: ShoppingItem | null;
  targets: ShareTarget[];
  onPick: (item: ShoppingItem, target: ShareTarget) => void;
  onClose: () => void;
};

export function ShareSheet({ item, targets, onPick, onClose }: Props) {
  const t = useTranslations("Shopping");
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Si el toque empezó dentro de la hoja y acabó en el fondo (al arrastrar), no se cierra
  const pressedOutside = useRef(false);

  // El <dialog> no se abre con un atributo de React sino llamando a showModal(): este efecto
  // sincroniza la prop `item` con el estado real del diálogo.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item && !dialog.open) dialog.showModal();
    if (!item && dialog.open) dialog.close();
  }, [item]);

  const close = () => dialogRef.current?.close();
  const quantity = item ? shownQuantity(item) : null;

  return (
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      aria-labelledby="share-sheet-title share-sheet-item"
      onClose={onClose}
      // Tocar fuera de la hoja (el fondo oscuro) cuenta como un toque en el propio <dialog>
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedOutside.current && event.target === event.currentTarget) close();
      }}
    >
      {item ? (
        <div className={styles.content}>
          <div className={styles.header}>
            <p id="share-sheet-title" className={styles.label}>
              {t("share")}
            </p>
            <p id="share-sheet-item" className={styles.itemName}>
              {item.name}
              {quantity ? <span className={styles.quantity}>{quantity}</span> : null}
            </p>
          </div>
          <ul className={styles.targets}>
            {targets.map((target) => (
              <li key={target.id}>
                <button type="button" className={styles.target} onClick={() => onPick(item, target)}>
                  <svg className={styles.targetIcon} width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M4 11.5 12 5l8 6.5V20H4v-8.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                    <path d="M10 20v-5h4v5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  </svg>
                  <span className={styles.targetName}>{target.name}</span>
                  <svg className={styles.chevron} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className={styles.cancel} onClick={close}>
            {t("cancel")}
          </button>
        </div>
      ) : null}
    </dialog>
  );
}
