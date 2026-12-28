import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

/**
 * « Nouvel agent » in the quick actions opens the page with its panel: `?action=nouveau`. The
 * parameter is taken out of the address at once, so a reload does not open the panel again.
 */
export function onLinkAction(actions: Record<string, () => void>): void {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  route.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
    const run = actions[params.get('action') ?? ''];
    if (!run) return;
    queueMicrotask(run);
    void router.navigate([], {
      relativeTo: route,
      queryParams: { action: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });
}
