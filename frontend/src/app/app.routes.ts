import type { Route, Routes } from '@angular/router';

import type { PageContent } from './site/page-content';
import { PAGES, type PageKey } from './site/pages';
import {
  authGuard,
  guestGuard,
  platformRoleGuard,
  roleGuard,
  setupGuard,
  superadminGuard,
} from './core/auth/guards';

const STAFF = ['owner', 'admin'];
const PLATFORM_ALL = ['superadmin', 'support', 'finance', 'tech', 'auditor'];
const PLATFORM_ADMIN = ['superadmin'];
const PLATFORM_SUPPORT = ['superadmin', 'support'];
const PLATFORM_FINANCE = ['superadmin', 'finance'];

/** A public page made of its words (site/content), in its own file. */
const contentPage = (page: PageKey, content: () => Promise<{ CONTENT: PageContent }>): Route => ({
  path: PAGES[page].path,
  data: { seo: PAGES[page] },
  resolve: { content: () => content().then((m) => m.CONTENT) },
  loadComponent: () => import('./site/content-page').then((m) => m.ContentPage),
});

const notFound = (embedded: boolean): Route => ({
  path: '**',
  title: 'Page introuvable · PointQR',
  data: { embedded },
  loadComponent: () => import('./features/not-found/not-found-page').then((m) => m.NotFoundPage),
});

export const routes: Routes = [
  {
    path: '',
    data: { seo: PAGES.home },
    loadComponent: () => import('./features/landing/landing-page').then((m) => m.LandingPage),
  },
  contentPage('software', () => import('./site/content/software')),
  contentPage('qr', () => import('./site/content/qr')),
  contentPage('attendance', () => import('./site/content/attendance')),
  contentPage('features', () => import('./site/content/features')),
  contentPage('pricing', () => import('./site/content/pricing')),
  contentPage('companies', () => import('./site/content/companies')),
  contentPage('schools', () => import('./site/content/schools')),
  contentPage('about', () => import('./site/content/about')),
  {
    path: PAGES.blog.path,
    loadChildren: () => import('./site/blog/blog.routes').then((m) => m.BLOG_ROUTES),
  },
  {
    path: 'contact',
    data: { seo: PAGES.contact },
    loadComponent: () => import('./features/contact/contact-page').then((m) => m.ContactPage),
  },
  {
    path: 'connexion',
    title: 'Connexion · PointQR',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'inscription',
    data: { seo: PAGES.signup },
    canActivate: [guestGuard],
    loadComponent: () => import('./features/signup/signup-page').then((m) => m.SignupPage),
  },
  {
    path: 'inscription/confirmer',
    title: "Confirmation de l'inscription · PointQR",
    loadComponent: () =>
      import('./features/signup/signup-confirm-page').then((m) => m.SignupConfirmPage),
  },
  {
    path: 'inscription/confirmer/:code',
    title: "Confirmation de l'inscription · PointQR",
    loadComponent: () =>
      import('./features/signup/signup-confirm-page').then((m) => m.SignupConfirmPage),
  },
  {
    path: 'rejoindre',
    title: 'Rejoindre mon entreprise · PointQR',
    loadComponent: () => import('./features/join/join-page').then((m) => m.JoinPage),
  },
  {
    path: 'rejoindre/confirmer',
    title: 'Confirmer mon adhésion · PointQR',
    loadComponent: () => import('./features/join/join-confirm-page').then((m) => m.JoinConfirmPage),
  },
  {
    path: 'rejoindre/confirmer/:code',
    title: 'Confirmer mon adhésion · PointQR',
    loadComponent: () => import('./features/join/join-confirm-page').then((m) => m.JoinConfirmPage),
  },
  {
    path: 'rejoindre/:company/:code',
    title: 'Rejoindre mon entreprise · PointQR',
    loadComponent: () => import('./features/join/join-page').then((m) => m.JoinPage),
  },
  {
    path: 'assistance',
    title: "Accès d'assistance · PointQR",
    loadComponent: () => import('./features/platform/support-page').then((m) => m.SupportPage),
  },
  {
    path: 'cgu',
    data: { seo: PAGES.terms, doc: 'cgu' },
    loadComponent: () => import('./features/signup/legal-page').then((m) => m.LegalPage),
  },
  {
    path: 'traitement-des-donnees',
    data: { seo: PAGES.dpa, doc: 'dpa' },
    loadComponent: () => import('./features/signup/legal-page').then((m) => m.LegalPage),
  },
  {
    path: 'confidentialite',
    data: { seo: PAGES.privacy, doc: 'privacy' },
    loadComponent: () => import('./features/signup/legal-page').then((m) => m.LegalPage),
  },
  {
    path: 'activation',
    title: 'Choisir mon mot de passe · PointQR',
    loadComponent: () => import('./features/auth/activation-page').then((m) => m.ActivationPage),
  },
  {
    path: 'activation/:company/:code',
    title: 'Choisir mon mot de passe · PointQR',
    loadComponent: () => import('./features/auth/activation-page').then((m) => m.ActivationPage),
  },
  {
    path: 'mot-de-passe-oublie',
    title: 'Mot de passe oublié · PointQR',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/forgot-page').then((m) => m.ForgotPage),
  },
  {
    path: 'installer',
    data: { seo: PAGES.install },
    loadComponent: () => import('./features/install/install-page').then((m) => m.InstallPage),
  },
  {
    path: 'impression/site/:id',
    title: 'QR du site à imprimer · PointQR',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['owner', 'admin'] },
    loadComponent: () =>
      import('./features/print/site-qr-print-page').then((m) => m.SiteQrPrintPage),
  },
  {
    path: 'kiosk',
    title: 'Borne · PointQR',
    loadComponent: () => import('./kiosk/kiosk-page').then((m) => m.KioskPage),
  },
  {
    path: 'agent',
    title: 'Pointer · PointQR',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['agent'] },
    loadComponent: () => import('./agent/agent-page').then((m) => m.AgentPage),
  },
  {
    path: 'plateforme',
    canActivate: [authGuard, superadminGuard],
    loadComponent: () => import('./features/shell/app-shell').then((m) => m.AppShell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: "Vue d'ensemble · Console PointQR",
        loadComponent: () =>
          import('./features/platform/control-overview-page').then((m) => m.ControlOverviewPage),
      },
      {
        path: 'entreprises',
        title: 'Entreprises · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { tab: 'companies', platformRoles: PLATFORM_ALL },
        loadComponent: () =>
          import('./features/platform/platform-page').then((m) => m.PlatformPage),
      },
      {
        path: 'offres',
        title: 'Offres · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { tab: 'offers', platformRoles: PLATFORM_ADMIN },
        loadComponent: () =>
          import('./features/platform/platform-page').then((m) => m.PlatformPage),
      },
      {
        path: 'paiements',
        title: 'Paiements · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { tab: 'payments', platformRoles: PLATFORM_FINANCE },
        loadComponent: () =>
          import('./features/platform/platform-page').then((m) => m.PlatformPage),
      },
      {
        path: 'renouvellements',
        title: 'Renouvellements · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { tab: 'renewals', platformRoles: PLATFORM_FINANCE },
        loadComponent: () =>
          import('./features/platform/platform-page').then((m) => m.PlatformPage),
      },
      {
        path: 'equipe',
        title: 'Équipe PointQR · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { tab: 'team', platformRoles: PLATFORM_ADMIN },
        loadComponent: () =>
          import('./features/platform/platform-page').then((m) => m.PlatformPage),
      },
      {
        path: 'utilisateurs',
        title: 'Utilisateurs & accès · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: PLATFORM_SUPPORT },
        loadComponent: () =>
          import('./features/platform/platform-users-page').then((m) => m.PlatformUsersPage),
      },
      {
        path: 'factures',
        title: 'Facturation · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: PLATFORM_FINANCE },
        loadComponent: () =>
          import('./features/platform/platform-invoices-page').then((m) => m.PlatformInvoicesPage),
      },
      {
        path: 'support',
        title: 'Support · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: ['superadmin', 'support', 'auditor'] },
        loadComponent: () =>
          import('./features/platform/platform-support-page').then((m) => m.PlatformSupportPage),
      },
      {
        path: 'communication',
        title: 'Communication · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: PLATFORM_ALL },
        loadComponent: () =>
          import('./features/platform/platform-announcements-page').then(
            (m) => m.PlatformAnnouncementsPage,
          ),
      },
      {
        path: 'technique',
        title: 'Surveillance technique · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: ['superadmin', 'tech'] },
        loadComponent: () =>
          import('./features/platform/platform-tech-page').then((m) => m.PlatformTechPage),
      },
      {
        path: 'analyses',
        title: 'Statistiques & analyses · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: ['superadmin', 'finance', 'auditor'] },
        loadComponent: () =>
          import('./features/platform/platform-analytics-page').then(
            (m) => m.PlatformAnalyticsPage,
          ),
      },
      {
        path: 'promotions',
        title: 'Promotions & partenaires · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: ['superadmin', 'finance', 'auditor'] },
        loadComponent: () =>
          import('./features/platform/platform-promotions-page').then(
            (m) => m.PlatformPromotionsPage,
          ),
      },
      {
        path: 'site',
        title: 'Site public · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: PLATFORM_ADMIN },
        loadComponent: () =>
          import('./features/platform/platform-site-page').then((m) => m.PlatformSitePage),
      },
      {
        path: 'parametres',
        title: 'Paramètres de la plateforme · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: PLATFORM_ALL },
        loadComponent: () =>
          import('./features/platform/platform-settings-page').then((m) => m.PlatformSettingsPage),
      },
      {
        path: 'profil',
        title: 'Mon profil · Console PointQR',
        loadComponent: () =>
          import('./features/platform/platform-profile-page').then((m) => m.PlatformProfilePage),
      },
      {
        path: 'journal',
        title: 'Sécurité & audit · Console PointQR',
        canActivate: [platformRoleGuard],
        data: { platformRoles: ['superadmin', 'auditor'] },
        loadComponent: () =>
          import('./features/platform/platform-audit-page').then((m) => m.PlatformAuditPage),
      },
      notFound(true),
    ],
  },
  {
    path: 'app',
    canActivate: [authGuard],
    canActivateChild: [roleGuard],
    loadComponent: () => import('./features/shell/app-shell').then((m) => m.AppShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'tableau-de-bord' },
      {
        path: 'tableau-de-bord',
        title: 'Tableau de bord · PointQR',
        data: { roles: STAFF },
        canActivate: [setupGuard],
        loadComponent: () =>
          import('./features/dashboard/dashboard-page').then((m) => m.DashboardPage),
      },
      {
        path: 'pointages',
        title: 'Pointages · PointQR',
        data: { roles: STAFF },
        loadComponent: () =>
          import('./features/attendance/checkins-page').then((m) => m.CheckinsPage),
      },
      {
        path: 'bornes',
        title: 'Bornes · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () => import('./features/kiosks/kiosks-page').then((m) => m.KiosksPage),
      },
      {
        path: 'agents',
        title: 'Agents · PointQR',
        data: { roles: STAFF },
        loadComponent: () => import('./features/agents/agents-page').then((m) => m.AgentsPage),
      },
      {
        path: 'horaires',
        title: 'Horaires · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () =>
          import('./features/schedules/schedules-page').then((m) => m.SchedulesPage),
      },
      {
        path: 'agents/import',
        title: 'Import des agents · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () => import('./features/agents/import-page').then((m) => m.ImportPage),
      },
      {
        path: 'agents/:id',
        title: 'Fiche agent · PointQR',
        data: { roles: STAFF },
        loadComponent: () =>
          import('./features/agents/agent-detail-page').then((m) => m.AgentDetailPage),
      },
      {
        path: 'organisation',
        title: 'Organigramme · PointQR',
        data: { roles: STAFF },
        loadComponent: () => import('./features/org/org-page').then((m) => m.OrgPage),
      },
      {
        path: 'sites',
        title: 'Sites · PointQR',
        data: { roles: STAFF },
        loadComponent: () => import('./features/sites/sites-page').then((m) => m.SitesPage),
      },
      {
        path: 'telephones',
        title: 'Téléphones · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () =>
          import('./features/devices/device-requests-page').then((m) => m.DeviceRequestsPage),
      },
      {
        path: 'utilisateurs',
        title: 'Utilisateurs · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () => import('./features/users/users-page').then((m) => m.UsersPage),
      },
      {
        path: 'demandes',
        title: 'Demandes · PointQR',
        loadComponent: () =>
          import('./features/requests/requests-page').then((m) => m.RequestsPage),
      },
      {
        path: 'rapports',
        title: 'Rapports · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () => import('./features/reports/reports-page').then((m) => m.ReportsPage),
      },
      {
        path: 'mon-historique',
        title: 'Mon historique · PointQR',
        data: { roles: ['agent'] },
        loadComponent: () => import('./features/me/my-history-page').then((m) => m.MyHistoryPage),
      },
      {
        path: 'demarrage',
        title: 'Mise en place · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () => import('./features/setup/setup-page').then((m) => m.SetupPage),
      },
      {
        path: 'adhesions',
        title: 'Adhésions · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () =>
          import('./features/join/memberships-page').then((m) => m.MembershipsPage),
      },
      {
        path: 'abonnement',
        title: 'Abonnement · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () =>
          import('./features/subscription/subscription-page').then((m) => m.SubscriptionPage),
      },
      {
        path: 'guides',
        title: 'Guides · PointQR',
        loadComponent: () => import('./features/guides/guides-page').then((m) => m.GuidesPage),
      },
      {
        path: 'aide',
        title: 'Aide · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () => import('./features/help/help-page').then((m) => m.HelpPage),
      },
      {
        path: 'assistance',
        title: 'Assistance PointQR · PointQR',
        data: { roles: ['owner', 'admin'] },
        loadComponent: () =>
          import('./features/help/company-support-page').then((m) => m.CompanySupportPage),
      },
      {
        path: 'parametres',
        title: 'Paramètres · PointQR',
        loadComponent: () =>
          import('./features/settings/settings-page').then((m) => m.SettingsPage),
      },
      notFound(true),
    ],
  },
  notFound(false),
];
