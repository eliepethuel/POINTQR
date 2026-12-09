import type { Offer } from '../api/models/offer';

/** Functions of the offers (spec §11.2), as the API names them. */
export const FEATURE_LABELS: Record<string, string> = {
  full_history: 'Historique complet',
  excel_import: 'Import Excel des agents',
  full_reports: 'Rapports complets (ponctualité, PDF, Excel)',
  multisite: 'Suivi multisites',
  scheduled_reports: 'Rapports programmés par e-mail',
  branding: 'Logo et couleurs',
  advanced_stats: 'Statistiques avancées',
  deployment_support: 'Accompagnement au déploiement',
};

export const RESOURCE_LABELS: Record<string, string> = {
  agents: 'agents actifs',
  sites: 'sites',
  admins: 'administrateurs secondaires',
};

export const STATUS_LABELS: Record<string, string> = {
  trial: 'Essai',
  active: 'Actif',
  grace: 'Période de grâce',
  read_only: 'Lecture seule',
  none: 'Sans abonnement',
  cancelled: 'Résilié',
};

const FCFA = new Intl.NumberFormat('fr-FR');

export function fcfa(amount: number | null | undefined): string {
  return amount == null ? '—' : `${FCFA.format(amount)} FCFA`;
}

/** « 9 900 FCFA / mois », « 70 000 FCFA / année scolaire », « Sur devis », « Gratuit ». */
export function priceOf(offer: Offer): string {
  if (offer.is_free) return '0 FCFA';
  if (offer.on_quote) return 'Sur devis';
  if (offer.range === 'education') return `${fcfa(offer.annual_price)} / année scolaire`;
  return `${fcfa(offer.monthly_price)} / mois`;
}

/** « 25 agents · 2 sites · 1 admin. », or « Capacités sur contrat ». */
export function capacityOf(offer: Offer): string {
  const { max_agents: a, max_sites: s, max_admins: m } = offer;
  if (a == null && s == null && m == null) return 'Capacités sur contrat';
  const plural = (n: number | null | undefined, word: string): string =>
    n == null ? `${word}s sur contrat` : `${n} ${word}${n > 1 ? 's' : ''}`;
  return [plural(a, 'agent'), plural(s, 'site'), `${limitOf(m)} admin.`].join(' · ');
}

export function limitOf(value: number | null | undefined): string {
  return value == null ? 'sur contrat' : String(value);
}
