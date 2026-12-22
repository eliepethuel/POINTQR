import {
  LucideActivity,
  LucideBadgePercent,
  LucideBookOpen,
  LucideBuilding2,
  LucideCircleUser,
  LucideCalendarClock,
  LucideChartColumn,
  LucideClipboardCheck,
  LucideCreditCard,
  LucideFileText,
  LucideGauge,
  LucideGlobe,
  LucideLayoutDashboard,
  LucideLifeBuoy,
  LucideMapPin,
  LucideMegaphone,
  LucideMessageCircle,
  LucideMonitorSmartphone,
  LucideNetwork,
  LucideReceipt,
  LucideRefreshCw,
  LucideScanLine,
  LucideSettings,
  LucideShieldCheck,
  LucideSmartphone,
  LucideTags,
  LucideTimer,
  LucideUserCog,
  LucideUserPlus,
  LucideUsers,
  LucideWallet,
} from '@lucide/angular';

import type { Role } from '../../core/auth/session';

export interface NavItem {
  readonly label: string;
  /** Shorter name for the bottom bar of phones. */
  readonly short?: string;
  readonly path: string;
  readonly icon: unknown;
  /** Empty = every authenticated company user. */
  readonly roles: readonly Role[];
  readonly section:
    | 'pilotage'
    | 'commercial'
    | 'finance'
    | 'plateforme'
    | 'suivi'
    | 'organisation'
    | 'administration'
    | 'aide';
  /** PointQR team only: the editor roles that see the entry (EF-49). Empty = every role. */
  readonly platformRoles?: readonly string[];
  /** Active only on this exact path (a home page whose children have their own entries). */
  readonly exact?: boolean;
}

const STAFF: Role[] = ['owner', 'admin'];

export const NAV: readonly NavItem[] = [
  {
    label: 'Tableau de bord',
    path: '/app/tableau-de-bord',
    short: 'Accueil',
    icon: LucideGauge,
    roles: STAFF,
    section: 'suivi',
  },
  { label: 'Pointages', path: '/app/pointages', icon: LucideTimer, roles: STAFF, section: 'suivi' },
  {
    label: 'Mon pointage',
    path: '/agent',
    short: 'Pointer',
    icon: LucideScanLine,
    roles: ['agent'],
    section: 'suivi',
  },
  {
    label: 'Demandes',
    path: '/app/demandes',
    icon: LucideClipboardCheck,
    roles: [],
    section: 'suivi',
  },
  {
    label: 'Rapports',
    path: '/app/rapports',
    icon: LucideChartColumn,
    roles: ['owner', 'admin'],
    section: 'suivi',
  },
  {
    label: 'Agents',
    path: '/app/agents',
    icon: LucideUsers,
    roles: STAFF,
    section: 'organisation',
  },
  {
    label: 'Organigramme',
    path: '/app/organisation',
    icon: LucideNetwork,
    roles: STAFF,
    section: 'organisation',
  },
  {
    label: 'Adhésions',
    path: '/app/adhesions',
    icon: LucideUserPlus,
    roles: STAFF,
    section: 'organisation',
  },
  { label: 'Sites', path: '/app/sites', icon: LucideMapPin, roles: STAFF, section: 'organisation' },
  {
    label: 'Horaires',
    path: '/app/horaires',
    icon: LucideCalendarClock,
    roles: ['owner', 'admin'],
    section: 'organisation',
  },
  {
    label: 'Bornes',
    path: '/app/bornes',
    icon: LucideMonitorSmartphone,
    roles: ['owner', 'admin'],
    section: 'administration',
  },
  {
    label: 'Téléphones',
    path: '/app/telephones',
    icon: LucideSmartphone,
    roles: ['owner', 'admin'],
    section: 'administration',
  },
  {
    label: 'Utilisateurs',
    path: '/app/utilisateurs',
    icon: LucideUserCog,
    roles: ['owner', 'admin'],
    section: 'administration',
  },
  {
    label: 'Abonnement',
    path: '/app/abonnement',
    icon: LucideCreditCard,
    roles: STAFF,
    section: 'administration',
  },
  {
    label: 'Paramètres',
    path: '/app/parametres',
    icon: LucideSettings,
    roles: [],
    section: 'administration',
  },
  {
    label: 'Guides',
    path: '/app/guides',
    icon: LucideBookOpen,
    roles: [],
    section: 'aide',
  },
  {
    label: 'Aide',
    path: '/app/aide',
    icon: LucideLifeBuoy,
    roles: STAFF,
    section: 'aide',
  },
  {
    label: 'Assistance PointQR',
    path: '/app/assistance',
    icon: LucideMessageCircle,
    roles: STAFF,
    section: 'aide',
  },
  {
    label: 'Mon historique',
    path: '/app/mon-historique',
    short: 'Historique',
    icon: LucideFileText,
    roles: ['agent'],
    section: 'suivi',
  },
];

const SUPPORT = ['superadmin', 'support'];
const FINANCE = ['superadmin', 'finance'];
const SUPERADMIN = ['superadmin'];
const TECH = ['superadmin', 'tech'];
const AUDIT = ['superadmin', 'auditor'];
const FINANCE_AUDIT = ['superadmin', 'finance', 'auditor'];
const SUPPORT_AUDIT = ['superadmin', 'support', 'auditor'];

/** PointQR Control Center (the PointQR team), each entry for the roles whose job it is. */
export const PLATFORM_NAV: readonly NavItem[] = [
  {
    label: "Vue d'ensemble",
    path: '/plateforme',
    short: 'Accueil',
    icon: LucideLayoutDashboard,
    roles: [],
    section: 'pilotage',
    exact: true,
  },
  {
    label: 'Statistiques & analyses',
    path: '/plateforme/analyses',
    icon: LucideChartColumn,
    roles: [],
    section: 'pilotage',
    platformRoles: FINANCE_AUDIT,
  },
  {
    label: 'Entreprises',
    path: '/plateforme/entreprises',
    icon: LucideBuilding2,
    roles: [],
    section: 'commercial',
  },
  {
    label: 'Utilisateurs & accès',
    path: '/plateforme/utilisateurs',
    icon: LucideUserCog,
    roles: [],
    section: 'commercial',
    platformRoles: SUPPORT,
  },
  {
    label: 'Offres',
    path: '/plateforme/offres',
    icon: LucideTags,
    roles: [],
    section: 'commercial',
    platformRoles: SUPERADMIN,
  },
  {
    label: 'Promotions & partenaires',
    path: '/plateforme/promotions',
    icon: LucideBadgePercent,
    roles: [],
    section: 'commercial',
    platformRoles: FINANCE_AUDIT,
  },
  {
    label: 'Support',
    path: '/plateforme/support',
    icon: LucideLifeBuoy,
    roles: [],
    section: 'commercial',
    platformRoles: SUPPORT_AUDIT,
  },
  {
    label: 'Paiements',
    path: '/plateforme/paiements',
    icon: LucideWallet,
    roles: [],
    section: 'finance',
    platformRoles: FINANCE,
  },
  {
    label: 'Facturation',
    path: '/plateforme/factures',
    icon: LucideReceipt,
    roles: [],
    section: 'finance',
    platformRoles: FINANCE,
  },
  {
    label: 'Renouvellements',
    path: '/plateforme/renouvellements',
    icon: LucideRefreshCw,
    roles: [],
    section: 'finance',
    platformRoles: FINANCE,
  },
  {
    label: 'Surveillance technique',
    path: '/plateforme/technique',
    icon: LucideActivity,
    roles: [],
    section: 'plateforme',
    platformRoles: TECH,
  },
  {
    label: 'Communication',
    path: '/plateforme/communication',
    icon: LucideMegaphone,
    roles: [],
    section: 'plateforme',
  },
  {
    label: 'Site public',
    path: '/plateforme/site',
    icon: LucideGlobe,
    roles: [],
    section: 'plateforme',
    platformRoles: SUPERADMIN,
  },
  {
    label: 'Équipe PointQR',
    path: '/plateforme/equipe',
    icon: LucideUsers,
    roles: [],
    section: 'administration',
    platformRoles: SUPERADMIN,
  },
  {
    label: 'Journal & traçabilité',
    path: '/plateforme/journal',
    icon: LucideShieldCheck,
    roles: [],
    section: 'administration',
    platformRoles: AUDIT,
  },
  {
    label: 'Paramètres plateforme',
    path: '/plateforme/parametres',
    icon: LucideSettings,
    roles: [],
    section: 'administration',
  },
  {
    label: 'Mon profil',
    path: '/plateforme/profil',
    icon: LucideCircleUser,
    roles: [],
    section: 'administration',
  },
];

export const SECTION_LABELS: Record<NavItem['section'], string> = {
  pilotage: 'Pilotage',
  commercial: 'Commercial',
  finance: 'Finance',
  plateforme: 'Plateforme',
  suivi: 'Suivi',
  organisation: 'Organisation',
  administration: 'Administration',
  aide: 'Aide',
};

/** Daily pages for the bottom bar of phones, in order; each account sees the first it may open. */
export const QUICK_PATHS: readonly string[] = [
  '/app/tableau-de-bord',
  '/app/pointages',
  '/agent',
  '/app/demandes',
  '/app/agents',
  '/app/mon-historique',
  '/app/parametres',
  '/plateforme',
  '/plateforme/entreprises',
  '/plateforme/support',
  '/plateforme/paiements',
  '/plateforme/technique',
  '/plateforme/analyses',
  '/plateforme/communication',
];
