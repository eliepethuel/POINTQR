import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideChartColumn,
  LucideCheck,
  LucideClock,
  LucideDynamicIcon,
  type LucideIconInput,
  LucideInbox,
  LucideMapPin,
  LucideQrCode,
  LucideUsers,
} from '@lucide/angular';

import { Api } from '../../api/api';
import { offersPublic } from '../../api/fn/offers/offers-public';
import { siteContent } from '../../api/fn/site-content/site-content';
import type { Offer } from '../../api/models/offer';
import { Session, homeFor } from '../../core/auth/session';
import { ServerStatus } from '../../core/system/server-status';
import { QrCanvas } from '../../kiosk/qr-canvas';
import { FEATURE_LABELS, fcfa } from '../../shared/offers';
import { RevealOnScroll } from '../../shared/motion';
import { BrandMark } from '../../shared/ui/brand-mark';
import { Skeleton } from '../../shared/ui/skeleton';

/** Social networks: add { label, url } entries once the accounts exist. */
const SOCIAL: readonly { label: string; url: string }[] = [];

interface Card {
  readonly title: string;
  readonly text: string;
}

/**
 * Demonstration film of the home page (voice-over, music, subtitles): the section shows as soon
 * as the files are in public/videos. Null until the film is produced (PQR-019).
 */
const DEMO_VIDEO: { readonly src: string; readonly poster: string } | null = null;

/**
 * Public site: what an organisation needs to know to choose PointQR, its prices (read live
 * from the offer catalogue, EF-44) and how to start. No technical detail of the platform.
 */
@Component({
  selector: 'pq-landing-page',
  imports: [
    RouterLink,
    RevealOnScroll,
    QrCanvas,
    BrandMark,
    Skeleton,
    LucideCheck,
    LucideDynamicIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './landing-page.html',
  styleUrl: './landing-page.css',
})
export class LandingPage {
  protected readonly demo = DEMO_VIDEO;
  private readonly api = inject(Api);
  protected readonly server = inject(ServerStatus);
  private readonly session = inject(Session);
  /** Already signed in: « Mon espace » instead of the sign-in and sign-up buttons. */
  protected readonly myHome = computed(() => (this.session.user() ? homeFor(this.session) : null));
  protected readonly social = SOCIAL;
  protected readonly year = new Date().getFullYear();

  /** Blocks of the site published by the PointQR team from the Control Center (CMS). */
  private readonly content = resource({
    loader: async () => {
      try {
        const rows = await this.api.invoke(siteContent);
        return Object.fromEntries(rows.map((r) => [r.key, r.content as Record<string, unknown>]));
      } catch {
        return {} as Record<string, Record<string, unknown>>;
      }
    },
  });
  private readonly hero = computed(() => this.content.value()?.['hero'] ?? {});
  protected readonly titleWords = computed(() => {
    const title = String(this.hero()['title'] ?? '').trim();
    return title ? title.split(/\s+/) : ['Le', 'pointage', 'qui', 'ne', 'ment', 'pas.'];
  });
  protected readonly lead = computed(() => String(this.hero()['subtitle'] ?? '').trim());
  protected readonly notice = computed(() => {
    const n = this.content.value()?.['notice'] ?? {};
    return String(n['text'] ?? '').trim();
  });
  protected readonly testimonials = computed(() => {
    const items = (this.content.value()?.['testimonials']?.['items'] ?? []) as {
      name: string;
      role: string;
      text: string;
    }[];
    return Array.isArray(items) ? items.filter((t) => t.text) : [];
  });
  protected readonly faq = computed(() => {
    const items = (this.content.value()?.['faq']?.['items'] ?? []) as { q: string; a: string }[];
    return Array.isArray(items) && items.some((i) => i.q)
      ? items.filter((i) => i.q)
      : this.defaultFaq;
  });
  /** The hero QR changes every 10 seconds, like on a real kiosk. */
  protected readonly heroQr = signal('PQR1.pointqr.demo.0');
  protected readonly clock = computed(() => {
    const t = this.server.serverTime() ?? new Date();
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Africa/Abidjan',
    }).format(t);
  });
  protected readonly menuOpen = signal(false);

  protected readonly benefits: readonly Card[] = [
    { title: 'Simple', text: 'Un scan, et c’est pointé. Aucune formation nécessaire.' },
    { title: 'Rapide', text: 'Moins de 5 secondes par pointage, même aux heures de pointe.' },
    { title: 'Centralisé', text: 'Tous vos sites et vos équipes dans un seul espace.' },
    { title: 'Suivi en direct', text: 'Qui est arrivé, qui est en retard, qui est absent.' },
  ];

  protected readonly problems: readonly string[] = [
    'Feuilles d’émargement signées pour un collègue absent',
    'Heures arrondies, oubliées ou inventées',
    'Retards et heures supplémentaires calculés à la main',
    'Personne ne sait qui est présent à 9 h',
    'Des semaines de saisie avant la paie',
  ];
  protected readonly answers: readonly string[] = [
    'Un QR qui change toutes les 10 secondes : impossible de pointer pour un autre',
    'L’heure enregistrée est celle de PointQR, jamais celle du téléphone',
    'Retards, absences et heures supplémentaires calculés automatiquement',
    'Un tableau de bord des présences mis à jour en direct',
    'Des rapports mensuels prêts à exporter pour la paie',
  ];

  protected readonly howItWorks: readonly Card[] = [
    {
      title: 'Configurez',
      text: 'Créez votre espace, ajoutez vos sites et vos horaires. Un assistant vous guide.',
    },
    {
      title: 'Enregistrez vos employés',
      text: 'Ajoutez-les un par un ou importez votre fichier Excel, puis envoyez les invitations.',
    },
    {
      title: 'Ils pointent',
      text: 'Un écran à l’entrée affiche le QR ; chaque employé le scanne avec son téléphone.',
    },
    {
      title: 'Analysez',
      text: 'Présences du jour, retards, absences et rapports du mois, en un coup d’œil.',
    },
  ];

  protected readonly features: readonly (Card & { icon: LucideIconInput })[] = [
    {
      icon: LucideQrCode,
      title: 'QR code dynamique',
      text: 'Affiché sur n’importe quel écran : PC d’accueil, télévision, ancien smartphone. Il change toutes les 10 secondes.',
    },
    {
      icon: LucideUsers,
      title: 'Gestion des employés',
      text: 'Fiches, services, organigramme, import Excel et badges QR imprimables pour ceux qui n’ont pas de smartphone.',
    },
    {
      icon: LucideClock,
      title: 'Horaires',
      text: 'Horaires de journée, de nuit ou en rotation, tolérances de retard, jours fériés et périodes spéciales.',
    },
    {
      icon: LucideChartColumn,
      title: 'Rapports',
      text: 'Ponctualité, feuilles mensuelles et export pour la paie en Excel ou PDF, envoyés automatiquement si vous le souhaitez.',
    },
    {
      icon: LucideMapPin,
      title: 'Multi-sites',
      text: 'Chaque site a sa zone et sa borne. Suivez l’ensemble ou un site en particulier.',
    },
    {
      icon: LucideInbox,
      title: 'Demandes et justificatifs',
      text: 'Retard, absence, oubli de pointage : l’employé envoie sa demande, un administrateur la valide.',
    },
  ];

  protected readonly spaces: readonly Card[] = [
    {
      title: 'Administrateur principal',
      text: 'Crée l’espace, gère l’abonnement et nomme les autres administrateurs.',
    },
    {
      title: 'Administrateurs',
      text: 'RH, direction ou chefs de service : ils configurent, suivent les présences, valident les demandes et produisent les rapports.',
    },
    {
      title: 'Employés',
      text: 'Ils pointent avec leur téléphone, consultent leur historique et envoient leurs justificatifs.',
    },
    {
      title: 'Borne',
      text: 'L’écran installé à l’entrée affiche le QR. Il continue de fonctionner même sans Internet.',
    },
  ];

  protected readonly sectors: readonly Card[] = [
    {
      title: 'Entreprises',
      text: 'Bureaux, commerces, usines et chantiers : fini les feuilles d’émargement et les litiges sur les heures.',
    },
    {
      title: 'Administrations',
      text: 'Ministères, mairies et agences : des présences fiables, traçables et faciles à auditer.',
    },
    {
      title: 'Écoles',
      text: 'Enseignants et personnel administratif, avec une gamme Éducation facturée à l’année scolaire.',
    },
    {
      title: 'Structures de santé',
      text: 'Cliniques et hôpitaux : gardes, nuits et rotations gérées sans calcul manuel.',
    },
  ];

  protected readonly security: readonly Card[] = [
    {
      title: 'Chaque organisation isolée',
      text: 'Vos données ne sont visibles que par vous. Aucune autre organisation ne peut y accéder.',
    },
    {
      title: 'Des QR impossibles à copier',
      text: 'Une photo du QR envoyée à un collègue ne sert à rien : elle expire en quelques secondes et la position est vérifiée.',
    },
    {
      title: 'Tout est tracé',
      text: 'Chaque pointage, chaque correction et chaque validation est enregistré : qui, quoi, quand.',
    },
    {
      title: 'Vos données protégées',
      text: 'Aucune empreinte ni photo du visage. La position n’est lue qu’au moment du pointage. Hébergement possible en Côte d’Ivoire.',
    },
  ];

  private readonly defaultFaq: readonly { q: string; a: string }[] = [
    {
      q: 'Faut-il acheter du matériel ?',
      a: 'Non. Le QR s’affiche sur un écran que vous avez déjà : le PC de l’accueil, une télévision connectée ou un ancien smartphone. Pour démarrer, vous pouvez même imprimer le QR du site.',
    },
    {
      q: 'Et les employés qui n’ont pas de smartphone ?',
      a: 'Ils reçoivent un badge QR imprimé, présenté à la borne. Personne n’est oublié.',
    },
    {
      q: 'Un employé peut-il pointer depuis chez lui ?',
      a: 'Non. Le QR change toutes les 10 secondes, sa position est vérifiée et son compte est lié à son propre téléphone.',
    },
    {
      q: 'Que se passe-t-il en cas de coupure d’Internet ?',
      a: 'La borne continue d’enregistrer les pointages et les transmet dès le retour de la connexion, jusqu’à 7 jours plus tard.',
    },
    {
      q: 'Puis-je essayer gratuitement ?',
      a: 'Oui. L’offre Gratuit est permanente jusqu’à 5 employés, et chaque nouvel espace profite de 14 jours d’essai de toutes les fonctions, sans carte bancaire.',
    },
    {
      q: 'Que se passe-t-il à la fin de mon abonnement ?',
      a: 'Vous gardez 15 jours pour renouveler, pendant lesquels tout fonctionne. Ensuite l’espace passe en consultation seule : vos données ne sont jamais supprimées et restent exportables.',
    },
    {
      q: 'Combien de temps faut-il pour démarrer ?',
      a: 'Moins d’une journée : création de l’espace en quelques minutes, puis l’assistant vous guide pour le site, les horaires, les employés et la borne.',
    },
    {
      q: 'Mes données sont-elles en sécurité ?',
      a: 'Oui. Chaque organisation est isolée, les accès des administrateurs sont protégés par une double authentification, et PointQR n’utilise aucune biométrie.',
    },
  ];

  // --- pricing (live catalogue) -------------------------------------------------------------

  protected readonly offers = resource({ loader: () => this.api.invoke(offersPublic) });
  protected readonly range = signal<'general' | 'education'>('general');
  protected readonly yearly = signal(false);
  protected readonly showAll = signal(false);
  protected readonly visibleOffers = computed<Offer[]>(() => {
    const all = (this.offers.value() ?? []).filter((o) => (o.range ?? 'general') === this.range());
    return this.showAll() ? all : all.filter((o) => o.highlighted);
  });
  protected readonly hiddenCount = computed(() => {
    const all = (this.offers.value() ?? []).filter((o) => (o.range ?? 'general') === this.range());
    return all.length - all.filter((o) => o.highlighted).length;
  });

  protected price(offer: Offer): { amount: string; period: string } {
    if (offer.is_free) return { amount: '0 FCFA', period: 'pour toujours' };
    if (offer.on_quote) return { amount: 'Sur devis', period: 'selon vos besoins' };
    if (offer.range === 'education') {
      return { amount: fcfa(offer.annual_price), period: 'HT / année scolaire' };
    }
    return this.yearly()
      ? { amount: fcfa(offer.annual_price), period: 'HT / an' }
      : { amount: fcfa(offer.monthly_price), period: 'HT / mois' };
  }

  protected capacity(offer: Offer): string[] {
    if (offer.max_agents == null) return ['Employés, sites et administrateurs selon contrat'];
    const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
    const lines = [
      `Jusqu’à ${plural(offer.max_agents, 'employé')}`,
      plural(offer.max_sites ?? 1, 'site'),
    ];
    lines.push(
      offer.max_admins
        ? `${offer.max_admins} administrateur${offer.max_admins > 1 ? 's' : ''} en plus du principal`
        : 'Un administrateur',
    );
    return lines;
  }

  protected included(offer: Offer): string[] {
    const own = (offer.features ?? []).map((f) => FEATURE_LABELS[f] ?? f);
    return offer.is_free ? ['Historique de 3 mois', 'Export simple des pointages'] : own;
  }

  protected recommended(offer: Offer): boolean {
    return offer.code === 'business' || offer.code === 'business-education';
  }

  constructor() {
    const destroyRef = inject(DestroyRef);
    let n = 0;
    const timer = setInterval(() => this.heroQr.set(`PQR1.pointqr.demo.${++n}`), 10_000);
    destroyRef.onDestroy(() => clearInterval(timer));
  }
}
