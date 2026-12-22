import { TestBed } from '@angular/core/testing';
import { Meta } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { Session } from '../../core/auth/session';

import { NotFoundPage } from './not-found-page';

function render(user: object | null, roles: string[] = [], embedded = false) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: Session,
        useValue: {
          user: () => user,
          isSuperadmin: () => roles.includes('superadmin'),
          hasRole: (...wanted: string[]) => wanted.some((r) => roles.includes(r)),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(NotFoundPage);
  fixture.componentRef.setInput('embedded', embedded);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const links = [...el.querySelectorAll('.actions a')].map((a) => a.getAttribute('href'));
  return { fixture, el, links };
}

describe('NotFoundPage', () => {
  it('sends a visitor to the home page or the login page', () => {
    const { el, links } = render(null);
    expect(el.querySelector('h1')?.textContent).toContain('n’existe pas');
    expect(links).toEqual(['/', '/connexion']);
  });

  it('sends each signed-in person back to their own space', () => {
    expect(render({}, ['owner']).links).toEqual(['/app/tableau-de-bord']);
    TestBed.resetTestingModule();
    expect(render({}, ['agent']).links).toEqual(['/agent']);
    TestBed.resetTestingModule();
    expect(render({}, ['superadmin']).links).toEqual(['/plateforme']);
  });

  it('keeps only the message inside a space, which has its own header and main', () => {
    const { el } = render({}, ['owner'], true);
    expect(el.querySelector('header')).toBeNull();
    expect(el.querySelector('[role="main"]')).toBeNull();
  });

  it('is hidden from search engines only while it is shown', () => {
    const { fixture } = render(null);
    const meta = TestBed.inject(Meta);
    expect(meta.getTag('name="robots"')?.content).toBe('noindex');
    fixture.destroy();
    expect(meta.getTag('name="robots"')).toBeNull();
  });
});
