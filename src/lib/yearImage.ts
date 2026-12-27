// The year in reading as an image to share (docs/DECISIONS.md, "Year in reading"). On the web it is drawn on a canvas
// (yearImage.web.ts). The apps can't make it yet: that needs a native module (react-native-view-shot) in a new build,
// so they share the text and suggest a screenshot.
import type { YearImage } from './yearImageTypes';

export type { YearImage } from './yearImageTypes';

export const canShareYearImage = false;

export async function shareYearImage(_card: YearImage): Promise<'shared' | 'downloaded' | 'failed'> {
  return 'failed';
}
