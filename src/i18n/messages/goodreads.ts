import type { Messages, Translation } from '../types';

// Import from Goodreads (app/import-goodreads.tsx).
export const en = {
  'goodreads.link': 'Import from Goodreads',
  'goodreads.title': 'Import from Goodreads',
  'goodreads.intro':
    'Bring the books you’ve read, are reading and want to read, with your star ratings. Reviews stay on Goodreads.',
  'goodreads.step1': '1. Export your library from Goodreads',
  'goodreads.step1Detail':
    'In a browser, open goodreads.com/review/import and tap Export Library. Download the file it makes. (On a phone, switch the browser to the desktop site if you don’t see it.)',
  'goodreads.cantRead': 'We couldn’t open that file. Try again, or choose it from another folder.',
  'goodreads.step2': '2. Choose that file',
  'goodreads.chooseFile': 'Choose the file',
  'goodreads.notExport': 'That doesn’t look like a Goodreads export. Choose the .csv file from “Export Library”.',
  'goodreads.empty': 'There are no books on your Read, Currently Reading or Want to Read shelves in this file.',
  'goodreads.found': { one: 'Found {count} book. Which shelves should come?', other: 'Found {count} books. Which shelves should come?' },
  'goodreads.shelf.read': 'Read → Finished ({count})',
  'goodreads.shelf.currently-reading': 'Currently Reading ({count})',
  'goodreads.shelf.to-read': 'Want to Read ({count})',
  'goodreads.whatComes':
    'Your ratings come too; reviews don’t. Books already in your library are skipped. Imported books have no chapter count yet: set it on a book’s page to open its rooms.',
  'goodreads.import': { one: 'Import {count} book', other: 'Import {count} books' },
  'goodreads.importing': 'Importing {done} of {total}…',
  'goodreads.keepOpen': 'Keep this screen open. It takes about a second a book.',
  'goodreads.running': 'An import is already running. Wait for it to finish.',
  'goodreads.stop': 'Stop',
  'goodreads.done': { one: 'Added {count} book to your library.', other: 'Added {count} books to your library.' },
  'goodreads.already': { one: '{count} was already there.', other: '{count} were already there.' },
  'goodreads.setChapters': 'Set the chapter count on a book’s page to open its rooms.',
  'goodreads.notFound': { one: 'We couldn’t find {count} book:', other: 'We couldn’t find {count} books:' },
  'goodreads.addByHand': 'Add them from Add a book: search by title, or add them by hand.',
  'goodreads.ficsSkipped': { one: 'We left out {count} fic:', other: 'We left out {count} fics:' },
  'goodreads.ficsHow': 'Fics don’t come in from Goodreads, out of respect for their authors. Add them under Fanfiction with their AO3 link.',
  'goodreads.addAsFic': 'Add as a fic →',
  'goodreads.addAsFicLabel': 'Add {title} as a fic',
  'goodreads.toLibrary': 'To my library',
} as const satisfies Messages;

export const bg: Translation<typeof en> = {
  'goodreads.link': 'Импорт от Goodreads',
  'goodreads.title': 'Импорт от Goodreads',
  'goodreads.intro':
    'Пренеси книгите, които си прочела, четеш и искаш да прочетеш, заедно с оценките си. Отзивите остават в Goodreads.',
  'goodreads.step1': '1. Изтегли библиотеката си от Goodreads',
  'goodreads.step1Detail':
    'В браузър отвори goodreads.com/review/import и натисни Export Library. Изтегли файла, който се създава. (На телефон превключи браузъра на версията за компютър, ако не го виждаш.)',
  'goodreads.cantRead': 'Не успяхме да отворим този файл. Опитай пак или го избери от друга папка.',
  'goodreads.step2': '2. Избери този файл',
  'goodreads.chooseFile': 'Избери файла',
  'goodreads.notExport': 'Това не прилича на файл от Goodreads. Избери .csv файла от „Export Library“.',
  'goodreads.empty': 'В този файл няма книги на рафтовете Read, Currently Reading или Want to Read.',
  'goodreads.found': { one: 'Намерихме {count} книга. Кои рафтове да пренесем?', other: 'Намерихме {count} книги. Кои рафтове да пренесем?' },
  'goodreads.shelf.read': 'Read → Прочетени ({count})',
  'goodreads.shelf.currently-reading': 'Чета в момента ({count})',
  'goodreads.shelf.to-read': 'Искам да прочета ({count})',
  'goodreads.whatComes':
    'Оценките идват с тях, отзивите не. Книгите, които вече са в библиотеката ти, се пропускат. Пренесените книги още нямат брой глави: задай го на страницата на книгата, за да се отворят стаите ѝ.',
  'goodreads.import': { one: 'Пренеси {count} книга', other: 'Пренеси {count} книги' },
  'goodreads.importing': 'Пренасяме {done} от {total}…',
  'goodreads.keepOpen': 'Не затваряй този екран. Отнема около секунда на книга.',
  'goodreads.running': 'Вече тече импорт. Изчакай да свърши.',
  'goodreads.stop': 'Спри',
  'goodreads.done': { one: 'Добавихме {count} книга в библиотеката ти.', other: 'Добавихме {count} книги в библиотеката ти.' },
  'goodreads.already': { one: '{count} вече беше там.', other: '{count} вече бяха там.' },
  'goodreads.setChapters': 'Задай броя глави на страницата на книгата, за да се отворят стаите ѝ.',
  'goodreads.notFound': { one: 'Не намерихме {count} книга:', other: 'Не намерихме {count} книги:' },
  'goodreads.addByHand': 'Добави ги от „Добави книга“: потърси по заглавие или ги добави на ръка.',
  'goodreads.ficsSkipped': { one: 'Пропуснахме {count} фикшън:', other: 'Пропуснахме {count} фикшъна:' },
  'goodreads.ficsHow': 'Фикшъните не се внасят от Goodreads от уважение към авторите им. Добави ги във „Фенфикшън“ с линка им от AO3.',
  'goodreads.addAsFic': 'Добави като фикшън →',
  'goodreads.addAsFicLabel': 'Добави {title} като фикшън',
  'goodreads.toLibrary': 'Към библиотеката',
};
