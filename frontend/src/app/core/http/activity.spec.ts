import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Activity, ButtonFeedback, activityInterceptor } from './activity';

describe('ButtonFeedback', () => {
  it('shows a disabled button at work only while its request runs', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([activityInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(ButtonFeedback);
    const button = document.createElement('button');
    button.className = 'pq-btn';
    button.addEventListener('click', () => {
      button.disabled = true;
      TestBed.inject(HttpClient).get('/x').subscribe();
    });
    document.body.append(button);

    TestBed.tick();
    button.click();
    await new Promise((done) => setTimeout(done));
    expect(TestBed.inject(Activity).pending()).toBe(1);
    expect(button.getAttribute('aria-busy')).toBe('true');

    // Still disabled (an emptied form), but nothing runs any more: no wheel.
    TestBed.inject(HttpTestingController).expectOne('/x').flush({});
    TestBed.tick();
    expect(button.hasAttribute('aria-busy')).toBe(false);
    button.remove();
  });
});
