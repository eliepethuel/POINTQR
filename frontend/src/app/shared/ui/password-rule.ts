import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Same rule as the server (MinimumLengthValidator 10 + NumericPasswordValidator). */
export function passwordAccepted(password: string): boolean {
  return password.length >= 10 && !/^\d+$/.test(password);
}

/**
 * Live password rule under a « new password » field: neutral while empty, red and marked
 * « Refusé » while the rule is broken, green once it is met. Also flags a confirmation that
 * does not match.
 */
@Component({
  selector: 'pq-password-rule',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p
      class="rule"
      [class.bad]="state() === 'bad'"
      [class.ok]="state() === 'ok'"
      aria-live="polite"
    >
      @if (state() === 'bad') {
        <span class="mark" aria-hidden="true">✕</span><strong>Refusé :</strong>
      } @else if (state() === 'ok') {
        <span class="mark" aria-hidden="true">✓</span>
      }
      10 caractères au moins, pas uniquement des chiffres.
    </p>
    @if (mismatch()) {
      <p class="rule bad" role="alert">
        <span class="mark" aria-hidden="true">✕</span>Les deux mots de passe ne correspondent pas.
      </p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 4px;
    }
    .rule {
      margin: 0;
      display: flex;
      align-items: baseline;
      gap: 6px;
      font-size: 0.8125rem;
      color: var(--pq-text-muted);
      transition: color 0.15s ease;
    }
    .rule.bad {
      color: var(--pq-danger);
    }
    .rule.ok {
      color: var(--pq-success);
    }
    .mark {
      font-weight: 700;
    }
  `,
})
export class PasswordRule {
  readonly password = input.required<string>();
  /** The confirmation field, when the form has one. */
  readonly confirm = input<string | null>(null);

  protected readonly state = computed<'empty' | 'bad' | 'ok'>(() => {
    const value = this.password();
    if (!value) return 'empty';
    return passwordAccepted(value) ? 'ok' : 'bad';
  });

  protected readonly mismatch = computed(() => {
    const confirm = this.confirm();
    const password = this.password();
    if (!confirm) return false;
    // While the confirmation is still being typed, only a wrong character counts.
    return confirm.length < password.length ? !password.startsWith(confirm) : confirm !== password;
  });
}
