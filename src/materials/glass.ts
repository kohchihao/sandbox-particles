import type { MaterialDef } from './registry';

export const GLASS = 17;

/**
 * Wall-like solid. The renderer draws opaque RGB, so this is pale, not see-through.
 * No thermal fields: once a cell is glass it stays glass.
 */
export const glass = {
  id: GLASS,
  name: 'glass',
  symbol: 'g',
  color: [186, 226, 232],
  archetype: 'static',
  // Same as wall, so nothing can swap into glass.
  density: 255,
} satisfies MaterialDef;
