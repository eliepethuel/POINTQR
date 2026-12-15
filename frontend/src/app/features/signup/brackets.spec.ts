import type { Offer } from '../../api/models/offer';
import { bracketsOf } from './signup-page';

function offer(code: string, changes: Partial<Offer>): Offer {
  return {
    id: code,
    code,
    name: code,
    range: 'general',
    max_agents: null,
    is_free: false,
    on_quote: false,
    is_active: true,
    ...changes,
  } as Offer;
}

const CATALOGUE: Offer[] = [
  offer('sur-mesure', { on_quote: true }),
  offer('equipe', { max_agents: 50 }),
  offer('gratuit', { max_agents: 5, is_free: true }),
  offer('starter', { max_agents: 25 }),
  offer('starter-education', { range: 'education', max_agents: 25 }),
  offer('ecoles-publiques', { range: 'education', on_quote: true }),
];

describe('bracketsOf', () => {
  it('follows the offers of the range, from the free one to the quote', () => {
    expect(bracketsOf(CATALOGUE, 'general').map((b) => [b.label, b.agents, b.offer.code])).toEqual([
      ['1 à 5 agents', 5, 'gratuit'],
      ['6 à 25 agents', 25, 'starter'],
      ['26 à 50 agents', 50, 'equipe'],
      ['Plus de 50 agents', 51, 'sur-mesure'],
    ]);
  });

  it('gives schools their own offers, the free one included', () => {
    expect(bracketsOf(CATALOGUE, 'education').map((b) => b.offer.code)).toEqual([
      'gratuit',
      'starter-education',
      'ecoles-publiques',
    ]);
  });

  it('is empty while the catalogue is not loaded', () => {
    expect(bracketsOf([], 'general')).toEqual([]);
  });
});
