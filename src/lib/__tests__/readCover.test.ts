import { cleanImage, parseReply } from '../../../supabase/functions/read-cover/cover';

it('reads Claude’s reply', () => {
  expect(parseReply('{"is_cover":true,"title":"Ламя ЕООД","author":"Марин Трошанов","isbn":""}')).toEqual({
    title: 'Ламя ЕООД',
    author: 'Марин Трошанов',
    isbn: '',
  });
  expect(parseReply('Sure! {"is_cover": true, "title": " An  Invented Book ", "author": "", "isbn": "978-0-00-000000-2"}')).toEqual({
    title: 'An Invented Book',
    author: '',
    isbn: '9780000000002',
  });
  expect(parseReply('{"is_cover":false,"title":"","author":"","isbn":""}')).toBeNull();
  expect(parseReply('{"is_cover":true,"title":"","author":"Someone"}')).toBeNull();
  expect(parseReply('no json here')).toBeNull();
  expect(parseReply('{broken')).toBeNull();
});

it('checks the image before it costs anything', () => {
  const data = 'A'.repeat(200);
  expect(cleanImage({ image: data })).toEqual({ data, mediaType: 'image/jpeg' });
  expect(cleanImage({ image: `data:image/png;base64,${data}`, media_type: 'image/png' })).toEqual({ data, mediaType: 'image/png' });
  expect(cleanImage({ image: data, media_type: 'image/gif' })).toMatch(/media_type/);
  expect(cleanImage({ image: 'short' })).toMatch(/base64/);
  expect(cleanImage({ image: 'A'.repeat(2_000_001) })).toMatch(/too large/);
  expect(cleanImage({ image: '<script>'.repeat(30) })).toMatch(/base64/);
});
