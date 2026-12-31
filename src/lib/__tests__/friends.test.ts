import { invitePathFromUrl, inviteUrl, readerName } from '../friends';

const token = 'ab12cd34ef56gh78';

it('reads invite links from the app, the site and the web version', () => {
  expect(inviteUrl(token)).toBe(`https://livami.app/f/${token}`);
  expect(invitePathFromUrl(`https://livami.app/f/${token}`)).toBe(`/invite/${token}`);
  expect(invitePathFromUrl(`livami://invite/${token.toUpperCase()}`)).toBe(`/invite/${token}`);
  expect(invitePathFromUrl(`https://livami.expo.app/invite/${token}/?x=1`)).toBe(`/invite/${token}`);
  expect(invitePathFromUrl('https://livami.app/f/short')).toBeNull();
  expect(invitePathFromUrl(`https://example.com/f/${token}`)).toBeNull();
});

it('names a reader by display name, else username', () => {
  expect(readerName({ username: 'fia', display_name: 'Fia' })).toBe('Fia');
  expect(readerName({ username: 'fia', display_name: '  ' })).toBe('fia');
  expect(readerName({ username: 'fia', display_name: null })).toBe('fia');
});
