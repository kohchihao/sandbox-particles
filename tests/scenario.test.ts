import { describe, expect, it } from 'vitest';
import { Simulation } from '../src/core/sim';
import { CHUNK_SHIFT } from '../src/core/world';
import { ASH } from '../src/materials/ash';
import { CLONER } from '../src/materials/cloner';
import { FIRE } from '../src/materials/fire';
import { GLASS } from '../src/materials/glass';
import { OIL } from '../src/materials/oil';
import { PLANT } from '../src/materials/plant';
import { installReactions, reactions } from '../src/materials/reactions';
import { EMPTY, SAND } from '../src/materials/sand';
import { SMOKE } from '../src/materials/smoke';
import { STEAM } from '../src/materials/steam';
import { VOID } from '../src/materials/void';
import { WATER } from '../src/materials/water';
import { WALL } from '../src/materials/wall';
import { WOOD } from '../src/materials/wood';
import { hashGrid } from './hashGrid';
import { expectPicture, expectWhere, loadPicture, renderPicture } from './picture';

const drop = `
s
.
.
.
.
.
.
.
.
.
.
`;

const settledDrop = `
.
.
.
.
.
.
.
.
.
.
s
`;

function moundPicture(): string {
  const air = `${'.'.repeat(10)}s${'.'.repeat(10)}`;
  const ground = 's'.repeat(21);
  return `${Array.from({ length: 36 }, () => air).join('\n')}\n${ground}`;
}

function typeHash(type: Uint8Array): number {
  let hash = 2166136261;
  for (let i = 0; i < type.length; i++) {
    hash ^= type[i]!;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

describe('sand', () => {
  it('rests on the floor after 10 steps', () => {
    const { sim, region } = loadPicture(drop, { seed: 1, x: 20, onFloor: true });
    sim.step(10);
    expectPicture(sim, settledDrop, region);
  });

  it('gives the same grid hash for the same seed twice', () => {
    const scene = (seed: number) => {
      const { sim } = loadPicture(moundPicture(), { seed, x: 90, onFloor: true });
      sim.step(50);
      return hashGrid(sim.world);
    };
    expect(scene(42)).toBe(scene(42));
    expect(scene(42)).not.toBe(scene(7));
  });

  it('forms a pile no steeper than 45 degrees when dropped on one point', () => {
    const dropped = 31;
    const { sim, region } = loadPicture('s\n'.repeat(dropped), { seed: 5, x: 80, onFloor: true });
    const dropX = region.x;
    const dropTop = region.y;
    sim.step(400);
    const resting = typeHash(sim.world.type);
    sim.step(40);
    expect(typeHash(sim.world.type)).toBe(resting);

    let sandCount = 0;
    const { type } = sim.world;
    for (let i = 0; i < type.length; i++) {
      if (type[i] === SAND) sandCount += 1;
    }
    expect(sandCount).toBe(dropped);
    expectWhere(
      sim,
      (id, x, y) => id !== SAND || Math.abs(x - dropX) <= y - dropTop,
      'sand is outside the 45 degree cone of the drop',
    );

    const { width, height } = sim.world;
    const floor = height - 1;
    const columnHeight = new Array<number>(width).fill(0);
    for (let x = 0; x < width; x++) {
      let top = -1;
      let bottom = -1;
      let count = 0;
      for (let y = 0; y < height; y++) {
        if (type[y * width + x] !== SAND) continue;
        if (top < 0) top = y;
        bottom = y;
        count += 1;
      }
      if (count === 0) continue;
      expect(bottom, `column ${x} is not resting on the floor`).toBe(floor);
      expect(count, `column ${x} has a hole`).toBe(bottom - top + 1);
      columnHeight[x] = count;
    }

    let minX = width;
    let maxX = -1;
    for (let x = 0; x < width; x++) {
      if (columnHeight[x] === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
    expect(maxX - minX, 'sand stayed a single column').toBeGreaterThan(0);
    for (let x = minX; x < maxX; x++) {
      const slope = Math.abs(columnHeight[x]! - columnHeight[x + 1]!);
      expect(slope, `slope steeper than 45 degrees between x=${x} and x=${x + 1}`).toBeLessThanOrEqual(1);
    }
  });
});

const shaft = `
#s#
#w#
#.#
#.#
###
`;

const sunk = `
#.#
#.#
#w#
#s#
###
`;

const tank = `
###########
#ww.......#
#ww.......#
#ww.......#
#ww.......#
#wwwwwwwww#
###########
`;

function countId(sim: Simulation, id: number): number {
  let count = 0;
  const { type } = sim.world;
  for (let i = 0; i < type.length; i++) {
    if (type[i] === id) count += 1;
  }
  return count;
}

describe('materials', () => {
  it('sand on top of water ends up below the water', () => {
    const { sim, region } = loadPicture(shaft, { seed: 1, x: 20, onFloor: true });
    sim.step(10);
    expectPicture(sim, sunk, region);

    const pool = `
sss
www
www
...
...
...
`;
    const poured = loadPicture(pool, { seed: 6, x: 40, onFloor: true });
    const sandBefore = countId(poured.sim, SAND);
    const waterBefore = countId(poured.sim, WATER);
    poured.sim.step(300);
    expect(countId(poured.sim, SAND)).toBe(sandBefore);
    expect(countId(poured.sim, WATER)).toBe(waterBefore);

    const { world } = poured.sim;
    for (let x = 0; x < world.width; x++) {
      let lowestWater = -1;
      let highestSand = -1;
      for (let y = 0; y < world.height; y++) {
        const id = world.type[world.index(x, y)]!;
        if (id === WATER) lowestWater = y;
        if (id === SAND && highestSand < 0) highestSand = y;
      }
      if (lowestWater < 0 || highestSand < 0) continue;
      expect(highestSand, `sand is floating on water in column ${x}`).toBeGreaterThan(lowestWater);
    }
  });

  it('water poured in a U-shaped wall container levels to within one cell on both sides', () => {
    const { sim, region } = loadPicture(tank, { seed: 2, x: 30, y: 40 });
    const waterBefore = countId(sim, WATER);
    const wallBefore = countId(sim, WALL);
    sim.step(800);

    expect(countId(sim, WATER)).toBe(waterBefore);
    expect(countId(sim, WALL)).toBe(wallBefore);

    const leftX = region.x + 1;
    const rightX = region.x + region.width - 2;
    const top = region.y + 1;
    const bottom = region.y + region.height - 2;
    const heights: number[] = [];
    for (let x = leftX; x <= rightX; x++) {
      let height = 0;
      for (let y = top; y <= bottom; y++) {
        const id = sim.world.type[sim.world.index(x, y)]!;
        if (id === WATER) height += 1;
        else expect(id, `interior cell (${x}, ${y}) is not water or empty`).toBe(0);
      }
      heights.push(height);
    }

    const left = heights[0]!;
    const right = heights[heights.length - 1]!;
    const shortest = Math.min(...heights);
    const tallest = Math.max(...heights);
    expect(left).toBeGreaterThan(0);
    expect(right).toBeGreaterThan(0);
    expect(Math.abs(left - right), `left ${left}, right ${right}, columns ${heights.join(',')}`).toBeLessThanOrEqual(1);
    expect(tallest - shortest, `columns ${heights.join(',')}`).toBeLessThanOrEqual(1);

    let outside = 0;
    const { type, width, height } = sim.world;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (type[y * width + x] !== WATER) continue;
        const inside = x >= leftX && x <= rightX && y >= top && y <= bottom;
        if (!inside) outside += 1;
      }
    }
    expect(outside, 'water leaked out of the container').toBe(0);
  });

  it('water spreads flat on a floor', () => {
    const blob = Array.from({ length: 8 }, () => 'wwww').join('\n');
    const { sim, region } = loadPicture(blob, { seed: 4, x: 90, onFloor: true });
    const before = countId(sim, WATER);
    sim.step(400);
    expect(countId(sim, WATER)).toBe(before);

    const floor = sim.world.height - 1;
    let minX = sim.world.width;
    let maxX = -1;
    let aboveFloor = 0;
    const { type, width, height } = sim.world;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (type[y * width + x] !== WATER) continue;
        if (y !== floor) aboveFloor += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    expect(aboveFloor, 'water is still stacked above the floor').toBe(0);
    expect(maxX - minX + 1, 'water did not spread').toBeGreaterThan(region.width);
  });

  it('floats oil on top of water', () => {
    const shaft = `
    #w#
    #o#
    #.#
    ###
    `;
    const floated = `
    #.#
    #o#
    #w#
    ###
    `;
    const { sim, region } = loadPicture(shaft, { seed: 1, x: 20, onFloor: true });
    sim.step(10);
    expectPicture(sim, floated, region);
  });

  it('sinks stone under oil and water', () => {
    const stack = `
    #n#
    #o#
    #w#
    #.#
    ###
    `;
    const sunk = `
    #.#
    #o#
    #w#
    #n#
    ###
    `;
    const { sim, region } = loadPicture(stack, { seed: 1, x: 24, onFloor: true });
    sim.step(10);
    expectPicture(sim, sunk, region);
  });
});

const pond = `
#####
#www#
#wpw#
#www#
#####
`;

const thicket = `
ppp
pfp
ppp
`;

const doused = `
#####
#www#
#www#
#fff#
#####
`;

const chimney = `
.#.
#w#
#w#
#w#
#k#
###
`;

const liquidLands = `
.w.
s.#
`;

describe('reactions', () => {
  it('reacts a liquid at the cell it moved into', () => {
    // The wall is static, so it records a landing index before the water falls.
    // The water then drops onto the floor beside the sand. The reaction has to
    // clear that landing cell, not the wall the previous material settled on.
    installReactions([
      ...reactions,
      { a: WATER, b: SAND, aBecomes: EMPTY, bBecomes: SAND, p: 1 },
    ]);
    try {
      const { sim, region } = loadPicture(liquidLands, { seed: 1, x: 8, onFloor: true });
      sim.step(1);
      expectPicture(
        sim,
        `
        ...
        s.#
        `,
        region,
      );
    } finally {
      installReactions(reactions);
    }
  });

  it('grows plant into neighbouring water over 1000 steps', () => {
    const { sim } = loadPicture(pond, { seed: 3, x: 12, y: 12 });
    const plantBefore = countId(sim, PLANT);
    const waterBefore = countId(sim, WATER);
    sim.step(1000);
    const plantAfter = countId(sim, PLANT);
    const waterAfter = countId(sim, WATER);
    expect(plantAfter).toBeGreaterThan(plantBefore);
    expect(waterAfter).toBeLessThan(waterBefore);
    expect(plantAfter + waterAfter).toBe(plantBefore + waterBefore);
  });

  it('burns plant and leaves smoke', () => {
    const { sim } = loadPicture(thicket, { seed: 4, x: 30, y: 40 });
    const plantBefore = countId(sim, PLANT);
    sim.step(100);
    expect(countId(sim, PLANT)).toBeLessThan(plantBefore);
    expect(countId(sim, SMOKE)).toBeGreaterThan(0);
  });

  it('turns some water into steam and does not boil the whole pool', () => {
    const { sim, region } = loadPicture(doused, { seed: 5, x: 40, y: 20 });
    const waterBefore = countId(sim, WATER);
    sim.step(40);
    expectPicture(
      sim,
      `
      #####
      #ttt#
      #...#
      #www#
      #####
      `,
      region,
    );
    expect(countId(sim, WATER)).toBeGreaterThan(0);
    expect(countId(sim, WATER) + countId(sim, STEAM)).toBe(waterBefore);

    // A short fall through flame is not enough for every drop to flash off.
    const splash = loadPicture('ww\nff\nff\nff', { seed: 3, x: 30, y: 10 });
    const splashBefore = countId(splash.sim, WATER);
    splash.sim.step(40);
    expect(countId(splash.sim, WATER)).toBe(splashBefore);
  });

  it('burns oil quickly, burns wood slowly, and leaves ash', () => {
    const oil = loadPicture(
      `
      ########
      #fooooo#
      ########
      `,
      { seed: 4, x: 0, y: 0 },
    );
    const wood = loadPicture(
      `
      ########
      #fddddd#
      ########
      `,
      { seed: 4, x: 0, y: 0 },
    );
    oil.sim.step(20);
    wood.sim.step(20);
    const oilLeft = countId(oil.sim, OIL);
    const woodLeft = countId(wood.sim, WOOD);
    expect(oilLeft).toBe(0);
    expect(woodLeft).toBeGreaterThan(oilLeft);
    expect(countId(wood.sim, ASH)).toBeGreaterThan(0);
  });

  it('lifts steam through water and condenses it back into water', () => {
    const kettle = `
    .#.
    #w#
    #w#
    #t#
    ###
    `;
    const { sim } = loadPicture(kettle, { seed: 6, x: 50, y: 30 });
    const waterBefore = countId(sim, WATER);
    sim.step(40);
    expect(countId(sim, STEAM)).toBeGreaterThan(0);
    expect(countId(sim, WATER)).toBe(waterBefore);
    expect(lowest(sim, STEAM)).toBeLessThan(highest(sim, WATER));
    sim.step(80);
    expect(countId(sim, STEAM)).toBe(0);
    expect(countId(sim, WATER)).toBe(waterBefore + 1);
  });

  it('lifts smoke through water until the smoke is above it', () => {
    const { sim } = loadPicture(chimney, { seed: 6, x: 50, y: 30 });
    const waterBefore = countId(sim, WATER);
    sim.step(40);
    expect(countId(sim, SMOKE)).toBeGreaterThan(0);
    expect(countId(sim, WATER)).toBe(waterBefore);
    const lowestSmoke = lowest(sim, SMOKE);
    const highestWater = highest(sim, WATER);
    expect(lowestSmoke).toBeLessThan(highestWater);
  });

  it('spreads fire only to a direct neighbour in one step', () => {
    // The row is on the top edge, so the flame cannot rise off it. A fresh simulation's
    // first step scans right to left; one idle step flips the next scan left to right.
    const row = `f${'p'.repeat(24)}`;
    // Seed 25 ignites the plant beside the flame. A left-to-right scan would otherwise
    // keep lighting the next plant in the same step.
    for (const advance of [false, true]) {
      const sim = new Simulation(25);
      if (advance) sim.step(1);
      for (let x = 0; x < row.length; x++) sim.setCell(x, 0, row[x] === 'f' ? FIRE : PLANT);
      sim.step(1);
      const { type, width, height } = sim.world;
      let fires = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (type[y * width + x] !== FIRE) continue;
          fires += 1;
          const beside = Math.abs(x) + Math.abs(y) <= 1;
          expect(beside, `advance ${advance}: fire at (${x}, ${y})`).toBe(true);
        }
      }
      expect(fires, `advance ${advance}`).toBe(2);
    }
  });

  it('lets fire and smoke burn out', () => {
    const { sim } = loadPicture('ff\nkk', { seed: 7, x: 20, y: 20 });
    expect(countId(sim, FIRE)).toBeGreaterThan(0);
    expect(countId(sim, SMOKE)).toBeGreaterThan(0);
    sim.step(1000);
    expect(countId(sim, FIRE)).toBe(0);
    expect(countId(sim, SMOKE)).toBe(0);
  });
});

function chunkAwakeAt(sim: Simulation, x: number, y: number): number {
  const { world } = sim;
  return world.awake[(y >>> CHUNK_SHIFT) * world.chunkCols + (x >>> CHUNK_SHIFT)]!;
}

describe('void', () => {
  it('clears sand that sits on it in one step and leaves wall, glass, cloner, and void alone', () => {
    const { sim, region } = loadPicture(
      `
      .s..
      #vvg
      .r..
      `,
      { seed: 1, x: 20, y: 20 },
    );
    sim.step(1);
    const after = `
      ....
      #vvg
      .r..
      `;
    expectPicture(sim, after, region);
    sim.step(20);
    expectPicture(sim, after, region);
  });

  it('eats plant, wood, and ice even though they are static', () => {
    const { sim, region } = loadPicture(
      `
      .p.
      ivd
      ...
      `,
      { seed: 2, x: 20, y: 20 },
    );
    sim.step(1);
    expectPicture(
      sim,
      `
      ...
      .v.
      ...
      `,
      region,
    );
  });

  it('wakes from sleep and eats sand that falls onto it later', () => {
    const sim = new Simulation(3);
    for (let x = 32; x < 48; x++) sim.setCell(x, 149, WALL);
    sim.setCell(40, 148, VOID);
    sim.step(5);
    expect(chunkAwakeAt(sim, 40, 148), 'void chunk never slept').toBe(0);

    for (let y = 100; y < 120; y++) sim.setCell(40, y, SAND);
    sim.step(200);
    expect(countId(sim, SAND)).toBe(0);
    expect(sim.world.type[sim.world.index(40, 148)]).toBe(VOID);
    expect(countId(sim, VOID)).toBe(1);
    expect(countId(sim, WALL)).toBe(16);
  });

  it('keeps every void cell in place under a pile of sand', () => {
    const { sim, region } = loadPicture(
      `
      ssssssss
      ssssssss
      ........
      ..v..v..
      ########
      `,
      { seed: 4, x: 60, onFloor: true },
    );
    sim.step(300);
    const { world } = sim;
    for (let y = 0; y < region.height; y++) {
      for (let x = 0; x < region.width; x++) {
        const id = world.type[world.index(region.x + x, region.y + y)]!;
        const isVoidSpot = y === 3 && (x === 2 || x === 5);
        expect(id === VOID, `(${x}, ${y})`).toBe(isVoidSpot);
      }
    }
    expect(countId(sim, WALL)).toBe(8);
  });
});

function filledCount(sim: Simulation): number {
  let count = 0;
  const { type } = sim.world;
  for (let i = 0; i < type.length; i++) if (type[i] !== EMPTY) count += 1;
  return count;
}

describe('cloner', () => {
  it('latches sand and fills every empty neighbour with sand', () => {
    const { sim, region } = loadPicture(
      `
      .....
      ..s..
      ..r..
      .....
      `,
      { seed: 1, x: 20, y: 20 },
    );
    sim.step(1);
    expectPicture(
      sim,
      `
      .....
      ..s..
      .srs.
      ..s..
      `,
      region,
    );
    const after = countId(sim, SAND);
    sim.step(20);
    expect(countId(sim, SAND)).toBeGreaterThan(after);
    expect(sim.world.type[sim.world.index(region.x + 2, region.y + 2)]).toBe(CLONER);
    expect(countId(sim, CLONER)).toBe(1);
    expectWhere(sim, (id) => id === EMPTY || id === SAND || id === CLONER, 'cloner copied something else');
  });

  it('stays unlatched next to only void and another cloner', () => {
    const picture = `
      .....
      .vrr.
      .....
      `;
    const { sim, region } = loadPicture(picture, { seed: 2, x: 20, y: 20 });
    sim.step(20);
    expectPicture(sim, picture, region);
    expect(filledCount(sim)).toBe(3);
  });

  it('keeps its first latch when a different material arrives later', () => {
    const { sim, region } = loadPicture(
      `
      ####
      #s##
      #r.#
      ####
      `,
      { seed: 3, x: 20, y: 20 },
    );
    sim.step(1);
    expectPicture(
      sim,
      `
      ####
      #s##
      #rs#
      ####
      `,
      region,
    );
    sim.setCell(region.x + 1, region.y + 1, WATER);
    sim.setCell(region.x + 2, region.y + 2, EMPTY);
    sim.step(5);
    expectPicture(
      sim,
      `
      ####
      #w##
      #rs#
      ####
      `,
      region,
    );
  });

  it('starts unlatched when painted, even over a latched cloner', () => {
    const { sim, region } = loadPicture(
      `
      ####
      #s##
      #r.#
      ####
      `,
      { seed: 4, x: 20, y: 20 },
    );
    sim.step(1);
    expect(sim.world.type[sim.world.index(region.x + 2, region.y + 2)]).toBe(SAND);
    sim.setCell(region.x + 1, region.y + 2, CLONER);
    sim.setCell(region.x + 1, region.y + 1, WATER);
    sim.setCell(region.x + 2, region.y + 2, EMPTY);
    sim.step(5);
    expectPicture(
      sim,
      `
      ####
      #w##
      #rw#
      ####
      `,
      region,
    );

    const lone = new Simulation(5);
    lone.setCell(60, 60, CLONER);
    lone.step(20);
    expect(filledCount(lone)).toBe(1);
    lone.setCell(60, 59, OIL);
    lone.step(1);
    expect(countId(lone, OIL)).toBe(4);
  });

  it('latches a wall, spawns walls into empty cells, and never overwrites a filled cell', () => {
    const { sim, region } = loadPicture(
      `
      #####
      #.#.#
      #wr.#
      #####
      `,
      { seed: 6, x: 20, y: 20 },
    );
    sim.step(1);
    const latched = `
      #####
      #.#.#
      #wr##
      #####
      `;
    expectPicture(sim, latched, region);
    sim.step(20);
    expectPicture(sim, latched, region);
  });

  it('sleeps once boxed in and spawns again after a neighbour is cleared', () => {
    const { sim, region } = loadPicture(
      `
      #####
      #.s.#
      #.r.#
      #...#
      #####
      `,
      { seed: 7, x: 32, y: 32 },
    );
    const full = `
      #####
      #.s.#
      #srs#
      #sss#
      #####
      `;
    sim.step(40);
    expectPicture(sim, full, region);
    expect(chunkAwakeAt(sim, region.x + 2, region.y + 2), 'boxed cloner never slept').toBe(0);

    sim.setCell(region.x + 3, region.y + 2, EMPTY);
    sim.step(1);
    expectPicture(sim, full, region);
    sim.step(40);
    expectPicture(sim, full, region);
  });
});

describe('glass', () => {
  it('holds a sand pile the same way a wall floor does', () => {
    const pile = (floor: string) => {
      const air = '.'.repeat(9);
      const rows = Array.from({ length: 14 }, (_, y) => (y < 8 ? '....s....' : air));
      rows.push(floor.repeat(9));
      const { sim, region } = loadPicture(rows.join('\n'), { seed: 8, x: 50, onFloor: true });
      sim.step(200);
      return { sim, region };
    };
    const onWall = pile('#');
    const onGlass = pile('g');
    const wallPicture = renderPicture(onWall.sim, onWall.region);
    expect(renderPicture(onGlass.sim, onGlass.region)).toBe(wallPicture.replace(/#/g, 'g'));
    expect(countId(onGlass.sim, SAND)).toBe(8);
    expect(countId(onGlass.sim, GLASS)).toBe(9);
    // Every grain is inside the picture, above the glass floor.
    expect(lowest(onGlass.sim, SAND)).toBe(onGlass.region.y + onGlass.region.height - 2);
  });

  it('holds water in a U-shaped glass container without leaking or moving', () => {
    const glassTank = tank.replace(/#/g, 'g');
    const { sim, region } = loadPicture(glassTank, { seed: 2, x: 30, y: 40 });
    const waterBefore = countId(sim, WATER);
    const glassBefore: number[] = [];
    const { world } = sim;
    for (let i = 0; i < world.type.length; i++) if (world.type[i] === GLASS) glassBefore.push(i);
    sim.step(800);

    expect(countId(sim, WATER)).toBe(waterBefore);
    expect(countId(sim, GLASS)).toBe(glassBefore.length);
    for (const i of glassBefore) expect(world.type[i], `glass at cell ${i}`).toBe(GLASS);

    const { type, width, height } = world;
    let outside = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (type[y * width + x] !== WATER) continue;
        const inside = x > region.x && x < region.x + region.width - 1 && y > region.y && y < region.y + region.height - 1;
        if (!inside) outside += 1;
      }
    }
    expect(outside, 'water leaked out of the glass container').toBe(0);
  });
});

function lowest(sim: Simulation, id: number): number {
  let yMax = -1;
  const { type, width, height } = sim.world;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (type[y * width + x] === id && y > yMax) yMax = y;
    }
  }
  return yMax;
}

function highest(sim: Simulation, id: number): number {
  let yMin = Number.POSITIVE_INFINITY;
  const { type, width, height } = sim.world;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (type[y * width + x] === id && y < yMin) yMin = y;
    }
  }
  return yMin;
}
