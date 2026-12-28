import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject } from '@angular/core';

import { Session } from '../../core/auth/session';
import { ThemeService } from '../../core/theme/theme';

/** The same colour seen through: ECharts reads « #rrggbbaa », not `color-mix()`. */
export function faded(color: string, alpha: number): string {
  const byte = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0');
  return /^#[\da-f]{6}$/i.test(color) ? color + byte : color;
}

/** The design tokens as plain colours (ECharts cannot read CSS variables). */
@Injectable({ providedIn: 'root' })
export class ChartTheme {
  private readonly document = inject(DOCUMENT);
  private readonly theme = inject(ThemeService);
  private readonly session = inject(Session);

  /** Read again when the theme or the company's colours change. */
  readonly colors = computed(() => {
    this.theme.mode();
    this.session.company();
    const style = getComputedStyle(this.document.documentElement);
    const read = (name: string, fallback: string) =>
      style.getPropertyValue(name).trim() || fallback;
    return {
      accent: read('--pq-accent', '#7c5cff'),
      highlight: read('--pq-highlight-solid', '#d4ff3a'),
      success: read('--pq-success', '#3ddc97'),
      warning: read('--pq-warning', '#ffb547'),
      info: read('--pq-info', '#5fb8ff'),
      danger: read('--pq-danger', '#ff6b4a'),
      text: read('--pq-text', '#f4f4f6'),
      muted: read('--pq-text-muted', '#9a9cb0'),
      line: read('--pq-border', 'rgb(244 244 246 / 0.08)'),
      raised: read('--pq-raised', '#212437'),
    };
  });

  /** Quiet axes and grid lines, tooltip in the colours of the theme. */
  readonly base = computed(() => {
    const c = this.colors();
    const text = { color: c.muted, fontFamily: 'Inter Variable, Inter, sans-serif', fontSize: 12 };
    return {
      tooltip: {
        backgroundColor: c.raised,
        borderColor: c.line,
        padding: [8, 12],
        textStyle: { ...text, color: c.text, fontSize: 13 },
        confine: true, // never past the edge of a phone
      },
      category: {
        type: 'category' as const,
        axisLine: { lineStyle: { color: c.line } },
        axisTick: { show: false },
        axisLabel: { ...text, hideOverlap: true },
      },
      value: {
        type: 'value' as const,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: text,
        splitNumber: 4,
        splitLine: { lineStyle: { color: c.line } },
      },
    };
  });
}
