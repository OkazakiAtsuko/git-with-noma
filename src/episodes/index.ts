import episode0_1 from './0-1.json';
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
import episode3_1 from './3-1.json';
import episode3_2 from './3-2.json';
import episode3_3 from './3-3.json';
import episode3_4 from './3-4.json';
import episode3_5 from './3-5.json';
import episode3_6 from './3-6.json';
import episode3_7 from './3-7.json';
import episode3_8 from './3-8.json';
import episode3_9 from './3-9.json';
import episode4_1 from './4-1.json';
import episode4_2 from './4-2.json';
import episode4_3 from './4-3.json';
import episode4_4 from './4-4.json';
import episode4_5 from './4-5.json';
import episode5_1 from './5-1.json';
import episode5_2 from './5-2.json';
import episode5_3 from './5-3.json';
import episode5_4 from './5-4.json';
import episode5_5 from './5-5.json';
import episode5_6 from './5-6.json';
import episode5_7 from './5-7.json';
import episode6_1 from './6-1.json';
import type { Episode } from './types';
import { parseEpisode } from './validate';

export type * from './types';
export { parseEpisode } from './validate';

/** いま遊べる話（話の順） */
export const episodes: Episode[] = [
  parseEpisode(episode0_1, '0-1'),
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
  parseEpisode(episode3_1, '3-1'),
  parseEpisode(episode3_2, '3-2'),
  parseEpisode(episode3_3, '3-3'),
  parseEpisode(episode3_4, '3-4'),
  parseEpisode(episode3_5, '3-5'),
  parseEpisode(episode3_6, '3-6'),
  parseEpisode(episode3_7, '3-7'),
  parseEpisode(episode3_8, '3-8'),
  parseEpisode(episode3_9, '3-9'),
  parseEpisode(episode4_1, '4-1'),
  parseEpisode(episode4_2, '4-2'),
  parseEpisode(episode4_3, '4-3'),
  parseEpisode(episode4_4, '4-4'),
  parseEpisode(episode4_5, '4-5'),
  parseEpisode(episode5_1, '5-1'),
  parseEpisode(episode5_2, '5-2'),
  parseEpisode(episode5_3, '5-3'),
  parseEpisode(episode5_4, '5-4'),
  parseEpisode(episode5_5, '5-5'),
  parseEpisode(episode5_6, '5-6'),
  parseEpisode(episode5_7, '5-7'),
  parseEpisode(episode6_1, '6-1'),
];
