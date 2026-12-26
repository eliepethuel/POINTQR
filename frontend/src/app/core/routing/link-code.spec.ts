import { type ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';

import { linkCode } from './link-code';

const route = (params: object, query: object) =>
  ({
    paramMap: convertToParamMap(params),
    queryParamMap: convertToParamMap(query),
  }) as ActivatedRouteSnapshot;

describe('linkCode', () => {
  it('reads the address, then the parameter of older links', () => {
    expect(linkCode(route({ code: 'K7mPq' }, {}))).toBe('K7mPq');
    expect(linkCode(route({}, { jeton: 'ancien' }))).toBe('ancien');
    expect(linkCode(route({}, {}))).toBe('');
  });
});
