import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideArrowRight, LucideBookOpen } from '@lucide/angular';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { supportMessage } from '../../api/fn/system/support-message';
import type { SupportMessageCategoryEnum as CategoryEnum } from '../../api/models/support-message-category-enum';
import { problemMessage } from '../../core/http/problem';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';

const CATEGORIES: { value: CategoryEnum; label: string }[] = [
  { value: 'problem', label: 'Problème technique' },
  { value: 'question', label: 'Question' },
  { value: 'billing', label: 'Abonnement et facturation' },
  { value: 'suggestion', label: 'Suggestion' },
  { value: 'other', label: 'Autre' },
];

/** Quick answers to the questions the team gets most, before writing to it. */
const FAQ: { question: string; answer: string }[] = [
  {
    question: 'Un agent a changé de téléphone',
    answer:
      'Au premier pointage avec le nouveau téléphone, une demande apparaît dans « Téléphones ». ' +
      'Validez-la : l’ancien téléphone ne peut plus pointer.',
  },
  {
    question: 'Le QR de la borne ne se scanne pas',
    answer:
      'Vérifiez que la borne affiche l’heure qui avance et que le téléphone a bien autorisé ' +
      'l’appareil photo. Le QR change toutes les 10 secondes : une photo du QR ne marche pas.',
  },
  {
    question: 'Pointage refusé « hors zone »',
    answer:
      'Le téléphone doit avoir sa localisation activée et être dans le rayon du site. Dans ' +
      '« Sites », élargissez le rayon si le bâtiment capte mal le GPS.',
  },
  {
    question: 'Un administrateur a perdu son code à 6 chiffres',
    answer:
      'L’administrateur principal peut réinitialiser la double authentification dans ' +
      '« Utilisateurs ». S’il s’agit de l’administrateur principal lui-même, écrivez-nous.',
  },
  {
    question: 'Un agent a oublié son mot de passe',
    answer:
      'Lien « Mot de passe oublié » sur la page de connexion, ou « Réinitialiser le mot de ' +
      'passe » dans « Utilisateurs ».',
  },
];

/** « Aide » : quick answers, then a message to the PointQR team, received by e-mail. */
@Component({
  selector: 'pq-help-page',
  imports: [LucideArrowRight, LucideBookOpen, FormsModule, PageHeader, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './help-page.html',
  styleUrl: './help-page.css',
})
export class HelpPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);

  protected readonly categories = CATEGORIES;
  protected readonly faq = FAQ;
  protected readonly maxLength = 5000;
  protected readonly sending = signal(false);
  protected readonly sent = signal(false);
  protected form = this.empty();

  private empty(): { category: CategoryEnum; subject: string; message: string; phone: string } {
    return { category: 'problem', subject: '', message: '', phone: '' };
  }

  protected async send(): Promise<void> {
    if (this.sending() || !this.form.subject.trim() || !this.form.message.trim()) return;
    this.sending.set(true);
    try {
      await this.api.invoke(supportMessage, {
        body: {
          category: this.form.category,
          subject: this.form.subject.trim(),
          message: this.form.message.trim(),
          phone: this.form.phone.trim(),
        },
      });
      this.sent.set(true);
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.sending.set(false);
    }
  }

  protected another(): void {
    this.form = this.empty();
    this.sent.set(false);
  }
}
