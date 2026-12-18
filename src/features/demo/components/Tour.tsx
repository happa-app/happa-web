"use client";
// La parte de arriba de la portada: el titular (lo pinta el servidor y llega como `children`), el piso en
// 3D (House) y la pantalla de la app del cuarto elegido.
//   · En el ordenador: el texto y la pantalla a la izquierda; el piso, grande, a la derecha.
//   · En el móvil: el texto, el piso y la pantalla, uno debajo de otro.
// Las seis pantallas están siempre montadas y solo se enseña la activa (atributo hidden): así, lo que has
// tocado en una sigue igual al volver.
import { useTranslations } from "next-intl";
import { useState, type ComponentType, type ReactNode } from "react";
import type { RoomKey } from "../plan";
import { ChatScene } from "./ChatScene";
import { ChoresScene } from "./ChoresScene";
import { ExpensesScene } from "./ExpensesScene";
import { House, RoomIcon } from "./House";
import { RouletteScene } from "./RouletteScene";
import { ScheduleScene } from "./ScheduleScene";
import { ShoppingScene } from "./ShoppingScene";
import styles from "./Demo.module.css";

const SCENES: Record<RoomKey, ComponentType<{ onSpin?: () => void }>> = {
  shopping: ShoppingScene,
  expenses: ExpensesScene,
  chores: ChoresScene,
  schedules: ScheduleScene,
  roulette: RouletteScene,
  chat: ChatScene,
};

const KEYS = Object.keys(SCENES) as RoomKey[];

export function Tour({ children }: { children: ReactNode }) {
  const t = useTranslations("Demo");
  const [active, setActive] = useState<RoomKey>("shopping");
  // Cuántas veces se ha girado la ruleta de la pantalla: House la gira también en el dibujo
  const [spins, setSpins] = useState(0);

  const labels = Object.fromEntries(KEYS.map((key) => [key, t(`tabs.${key}`)])) as Record<RoomKey, string>;

  return (
    <div className={styles.tour}>
      <div className={styles.intro}>{children}</div>

      <section id="demo" className={styles.demo} aria-label={t("title")}>
        <House
          active={active}
          onSelect={setActive}
          labels={labels}
          label={t("tabsLabel")}
          hint={t("intro")}
          spins={spins}
        />
      </section>

      {/* data-ui: esto es un trozo de la interfaz de la app, con sus propias reglas de estilo */}
      <div id="demo-panel" role="tabpanel" aria-labelledby={`demo-tab-${active}`} className={styles.panel} data-ui>
        <div className={styles.panelTop}>
          <span className={styles.household}>{t("household")}</span>
          <h2 className={styles.screenTitle}>
            <RoomIcon room={active} />
            {labels[active]}
          </h2>
          <p className={styles.about}>{t(`about.${active}`)}</p>
        </div>
        {KEYS.map((key) => {
          const Scene = SCENES[key];
          return (
            <div key={key} hidden={key !== active} className={styles.screen}>
              <Scene onSpin={key === "roulette" ? () => setSpins((n) => n + 1) : undefined} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
