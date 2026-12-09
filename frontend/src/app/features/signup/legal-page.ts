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
      <p class="back"><a routerLink="/inscription">Retour à l'inscription</a></p>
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
  private readonly kind = inject(ActivatedRoute).snapshot.data['doc'] as 'cgu' | 'dpa';
  private readonly legal = resource({ loader: () => this.api.invoke(signupLegal) });

  protected readonly title =
    this.kind === 'cgu'
      ? "Conditions générales d'utilisation"
      : 'Contrat de traitement des données';
  protected readonly sections = this.kind === 'cgu' ? TERMS : DPA;
  protected readonly version = () => {
    const v = this.legal.value();
    return v ? (this.kind === 'cgu' ? v.terms_version : v.dpa_version) : '…';
  };
}
