import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';

import { MotionService } from '../../shared/motion/motion-service';

export type ThemeMode = 'dark' | 'light';
const STORAGE_KEY = 'pq.theme';
const HEX = /^#[0-9a-f]{6}$/i;

/** Dark/light theme with a circular reveal from the clicked control, and company branding (EF-43). */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  readonly mode = signal<ThemeMode>(this.read());

  constructor() {
    effect(() => {
      const root = this.document.documentElement;
      if (!root.dataset) return; // prerendering: the theme of the visitor is not known yet
      root.dataset['theme'] = this.mode();
      this.document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', this.mode() === 'dark' ? '#0E0F1A' : '#F6F6FB');
    });
  }

  toggle(origin?: { x: number; y: number }): void {
    this.set(this.mode() === 'dark' ? 'light' : 'dark', origin);
  }

  /** Switches to the given theme (kept on this device), revealed from the clicked control. */
  set(next: ThemeMode, origin?: { x: number; y: number }): void {
    if (next === this.mode()) return;
    const apply = () => {
      this.mode.set(next);
      this.document.documentElement.dataset['theme'] = next;
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* not persisted */
      }
    };
    const doc = this.document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
    };
    if (!doc.startViewTransition || this.motion.reduced() || !origin) {
      apply();
      return;
    }
    const { x, y } = origin;
    const view = this.document.defaultView;
    const radius = Math.hypot(
      Math.max(x, (view?.innerWidth ?? 0) - x),
      Math.max(y, (view?.innerHeight ?? 0) - y),
    );
    const root = this.document.documentElement;
    root.dataset['themeSwitch'] = '';
    const transition = doc.startViewTransition(apply);
    void transition.finished.finally(() => delete root.dataset['themeSwitch']);
    transition.ready.then(() => {
      this.document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: 400,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    });
  }

  /** Applies the company's colours to the design tokens; invalid values are ignored. */
  applyBranding(primary?: string | null, highlight?: string | null): void {
    const style = this.document.documentElement.style;
    this.brand(style, '--pq-accent', '--pq-accent-contrast', primary);
    this.brand(style, '--pq-highlight-solid', '--pq-highlight-contrast', highlight);
  }

  /** A colour and the text written on it: white or night, whichever is easier to read. */
  private brand(
    style: CSSStyleDeclaration,
    name: string,
    contrast: string,
    value?: string | null,
  ): void {
    if (value && HEX.test(value)) {
      style.setProperty(name, value);
      style.setProperty(contrast, luminance(value) > 0.3 ? '#0E0F1A' : '#FFFFFF');
    } else {
      style.removeProperty(name);
      style.removeProperty(contrast);
    }
  }

  private read(): ThemeMode {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') return stored;
    } catch {
      /* default below */
    }
    return 'dark';
  }
}

/** Relative luminance of a #rrggbb colour (WCAG 2). */
function luminance(hex: string): number {
  const channel = (at: number) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
