import type { Translation } from '../types';

// Moderator tools on a story page (src/components/AdminStoryTools.tsx).
export const en = {
  'adminStory.title': 'Moderator',
  'adminStory.addedByMe': 'You added it on {day}.',
  'adminStory.addedBy': 'Added by @{name} on {day}.',
  'adminStory.deletedAccount': 'a deleted account',
  'adminStory.counts': '{readers} in libraries · {comments} comments · {reviews} reviews',
  'adminStory.hide': 'Hide from search and other readers',
  'adminStory.show': 'Show it again',
  'adminStory.hiddenNote': 'Hidden: readers who have it keep it in their library; nobody new finds it.',
  'adminStory.lock': 'Only for logged-in AO3 users',
  'adminStory.lockReaders': 'As readers marked it',
  'adminStory.lockOn': 'Locked',
  'adminStory.lockOff': 'Visible',
  'adminStory.delete': 'Delete for good',
  'adminStory.deleteExplain': 'Gone for everyone, with its discussions. Only you have it in a library and nothing was written about it.',
  'adminStory.deleteConfirm': 'Yes, delete it for good',
  'adminStory.cancel': 'Cancel',
  'adminStory.cannotDelete': 'Others read it or wrote about it, so it can only be hidden: deleting would take their progress with it.',
  'adminStory.failed': 'That didn’t work. Try again.',
};

export const bg: Translation<typeof en> = {
  'adminStory.title': 'Модератор',
  'adminStory.addedByMe': 'Ти си я добавил(а) на {day}.',
  'adminStory.addedBy': 'Добавена от @{name} на {day}.',
  'adminStory.deletedAccount': 'изтрит профил',
  'adminStory.counts': '{readers} в библиотеки · {comments} коментара · {reviews} ревюта',
  'adminStory.hide': 'Скрий от търсенето и другите читатели',
  'adminStory.show': 'Покажи я отново',
  'adminStory.hiddenNote': 'Скрита: който я има, си я пази в библиотеката; нови читатели не я намират.',
  'adminStory.lock': 'Само за влезли потребители на AO3',
  'adminStory.lockReaders': 'Както е отбелязан от читателите',
  'adminStory.lockOn': 'Заключен',
  'adminStory.lockOff': 'Видим',
  'adminStory.delete': 'Изтрий завинаги',
  'adminStory.deleteExplain': 'Изчезва за всички, заедно с обсъжданията. Само ти я имаш в библиотека и никой не е писал за нея.',
  'adminStory.deleteConfirm': 'Да, изтрий я завинаги',
  'adminStory.cancel': 'Отказ',
  'adminStory.cannotDelete': 'Други я четат или са писали за нея, затова може само да се скрие: изтриването ще отнесе и техния напредък.',
  'adminStory.failed': 'Не стана. Опитай пак.',
};
