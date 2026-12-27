/** What the shareable year image shows: already-translated text, so drawing it needs no i18n. */
export type YearImage = {
  year: number;
  fileName: string;
  kicker: string;
  title: string;
  stories: string;
  split: string;
  /** One block per kind of story, then highlights: a title, a big line, and up to two small ones. */
  sections: { title: string; headline: string | null; details: string[]; goal: { share: number; reached: boolean; text: string } | null }[];
  /** Cover addresses (already resolved), in order; at most 24 are drawn. */
  covers: (string | null)[];
  /** Titles for covers that can't be drawn (no address, or the image refuses to be drawn). */
  titles: string[];
  footer: string;
  shareText: string;
};
