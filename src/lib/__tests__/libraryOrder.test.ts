import { inMyOrder, moved } from '../library';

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
