import type { Translation } from '../types';

// Add a book from a photo of its cover (app/add.tsx; docs/DECISIONS.md, "Book from a cover photo").
export const en = {
  'addCover.button': '📷 Find by cover photo',
  'addCover.reading': 'Reading the cover…',
  'addCover.found': 'From the cover: {title}',
  'addCover.notACover': 'I couldn’t read a book cover in that picture. Try a clearer photo or a screenshot.',
  'addCover.failed': 'Reading the cover didn’t work. Try again, or type the title.',
  'addCover.readerLimit': 'That’s 20 cover photos for today. Type the title, or try again tomorrow.',
  'addCover.appLimit': 'Cover photos are resting for today. Type the title, or try again tomorrow.',
  'addCover.useAsCover': 'Use my photo as my cover (only you see it)',
};

export const bg: Translation<typeof en> = {
  'addCover.button': '📷 Намери по снимка на корицата',
  'addCover.reading': 'Чета корицата…',
  'addCover.found': 'От корицата: {title}',
  'addCover.notACover': 'Не успях да разчета корица на книга в тази снимка. Опитай с по-ясна снимка или скрийншот.',
  'addCover.failed': 'Не успях да разчета корицата. Опитай пак или напиши заглавието.',
  'addCover.readerLimit': 'Това са 20 снимки на корици за днес. Напиши заглавието или опитай утре.',
  'addCover.appLimit': 'Снимките на корици почиват за днес. Напиши заглавието или опитай утре.',
  'addCover.useAsCover': 'Сложи снимката ми за корица (виждаш я само ти)',
};
