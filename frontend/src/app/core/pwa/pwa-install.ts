import { Injectable, computed, signal } from '@angular/core';

/** The event Chrome and Edge fire when the app can be installed (not in the DOM typings yet). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallPlatform = 'ios' | 'android' | 'desktop';

export function platformOf(userAgent: string, maxTouchPoints: number): InstallPlatform {
  // iPadOS 13+ reports a Mac user agent: a Mac with a touch screen is an iPad.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return 'ios';
  }
  return /Android/.test(userAgent) ? 'android' : 'desktop';
}

/**
 * Installing the web app on a phone or a computer (PWA, no store). Android and desktop Chrome hand
 * us an install prompt; Safari on iPhone never does, so the agent is sent to the illustrated guide.
 */
@Injectable({ providedIn: 'root' })
export class PwaInstall {
  readonly platform = platformOf(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  readonly installed = signal(PwaInstall.runsInstalled());
  private readonly prompt = signal<InstallPromptEvent | null>(null);
  /** The browser can show its own install dialog right now. */
  readonly canPrompt = computed(() => !this.installed() && this.prompt() !== null);
  /** Show an « Installer l'application » entry: a dialog, or the guide on iPhone. */
  readonly offer = computed(
    () => !this.installed() && (this.canPrompt() || this.platform === 'ios'),
  );

  constructor() {
    if (typeof window === 'undefined') return; // prerendering
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.prompt.set(event as InstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => {
      this.prompt.set(null);
      this.installed.set(true);
    });
  }

  /** Opens the browser's install dialog; false when there is none (iPhone, already installed). */
  async install(): Promise<boolean> {
    const event = this.prompt();
    if (!event) return false;
    await event.prompt();
    const { outcome } = await event.userChoice;
    this.prompt.set(null);
    if (outcome === 'accepted') this.installed.set(true);
    return outcome === 'accepted';
  }

  private static runsInstalled(): boolean {
    if (typeof window === 'undefined') return false;
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    return standalone || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  }
}
