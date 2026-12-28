import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';

import { MotionService } from '../motion/motion-service';

/** Minimal ECharts wrapper: lazy-loaded, drawn with its built-in entrance animation, resizes. */
@Component({
  selector: 'pq-echart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="chart" role="img" [attr.aria-label]="label()"></div>`,
  styles: `
    /* Its width comes from the page, never from the canvas: a window made narrower would
       otherwise be pushed wide by the drawing it already holds. */
    :host {
      display: block;
      height: 100%;
      min-width: 0;
      contain: inline-size;
    }
    .chart {
      width: 100%;
      height: 100%;
      min-height: 200px;
    }
  `,
})
export class EChart {
  readonly options = input.required<EChartsCoreOption>();
  readonly label = input('Graphique');
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly motion = inject(MotionService);
  private chart: ECharts | null = null;
  private shape = '';

  constructor() {
    const destroyRef = inject(DestroyRef);
    let observer: ResizeObserver | undefined;
    let destroyed = false;
    afterNextRender(async () => {
      const [core, charts, components, renderers] = await Promise.all([
        import('echarts/core'),
        import('echarts/charts'),
        import('echarts/components'),
        import('echarts/renderers'),
      ]);
      if (destroyed) return;
      core.use([
        charts.BarChart,
        charts.LineChart,
        components.GridComponent,
        components.TooltipComponent,
        renderers.SVGRenderer,
      ]);
      this.chart = core.init(this.host().nativeElement, undefined, { renderer: 'svg' });
      this.render();
      observer = new ResizeObserver(() =>
        // Next frame: resizing inside the callback makes the browser report a loop.
        requestAnimationFrame(() => {
          if (!destroyed) this.chart?.resize();
        }),
      );
      observer.observe(this.host().nativeElement);
    });
    effect(() => {
      this.options();
      this.render();
    });
    destroyRef.onDestroy(() => {
      destroyed = true;
      observer?.disconnect();
      this.chart?.dispose();
    });
  }

  private render(): void {
    if (!this.chart) return;
    // Same drawing, other figures: the marks slide to their new place instead of starting over.
    const shape = JSON.stringify(
      [this.options()['series']].flat().map((s) => (s as { type?: string } | undefined)?.type),
    );
    const redraw = shape !== this.shape;
    this.shape = shape;
    this.chart.setOption(
      {
        animation: !this.motion.reduced(),
        animationDuration: 800,
        animationDurationUpdate: 500,
        animationEasing: 'cubicOut',
        ...this.options(),
      },
      redraw,
    );
  }
}
