import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { authPasswordChange } from '../../api/fn/auth/auth-password-change';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { RevealPassword } from '../ui/reveal-password';
import { ToastService } from '../ui/toast';

/** Change one's password while signed in; every session then ends (sign in again). */
@Component({
  selector: 'pq-password-form',
  imports: [FormsModule, RevealPassword],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="form" (ngSubmit)="submit()" autocomplete="off">
      <label class="pq-field">
        <span class="pq-label">Mot de passe actuel</span>
        <input
          class="pq-input"
          type="password"
          name="current"
          autocomplete="current-password"
          required
          [(ngModel)]="current"
        />
      </label>
      <label class="pq-field">
        <span class="pq-label">Nouveau mot de passe (12 caractères minimum)</span>
        <input
          class="pq-input"
          type="password"
          name="next"
          autocomplete="new-password"
          minlength="12"
          required
          [(ngModel)]="next"
        />
      </label>
      <label class="pq-field">
        <span class="pq-label">Confirmez le nouveau mot de passe</span>
        <input
          class="pq-input"
          type="password"
          name="confirm"
          autocomplete="new-password"
          required
          [(ngModel)]="confirm"
        />
      </label>
      @if (confirm && next !== confirm) {
        <p class="pq-error-text">Les deux mots de passe ne sont pas identiques.</p>
      }
      <p class="muted">Après le changement, reconnectez-vous avec le nouveau mot de passe.</p>
      <button
        type="submit"
        class="pq-btn"
        [disabled]="busy() || !current || next.length < 12 || next !== confirm"
      >
        {{ busy() ? 'Changement…' : 'Changer le mot de passe' }}
      </button>
    </form>
  `,
  styles: `
    .form {
      display: grid;
      gap: 12px;
    }
    .muted {
      margin: 0;
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
  `,
})
export class PasswordForm {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly toast = inject(ToastService);
  protected readonly busy = signal(false);
  protected current = '';
  protected next = '';
  protected confirm = '';

  protected async submit(): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.invoke(authPasswordChange, {
        body: { current_password: this.current, new_password: this.next },
      });
      this.toast.success('Mot de passe changé : reconnectez-vous.');
      await this.session.logout();
    } catch (err) {
      this.toast.error(problemMessage(err, 'Changement impossible.'));
    } finally {
      this.current = this.next = this.confirm = '';
      this.busy.set(false);
    }
  }
}
