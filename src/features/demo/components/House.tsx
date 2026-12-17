// El piso de la portada: seis cuartos en 3D que se tocan para ver cada parte de la app.
// Al cargar se ve el plano desde arriba y, al momento, se levanta (las cuentas están en ../plan.ts).
// Los carteles son botones de verdad (pestañas, con teclado); tocar el propio cuarto hace lo mismo.
// Sin "use client": solo lo usa Tour, que ya lo es, y así puede recibir funciones (onSelect) como props.
import {
  memo,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ChatIcon, WheelIcon } from "@/components/brand/Icons";
import {
  ACTIVE_LIFT,
  easeInOut,
  easeOut,
  labelPosition,
  NARROW_CAMERA,
  SPIN_MS,
  plateFace,
  ROOMS,
  roomFaces,
  WIDE_CAMERA,
  type Camera,
  type RoomKey,
} from "../plan";
import styles from "./Demo.module.css";

// A partir de este ancho, la cámara de ordenador (el mismo número que en Demo.module.css)
const WIDE = "(min-width: 1000px)";
const LIFT_DELAY_MS = 900;
const LIFT_MS = 1300;

// Iconos pequeños de los carteles (los que no hay en components/brand/Icons)
const strokes = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;
const ICONS: Record<RoomKey, ReactNode> = {
  shopping: (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...strokes}>
      <path d="M3 4h3l2.4 11h10L21 7H7" />
      <circle cx="10" cy="19.5" r="1.2" />
      <circle cx="17" cy="19.5" r="1.2" />
    </svg>
  ),
  expenses: (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...strokes}>
      <path d="M18 6.5A7 7 0 1 0 18 17.5M3.5 10.3h9.5M3.5 13.7h9.5" />
    </svg>
  ),
  chores: (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...strokes}>
      <path d="m4 12.5 5 5L20 6.5" />
    </svg>
  ),
  schedules: (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...strokes}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  ),
  roulette: <WheelIcon size={24} />,
  chat: <ChatIcon size={24} />,
};

export function RoomIcon({ room }: { room: RoomKey }) {
  return <span className={styles.roomIcon}>{ICONS[room]}</span>;
}

function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

type Props = {
  active: RoomKey;
  onSelect: (room: RoomKey) => void;
  labels: Record<RoomKey, string>;
  label: string;
  // La frase de "toca un cuarto". En el ordenador va en un hueco del dibujo y sale al acabar de levantarse.
  hint: string;
  // Sube cada vez que se gira la ruleta de la pantalla: entonces gira también la del dibujo
  spins: number;
};

export function House({ active, onSelect, labels, label, hint: hintText, spins }: Props) {
  // En el servidor no hay pantalla: se pinta con la cámara del móvil y el navegador la corrige al llegar
  const wide = useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
  const camera = wide ? WIDE_CAMERA : NARROW_CAMERA;
  // 0 = plano desde arriba, 1 = 3D. Empieza en 0 también en el servidor, para que el primer pintado coincida.
  const [lift, setLift] = useState(0);
  const [spin, setSpin] = useState(0);
  const spinRef = useRef(0);
  const [hovered, setHovered] = useState<RoomKey | null>(null);
  // El cartel de Gastos late al acabar de levantarse, hasta que se toca cualquier cuarto
  const [hint, setHint] = useState(false);
  const touched = useRef(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Animación de entrada. requestAnimationFrame avisa justo antes de cada fotograma: en cada uno se
  // calcula cuánto lleva y React vuelve a pintar el piso con ese valor.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Sin animaciones: directamente en 3D (en el siguiente fotograma, no dentro del propio efecto)
      const frame = requestAnimationFrame(() => setLift(1));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    const timer = setTimeout(() => {
      const start = performance.now();
      const step = (now: number) => {
        const t = (now - start) / LIFT_MS;
        setLift(easeInOut(t));
        if (t < 1) frame = requestAnimationFrame(step);
        else if (!touched.current) setHint(true);
      };
      frame = requestAnimationFrame(step);
    }, LIFT_DELAY_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, []);

  // La ruleta del dibujo: tres vueltas y pico, frenando al final
  useEffect(() => {
    if (spins === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const start = performance.now();
    // Parte de donde se quedó la última vez (spinRef guarda el ángulo sin tener que esperar a React)
    const from = spinRef.current;
    const turns = 18 + Math.random() * Math.PI * 2;
    const step = (now: number) => {
      const t = (now - start) / SPIN_MS;
      spinRef.current = from + turns * easeOut(t);
      setSpin(spinRef.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [spins]);

  function select(room: RoomKey) {
    touched.current = true;
    setHint(false);
    onSelect(room);
  }

  // Con el teclado, las pestañas se recorren con las flechas (es lo que espera un lector de pantalla)
  function onKeyDown(event: KeyboardEvent, index: number) {
    const last = ROOMS.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowDown: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(ROOMS[next].key);
    tabRefs.current[next]?.focus();
  }

  const raised = lift > 0.99;
  const [vx, vy, vw, vh] = camera.viewBox;

  return (
    <>
      <p className={raised ? `${styles.hint} ${styles.hintShown}` : styles.hint}>{hintText}</p>
      <div
        className={styles.house}
        // El cuarto elegido sube ACTIVE_LIFT unidades del dibujo: en el CSS, en % del ancho del piso.
        // (La proporción del piso la pone el CSS con una media query, para que no salte al cargar.)
        style={{ "--house-lift": `${(ACTIVE_LIFT / vw) * 100}cqw` } as CSSProperties}
      >
        {/* El dibujo es decorativo para los lectores de pantalla: lo que se usa son los carteles */}
        <svg
          className={styles.drawing}
          viewBox={`${vx} ${vy} ${vw} ${vh}`}
          aria-hidden="true"
          onClick={(event) => {
            const room = (event.target as Element).closest<SVGGElement>("[data-room]")?.dataset.room;
            if (room) select(room as RoomKey);
          }}
          onPointerOver={(event) => {
            if (event.pointerType !== "mouse") return;
            const room = (event.target as Element).closest<SVGGElement>("[data-room]")?.dataset.room;
            setHovered((room as RoomKey | undefined) ?? null);
          }}
          onPointerLeave={() => setHovered(null)}
        >
          <polygon points={plateFace(lift, camera)} style={{ fill: "var(--color-house-plate)" }} />
          {ROOMS.map((room) => (
            <Room
              key={room.key}
              room={room}
              lift={lift}
              camera={camera}
              spin={room.key === "roulette" ? spin : 0}
              active={room.key === active}
              hovered={room.key === hovered}
              raised={raised}
            />
          ))}
        </svg>

        <div role="tablist" aria-label={label} className={styles.labels}>
          {ROOMS.map((room, index) => {
            const { left, top } = labelPosition(room, lift, camera);
            const classes = [styles.label];
            if (room.key === active) classes.push(styles.labelActive);
            if (room.key === hovered) classes.push(styles.labelHover);
            if (raised) classes.push(styles.labelRaised);
            if (hint && room.key === "expenses") classes.push(styles.labelHint);
            return (
              <button
                key={room.key}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`demo-tab-${room.key}`}
                aria-selected={room.key === active}
                aria-controls="demo-panel"
                tabIndex={room.key === active ? 0 : -1}
                className={classes.join(" ")}
                style={{ left: `${left}%`, top: `${top}%` }}
                onClick={() => select(room.key)}
                onKeyDown={(event) => onKeyDown(event, index)}
                onPointerEnter={(event) => event.pointerType === "mouse" && setHovered(room.key)}
                onPointerLeave={() => setHovered(null)}
              >
                <span className={styles.labelInner}>
                  <RoomIcon room={room.key} />
                  {labels[room.key]}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

type RoomProps = {
  room: (typeof ROOMS)[number];
  lift: number;
  camera: Camera;
  spin: number;
  active: boolean;
  hovered: boolean;
  raised: boolean;
};

// Un cuarto del dibujo. memo: React no lo vuelve a pintar si sus props no cambian. Así, mientras gira la
// ruleta solo se recalcula su cuarto (a los demás les llega spin = 0 todo el rato), y con el piso ya
// levantado, ninguno.
const Room = memo(function Room({ room, lift, camera, spin, active, hovered, raised }: RoomProps) {
  const classes = [styles.room];
  if (active) classes.push(styles.roomActive);
  if (hovered) classes.push(styles.roomHover);
  if (raised) classes.push(styles.roomRaised);
  return (
    <g data-room={room.key} className={classes.join(" ")}>
      {roomFaces(room, lift, camera, spin).map((face, i) => (
        <polygon
          key={i}
          points={face.points}
          className={face.floor ? styles.floor : undefined}
          style={face.floor ? undefined : { fill: face.fill }}
        />
      ))}
    </g>
  );
});
