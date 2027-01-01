import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { ANALYTICS_ID, Analytics } from './analytics';
import { track } from './track';

@Component({ template: '<a href="/inscription" (click)="$event.preventDefault()">Créer</a>' })
class Page {}

const seo = { path: 'tarifs', title: 'Tarifs', description: '', label: '', updated: '' };
const view = window as unknown as Record<string, unknown> & { dataLayer?: IArguments[] };
const sent = () => (view.dataLayer ?? []).map((entry) => [...entry]);
const events = () =>
  sent()
    .filter(([kind]) => kind === 'event')
    .map(([, name]) => name);
const script = () => document.head.querySelector('script[src*="googletagmanager"]');

async function open(url: string, id = 'G-TEST') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'tarifs', component: Page, data: { seo } },
        { path: 'app', component: Page },
        { path: 'inscription/confirmer/:code', component: Page },
      ]),
      { provide: ANALYTICS_ID, useValue: id },
    ],
  });
  const analytics = TestBed.inject(Analytics);
  analytics.start();
  return { analytics, harness: await RouterTestingHarness.create(url) };
}

describe('Analytics', () => {
  beforeEach(() => {
    localStorage.clear();
    delete view.dataLayer;
    script()?.remove();
  });

  it('does nothing without a measurement ID', async () => {
    const { analytics } = await open('/tarifs', '');
    expect(analytics.asking()).toBe(false);
    expect(script()).toBeNull();
  });

  it('loads nothing before the agreement, nor after a refusal', async () => {
    const { analytics } = await open('/tarifs');
    expect(analytics.asking()).toBe(true);
    track('sign_up');
    expect(script()).toBeNull();
    analytics.answer('no');
    expect(analytics.asking()).toBe(false);
    expect(script()).toBeNull();
    expect(view.dataLayer).toBeUndefined();
  });

  it('measures the public pages and the ways in once accepted', async () => {
    const { analytics, harness } = await open('/tarifs?utm_source=linkedin&email=a@b.ci');
    analytics.answer('yes');
    harness.routeNativeElement?.querySelector('a')?.click();
    expect(script()).not.toBeNull();
    expect(events()).toEqual(['page_view', 'pricing_view', 'create_company_click']);
    expect(JSON.stringify(sent())).not.toContain('a@b.ci');
  });

  it('never measures a space, and asks nothing there', async () => {
    const { analytics, harness } = await open('/tarifs');
    analytics.answer('yes');
    const before = events().length;
    await harness.navigateByUrl('/app');
    track('generate_lead');
    expect(events().length).toBe(before);
    expect(view['ga-disable-G-TEST']).toBe(true);
    analytics.askAgain();
    expect(analytics.asking()).toBe(false);
  });

  it('counts a finished sign-up without the code of its address', async () => {
    const { analytics } = await open('/inscription/confirmer/SECRET');
    analytics.answer('yes');
    track('sign_up');
    expect(events()).toEqual(['page_view', 'sign_up']);
    expect(JSON.stringify(sent())).not.toContain('SECRET');
  });
});
