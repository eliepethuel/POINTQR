import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withNavigationErrorHandler } from '@angular/router';

import { LoadFailure, LoadFailurePanel } from './load-failure';

@Component({ template: '' })
class Page {}

describe('LoadFailure', () => {
  let router: Router;
  let panel: () => HTMLElement | null;

  beforeEach(() => {
    const splash = document.createElement('div');
    splash.id = 'boot';
    document.body.append(splash);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'ok', component: Page },
            { path: 'lost', loadComponent: () => Promise.reject(new TypeError('import failed')) },
          ],
          withNavigationErrorHandler((error) => inject(LoadFailure).report(error)),
        ),
      ],
    });
    router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(LoadFailurePanel);
    panel = () => {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('[role=alert]');
    };
  });

  afterEach(() => document.getElementById('boot')?.remove());

  it('explains a page that did not load instead of leaving the screen empty', async () => {
    expect(panel()).toBeNull();
    await router.navigateByUrl('/lost').catch(() => undefined);
    expect(panel()?.textContent).toContain('La page n’a pas pu se charger');
    expect(TestBed.inject(LoadFailure).url()).toBe('/lost');
    expect(document.getElementById('boot')).toBeNull();
  });

  it('keeps the logo until the first page is there, and forgets the failure after it', async () => {
    expect(document.getElementById('boot')).not.toBeNull();
    await router.navigateByUrl('/lost').catch(() => undefined);
    await router.navigateByUrl('/ok');
    expect(panel()).toBeNull();
    expect(document.getElementById('boot')).toBeNull();
  });
});
