import { dropIndex, inMyOrder, moved, movedTo } from '../library';

// Entries as useMyLibrary loads them: newest first.
const e = (id: string, position: number | null) => ({ id, position });

describe('inMyOrder', () => {
  it('keeps the newest-first order while nothing is arranged', () => {
    expect(inMyOrder([e('a', null), e('b', null)]).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('puts new (never arranged) ones on top, then the arranged ones top to bottom', () => {
    const list = [e('new', null), e('c', 3), e('a', 1), e('newer-still', null), e('b', 2)];
    expect(inMyOrder(list).map((x) => x.id)).toEqual(['new', 'newer-still', 'a', 'b', 'c']);
  });
});

describe('moved', () => {
  it('swaps with the neighbour', () => {
    expect(moved(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
  });

  it('does nothing at either end', () => {
    const list = ['a', 'b'];
    expect(moved(list, 0, -1)).toBe(list);
    expect(moved(list, 1, 1)).toBe(list);
  });
});

describe('drag and drop', () => {
  // Three rows 100 tall with a gap of 10: tops at 0, 110, 220.
  const rows = [
    { y: 0, h: 100 },
    { y: 110, h: 100 },
    { y: 220, h: 100 },
  ];

  it('stays in place until the row passes a neighbour’s middle', () => {
    expect(dropIndex(rows, 0, 0)).toBe(0);
    expect(dropIndex(rows, 0, 100)).toBe(0); // its middle (150) hasn't passed the next row's middle (160)
    expect(dropIndex(rows, 0, 120)).toBe(1);
    expect(dropIndex(rows, 0, 400)).toBe(2);
  });

  it('works upwards too', () => {
    expect(dropIndex(rows, 2, -60)).toBe(2);
    expect(dropIndex(rows, 2, -120)).toBe(1);
    expect(dropIndex(rows, 2, -500)).toBe(0);
  });

  it('moves the item to its new place', () => {
    expect(movedTo(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(movedTo(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    const list = ['a'];
    expect(movedTo(list, 0, 0)).toBe(list);
  });
});
