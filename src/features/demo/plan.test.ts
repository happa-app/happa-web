import { test } from "node:test";
import assert from "node:assert/strict";
import { easeInOut, easeOut, labelPosition, NARROW_CAMERA, project, ROOMS, roomFaces, WIDE_CAMERA } from "./plan.ts";

test("en el plano (lift 0) la altura no se ve y x e y se escalan igual", () => {
  const [x1, y1] = project([10, 20, 0], 0, WIDE_CAMERA);
  const [x2, y2] = project([10, 20, 50], 0, WIDE_CAMERA);
  assert.deepEqual([x1, y1], [x2, y2]);
  assert.deepEqual(project([0, 0, 0], 0, WIDE_CAMERA), [-181, -28]);
});

test("en 3D (lift 1) la altura sube el punto en la pantalla", () => {
  const [, low] = project([10, 20, 0], 1, WIDE_CAMERA);
  const [, high] = project([10, 20, 30], 1, WIDE_CAMERA);
  assert.equal(low - high, 30);
});

test("la cámara del móvil mira más desde arriba: el mismo piso sale más alto", () => {
  const deep = (camera: typeof WIDE_CAMERA) => project([0, 216, 0], 1, camera)[1] - project([0, 0, 0], 1, camera)[1];
  assert.ok(deep(NARROW_CAMERA) > deep(WIDE_CAMERA));
});

test("las curvas de la animación empiezan en 0, acaban en 1 y no se salen", () => {
  for (const ease of [easeInOut, easeOut]) {
    assert.equal(ease(0), 0);
    assert.equal(ease(1), 1);
    assert.equal(ease(-1), 0);
    assert.equal(ease(2), 1);
  }
  assert.equal(easeInOut(0.5), 0.5);
});

test("los cuartos se pintan de atrás adelante", () => {
  const depth = ROOMS.map((room) => room.col + room.row);
  assert.deepEqual(
    depth,
    [...depth].sort((a, b) => a - b),
  );
  assert.equal(new Set(ROOMS.map((room) => room.key)).size, 6);
});

test("los carteles caen dentro del dibujo con las dos cámaras, en plano y en 3D", () => {
  for (const camera of [WIDE_CAMERA, NARROW_CAMERA]) {
    for (const lift of [0, 0.5, 1]) {
      for (const room of ROOMS) {
        const { left, top } = labelPosition(room, lift, camera);
        assert.ok(left > 0 && left < 100, `${room.key} left ${left}`);
        assert.ok(top > 0 && top < 100, `${room.key} top ${top}`);
      }
    }
  }
});

test("cada cuarto tiene un solo suelo y la ruleta cambia al girar", () => {
  for (const room of ROOMS) {
    const faces = roomFaces(room, 1, WIDE_CAMERA);
    assert.equal(faces.filter((face) => face.floor).length, 1);
    assert.ok(faces.every((face) => face.fill.startsWith("var(--color-house-")));
  }
  const roulette = ROOMS.find((room) => room.key === "roulette")!;
  assert.notDeepEqual(roomFaces(roulette, 1, WIDE_CAMERA, 0), roomFaces(roulette, 1, WIDE_CAMERA, 1));
});
