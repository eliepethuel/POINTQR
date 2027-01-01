import { partsOf } from './rich-text';

describe('partsOf', () => {
  it('reads links and strong passages, and keeps the rest as it is', () => {
    expect(partsOf('Voir les [tarifs](/tarifs), **sans carte**.')).toEqual([
      { text: 'Voir les ' },
      { text: 'tarifs', path: '/tarifs' },
      { text: ', ' },
      { text: 'sans carte', strong: true },
      { text: '.' },
    ]);
  });

  it('tells another site from a page of ours, and never makes HTML', () => {
    expect(partsOf('[ARTCI](https://www.artci.ci)')).toEqual([
      { text: 'ARTCI', url: 'https://www.artci.ci' },
    ]);
    expect(partsOf('<b>1 < 2</b>')).toEqual([{ text: '<b>1 < 2</b>' }]);
  });
});
