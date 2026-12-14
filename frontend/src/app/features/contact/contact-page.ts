import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { contactMessage } from '../../api/fn/system/contact-message';
import type { TopicEnum } from '../../api/models/topic-enum';
import { problemMessage } from '../../core/http/problem';

const TOPICS: { value: TopicEnum; label: string }[] = [
  { value: 'demo', label: 'Une démonstration' },
  { value: 'quote', label: 'Un devis' },
  { value: 'question', label: 'Une question' },
  { value: 'other', label: 'Autre chose' },
];

/** Public contact form (demo, quote, question): the PointQR team receives it by e-mail. */
@Component({
  selector: 'pq-contact-page',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../auth/login-page.css', './contact-page.css'],
  template: `
    <main class="login pq-grain">
      <div class="pq-aurora" aria-hidden="true"></div>
      <section class="card wide pq-glass pq-pop-in" aria-labelledby="contact-title">
        <a class="brand" href="/">Point<span>QR</span></a>
        <h1 id="contact-title">Parlons de votre pointage</h1>
        @if (sent()) {
          <p class="lead" role="status">
            Merci, votre message est bien parti. L’équipe PointQR vous répond très vite, par e-mail
            ou par téléphone.
          </p>
          <a class="pq-btn" routerLink="/">Retour à l’accueil</a>
        } @else {
          <p class="lead">Démonstration, devis ou simple question : écrivez-nous.</p>
          <form class="form" (ngSubmit)="submit()" #f="ngForm">
            <label class="pq-field">
              <span class="pq-label">Vous souhaitez</span>
              <select class="pq-select" name="topic" [(ngModel)]="form.topic">
                @for (t of topics; track t.value) {
                  <option [value]="t.value">{{ t.label }}</option>
                }
              </select>
            </label>
            <div class="pair">
              <label class="pq-field">
                <span class="pq-label">Votre nom</span>
                <input
                  class="pq-input glow"
                  name="name"
                  autocomplete="name"
                  maxlength="120"
                  [(ngModel)]="form.name"
                  required
                />
              </label>
              <label class="pq-field">
                <span class="pq-label">Entreprise ou école</span>
                <input
                  class="pq-input glow"
                  name="company"
                  autocomplete="organization"
                  maxlength="150"
                  [(ngModel)]="form.company"
                />
              </label>
            </div>
            <div class="pair">
              <label class="pq-field">
                <span class="pq-label">E-mail</span>
                <input
                  class="pq-input glow"
                  name="email"
                  type="email"
                  autocomplete="email"
                  [(ngModel)]="form.email"
                />
              </label>
              <label class="pq-field">
                <span class="pq-label">Téléphone / WhatsApp</span>
                <input
                  class="pq-input glow"
                  name="phone"
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel"
                  placeholder="07 00 00 00 00"
                  [(ngModel)]="form.phone"
                />
              </label>
            </div>
            <label class="pq-field">
              <span class="pq-label">Votre besoin</span>
              <textarea
                class="pq-textarea"
                name="message"
                rows="5"
                maxlength="5000"
                placeholder="Nombre d’employés, de sites, ce que vous voulez améliorer…"
                [(ngModel)]="form.message"
                required
              ></textarea>
            </label>
            <!-- Left empty by people; bots fill it in. -->
            <input
              class="trap"
              name="website"
              tabindex="-1"
              autocomplete="off"
              aria-hidden="true"
              [(ngModel)]="form.website"
            />
            @if (error(); as message) {
              <p class="pq-error-text" role="alert">{{ message }}</p>
            }
            <button
              class="pq-btn pq-btn-highlight submit"
              type="submit"
              [disabled]="busy() || !f.valid || !(form.email.trim() || form.phone.trim())"
            >
              {{ busy() ? 'Envoi…' : 'Envoyer' }}
            </button>
            <p class="pq-hint">
              Laissez au moins un e-mail ou un téléphone pour qu’on vous réponde.
            </p>
          </form>
        }
      </section>
    </main>
  `,
})
export class ContactPage {
  private readonly api = inject(Api);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly topics = TOPICS;
  protected form = {
    topic: this.initialTopic(),
    name: '',
    company: '',
    email: '',
    phone: '',
    message: '',
    website: '',
  };
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);

  private initialTopic(): TopicEnum {
    const asked = this.query.get('sujet');
    return TOPICS.find((t) => t.value === asked)?.value ?? 'demo';
  }

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.invoke(contactMessage, {
        body: {
          topic: this.form.topic,
          name: this.form.name.trim(),
          company: this.form.company.trim(),
          email: this.form.email.trim(),
          phone: this.form.phone.trim(),
          message: this.form.message.trim(),
          website: this.form.website,
        },
      });
      this.sent.set(true);
    } catch (err) {
      this.error.set(problemMessage(err, 'Réessayez dans quelques minutes.'));
    } finally {
      this.busy.set(false);
    }
  }
}
