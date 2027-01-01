import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';

import { DURATION, type DurationToken } from './motion-tokens';

const STORAGE_KEY = 'pq.motion';
export type MotionPreference = 'system' | 'reduced' | 'full';
/** Screen class, from the width actually available (rotation included). */
export type DeviceClass = 'phone' | 'tablet' | 'desktop' | 'wall';

/** How far and how long things move, per screen class (1 = desktop). */
const SCALE: Record<DeviceClass, number> = { phone: 0.7, tablet: 0.85, desktop: 1, wall: 1.25 };

function classOf(width: number): DeviceClass {
  if (width < 600) return 'phone';
  if (width < 1024) return 'tablet';
  if (width < 1800) return 'desktop';
  return 'wall'; // kiosk screen, TV in a lobby
}

interface NavigatorHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/**
 * Single source of truth for animation intensity.
 * Honors `prefers-reduced-motion` and the user's « Réduire les animations » switch.
 */
@Injectable({ providedIn: 'root' })
export class MotionService {
  private readonly document = inject(DOCUMENT);
  private readonly media = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );

  private readonly systemReduced = signal(this.media?.matches ?? false);
  readonly preference = signal<MotionPreference>(this.readPreference());

  /** Phone, tablet, desktop or wall screen: follows rotation and window resizing. */
  readonly device = signal<DeviceClass>(classOf(this.document.defaultView?.innerWidth ?? 1280));
  /** Touch screen without a mouse: hover effects (magnetic, tilt, spotlight) are pointless. */
  readonly coarse = signal(
    this.document.defaultView?.matchMedia?.('(pointer: coarse)').matches ?? false,
  );
  /** Entry-level phone or « Économiseur de données »: lighter effects, same feedback. */
  readonly lite = signal(this.detectLite());
  /** Multiplier for distances, counts and durations of the decorative animations. */
  readonly scale = computed(() => SCALE[this.device()] * (this.lite() ? 0.7 : 1));

  /** True when animations must be replaced by simple fades. */
  readonly reduced = computed(() => {
    const pref = this.preference();
    return pref === 'reduced' || (pref === 'system' && this.systemReduced());
  });

  constructor() {
    const listener = (event: MediaQueryListEvent) => this.systemReduced.set(event.matches);
    this.media?.addEventListener('change', listener);
    inject(DestroyRef).onDestroy(() => this.media?.removeEventListener('change', listener));

    effect(() => {
      const root = this.document.documentElement;
      if (this.reduced()) root.setAttribute('data-motion', 'reduced');
      else root.removeAttribute('data-motion');
    });
    // Styles adapt to the screen too (styles/effects.css: distances, durations, heavy effects).
    effect(() => {
      const root = this.document.documentElement;
      if (!root.dataset) return; // prerendering: the screen of the visitor is not known yet
      root.dataset['device'] = this.device();
      if (this.lite()) root.setAttribute('data-motion-lite', '');
      else root.removeAttribute('data-motion-lite');
    });

    const view = this.document.defaultView;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => this.device.set(classOf(view?.innerWidth ?? 1280)), 150);
    };
    view?.addEventListener('resize', onResize, { passive: true });
    view?.addEventListener('orientationchange', onResize);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(timer);
      view?.removeEventListener('resize', onResize);
      view?.removeEventListener('orientationchange', onResize);
    });
  }

  setPreference(value: MotionPreference): void {
    this.preference.set(value);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Storage unavailable (private mode): the preference simply lasts for this session.
    }
  }

  /** Duration in ms, collapsed to 0 when motion is reduced, shorter on small or modest devices. */
  duration(token: DurationToken): number {
    if (this.reduced()) return 0;
    const factor = Math.min(1, 0.85 + 0.15 * this.scale());
    return Math.round(DURATION[token] * factor);
  }

  private detectLite(): boolean {
    const nav = this.document.defaultView?.navigator as (Navigator & NavigatorHints) | undefined;
    if (!nav) return false;
    if (nav.connection?.saveData) return true;
    const cores = nav.hardwareConcurrency ?? 8;
    const memory = nav.deviceMemory ?? 8;
    return cores <= 4 && memory <= 3;
  }

  private readPreference(): MotionPreference {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);
      return stored === 'reduced' || stored === 'full' ? stored : 'system';
    } catch {
      return 'system';
    }
  }
}
