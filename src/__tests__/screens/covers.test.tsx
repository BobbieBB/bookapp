import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';

import Home from '../../../app/(tabs)/index';
import Library from '../../../app/(tabs)/library';
import StoryScreen from '../../../app/story/[id]';
import { renderScreen } from '../../../test/router';
import { uploadCover } from '../../lib/covers';
import { addToLibrary, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// Your own cover is in the book's menu, the "⋯" at the top right (PO, 1 Jan 2027).
async function coverItem(name: string, menu = 'Book options') {
  await fireEvent.press(await screen.findByRole('button', { name: menu }, { timeout: 8000 }));
  // The label follows your cover, which loads a moment after the page.
  return screen.findByRole('button', { name }, { timeout: 8000 });
}

// Private custom covers on the story page (docs/DECISIONS.md, "Custom covers"). The photo library is
// a native module, so the picker is the one stand-in; upload and storage are real (local Supabase).
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(),
}));
// Resizing is native too: it hands back what the test sets as the saved image.
let mockSaved = '';
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: () => undefined,
      renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///resized.jpg', width: 800, height: 1200, base64: mockSaved }) }),
    }),
  },
}));
const pick = ImagePicker.launchImageLibraryAsync as jest.Mock;
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const password = 'test-password-1234';
const run = Date.now().toString(36);
let me: string;
let mineId: string;
let notMineId: string;

beforeAll(async () => {
  const email = `coverui-${run}@example.test`;
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error('could not sign up');
  me = data.user.id;
  await supabase.from('profiles').insert({ id: me, username: `coverui_${run}` }).throwOnError();
  mineId = (await createManualBook({ title: 'Mine To Cover', author: 'x', chapters: 2, language: 'en' })).id;
  await addToLibrary(mineId, 'currently_reading');
  notMineId = (await createManualBook({ title: 'Not Mine', author: 'x', chapters: 2, language: 'en' })).id;
});

it('explains why the cover is private before you pick, then offers to change it', async () => {
  mockSaved = PNG_BASE64;
  pick.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cover.png', mimeType: 'image/png' }] });
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${mineId}`);
  await fireEvent.press(await coverItem('Use my own cover'));
  expect(
    screen.getByText(
      'A cover just for you. Only you will see this cover. We never share it or show it to other readers, because the art belongs to the person who made it.',
    ),
  ).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Choose an image'));
  expect(await coverItem('Change my cover')).toBeOnTheScreen();
  expect(screen.queryByText('Only you see this cover.')).toBeNull(); // no permanent note under the cover
  expect(screen.queryByText('We couldn’t save your cover. Please try again.')).toBeNull();
  const { data } = await supabase.from('custom_covers').select('path').eq('story_id', mineId).single().throwOnError();
  expect(data!.path.startsWith(`${me}/`)).toBe(true);
});

it('"Change my cover" reminds you it is private and lets you go back to the usual cover', async () => {
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${mineId}`);
  await fireEvent.press(await coverItem('Change my cover'));
  expect(screen.getByText('Only you see this cover.')).toBeOnTheScreen();
  expect(screen.getByText('Choose another image')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Remove my cover'));
  expect(await coverItem('Use my own cover')).toBeOnTheScreen();
  const { data } = await supabase.from('custom_covers').select('path').eq('story_id', mineId).maybeSingle().throwOnError();
  expect(data).toBeNull();
});

it('while a cover is being changed, "Remove my cover" cannot be tapped too', async () => {
  const busyId = (await createManualBook({ title: 'Busy Cover', author: 'x', chapters: 2, language: 'en' })).id;
  await addToLibrary(busyId, 'currently_reading');
  await uploadCover(busyId, Uint8Array.from(atob(PNG_BASE64), (ch) => ch.charCodeAt(0)).buffer, 'image/png');
  let release: (v: { canceled: true }) => void = () => undefined;
  pick.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${busyId}`);
  await fireEvent.press(await coverItem('Change my cover'));
  expect(screen.getByRole('button', { name: 'Remove my cover' })).toBeEnabled();
  const choosing = fireEvent.press(screen.getByText('Choose another image')); // settles when the picker does
  expect(await screen.findByRole('button', { name: 'Remove my cover' })).toBeDisabled();
  release({ canceled: true });
  await choosing;
});

it('an image still too big after resizing gets a clear message', async () => {
  mockSaved = 'A'.repeat(7 * 1024 * 1024); // ~5.25 MB once decoded
  pick.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///huge.jpg', mimeType: 'image/jpeg' }] });
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${mineId}`);
  await fireEvent.press(await coverItem('Use my own cover'));
  await fireEvent.press(screen.getByText('Choose an image'));
  expect(await screen.findByText('That image is too big. Try a smaller one.', {}, { timeout: 8000 })).toBeOnTheScreen();
});

it('cancelling the picker changes nothing', async () => {
  pick.mockResolvedValueOnce({ canceled: true, assets: null });
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${mineId}`);
  await fireEvent.press(await coverItem('Use my own cover'));
  await fireEvent.press(screen.getByText('Choose an image'));
  expect(screen.queryByRole('button', { name: 'Change my cover' })).toBeNull();
});

it('only for stories in your library', async () => {
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${notMineId}`);
  await screen.findByTestId('story-title', {}, { timeout: 8000 });
  expect(screen.queryByRole('button', { name: 'Use my own cover' })).toBeNull();
});

it('in Bulgarian', async () => {
  await renderScreen('bg', { 'story/[id]': StoryScreen }, `/story/${mineId}`);
  expect(await coverItem('Моя собствена корица', 'Опции за книгата')).toBeOnTheScreen();
});

describe('in your Home and Library rows', () => {
  beforeAll(async () => {
    const covered = (await createManualBook({ title: 'Row With Cover', author: 'x', chapters: 2, language: 'en' })).id;
    await addToLibrary(covered, 'currently_reading');
    const bytes = Uint8Array.from(atob(PNG_BASE64), (ch) => ch.charCodeAt(0));
    await uploadCover(covered, bytes.buffer, 'image/png');
    const plain = (await createManualBook({ title: 'Row Without Cover', author: 'x', chapters: 2, language: 'en' })).id;
    await addToLibrary(plain, 'currently_reading');
  });

  it('Home shows your cover, and the others stay typographic', async () => {
    await renderScreen('en', { index: Home }, '/');
    expect(await screen.findByLabelText('Your own cover for Row With Cover', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.queryByLabelText('Row With Cover cover')).toBeNull();
    expect(screen.getByLabelText('Row Without Cover cover')).toBeOnTheScreen();
  });

  it('coming back to Home keeps the same image, not a newly signed link', async () => {
    await renderScreen('en', { index: Home, 'story/[id]': StoryScreen }, '/');
    const before = (await screen.findByLabelText('Your own cover for Row With Cover', {}, { timeout: 8000 })).props.source.uri;
    await new Promise((resolve) => setTimeout(resolve, 1100)); // a new signature would carry a later time
    await act(async () => router.push(`/story/${mineId}`));
    await screen.findByTestId('story-title', {}, { timeout: 8000 });
    // A covered story added meanwhile: once its cover shows, Home's rows and their links have reloaded.
    const arrived = (await createManualBook({ title: 'Arrived While Away', author: 'x', chapters: 2, language: 'en' })).id;
    await addToLibrary(arrived, 'currently_reading');
    await uploadCover(arrived, Uint8Array.from(atob(PNG_BASE64), (ch) => ch.charCodeAt(0)).buffer, 'image/png');
    await act(async () => router.back());
    await screen.findByLabelText('Your own cover for Arrived While Away', {}, { timeout: 8000 });
    expect(screen.getByLabelText('Your own cover for Row With Cover').props.source.uri).toBe(before);
  });

  it('a cover that failed to load is tried again, with a new link, when you come back to Home', async () => {
    await renderScreen('en', { index: Home, 'story/[id]': StoryScreen }, '/');
    const image = await screen.findByLabelText('Your own cover for Row With Cover', {}, { timeout: 8000 });
    const failed = image.props.source.uri;
    await fireEvent(image, 'error', { nativeEvent: { error: 'offline' } });
    expect(await screen.findByLabelText('Row With Cover cover')).toBeOnTheScreen();
    await new Promise((resolve) => setTimeout(resolve, 1100)); // a new signature would carry a later time
    await act(async () => router.push(`/story/${mineId}`));
    await screen.findByTestId('story-title', {}, { timeout: 8000 });
    await act(async () => router.back());
    const again = await screen.findByLabelText('Your own cover for Row With Cover', {}, { timeout: 8000 });
    expect(again.props.source.uri).not.toBe(failed);
  });

  it('Library too, in Bulgarian', async () => {
    await renderScreen('bg', { index: Library }, '/');
    expect(await screen.findByLabelText('Твоята собствена корица за Row With Cover', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.getByLabelText('Корица на Row Without Cover')).toBeOnTheScreen();
  });

  it('an image that fails to load falls back to the typographic cover', async () => {
    await renderScreen('en', { index: Library }, '/');
    const image = await screen.findByLabelText('Your own cover for Row With Cover', {}, { timeout: 8000 });
    await fireEvent(image, 'error', { nativeEvent: { error: 'gone' } });
    expect(await screen.findByLabelText('Row With Cover cover')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Your own cover for Row With Cover')).toBeNull();
  });
});
