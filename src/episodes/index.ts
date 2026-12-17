import episode1_1 from './1-1.json';
import episode1_2 from './1-2.json';
import episode1_3 from './1-3.json';
import episode1_4 from './1-4.json';
import episode1_5 from './1-5.json';
import episode1_6 from './1-6.json';
import episode1_7 from './1-7.json';
import episode1_8 from './1-8.json';
import episode2_1 from './2-1.json';
import episode2_2 from './2-2.json';
import episode2_3 from './2-3.json';
import episode2_4 from './2-4.json';
import episode2_5 from './2-5.json';
import episode2_6 from './2-6.json';
import type { Episode } from './types';
import { parseEpisode } from './validate';

export type * from './types';
export { parseEpisode } from './validate';

/** いま遊べる話（話の順） */
export const episodes: Episode[] = [
  parseEpisode(episode1_1, '1-1'),
  parseEpisode(episode1_2, '1-2'),
  parseEpisode(episode1_3, '1-3'),
  parseEpisode(episode1_4, '1-4'),
  parseEpisode(episode1_5, '1-5'),
  parseEpisode(episode1_6, '1-6'),
  parseEpisode(episode1_7, '1-7'),
  parseEpisode(episode1_8, '1-8'),
  parseEpisode(episode2_1, '2-1'),
  parseEpisode(episode2_2, '2-2'),
  parseEpisode(episode2_3, '2-3'),
  parseEpisode(episode2_4, '2-4'),
  parseEpisode(episode2_5, '2-5'),
  parseEpisode(episode2_6, '2-6'),
];
