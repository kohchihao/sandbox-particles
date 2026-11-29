import type { Rng } from '../core/rng';
import type { World } from '../core/world';
import type { MaterialDef } from './registry';
import { GLASS } from './glass';
import { writeMaterial } from './reactions';
import { EMPTY } from './sand';
import { WALL } from './wall';

export const VOID = 15;
/** Numeric because cloner.ts imports this file. */
const CLONER = 16;

/** Orthogonal neighbours in the same order as heat: up, right, down, left. */
const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Fixtures void leaves alone. Every other non-empty id, including plant, wood, and ice, is eaten. */
const immune = new Uint8Array(256);
immune[EMPTY] = 1;
immune[WALL] = 1;
immune[VOID] = 1;
immune[CLONER] = 1;
immune[GLASS] = 1;

function eats(id: number): boolean {
  return immune[id] === 0;
}

/** Clears every edible orthogonal neighbour. No random draws. */
function updateVoid(world: World, x: number, y: number, _rng: Rng, frame: number): void {
  const width = world.width;
  world.clock[y * width + x] = frame;
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= world.height) continue;
    const ni = ny * width + nx;
    if (eats(world.type[ni]!)) writeMaterial(world, ni, EMPTY, frame);
  }
}

/** Idle once nothing edible touches it. A later arrival wakes the chunk through `noteChange`. */
function voidRestCost(world: World, x: number, y: number): number | null {
  const width = world.width;
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= world.height) continue;
    if (eats(world.type[ny * width + nx]!)) return null;
  }
  return 0;
}

export const voidMaterial = {
  id: VOID,
  name: 'void',
  symbol: 'v',
  // Dark purple, still visible on the #10121a background.
  color: [36, 16, 48],
  archetype: 'static',
  // Same as wall, so nothing swaps into a void cell.
  density: 255,
  update: updateVoid,
  restCost: voidRestCost,
} satisfies MaterialDef;
