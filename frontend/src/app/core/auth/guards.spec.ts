import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { authGuard, guestGuard, roleGuard, superadminGuard } from './guards';

@Component({ template: '' })
class Page {}

/** The session is still being restored when the first page is asked for. */
describe('Guards at start-up', () => {
  let router: Router;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'public', component: Page },
          { path: 'connexion', component: Page, canActivate: [guestGuard] },
          {
            path: 'agent',
            component: Page,
            canActivate: [authGuard, roleGuard],
            data: { roles: ['agent'] },
          },
          { path: 'plateforme', component: Page, canActivate: [authGuard, superadminGuard] },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
  });

  const open = async (url: string, user: object | null) => {
    const done = router.navigateByUrl(url);
    await vi.waitFor(() => {
      const refresh = http.expectOne((r) => r.url.endsWith('/auth/refresh/'));
      if (user) refresh.flush({ step: 'authenticated', access: 'token', user });
      else refresh.flush(null, { status: 401, statusText: 'Unauthorized' });
    });
    await done;
    return router.url;
  };

  it('opens a public page without waiting for the session', async () => {
    await router.navigateByUrl('/public');
    expect(router.url).toBe('/public');
  });

  it('lets every guard of a route see the restored session', async () => {
    expect(await open('/plateforme', { roles: [], is_superadmin: true })).toBe('/plateforme');
  });

  it('opens the space of a signed-in agent, not the login page', async () => {
    expect(await open('/connexion', { roles: ['agent'], is_superadmin: false })).toBe('/agent');
  });

  it('sends a visitor without a session to the login page', async () => {
    expect(await open('/agent', null)).toBe('/connexion?suite=%2Fagent');
  });
});
