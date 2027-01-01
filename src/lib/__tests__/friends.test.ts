import { invitePathFromUrl, inviteUrl, readerName } from '../friends';
import { groupLink, groupRoomPath, joinPathFromUrl } from '../readTogether';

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

describe('group links', () => {
  it('reads group links from the app, the site and the web version', () => {
    expect(groupLink(token)).toBe(`https://livami.app/g/${token}`);
    expect(joinPathFromUrl(`https://livami.app/g/${token}`)).toBe(`/join/${token}`);
    expect(joinPathFromUrl(`livami://join/${token}`)).toBe(`/join/${token}`);
    expect(joinPathFromUrl(`https://livami.expo.app/join/${token}`)).toBe(`/join/${token}`);
    expect(joinPathFromUrl(`https://livami.app/f/${token}`)).toBeNull();
  });
  it('opens a group room', () => {
    expect(groupRoomPath('s1', { kind: 'chapter', section_number: 3 }, 'g1')).toBe('/room/s1/3?group=g1');
    expect(groupRoomPath('s1', { kind: 'epilogue', section_number: null }, 'g1')).toBe('/room/s1/epilogue?group=g1');
  });
});
