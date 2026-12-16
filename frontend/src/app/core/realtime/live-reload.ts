import { DestroyRef, inject } from '@angular/core';

import { DashboardSocket, type LiveEvent } from './dashboard-socket';

/**
 * Real time for a page: run ``reload`` whenever one of ``events`` arrives, while the page lives.
 * Call it in an injection context (a field initializer). Bursts are merged (one reload / 800 ms).
 */
export function reloadOnLive(events: readonly LiveEvent['event'][], reload: () => void): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const off = inject(DashboardSocket).on(events, () => {
    clearTimeout(timer);
    timer = setTimeout(reload, 800);
  });
  inject(DestroyRef).onDestroy(() => {
    clearTimeout(timer);
    off();
  });
}
