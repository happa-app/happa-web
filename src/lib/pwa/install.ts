"use client";
// Instalar HAPPA desde la portada. Lo usan dos sitios a la vez: el botón de arriba (InstallButton) y la
// sección "Instálala en tu móvil" (InstallGuide).
// Chrome da un solo permiso para abrir el diálogo de instalar, y vale una sola vez. Por eso se guarda aquí,
// fuera de los componentes, y los dos lo leen con useInstall(): si uno lo gasta, el otro se entera.
import { useSyncExternalStore } from "react";
import { isIos, isStandalone } from "./device";

// El evento que lanza Chrome cuando la web se puede instalar. No está en los tipos de TypeScript porque
// no es un estándar (Safari y Firefox no lo tienen).
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

// unknown: aún no se sabe (servidor) · standalone: abierta como app · installed: se acaba de instalar ·
// ready: el navegador deja instalar con un botón · ios: pasos de Safari · manual: desde el menú del navegador
export type InstallStatus = "unknown" | "standalone" | "installed" | "ready" | "ios" | "manual";

let promptEvent: InstallPromptEvent | null = null;
let installed = false;
// Los componentes que hay que avisar cuando algo cambia
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function onPrompt(event: Event) {
  // preventDefault evita el aviso propio de Chrome: lo ofrecen nuestros botones
  event.preventDefault();
  promptEvent = event as InstallPromptEvent;
  notify();
}

function onInstalled() {
  promptEvent = null;
  installed = true;
  notify();
}

// Se escucha al navegador una sola vez, mientras haya algún componente en pantalla
function subscribe(listener: () => void) {
  // Si se instala con la página abierta, el modo de pantalla cambia: hay que volver a mirar
  const query = window.matchMedia("(display-mode: standalone)");
  if (listeners.size === 0) {
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
  }
  listeners.add(listener);
  query.addEventListener("change", listener);

  return () => {
    listeners.delete(listener);
    query.removeEventListener("change", listener);
    if (listeners.size === 0) {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    }
  };
}

function getStatus(): InstallStatus {
  if (isStandalone()) return "standalone";
  if (installed) return "installed";
  if (promptEvent) return "ready";
  return isIos() ? "ios" : "manual";
}

function getServerStatus(): InstallStatus {
  return "unknown";
}

export function useInstall(): InstallStatus {
  return useSyncExternalStore(subscribe, getStatus, getServerStatus);
}

// Abre el diálogo de instalar del navegador (solo con el estado "ready")
export async function install() {
  const event = promptEvent;
  if (!event) return;
  await event.prompt();
  await event.userChoice;
  // El evento solo sirve una vez: si dice que no, Chrome lo volverá a lanzar más adelante.
  // Si mientras tanto ha llegado uno nuevo, ese no se toca.
  if (promptEvent === event) {
    promptEvent = null;
    notify();
  }
}
