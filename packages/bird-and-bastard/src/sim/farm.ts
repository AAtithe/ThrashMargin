import { FIELD_YIELD } from './rules';
import type { Building } from './types';

/** What a farm's sown fields will give this year, at a harvest of 3, 4 or 5 quarters. */
export const cropOf = (b: Pick<Building, 'sown'>, harvest: number) => Math.floor((b.sown * FIELD_YIELD * harvest) / 4);
