import { Injectable, inject } from '@angular/core';

import { Api } from '../../api/api';
import { workdaysSummary } from '../../api/fn/workdays/workdays-summary';
import type { WorkDaySummary } from '../../api/models/work-day-summary';
import { Session } from '../../core/auth/session';

/** Going back and forth between two periods does not ask the server again for five minutes. */
const KEEP_MS = 5 * 60_000;

/** The figures of a period, for the whole company, one service or one agent. */
@Injectable({ providedIn: 'root' })
export class StatisticsStore {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly kept = new Map<string, { at: number; value: Promise<WorkDaySummary> }>();

  summary(query: { start: string; end: string; unit?: string }): Promise<WorkDaySummary> {
    const { start, end, unit } = query;
    const key = [this.session.company()?.code, start, end, unit].join('|');
    const known = this.kept.get(key);
    if (known && Date.now() - known.at < KEEP_MS) return known.value;
    const value = this.api.invoke(workdaysSummary, { start, end, unit: unit || undefined });
    this.kept.set(key, { at: Date.now(), value });
    value.catch(() => this.kept.delete(key));
    return value;
  }
}
