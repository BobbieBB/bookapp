import type { Messages, Translation } from '../types';

export const en = {
  'common.signOut': 'Sign out',
  'common.chapters': { one: '{count} chapter', other: '{count} chapters' },
  'common.parts': { one: '{count} part', other: '{count} parts' },
  'common.acts': { one: '{count} act', other: '{count} acts' },
  'common.home': 'Home',
  'common.library': 'Library',
  'common.profile': 'Profile',
  'common.name': 'Name',
  'common.tryAgain': 'Try again',
  'common.notFoundTitle': 'We couldn’t find this page',
  'common.notFoundHint': 'The link may be old or mistyped.',
  'common.toApp': 'Go to Livami',
  'common.clear': 'Clear',
} as const satisfies Messages;

export const bg: Translation<typeof en> = {
  'common.signOut': 'Изход',
  'common.chapters': { one: '{count} глава', other: '{count} глави' },
  'common.parts': { one: '{count} част', other: '{count} части' },
  'common.acts': { one: '{count} действие', other: '{count} действия' },
  'common.home': 'Начало',
  'common.library': 'Библиотека',
  'common.profile': 'Профил',
  'common.name': 'Име',
  'common.tryAgain': 'Опитай пак',
  'common.notFoundTitle': 'Не намерихме тази страница',
  'common.notFoundHint': 'Линкът може да е стар или да има грешка в него.',
  'common.toApp': 'Към Livami',
  'common.clear': 'Изчисти',
};
