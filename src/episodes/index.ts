import episode1_3 from './1-3.json';
import episode1_5 from './1-5.json';
import episode2_2 from './2-2.json';
import episode2_6 from './2-6.json';
import type { Episode } from './types';
import { parseEpisode } from './validate';

export type * from './types';
export { parseEpisode } from './validate';

/** 試作で遊べる話（話の順） */
export const episodes: Episode[] = [
  parseEpisode(episode1_3, '1-3'),
  parseEpisode(episode1_5, '1-5'),
  parseEpisode(episode2_2, '2-2'),
  parseEpisode(episode2_6, '2-6'),
];
