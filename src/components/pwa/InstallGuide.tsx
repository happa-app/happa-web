"use client";
// "Instálala en tu móvil" (portada). Lo que enseña depende del dispositivo:
//   · Android, o Chrome/Edge en el ordenador: un botón que abre el diálogo de instalar del propio navegador.
//   · iPhone/iPad: los pasos de Safari (Apple no deja poner un botón de instalar).
//   · Otros navegadores: cómo hacerlo desde el menú.
//   · Ya abierta como app instalada: nada (la portada también se ve ahí si no hay sesión).
// Para saber todo eso hay que preguntar al navegador, que en el servidor no existe: hasta que se sabe,
// no se pinta nada (así en la app instalada no aparece para luego desaparecer).
import { useTranslations } from "next-intl";
import { DownloadIcon, ShareIcon } from "@/components/brand/Icons";
import { install, useInstall } from "@/lib/pwa/install";
import styles from "./InstallGuide.module.css";

// Adonde baja "Cómo instalarla" (InstallButton)
export const INSTALL_GUIDE_ID = "instalar";

export function InstallGuide() {
  const t = useTranslations("Landing.install");
  const status = useInstall();

  if (status === "unknown" || status === "standalone") return null;

  return (
    <section id={INSTALL_GUIDE_ID} className={styles.install} aria-labelledby="install-title">
      <h2 id="install-title" className={styles.title}>
        {t("title")}
      </h2>
      <p className={styles.intro}>{t("intro")}</p>

      {status === "installed" ? (
        <p className={styles.done} role="status">
          {t("installed")}
        </p>
      ) : status === "ios" ? (
        // Cada frase va en un <span>: el <li> es flex y, sin él, el texto partido por el icono
        // se repartiría en columnas
        <ol className={styles.steps}>
          <li>
            <span>
              {t.rich("ios.share", {
                icon: () => (
                  <span className={styles.shareIcon}>
                    <ShareIcon size={18} />
                  </span>
                ),
              })}
            </span>
          </li>
          <li>
            <span>{t("ios.add")}</span>
          </li>
          <li>
            <span>{t("ios.confirm")}</span>
          </li>
        </ol>
      ) : status === "ready" ? (
        <button type="button" className={styles.button} onClick={install}>
          <DownloadIcon />
          {t("button")}
        </button>
      ) : (
        <p className={styles.other}>{t("other")}</p>
      )}
    </section>
  );
}
