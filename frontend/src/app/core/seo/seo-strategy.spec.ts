import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import type { Seo } from './seo';
import { STRUCTURED_DATA, SeoStrategy } from './seo-strategy';
import { structuredData } from './structured-data';

@Component({ template: '' })
class Page {}

const PAGE: Seo = {
  path: 'tarifs',
  title: 'Tarifs | PointQR',
  description: 'Les prix.',
  label: 'Tarifs',
  updated: '2027-01-01',
};

const meta = (name: string) =>
  document.head
    .querySelector(`meta[name="${name}"], meta[property="${name}"]`)
    ?.getAttribute('content');
const canonical = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute('href');

async function open(url: string, building = false) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'tarifs', component: Page, data: { seo: PAGE } },
        { path: 'connexion', component: Page, title: 'Connexion · PointQR' },
      ]),
      { provide: TitleStrategy, useExisting: SeoStrategy },
      ...(building ? [{ provide: STRUCTURED_DATA, useValue: structuredData }] : []),
    ],
  });
  return RouterTestingHarness.create(url);
}

describe('SeoStrategy', () => {
  beforeEach(() => (document.head.innerHTML = '<meta name="robots" content="noindex">'));

  it('opens a public page to the search engines', async () => {
    await open('/tarifs');
    expect(document.title).toBe('Tarifs | PointQR');
    expect(meta('robots')).toContain('index, follow');
    expect(meta('description')).toBe('Les prix.');
    expect(meta('og:url')).toBe('https://pointqr.tech/tarifs');
    expect(canonical()).toBe('https://pointqr.tech/tarifs');
  });

  it('keeps any other page out, whatever page came before', async () => {
    const harness = await open('/tarifs');
    await harness.navigateByUrl('/connexion');
    expect(document.title).toBe('Connexion · PointQR');
    expect(meta('robots')).toBe('noindex');
    expect(canonical()).toBeUndefined();
  });

  it('writes the structured data while the pages are built only', async () => {
    await open('/tarifs');
    expect(document.getElementById('pq-schema')).toBeNull();
    TestBed.resetTestingModule();
    await open('/tarifs', true);
    const data = JSON.parse(document.getElementById('pq-schema')?.textContent ?? '');
    const types = data['@graph'].map((node: Record<string, unknown>) => node['@type']);
    expect(types).toEqual(['Organization', 'SoftwareApplication', 'BreadcrumbList']);
  });
});
