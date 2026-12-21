import { ChangeDetectionStrategy, Component, inject, resource } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { signupLegal } from '../../api/fn/signup/signup-legal';

interface Section {
  readonly title: string;
  readonly paragraphs: readonly string[];
}

/** Drafts to be validated by a lawyer before the pilot (spec §15.3, PQR-015). */
const TERMS: readonly Section[] = [
  {
    title: 'Objet',
    paragraphs: [
      "Les présentes conditions régissent l'utilisation du service PointQR, service en ligne de " +
        'pointage par QR code dynamique, par une organisation cliente (« le Client ») et par ' +
        'les personnes qu’elle autorise (administrateurs et agents).',
    ],
  },
  {
    title: 'Compte et accès',
    paragraphs: [
      "L'inscription crée un espace propre au Client et un administrateur principal. Le Client " +
        "garantit l'exactitude des informations fournies et la confidentialité des identifiants. " +
        'La double authentification est obligatoire pour les administrateurs.',
      "Un agent ne rejoint l'espace que sur invitation du Client ; le code entreprise seul ne " +
        'donne aucun droit.',
    ],
  },
  {
    title: 'Offres, essai et abonnement',
    paragraphs: [
      "L'offre Gratuite est permanente dans ses limites. L'inscription ouvre un essai de 14 " +
        'jours des fonctions avancées, sans carte bancaire, au terme duquel l’espace revient à ' +
        "l'offre Gratuite si aucune offre n'est souscrite.",
      "À l'échéance d'une offre payante non renouvelée, le service reste utilisable 15 jours, " +
        'puis passe en lecture seule. Aucune donnée n’est supprimée automatiquement. Les prix ' +
        'sont exprimés hors taxes.',
    ],
  },
  {
    title: 'Utilisation loyale',
    paragraphs: [
      "Le Client s'interdit tout contournement des contrôles de pointage, tout usage frauduleux " +
        'et toute tentative d’accès aux données d’une autre organisation.',
    ],
  },
  {
    title: 'Disponibilité et responsabilité',
    paragraphs: [
      'PointQR met en œuvre les moyens raisonnables pour assurer la disponibilité du service. ' +
        'Les bornes continuent de fonctionner hors ligne et transmettent les pointages au retour ' +
        'de la connexion.',
    ],
  },
  {
    title: 'Données et réversibilité',
    paragraphs: [
      'Les données de pointage appartiennent au Client. PointQR les traite pour son compte, dans ' +
        'les conditions du contrat de traitement des données. Le Client peut exporter ses ' +
        'données à tout moment, y compris en cas de départ.',
    ],
  },
  {
    title: 'Droit applicable',
    paragraphs: ['Les présentes conditions sont régies par le droit ivoirien.'],
  },
];

const DPA: readonly Section[] = [
  {
    title: 'Rôles',
    paragraphs: [
      'Le Client est responsable du traitement des données de ses agents. PointQR agit comme ' +
        'sous-traitant et ne traite ces données que sur instruction du Client, pour fournir le ' +
        'service de pointage.',
    ],
  },
  {
    title: 'Données traitées',
    paragraphs: [
      'Identité et matricule des agents, rattachement (site, service, horaire), horodatages de ' +
        "pointage fixés par le serveur, position au moment du pointage, identifiant de l'appareil " +
        'lié. Aucune donnée biométrique n’est collectée.',
    ],
  },
  {
    title: 'Finalités et durées',
    paragraphs: [
      'Contrôle de la présence et calcul des temps de travail. Les pointages sont conservés selon ' +
        'la durée fixée par le Client dans ses paramètres ; les positions GPS brutes sont ' +
        'minimisées puis supprimées après la durée fixée.',
    ],
  },
  {
    title: 'Sécurité',
    paragraphs: [
      'Isolation des organisations au niveau de la base de données, chiffrement des échanges et ' +
        'des clés des bornes, mots de passe hachés, double authentification des administrateurs, ' +
        'journal d’audit en ajout seul.',
    ],
  },
  {
    title: 'Droits des personnes',
    paragraphs: [
      'Chaque agent peut consulter et exporter son historique et contester un pointage. PointQR ' +
        'aide le Client à répondre aux demandes d’exercice des droits prévues par la loi ivoirienne ' +
        'n° 2013-450 relative à la protection des données à caractère personnel.',
    ],
  },
  {
    title: 'Sous-traitants ultérieurs et transferts',
    paragraphs: [
      "La liste des sous-traitants ultérieurs (hébergement, envoi d'e-mails) est communiquée au " +
        'Client sur demande. Tout transfert hors de Côte d’Ivoire est documenté.',
    ],
  },
  {
    title: 'Violation de données',
    paragraphs: [
      'PointQR informe le Client dans les meilleurs délais de toute violation de données le ' +
        'concernant, avec les informations utiles à ses propres obligations.',
    ],
  },
  {
    title: 'Fin du contrat',
    paragraphs: [
      'Au départ du Client, ses données restent exportables pendant la durée de conservation ' +
        'prévue au contrat, puis sont supprimées.',
    ],
  },
];

const PRIVACY_VERSION = '2026-12-21';

/** Public privacy policy: what PointQR itself collects, for whom, where and for how long. */
const PRIVACY: readonly Section[] = [
  {
    title: 'Qui est concerné',
    paragraphs: [
      'Cette politique explique comment PointQR traite les données personnelles des visiteurs du ' +
        'site, des personnes qui nous contactent, des administrateurs des organisations clientes ' +
        'et des agents qui pointent.',
      "Pour les données des agents (identité, horaires, pointages, demandes), c'est " +
        "l'organisation cliente qui décide pourquoi et comment elles sont utilisées : elle en " +
        'est responsable. PointQR les traite pour son compte, selon le contrat de traitement des ' +
        'données. Un agent qui veut exercer ses droits s’adresse d’abord à son employeur.',
    ],
  },
  {
    title: 'Les données collectées',
    paragraphs: [
      "Agents : nom, prénoms, matricule, téléphone et e-mail s'ils sont renseignés, site, " +
        'service et horaire, heures de pointage fixées par le serveur, identifiant du téléphone ' +
        'activé, demandes (motif choisi dans une liste, précisions facultatives, pièce jointe ' +
        'éventuelle) et photo de profil si la personne en ajoute une.',
      "Position : lue uniquement au moment d'un pointage, pour vérifier que la personne est sur " +
        "le site. Elle n'est jamais suivie en continu. Les positions sont supprimées après la " +
        "durée fixée par l'organisation (12 mois par défaut).",
      "Administrateurs et contacts : nom, e-mail, téléphone, messages envoyés à l'assistance, " +
        "et, à l'inscription, l'adresse IP et la date d'acceptation des conditions.",
      'Paiements : référence et statut de la transaction. Le numéro Mobile Money est transmis ' +
        "à l'opérateur de paiement pour la transaction ; PointQR ne conserve aucune donnée de " +
        'carte bancaire.',
      "Aucune donnée biométrique (empreinte, visage) n'est collectée. Les motifs de demande " +
        "évitent d'écrire un diagnostic : « Raison de santé » suffit.",
    ],
  },
  {
    title: 'Pourquoi',
    paragraphs: [
      'Fournir le service de pointage et de gestion des présences, sécuriser les comptes ' +
        '(journal des connexions et des actions sensibles), répondre aux demandes de contact et ' +
        "d'assistance, gérer les abonnements et respecter nos obligations légales. PointQR ne " +
        'vend aucune donnée et ne fait pas de publicité avec les données des agents.',
    ],
  },
  {
    title: 'Où sont les données et qui y a accès',
    paragraphs: [
      "Les personnes habilitées de l'organisation cliente, le personnel autorisé de PointQR, " +
        'et les prestataires strictement nécessaires :',
      '• Contabo : hébergement du serveur, situé hors de Côte d’Ivoire.',
      '• Resend et Brevo : envoi des e-mails (invitations, alertes, rapports).',
      '• Jèko : paiements Mobile Money (Wave, Orange Money, MTN, Moov, Djamo).',
      '• Le service de notification du navigateur (Google, Apple ou Mozilla selon l’appareil), ' +
        'seulement si la personne active les notifications : il reçoit un message chiffré.',
      'Les sauvegardes quotidiennes sont conservées sur le serveur et une copie chiffrée est ' +
        "gardée par l'équipe PointQR. Les transferts hors de Côte d'Ivoire sont encadrés " +
        'conformément à la loi n° 2013-450 et aux décisions de l’ARTCI.',
    ],
  },
  {
    title: 'Combien de temps',
    paragraphs: [
      "Pointages et journées : la durée fixée par l'organisation (5 ans par défaut). Positions : " +
        '12 mois par défaut. Comptes : tant que l’organisation les garde actifs. Sauvegardes : ' +
        'deux mois au plus, en rotation. Pièces comptables : la durée légale. Au départ d’une ' +
        'organisation, ses données restent exportables pendant la durée prévue au contrat, puis ' +
        'sont supprimées.',
    ],
  },
  {
    title: 'Sécurité',
    paragraphs: [
      'Données de chaque organisation isolées au niveau de la base, échanges chiffrés (HTTPS), ' +
        'mots de passe hachés, double authentification obligatoire pour les administrateurs, ' +
        'heure fixée par le serveur et journal des actions sensibles.',
    ],
  },
  {
    title: 'Cookies',
    paragraphs: [
      "PointQR n'utilise ni cookie publicitaire ni outil de mesure d'audience tiers. Un seul " +
        'cookie, indispensable, garde la session ouverte. Le navigateur garde aussi quelques ' +
        'réglages (thème, code entreprise, identifiant de l’appareil pour le pointage).',
    ],
  },
  {
    title: 'Vos droits',
    paragraphs: [
      'La loi n° 2013-450 relative à la protection des données à caractère personnel vous donne ' +
        "un droit d'accès, de rectification, d'opposition et d'effacement. Agents : adressez-vous " +
        'à votre employeur ; PointQR l’aide à répondre. Pour les autres données, écrivez-nous via ' +
        "la page Contact. Vous pouvez aussi saisir l'Autorité de protection (ARTCI).",
    ],
  },
];

@Component({
  selector: 'pq-legal-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="legal">
      <a class="brand" href="/">Point<span>QR</span></a>
      <h1>{{ title }}</h1>
      <p class="meta">
        Version {{ version() }} · <strong>Projet</strong> : texte à faire valider par un juriste
        avant la mise en production.
      </p>
      @for (section of sections; track section.title; let i = $index) {
        <h2>{{ i + 1 }}. {{ section.title }}</h2>
        @for (p of section.paragraphs; track $index) {
          <p>{{ p }}</p>
        }
      }
      <p class="back"><a routerLink="/">Retour à l'accueil</a></p>
    </main>
  `,
  styles: `
    .legal {
      max-width: 760px;
      margin: 0 auto;
      padding: 40px 16px 64px;
      line-height: 1.6;
    }
    .brand {
      font: 700 1.25rem var(--pq-font-display);
      color: var(--pq-text);
      text-decoration: none;
    }
    .brand span {
      color: var(--pq-accent);
    }
    h1 {
      margin: 24px 0 8px;
      font: 700 2rem / 1.15 var(--pq-font-display);
    }
    h2 {
      margin: 28px 0 8px;
      font-size: 1.125rem;
    }
    .meta {
      color: var(--pq-text-muted);
      font-size: 0.875rem;
    }
    .back a {
      color: var(--pq-accent);
    }
  `,
})
export class LegalPage {
  private readonly api = inject(Api);
  private readonly kind = inject(ActivatedRoute).snapshot.data['doc'] as 'cgu' | 'dpa' | 'privacy';
  private readonly legal = resource({ loader: () => this.api.invoke(signupLegal) });

  protected readonly title = {
    cgu: "Conditions générales d'utilisation",
    dpa: 'Contrat de traitement des données',
    privacy: 'Politique de confidentialité',
  }[this.kind];
  protected readonly sections = { cgu: TERMS, dpa: DPA, privacy: PRIVACY }[this.kind];
  protected readonly version = () => {
    if (this.kind === 'privacy') return PRIVACY_VERSION;
    const v = this.legal.value();
    return v ? (this.kind === 'cgu' ? v.terms_version : v.dpa_version) : '…';
  };
}
