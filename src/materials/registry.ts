import { bindDispatch, installDensities, type Archetype, type CustomRestCost, type CustomUpdate } from './archetypes';
import { ash } from './ash';
import { cloner } from './cloner';
import { fire } from './fire';
import { installHeat } from './heat';
import { glass } from './glass';
import { ice } from './ice';
import { lava } from './lava';
import { oil } from './oil';
import { plant } from './plant';
import { cellAftermath, installLifetimes, installReactions, reactions, whenTablesChange } from './reactions';
import { sand } from './sand';
import { smoke } from './smoke';
import { snow } from './snow';
import { steam } from './steam';
import { stone } from './stone';
import { voidMaterial } from './void';
import { water } from './water';
import { wall } from './wall';
import { wood } from './wood';

interface MaterialBase {
  id: number;
  name: string;
  /** One character used by scenario pictures. `.` is reserved for empty. */
  symbol: string;
  /** Base RGB. The renderer offsets it by the cell's `shade` byte. */
  color: readonly [number, number, number];
  density: number;
  /** Steps before `decay`. Counted down in the world's `life` channel. */
  life?: number;
  /** Material id written when `life` reaches 0. `0` clears the cell. */
  decay?: number;
  /**
   * Odd materials that do not follow an archetype. `scanRange` calls this instead of the
   * archetype move, reactions, and heat. Responsible for the clock stamp.
   */
  update?: CustomUpdate;
  /**
   * With `update`: `null` while the cell still has work, otherwise the RNG draws its update
   * consumes. Missing means the chunk never sleeps.
   */
  restCost?: CustomRestCost;
  /** Cell temperature written by paint and by a phase change into this id. Ambient is 0. */
  temp?: number;
  /** Heat moved toward a conductive neighbour each step. 0 does not conduct. */
  conductivity?: number;
  /** Become `meltsTo` at or above this temperature. */
  meltsAt?: number;
  meltsTo?: number;
  /** Become `boilsTo` at or above this temperature. */
  boilsAt?: number;
  boilsTo?: number;
  /** Become `freezesTo` at or below this temperature. */
  freezesAt?: number;
  freezesTo?: number;
  /** Degrees added to a melting neighbour each step. Not stored on this cell. */
  warms?: number;
  /** Degrees lost each step while this cell is still above `freezesAt`. */
  cools?: number;
}

export type MaterialDef = MaterialBase &
  (
    | { archetype: 'liquid'; flow: number }
    | { archetype: Exclude<Archetype, 'liquid'> }
  );

export const materials: readonly MaterialDef[] = [
  sand,
  water,
  wall,
  plant,
  fire,
  smoke,
  steam,
  oil,
  wood,
  stone,
  ash,
  lava,
  ice,
  snow,
  voidMaterial,
  cloner,
  glass,
];

const byId: Array<MaterialDef | undefined> = [];
for (const material of materials) {
  if (material.id <= 0 || material.id > 255) {
    throw new Error(`material ${material.name} id ${material.id} is outside 1..255`);
  }
  if (byId[material.id]) throw new Error(`duplicate material id ${material.id}`);
  byId[material.id] = material;
}
installDensities(materials);
installLifetimes(materials);
installReactions(reactions);
installHeat(materials);
whenTablesChange(() => bindDispatch(materials, cellAftermath));
bindDispatch(materials, cellAftermath);

export function materialById(id: number): MaterialDef | undefined {
  return byId[id];
}
