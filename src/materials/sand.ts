import { GLASS } from './glass';
import type { MaterialDef } from './registry';

export const EMPTY = 0;
export const SAND = 1;

export const sand = {
  id: SAND,
  name: 'sand',
  symbol: 's',
  color: [212, 176, 72],
  archetype: 'powder',
  density: 100,
  // Vitrifies near real heat. 400 is above boiling (80) and the lava-to-stone line (160),
  // so steam or warm rock leaves a dune alone, but a lava neighbour conducts past it and a
  // held flame (+8 per step, 64-step life) gets there in 50 steps. glass.ts imports nothing.
  conductivity: 4,
  meltsAt: 400,
  meltsTo: GLASS,
} satisfies MaterialDef;
