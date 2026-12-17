"use client";
// El botón de instalar de arriba de la portada, junto a "Crear cuenta" (o "Probar la demo").
//   · Si el navegador deja instalar con un botón (Chrome, Edge): "Instalar", que abre su diálogo.
//   · Si no (iPhone, Firefox...): "Cómo instalarla", que baja a los pasos de InstallGuide.
//   · Ya instalada, o mientras no se sabe: nada.
import { useTranslations } from "next-intl";
import { DownloadIcon } from "@/components/brand/Icons";
import { install, useInstall } from "@/lib/pwa/install";
import { INSTALL_GUIDE_ID } from "./InstallGuide";

export function InstallButton({ className }: { className?: string }) {
  const t = useTranslations("Landing.install");
  const status = useInstall();

  if (status === "ready") {
    return (
      <button type="button" className={className} onClick={install}>
        <DownloadIcon />
        {t("buttonShort")}
      </button>
    );
  }

  if (status === "ios" || status === "manual") {
    // Un enlace normal (no Link): solo baja por esta misma página
    return (
      <a href={`#${INSTALL_GUIDE_ID}`} className={className}>
        <DownloadIcon />
        {t("how")}
      </a>
    );
  }

  return null;
}
