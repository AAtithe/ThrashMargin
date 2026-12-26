import { FIELD_YIELD } from './rules';
import type { Building } from './types';

/** What a farm's sown fields will give this year, at a harvest of 3, 4 or 5 quarters. A better farm gets a quarter more a level. */
export const cropOf = (b: Pick<Building, 'sown' | 'level'>, harvest: number) => Math.floor((b.sown * FIELD_YIELD * harvest * (3 + b.level)) / 16);
