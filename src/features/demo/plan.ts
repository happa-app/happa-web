// El piso de la portada, en números (sin React): dónde cae en la pantalla cada esquina de cada mueble.
//
// Todo se dibuja en 3D "de mentira" (perspectiva isométrica): cada punto del piso (x, y, z) se pasa a un punto
// de la pantalla con una fórmula. Para la animación de entrada hay dos fórmulas y un número `lift` entre 0 y 1:
//   · lift = 0 → el plano visto desde arriba (x e y tal cual; la altura z no se ve)
//   · lift = 1 → el piso en 3D (x e y giran 45° y se aplastan; z sube)
// En medio, cada punto está a ese tanto por uno del camino entre las dos. Como la fórmula es la misma para
// todo, las paredes y los muebles "crecen" solos mientras el plano se inclina.
//
// Medidas en unidades del dibujo: cada cuarto mide 100 × 100 y entre cuarto y cuarto hay 16.

export type RoomKey = "shopping" | "chat" | "schedules" | "chores" | "roulette" | "expenses";

// Cómo se mira el piso. En el móvil, más desde arriba (ky mayor): gana altura sin necesitar más ancho.
export type Camera = {
  ky: number;
  viewBox: readonly [number, number, number, number];
  // Dónde queda el plano de arriba (lift = 0) dentro de ese mismo marco
  flatOffset: readonly [number, number];
};

export const WIDE_CAMERA: Camera = { ky: 0.5, viewBox: [-210, -54, 524, 352], flatOffset: [-181, -28] };
export const NARROW_CAMERA: Camera = { ky: 0.7, viewBox: [-203, -50, 516, 458], flatOffset: [-181, 24] };

const ROOM = 100;
const STEP = 116;
const WALL = 30;
const FLAT_SCALE = 1.4;
const COS30 = 0.866;

// En el orden en que hay que pintarlos: de atrás adelante, para que lo de delante tape lo de detrás
export const ROOMS: readonly { key: RoomKey; col: number; row: number }[] = [
  { key: "shopping", col: 0, row: 0 },
  { key: "chat", col: 1, row: 0 },
  { key: "chores", col: 0, row: 1 },
  { key: "schedules", col: 2, row: 0 },
  { key: "roulette", col: 1, row: 1 },
  { key: "expenses", col: 2, row: 1 },
];

type Point = readonly [number, number, number];
export type Shade = "teal" | "amber" | "green" | "coral" | "white" | "gold" | "slate";

// Una cara del dibujo, lista para un <polygon>. `fill` es una variable de tokens.css (tema claro y oscuro).
export type Face = { points: string; fill: string; floor?: boolean };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Suave al empezar y al acabar (para la animación de entrada)
export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

// Rápido al principio y frenando al final (para la ruleta)
export function easeOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

// Un punto del piso a un punto de la pantalla
export function project([x, y, z]: Point, lift: number, camera: Camera): [number, number] {
  const offsetX = mix(camera.flatOffset[0], 0, lift);
  const offsetY = mix(camera.flatOffset[1], 0, lift);
  return [
    offsetX + mix(FLAT_SCALE * x, (x - y) * COS30, lift),
    offsetY + mix(FLAT_SCALE * y, (x + y) * camera.ky - z, lift),
  ];
}

const color = (shade: Shade, tone: 1 | 2 | 3) => `var(--color-house-${shade}-${tone})`;

// Lo que se dibuja dentro de un cuarto, con las medidas de ese cuarto (de 0 a 100)
type Shape =
  | { kind: "box"; at: Point; size: Point; shade: Shade }
  | { kind: "quad"; points: Point[]; fill: string }
  | { kind: "disc"; at: Point; r: number; from?: number; to?: number; fill: string }
  | { kind: "cylinder"; at: Point; r: number; h: number; shade: Shade };

const box = (x: number, y: number, z: number, w: number, d: number, h: number, shade: Shade): Shape => ({
  kind: "box",
  at: [x, y, z],
  size: [w, d, h],
  shade,
});
const cylinder = (x: number, y: number, z: number, r: number, h: number, shade: Shade): Shape => ({
  kind: "cylinder",
  at: [x, y, z],
  r,
  h,
  shade,
});
const disc = (x: number, y: number, z: number, r: number, fill: string, from?: number, to?: number): Shape => ({
  kind: "disc",
  at: [x, y, z],
  r,
  fill,
  from,
  to,
});
// Un rectángulo plano pegado a la cara de delante de un mueble (la puerta de la nevera, un recibo...)
const front = (x1: number, x2: number, y: number, z1: number, z2: number, fill: string): Shape => ({
  kind: "quad",
  points: [
    [x1, y, z1],
    [x2, y, z1],
    [x2, y, z2],
    [x1, y, z2],
  ],
  fill,
});
// Un rectángulo plano encima de algo (la encimera, el agua de la bañera...)
const top = (x1: number, y1: number, x2: number, y2: number, z: number, fill: string): Shape => ({
  kind: "quad",
  points: [
    [x1, y1, z],
    [x2, y1, z],
    [x2, y2, z],
    [x1, y2, z],
  ],
  fill,
});

const INK = "var(--color-house-ink)";
// Los seis colores de la ruleta (gira con `spin`, en radianes)
const WHEEL = [color("coral", 2), color("amber", 1), color("teal", 2), color("white", 1), color("amber", 2), color("teal", 1)];

// Los muebles de cada cuarto: que se reconozca qué es sin leer el cartel
function furniture(room: RoomKey, spin: number): Shape[] {
  switch (room) {
    case "shopping": // Nevera, encimera con fuegos y una bolsa de la compra con cosas asomando
      return [
        box(5, 5, 0, 24, 22, 44, "teal"),
        front(5, 29, 27.2, 26, 27.5, color("teal", 3)),
        front(24, 26, 27.2, 31, 39, INK),
        box(33, 5, 0, 62, 22, 22, "amber"),
        disc(46, 16, 22.3, 7, INK),
        disc(64, 16, 22.3, 7, INK),
        top(75, 9, 91, 23, 22.3, color("white", 3)),
        cylinder(22, 60, 20, 4.5, 3, "coral"),
        cylinder(14, 53, 21, 4, 5, "green"),
        box(10, 48, 0, 20, 17, 20, "gold"),
      ];
    case "chat": // Sofá en L, un cojín y la mesa baja
      return [
        box(5, 5, 0, 88, 8, 30, "green"),
        box(5, 13, 0, 88, 20, 14, "green"),
        box(5, 33, 0, 20, 30, 14, "green"),
        box(30, 11, 14, 14, 7, 12, "coral"),
        box(48, 44, 0, 32, 18, 9, "amber"),
      ];
    case "schedules": // Cama y escritorio con un calendario
      return [
        box(5, 5, 0, 46, 6, 30, "amber"),
        box(5, 11, 0, 46, 62, 12, "white"),
        box(9, 14, 12, 38, 13, 4, "teal"),
        box(5, 34, 12, 46, 39, 3, "coral"),
        box(62, 5, 0, 33, 18, 20, "amber"),
        box(70, 9, 20, 18, 5, 14, "white"),
        front(72, 86, 14.2, 23, 26, color("coral", 2)),
        front(72, 81, 14.2, 28, 31, color("green", 2)),
      ];
    case "chores": // Bañera con espuma, váter y el cubo con la fregona
      return [
        box(5, 5, 0, 60, 30, 18, "white"),
        top(10, 10, 60, 30, 18.2, color("teal", 2)),
        disc(22, 20, 18.5, 5, color("white", 1)),
        disc(30, 17, 18.5, 4, color("white", 1)),
        box(78, 6, 0, 15, 10, 26, "white"),
        cylinder(85.5, 24, 0, 8, 12, "white"),
        cylinder(20, 58, 0, 9, 15, "coral"),
        disc(20, 58, 15.2, 6.5, color("teal", 2)),
        {
          kind: "quad",
          points: [
            [20, 58, 15],
            [22, 58, 15],
            [14, 40, 52],
            [12, 40, 52],
          ],
          fill: color("amber", 3),
        },
      ];
    case "roulette": // La ruleta sobre una mesa redonda
      return [
        cylinder(48, 40, 0, 10, 16, "slate"),
        cylinder(48, 40, 16, 34, 4, "slate"),
        ...WHEEL.map((fill, i) => disc(48, 40, 20.3, 32, fill, spin + (i * Math.PI) / 3, spin + ((i + 1) * Math.PI) / 3)),
        disc(48, 40, 20.6, 7, INK),
      ];
    case "expenses": // Mesa con un recibo y montones de monedas
      return [
        box(5, 5, 0, 66, 24, 20, "amber"),
        top(12, 9, 34, 25, 20.3, color("white", 1)),
        ...[12, 15.5, 19].map((y) => top(15, y, 30, y + 1.5, 20.5, INK)),
        cylinder(45, 17, 20, 7, 14, "gold"),
        cylinder(61, 17, 20, 7, 7, "gold"),
        cylinder(16, 54, 0, 10, 5, "gold"),
        cylinder(16, 54, 6.5, 10, 5, "gold"),
        cylinder(16, 54, 13, 10, 5, "gold"),
      ];
  }
}

// Todas las caras de un cuarto: la losa, el suelo, las dos paredes del fondo y los muebles
export function roomFaces(room: { key: RoomKey; col: number; row: number }, lift: number, camera: Camera, spin = 0): Face[] {
  const ox = room.col * STEP;
  const oy = room.row * STEP;
  const pts = (list: readonly Point[]) =>
    list
      .map(([x, y, z]) =>
        project([ox + x, oy + y, z], lift, camera)
          .map((n) => n.toFixed(1))
          .join(","),
      )
      .join(" ");
  const faces: Face[] = [];
  const quad = (list: readonly Point[], fill: string, floor = false) => faces.push({ points: pts(list), fill, floor });

  // Una caja: solo se ven tres caras (arriba, delante y la derecha); las otras quedan detrás
  const addBox = ([x, y, z]: Point, [w, d, h]: Point, fills: readonly [string, string, string]) => {
    quad(
      [
        [x, y + d, z],
        [x + w, y + d, z],
        [x + w, y + d, z + h],
        [x, y + d, z + h],
      ],
      fills[1],
    );
    quad(
      [
        [x + w, y, z],
        [x + w, y + d, z],
        [x + w, y + d, z + h],
        [x + w, y, z + h],
      ],
      fills[2],
    );
    quad(
      [
        [x, y, z + h],
        [x + w, y, z + h],
        [x + w, y + d, z + h],
        [x, y + d, z + h],
      ],
      fills[0],
    );
  };
  // Un círculo (o un trozo, de `from` a `to`) tumbado, como polígono de muchos lados
  const addDisc = ([x, y, z]: Point, r: number, fill: string, from = 0, to = Math.PI * 2) => {
    const whole = to - from >= Math.PI * 2 - 0.01;
    const list: Point[] = whole ? [] : [[x, y, z]];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const a = from + ((to - from) * i) / steps;
      list.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z]);
    }
    quad(list, fill);
  };

  addBox([0, 0, -9], [ROOM, ROOM, 9], ["var(--color-house-floor)", "var(--color-house-slab-front)", "var(--color-house-slab-side)"]);
  quad(
    [
      [0, 0, 0],
      [ROOM, 0, 0],
      [ROOM, ROOM, 0],
      [0, ROOM, 0],
    ],
    "var(--color-house-floor)",
    true,
  );
  quad(
    [
      [0, 0, 0],
      [ROOM, 0, 0],
      [ROOM, 0, WALL],
      [0, 0, WALL],
    ],
    "var(--color-house-wall-back)",
  );
  quad(
    [
      [0, 0, 0],
      [0, ROOM, 0],
      [0, ROOM, WALL],
      [0, 0, WALL],
    ],
    "var(--color-house-wall-side)",
  );

  for (const shape of furniture(room.key, spin)) {
    if (shape.kind === "box") addBox(shape.at, shape.size, [color(shape.shade, 1), color(shape.shade, 2), color(shape.shade, 3)]);
    else if (shape.kind === "quad") quad(shape.points, shape.fill);
    else if (shape.kind === "disc") addDisc(shape.at, shape.r, shape.fill, shape.from, shape.to);
    else {
      // Un cilindro: discos apilados con el tono de los lados y, encima, la tapa
      const [x, y, z] = shape.at;
      for (let h = 0; h < shape.h; h += 1.5) addDisc([x, y, z + h], shape.r, color(shape.shade, 2));
      addDisc([x, y, z + shape.h], shape.r, color(shape.shade, 1));
    }
  }
  return faces;
}

// La base oscura que se ve entre los cuartos
export function plateFace(lift: number, camera: Camera): string {
  const far = 2 * STEP + ROOM + 12;
  const deep = STEP + ROOM + 12;
  return (
    [
      [-12, -12, -9],
      [far, -12, -9],
      [far, deep, -9],
      [-12, deep, -9],
    ] as const
  )
    .map((p) => project(p, lift, camera).map((n) => n.toFixed(1)).join(","))
    .join(" ");
}

// Dónde va el cartel de cada cuarto, en % del recuadro del dibujo: en el plano, abajo en el centro del
// cuarto; en 3D, hacia la esquina de delante, donde no tapa los muebles.
export function labelPosition(room: { col: number; row: number }, lift: number, camera: Camera): { left: number; top: number } {
  const [x, y] = project(
    [room.col * STEP + mix(50, 78, lift), room.row * STEP + mix(84, 78, lift), 0],
    lift,
    camera,
  );
  const [vx, vy, vw, vh] = camera.viewBox;
  return { left: ((x - vx) / vw) * 100, top: ((y - vy) / vh) * 100 };
}

// Lo que tarda en pararse la ruleta, la de la pantalla (RouletteScene) y la del dibujo (House). Es lo mismo
// que la transición de la rueda en features/roulette/components/Roulette.module.css.
export const SPIN_MS = 4200;

// Cuánto sube el cuarto elegido, en unidades del dibujo (el CSS lo pasa a píxeles)
export const ACTIVE_LIFT = 13;
