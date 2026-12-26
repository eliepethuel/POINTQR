import type { ActivatedRouteSnapshot } from '@angular/router';

/** Secret code of a link received by e-mail: « …/confirmer/CODE », or « ?jeton= » in older ones. */
export function linkCode(route: ActivatedRouteSnapshot): string {
  return route.paramMap.get('code') ?? route.queryParamMap.get('jeton') ?? '';
}
