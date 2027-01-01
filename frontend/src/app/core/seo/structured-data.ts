import { OFFERS_SNAPSHOT } from '../../site/offers-snapshot';
import { SHARE_IMAGE, SITE_NAME, SITE_URL, SOCIAL, type Seo, urlOf } from './seo';

// JSON-LD of the public pages (build time only). Facts of the product and nothing else: no
// rating, no review, no number of customers, no street address.

const ORGANIZATION = `${SITE_URL}/#organization`;
const WEBSITE = `${SITE_URL}/#website`;
const SOFTWARE = `${SITE_URL}/#software`;
const DESCRIPTION =
  'PointQR est un logiciel en ligne de pointage et de gestion des présences du personnel par QR code, conçu à Abidjan.';

function organization(): object {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION,
    name: SITE_NAME,
    url: urlOf(''),
    logo: {
      '@type': 'ImageObject',
      url: `${SITE_URL}/icons/icon-512.png`,
      width: 512,
      height: 512,
    },
    description: DESCRIPTION,
    address: { '@type': 'PostalAddress', addressLocality: 'Abidjan', addressCountry: 'CI' },
    areaServed: { '@type': 'Country', name: 'Côte d’Ivoire' },
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      url: urlOf('contact'),
      availableLanguage: 'fr',
    },
    sameAs: SOCIAL.map((s) => s.url),
  };
}

function website(): object {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE,
    name: SITE_NAME,
    url: urlOf(''),
    inLanguage: 'fr',
    publisher: { '@id': ORGANIZATION },
  };
}

function software(): object {
  const prices = OFFERS_SNAPSHOT.flatMap((o) =>
    o.range === 'general' && !o.on_quote && o.monthly_price != null ? [o.monthly_price] : [],
  );
  return {
    '@type': 'SoftwareApplication',
    '@id': SOFTWARE,
    name: SITE_NAME,
    url: urlOf(''),
    description: DESCRIPTION,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'Gestion des présences',
    operatingSystem: 'Web, Android, iOS, Windows, macOS',
    inLanguage: 'fr',
    image: SITE_URL + SHARE_IMAGE,
    publisher: { '@id': ORGANIZATION },
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'XOF',
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: prices.length,
      url: urlOf('tarifs'),
    },
  };
}

function breadcrumb(seo: Seo): object {
  const trail = [{ name: 'Accueil', path: '' }];
  if (seo.published) trail.push({ name: 'Blog', path: 'blog' });
  trail.push({ name: seo.label, path: seo.path });
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((step, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: step.name,
      item: urlOf(step.path),
    })),
  };
}

function article(seo: Seo): object {
  return {
    '@type': 'BlogPosting',
    headline: seo.label,
    description: seo.description,
    image: SITE_URL + (seo.image ?? SHARE_IMAGE),
    datePublished: seo.published,
    dateModified: seo.updated,
    inLanguage: 'fr',
    mainEntityOfPage: urlOf(seo.path),
    author: { '@id': ORGANIZATION },
    publisher: { '@id': ORGANIZATION },
  };
}

/** Pages that present the product itself. */
const PRODUCT = new Set(['', 'logiciel-de-pointage', 'fonctionnalites', 'tarifs']);

export function structuredData(seo: Seo): object {
  const graph = [organization()];
  if (seo.path === '') graph.push(website());
  if (PRODUCT.has(seo.path)) graph.push(software());
  if (seo.path !== '') graph.push(breadcrumb(seo));
  if (seo.published) graph.push(article(seo));
  return { '@context': 'https://schema.org', '@graph': graph };
}
