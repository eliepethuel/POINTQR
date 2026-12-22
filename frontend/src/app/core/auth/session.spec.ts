import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Session } from './session';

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
});
