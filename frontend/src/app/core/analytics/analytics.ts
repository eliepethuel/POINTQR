import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';

import { SITE_URL } from '../seo/seo';
import { seoOf } from '../seo/seo-strategy';
import { MEASUREMENT_ID } from './config';
import { TRACK_EVENT } from './track';

export const ANALYTICS_ID = new InjectionToken<string>('measurement id', {
  factory: () => MEASUREMENT_ID,
});

const STORAGE_KEY = 'pq.audience';
/** The visitor is asked again after six months. */
const VALID_MS = 182 * 24 * 3600 * 1000;
/** End of the sign-up, opened from an e-mail: measured without the code of its address. */
const SIGNUP_CONFIRM = '/inscription/confirmer';
const CAMPAIGN = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

type Choice = 'yes' | 'no';
type GtagWindow = Window & { dataLayer?: unknown[] } & Record<string, unknown>;

/**
 * Audience of the public pages (GA4), only after the visitor's agreement. Never in the spaces of
 * the companies, never an address holding a code, never a name, an e-mail or an advertising signal.
 */
@Injectable({ providedIn: 'root' })
export class Analytics {
  private readonly id = inject(ANALYTICS_ID);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly window = this.document.defaultView as GtagWindow | null;

  readonly enabled = this.id !== '';
  private readonly choice = signal<Choice | null>(this.read());
  private readonly page = signal<string | null>(null);
  /** The question is asked on the public pages only: an employee who clocks in never sees it. */
  readonly asking = computed(() => this.enabled && this.choice() === null && this.page() !== null);
  private loaded = false;
  private previous = '';

  /** Called once the application is there: the first page may already be open. */
  start(): void {
    if (!this.enabled || !this.window) return;
    if (this.router.navigated) this.visit();
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof NavigationEnd) this.visit();
    });
    const listening = new AbortController();
    this.destroyRef.onDestroy(() => listening.abort());
    const { signal } = listening;
    this.document.addEventListener(
      TRACK_EVENT,
      (event) => this.send((event as CustomEvent<string>).detail),
      { signal },
    );
    this.document.addEventListener('click', (event) => this.click(event), {
      capture: true,
      signal,
    });
  }

  answer(choice: Choice): void {
    this.choice.set(choice);
    try {
      localStorage.setItem(STORAGE_KEY, `${choice}:${Date.now()}`);
    } catch {
      /* asked again at the next visit */
    }
    if (choice === 'yes') this.view();
    else this.forget();
  }

  /** « Mesure d'audience », at the foot of the pages: the choice can always be changed. */
  askAgain(): void {
    this.choice.set(null);
    this.forget();
  }

  private visit(): void {
    const path = this.router.url.split(/[?#]/)[0] ?? '/';
    const confirm = path.startsWith(SIGNUP_CONFIRM);
    const isPublic = seoOf(this.router.routerState.snapshot.root) !== null;
    this.page.set(isPublic ? path : confirm ? SIGNUP_CONFIRM : null);
    if (this.window) this.window[`ga-disable-${this.id}`] = this.page() === null;
    this.view();
  }

  private view(): void {
    const page = this.page();
    if (page === null || this.choice() !== 'yes') return;
    this.load();
    const query = new URLSearchParams(this.window?.location.search);
    const campaign = new URLSearchParams(
      CAMPAIGN.flatMap((key) => (query.has(key) ? [[key, query.get(key) ?? '']] : [])),
    ).toString();
    const location = SITE_URL + page + (campaign && `?${campaign}`);
    // Set for every event to come, so that none of them carries the real address.
    this.gtag('set', {
      page_location: location,
      page_referrer: this.previous || originOf(this.document.referrer),
      page_title: page === SIGNUP_CONFIRM ? 'Confirmation' : this.document.title,
    });
    this.previous = SITE_URL + page;
    this.send('page_view');
    if (page === '/tarifs') this.send('pricing_view');
  }

  /** The two ways in, wherever they are shown. */
  private click(event: Event): void {
    const href = (event.target as Element | null)?.closest?.('a')?.getAttribute('href') ?? '';
    if (/^\/inscription([?#]|$)/.test(href)) this.send('create_company_click');
    else if (/^\/contact\?(.*&)?sujet=demo/.test(href)) this.send('demo_request_click');
  }

  private send(name: string): void {
    if (this.choice() === 'yes' && this.page() !== null && this.loaded) this.gtag('event', name);
  }

  private load(): void {
    if (this.loaded) return;
    this.loaded = true;
    this.gtag('consent', 'default', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'granted',
    });
    this.gtag('js', new Date());
    this.gtag('config', this.id, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = this.document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${this.id}`;
    this.document.head.appendChild(script);
  }

  private gtag(..._args: unknown[]): void {
    if (!this.window) return;
    this.window.dataLayer ??= [];
    // Google reads `arguments` objects only, not arrays.
    // eslint-disable-next-line prefer-rest-params
    this.window.dataLayer.push(arguments);
  }

  /** Nothing leaves any more, and the cookies already there are deleted. */
  private forget(): void {
    if (!this.loaded || !this.window) return;
    this.window[`ga-disable-${this.id}`] = true;
    for (const cookie of this.document.cookie.split('; ')) {
      const name = cookie.split('=')[0] ?? '';
      if (!name.startsWith('_ga')) continue;
      for (const domain of ['', `; domain=${location.hostname}`, `; domain=.${location.hostname}`])
        this.document.cookie = `${name}=; path=/; max-age=0${domain}`;
    }
  }

  private read(): Choice | null {
    try {
      const [choice, at] = (localStorage.getItem(STORAGE_KEY) ?? '').split(':');
      const fresh = Date.now() - Number(at) < VALID_MS;
      return fresh && (choice === 'yes' || choice === 'no') ? choice : null;
    } catch {
      return null;
    }
  }
}

/** The site a visitor comes from, without the page: its address may hold personal data. */
function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}
