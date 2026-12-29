import { fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import NotFound from '../../../app/+not-found';
import { renderScreen } from '../../../test/router';

// An address the app doesn't have showed Expo Router's developer page, in English, with a list of every screen.
it.each([
  ['en', 'We couldn’t find this page', 'Go to Livami'],
  ['bg', 'Не намерихме тази страница', 'Към Livami'],
] as const)('an unknown address in %s: our own page, with a way out', async (language, title, out) => {
  await renderScreen(language, { index: () => <Text>the start</Text>, '+not-found': NotFound }, '/nowhere');
  expect(await screen.findByText(title)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: out }));
  expect(await screen.findByText('the start')).toBeOnTheScreen();
});
