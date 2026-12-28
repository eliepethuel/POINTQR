import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideBuilding2,
  LucideChartColumn,
  LucideClipboardCheck,
  LucideDynamicIcon,
  LucideLink,
  LucideMegaphone,
  LucideMonitorSmartphone,
  LucidePlus,
  LucideUserPlus,
} from '@lucide/angular';

import { Session } from '../../core/auth/session';

interface QuickAction {
  readonly label: string;
  readonly path: string;
  readonly action?: string;
  readonly icon: unknown;
}

const COMPANY: readonly QuickAction[] = [
  { label: 'Ajouter un agent', path: '/app/agents', action: 'nouveau', icon: LucideUserPlus },
  { label: 'Inviter des agents', path: '/app/agents', action: 'inviter', icon: LucideLink },
  {
    label: 'Appairer une borne',
    path: '/app/bornes',
    action: 'nouveau',
    icon: LucideMonitorSmartphone,
  },
  { label: 'Générer un rapport', path: '/app/rapports', icon: LucideChartColumn },
];
const AGENT: readonly QuickAction[] = [
  {
    label: 'Envoyer une demande',
    path: '/app/demandes',
    action: 'nouveau',
    icon: LucideClipboardCheck,
  },
];
const CONSOLE: readonly QuickAction[] = [
  {
    label: 'Créer une entreprise',
    path: '/plateforme/entreprises',
    action: 'nouveau',
    icon: LucideBuilding2,
  },
  { label: 'Écrire une annonce', path: '/plateforme/communication', icon: LucideMegaphone },
];

/** Top bar « + »: the two or three things one comes to do, each opening its page ready to fill. */
@Component({
  selector: 'pq-quick-actions',
  imports: [RouterLink, LucideDynamicIcon, LucidePlus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'open.set(false)', '(document:click)': 'outside($event)' },
  template: `
    @if (actions().length) {
      <button
        type="button"
        class="pq-btn pq-btn-icon trigger"
        [class.on]="open()"
        (click)="open.set(!open())"
        [attr.aria-expanded]="open()"
        aria-label="Actions rapides"
      >
        <svg lucidePlus [size]="18"></svg>
      </button>
      @if (open()) {
        <div class="pq-menu panel" animate.leave="pq-leave">
          @for (a of actions(); track a.label) {
            <a
              class="pq-menu-item"
              [routerLink]="a.path"
              [queryParams]="a.action ? { action: a.action } : null"
              (click)="open.set(false)"
            >
              <svg [lucideIcon]="$any(a.icon)" [size]="18"></svg> {{ a.label }}
            </a>
          }
        </div>
      }
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
    }
    .trigger svg {
      transition: transform var(--pq-dur-base) var(--pq-ease-out-back);
    }
    .trigger.on svg {
      transform: rotate(45deg);
    }
    .panel {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
    }
  `,
})
export class QuickActions {
  private readonly session = inject(Session);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly open = signal(false);
  protected readonly actions = computed(() => {
    if (this.session.isSuperadmin()) {
      return this.session.platformRole() === 'superadmin' ? CONSOLE : [];
    }
    return this.session.hasRole('owner', 'admin') ? COMPANY : AGENT;
  });

  protected outside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }
}
