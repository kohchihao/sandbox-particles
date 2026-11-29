import type { Rng } from '../core/rng';
import type { World } from '../core/world';
import type { MaterialDef } from './registry';
import { writeMaterial } from './reactions';
import { EMPTY } from './sand';
import { VOID } from './void';

export const CLONER = 16;

/** Orthogonal neighbours in the same order as heat: up, right, down, left. */
const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** A cloner may copy anything except empty, void, and another cloner. Walls are allowed. */
function latchable(id: number): boolean {
  return id !== EMPTY && id !== VOID && id !== CLONER;
}

/**
 * The latched id lives in this cell's `life` byte. 0 is unlatched. The def sets no
 * `life`/`decay`, so the lifetime tick never touches it and paint starts at 0.
 * Latch the first valid neighbour once, then copy it into every empty neighbour.
 * Never overwrites a filled cell. No random draws.
 */
function updateCloner(world: World, x: number, y: number, _rng: Rng, frame: number): void {
  const width = world.width;
  const height = world.height;
  const index = y * width + x;
  world.clock[index] = frame;
  let latch = world.life[index]!;
  if (latch === 0) {
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const id = world.type[ny * width + nx]!;
      if (!latchable(id)) continue;
      latch = id;
      world.life[index] = id;
      break;
    }
    if (latch === 0) return;
  }
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    const ni = ny * width + nx;
    if (world.type[ni] === EMPTY) writeMaterial(world, ni, latch, frame);
  }
}

/** Busy while there is something to latch, or a latch and an empty neighbour to fill. */
function clonerRestCost(world: World, x: number, y: number): number | null {
  const width = world.width;
  const height = world.height;
  const latched = world.life[y * width + x] !== 0;
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    const id = world.type[ny * width + nx]!;
    if (latched ? id === EMPTY : latchable(id)) return null;
  }
  return 0;
}

export const cloner = {
  id: CLONER,
  name: 'cloner',
  // `c` is already snow.
  symbol: 'r',
  color: [220, 64, 168],
  archetype: 'static',
  // Same as wall, so nothing swaps into a cloner and it never moves.
  density: 255,
  update: updateCloner,
  restCost: clonerRestCost,
} satisfies MaterialDef;
