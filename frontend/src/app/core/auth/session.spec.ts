import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RESTORE_WAIT_MS, Session } from './session';

describe('Session: silent refresh', () => {
  let session: Session;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    session = TestBed.inject(Session);
    http = TestBed.inject(HttpTestingController);
  });

  const request = () => http.expectOne((r) => r.url.endsWith('/auth/refresh/'));

  it('tells a missing network from a closed session', async () => {
    let done = session.refresh();
    request().error(new ProgressEvent('error'));
    expect(await done).toBe(false);
    expect(session.unreachable()).toBe(true);

    done = session.refresh();
    request().flush({ detail: 'no session' }, { status: 401, statusText: 'Unauthorized' });
    expect(await done).toBe(false);
    expect(session.unreachable()).toBe(false);
  });

  it('sees the service worker answering in place of the server', async () => {
    const done = session.refresh();
    request().flush(null, { status: 504, statusText: 'Gateway Timeout' });
    expect(await done).toBe(false);
    expect(session.unreachable()).toBe(true);
  });

  const signedIn = (username: string) => ({
    step: 'authenticated',
    access: `token-${username}`,
    user: { username, roles: ['agent'], is_superadmin: false },
  });

  it('stops waiting for a silent server at start-up, and still takes a late answer', async () => {
    vi.useFakeTimers();
    try {
      let restored = false;
      void session.restore().then(() => (restored = true));
      const pending = request();
      await vi.advanceTimersByTimeAsync(RESTORE_WAIT_MS - 1);
      expect(restored).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(restored).toBe(true);
      expect(session.unreachable()).toBe(true);
      expect(pending.cancelled).toBe(false);

      pending.flush(signedIn('awa'));
      await vi.advanceTimersByTimeAsync(0);
      expect(session.isAuthenticated()).toBe(true);
      expect(session.unreachable()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('restores once, however many guards ask', async () => {
    const all = Promise.all([session.restore(), session.restore()]);
    request().flush(signedIn('awa'));
    await all;
    await session.restore();
    http.verify();
    expect(session.isAuthenticated()).toBe(true);
  });

  it.each(['refused', 'accepted'])(
    'keeps a new sign-in when an older refresh is %s',
    async (end) => {
      const refresh = session.refresh();
      const old = request();
      const login = session.login('ACME', 'koffi', 'secret');
      http.expectOne((r) => r.url.endsWith('/auth/login/')).flush(signedIn('koffi'));
      await login;
      if (end === 'accepted') old.flush(signedIn('awa'));
      else old.flush(null, { status: 401, statusText: 'Unauthorized' });
      expect(await refresh).toBe(true);
      expect(session.token()).toBe('token-koffi');
    },
  );
});
