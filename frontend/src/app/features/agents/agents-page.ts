import { ScrollingModule } from '@angular/cdk/scrolling';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { agentsCreate } from '../../api/fn/agents/agents-create';
import { agentsDeletePermanently } from '../../api/fn/agents/agents-delete-permanently';
import { agentsDevices } from '../../api/fn/agents/agents-devices';
import { agentsInvite } from '../../api/fn/agents/agents-invite';
import { agentsInviteAll } from '../../api/fn/agents/agents-invite-all';
import { agentsList } from '../../api/fn/agents/agents-list';
import { agentsPartialUpdate } from '../../api/fn/agents/agents-partial-update';
import { agentsRotateBadge } from '../../api/fn/agents/agents-rotate-badge';
import { joinCodesCreate } from '../../api/fn/join-codes/join-codes-create';
import { joinCodesList } from '../../api/fn/join-codes/join-codes-list';
import { orgUnitsList } from '../../api/fn/org-units/org-units-list';
import { sitesList } from '../../api/fn/sites/sites-list';
import type { Agent } from '../../api/models/agent';
import type { AgentRequest } from '../../api/models/agent-request';
import type { Invitation } from '../../api/models/invitation';
import type { JoinCode } from '../../api/models/join-code';
import { Session } from '../../core/auth/session';
import { onLinkAction } from '../../core/routing/link-action';
import { problemMessage } from '../../core/http/problem';
import { QrCanvas } from '../../kiosk/qr-canvas';
import { RevealOnScroll, Shimmer } from '../../shared/motion';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { reloadOnLive } from '../../core/realtime/live-reload';
import { ConfirmService } from '../../shared/ui/confirm';

type Draft = Partial<AgentRequest> & { id?: string };

/** Label of the shareable invitation link, so the same one is offered again. */
const SHARE_LABEL = "Lien d'invitation";

const PAGE = 500;
const NO_AGENTS: readonly Agent[] = [];

type Status = '' | 'active' | 'pending' | 'inactive';
const STATUSES: { value: Status; label: string }[] = [
  { value: '', label: 'Tous' },
  { value: 'active', label: 'Actifs' },
  { value: 'pending', label: 'En attente' },
  { value: 'inactive', label: 'Inactifs' },
];

@Component({
  selector: 'pq-agents-page',
  imports: [
    DatePipe,
    FormsModule,
    QrCanvas,
    RouterLink,
    ScrollingModule,
    PageHeader,
    Drawer,
    EmptyState,
    RevealOnScroll,
    Shimmer,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './agents-page.html',
  styleUrl: './agents-page.css',
})
export class AgentsPage {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly session = inject(Session);

  protected readonly search = signal('');
  private readonly debounced = signal('');
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly statuses = STATUSES;
  protected readonly status = signal<Status>('');
  protected readonly site = signal('');
  protected readonly unit = signal('');
  protected readonly filtered = computed(() =>
    Boolean(this.debounced() || this.status() || this.site() || this.unit()),
  );
  private readonly query = computed(() => ({
    search: this.debounced() || undefined,
    status: this.status() || undefined,
    site: this.site() || undefined,
    org_unit: this.unit() || undefined,
  }));

  protected readonly agents = resource({
    params: () => this.query(),
    loader: ({ params }) => this.api.invoke(agentsList, { limit: PAGE, ...params }),
  });
  private readonly live = reloadOnLive(['notification.created'], () => this.agents.reload());
  protected readonly sites = resource({ loader: () => this.api.invoke(sitesList, { limit: 500 }) });
  protected readonly units = resource({
    loader: () => this.api.invoke(orgUnitsList, { limit: 500 }),
  });

  /** The first page, then the next ones as they are asked for. */
  protected readonly rows = linkedSignal<readonly Agent[], readonly Agent[]>({
    source: () => (this.agents.hasValue() ? this.agents.value().results : NO_AGENTS),
    // Between two filters the list keeps its last lines, dimmed, instead of blinking.
    computation: (next, previous) =>
      next === NO_AGENTS && this.agents.isLoading() ? (previous?.value ?? next) : next,
  });
  protected readonly total = computed(() =>
    this.agents.hasValue() ? this.agents.value().count : this.rows().length,
  );
  protected readonly loadingMore = signal(false);

  /** Agents ticked for a common action; emptied when the list changes. */
  protected readonly none: ReadonlySet<string> = new Set();
  protected readonly picked = linkedSignal<ReadonlySet<string>>(() => {
    this.query();
    return this.none;
  });
  protected readonly bulk = signal<{ done: number; of: number } | null>(null);
  protected readonly canEdit = computed(() => this.session.hasRole('owner', 'admin'));
  /** Permanent deletion is for the main administrator (the creator of the space). */
  protected readonly deleting = signal(false);

  protected readonly selected = signal<Agent | null>(null);
  protected readonly devices = resource({
    params: () => this.selected()?.id,
    loader: ({ params }) => this.api.invoke(agentsDevices, { id: params }),
  });

  protected readonly draft = linkedSignal<Draft | null>(() => null);
  /** Last invitation made from the open agent panel (link shown as a QR, EF-09). */
  protected readonly invitation = linkedSignal<Invitation | null>(() => {
    this.selected();
    return null;
  });
  protected readonly inviting = signal(false);
  protected readonly saving = signal(false);

  constructor() {
    onLinkAction({ nouveau: () => this.edit(), inviter: () => void this.openShare() });
  }

  protected clearFilters(): void {
    this.search.set('');
    this.debounced.set('');
    this.status.set('');
    this.site.set('');
    this.unit.set('');
  }

  protected async more(): Promise<void> {
    this.loadingMore.set(true);
    try {
      const page = await this.api.invoke(agentsList, {
        limit: PAGE,
        offset: this.rows().length,
        ...this.query(),
      });
      this.rows.update((rows) => [...rows, ...page.results]);
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.loadingMore.set(false);
    }
  }

  protected pick(agent: Agent): void {
    this.picked.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(agent.id)) next.add(agent.id);
      return next;
    });
  }

  protected pickAll(): void {
    const all = this.picked().size === this.rows().length;
    this.picked.set(all ? this.none : new Set(this.rows().map((a) => a.id)));
  }

  /** Invites the ticked agents who have no access yet. */
  protected invitePicked(): Promise<void> {
    const agents = this.pickedAgents().filter(
      (a) => a.status === 'active' && a.account !== 'active',
    );
    if (!agents.length) {
      this.toast.show('Ces agents ont déjà leur accès.');
      return Promise.resolve();
    }
    return this.forEach(agents, 'invité(s)', (id) => this.api.invoke(agentsInvite, { id }));
  }

  protected async movePicked(field: 'site' | 'org_unit', select: HTMLSelectElement): Promise<void> {
    const value = select.value;
    const name = select.selectedOptions[0]?.text ?? '';
    select.value = '';
    if (!value) return;
    const agents = this.pickedAgents();
    const ok = await this.confirm.ask({
      title: `Affecter ${agents.length} agent(s) ?`,
      message: `${field === 'site' ? 'Nouveau site' : 'Nouveau service'} : ${name}.`,
      action: 'Affecter',
    });
    if (!ok) return;
    await this.forEach(agents, 'mis à jour', (id) =>
      this.api.invoke(agentsPartialUpdate, { id, body: { [field]: value } }),
    );
  }

  protected async deactivatePicked(): Promise<void> {
    const agents = this.pickedAgents().filter((a) => a.status === 'active');
    if (!agents.length) {
      this.toast.show('Aucun agent actif dans la sélection.');
      return;
    }
    const ok = await this.confirm.ask({
      title: `Désactiver ${agents.length} agent(s) ?`,
      message: 'Ils ne pourront plus pointer. Leur historique est conservé.',
      action: 'Désactiver',
      danger: true,
    });
    if (!ok) return;
    await this.forEach(agents, 'désactivé(s)', (id) =>
      this.api.invoke(agentsPartialUpdate, { id, body: { status: 'inactive' } }),
    );
  }

  private pickedAgents(): Agent[] {
    return this.rows().filter((a) => this.picked().has(a.id));
  }

  /** One request per agent, in order: what fails (a quota, a missing e-mail) is told at the end. */
  private async forEach(
    agents: readonly Agent[],
    done: string,
    action: (id: string) => Promise<unknown>,
  ): Promise<void> {
    let failed = 0;
    let reason = '';
    this.bulk.set({ done: 0, of: agents.length });
    for (const [i, agent] of agents.entries()) {
      try {
        await action(agent.id);
      } catch (err) {
        failed += 1;
        reason = problemMessage(err);
      }
      this.bulk.set({ done: i + 1, of: agents.length });
    }
    this.bulk.set(null);
    this.picked.set(this.none);
    this.agents.reload();
    if (agents.length > failed) this.toast.success(`${agents.length - failed} agent(s) ${done}.`);
    if (failed) this.toast.error(`${failed} agent(s) non traité(s) : ${reason}`);
  }

  /** Stops an agent from clocking in, or lets them again; nothing is erased. */
  protected async setStatus(agent: Agent, status: 'active' | 'inactive'): Promise<void> {
    if (
      status === 'inactive' &&
      !(await this.confirm.ask({
        title: `Désactiver ${agent.full_name} ?`,
        message: 'Cette personne ne pourra plus pointer. Son historique est conservé.',
        action: 'Désactiver',
        danger: true,
      }))
    )
      return;
    this.saving.set(true);
    try {
      const updated = await this.api.invoke(agentsPartialUpdate, {
        id: agent.id,
        body: { status },
      });
      this.selected.set(updated);
      this.toast.success(status === 'active' ? 'Agent réactivé.' : 'Agent désactivé.');
      this.agents.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.debounced.set(value.trim()), 250);
  }

  protected open(agent: Agent): void {
    this.selected.set(agent);
  }

  protected edit(agent?: Agent): void {
    this.selected.set(null);
    this.draft.set(
      agent
        ? {
            id: agent.id,
            employee_number: agent.employee_number,
            last_name: agent.last_name,
            first_names: agent.first_names,
            job_title: agent.job_title ?? '',
            phone: agent.phone ?? '',
            email: agent.email ?? '',
            site: agent.site ?? null,
            org_unit: agent.org_unit ?? null,
          }
        : {
            employee_number: '',
            last_name: '',
            first_names: '',
            job_title: '',
            site: null,
            org_unit: null,
          },
    );
  }

  protected async save(): Promise<void> {
    const draft = this.draft();
    if (!draft || this.saving()) return;
    this.saving.set(true);
    try {
      const { id, ...body } = draft;
      if (id) await this.api.invoke(agentsPartialUpdate, { id, body });
      else await this.api.invoke(agentsCreate, { body: body as AgentRequest });
      this.toast.success(id ? 'Agent mis à jour.' : 'Agent créé.');
      this.draft.set(null);
      this.agents.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Administrators: the agent disappears from the whole application. Their past check-ins stay
   * archived (kept 5 years, never shown); their e-mail is freed so they can create a new account.
   */
  protected async remove(agent: Agent): Promise<void> {
    if (
      !(await this.confirm.ask({
        title: `Supprimer ${agent.full_name} ?`,
        message:
          "L'agent disparaîtra de l'application et ne pourra plus se connecter. Ses pointages passés restent archivés, et il pourra recréer un compte.",
        action: 'Supprimer',
        danger: true,
      }))
    )
      return;
    this.deleting.set(true);
    try {
      await this.api.invoke(agentsDeletePermanently, { id: agent.id });
      this.toast.success(`${agent.full_name} a été supprimé.`);
      this.selected.set(null);
      this.agents.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.deleting.set(false);
    }
  }

  protected async rotateBadge(agent: Agent): Promise<void> {
    try {
      const updated = await this.api.invoke(agentsRotateBadge, { id: agent.id });
      this.selected.set(updated);
      this.toast.success("Nouveau badge généré : l'ancien n'est plus valable.");
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  /** Combined state of the app access: account (EF-09) then phone binding (RG-13). */
  protected access(agent: Agent): 'bound' | 'active' | 'invited' | 'none' {
    if (agent.account === 'active') return agent.has_device ? 'bound' : 'active';
    return agent.account === 'invited' ? 'invited' : 'none';
  }

  protected accessLabel(agent: Agent): string {
    return {
      bound: 'Compte activé, téléphone lié.',
      active: 'Compte activé : le téléphone sera lié à la première connexion.',
      invited: "Invitation envoyée : l'agent doit choisir son mot de passe depuis le lien.",
      none: "Pas encore d'accès : invitez l'agent (e-mail ou QR à scanner).",
    }[this.access(agent)];
  }

  protected async invite(agent: Agent): Promise<void> {
    this.inviting.set(true);
    try {
      const inv = await this.api.invoke(agentsInvite, { id: agent.id });
      // Update the agent first: the invitation panel resets when the selection changes.
      this.selected.set({ ...agent, account: 'invited' });
      this.invitation.set(inv);
      this.toast.success(
        inv.sent_to ? `Invitation envoyée à ${inv.sent_to}.` : 'Lien d’activation prêt.',
      );
      this.agents.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.inviting.set(false);
    }
  }

  // --- « Inviter des agents »: one shareable link with the company code (join code, EF-52) ---
  protected readonly shareOpen = signal(false);
  protected readonly sharing = signal(false);
  protected readonly shareCode = signal<JoinCode | null>(null);

  /** Reuses the active invitation link, or creates one valid 30 days for any number of agents. */
  protected async openShare(): Promise<void> {
    this.shareOpen.set(true);
    if (this.shareCode()?.state === 'active') return;
    this.sharing.set(true);
    try {
      const page = await this.api.invoke(joinCodesList, { limit: 100 });
      const reusable = page.results.find(
        (c) =>
          c.state === 'active' &&
          c.label === SHARE_LABEL &&
          !c.org_unit &&
          !c.max_uses &&
          !c.email_domain,
      );
      this.shareCode.set(
        reusable ??
          (await this.api.invoke(joinCodesCreate, { body: { label: SHARE_LABEL, days: 30 } })),
      );
    } catch (err) {
      this.toast.error(problemMessage(err, "Impossible de préparer le lien d'invitation."));
      this.shareOpen.set(false);
    } finally {
      this.sharing.set(false);
    }
  }

  protected closeShare(): void {
    this.shareOpen.set(false);
    this.agents.reload(); // the people who joined in the meantime
  }

  protected async shareLink(link: string): Promise<void> {
    const text = `Rejoignez ${this.session.company()?.legal_name ?? 'notre entreprise'} sur PointQR : ${link}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Invitation PointQR', text, url: link });
        return;
      } catch {
        return; // cancelled by the user
      }
    }
    await this.copy(link);
  }

  protected whatsapp(link: string): string {
    const name = this.session.company()?.legal_name ?? 'notre entreprise';
    return `https://wa.me/?text=${encodeURIComponent(`Rejoignez ${name} sur PointQR : ${link}`)}`;
  }

  protected async inviteAll(): Promise<void> {
    this.inviting.set(true);
    try {
      const r = await this.api.invoke(agentsInviteAll);
      this.toast.success(
        r.invited
          ? `${r.invited} agent(s) invité(s) : ${r.emailed} par e-mail, ${r.without_email} sans e-mail (lien à remettre depuis leur fiche).`
          : 'Tous les agents actifs ont déjà un accès ou une invitation en cours.',
      );
      this.agents.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.inviting.set(false);
    }
  }

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success('Lien copié.');
    } catch {
      this.toast.error('Copie impossible : sélectionnez le lien à la main.');
    }
  }

  protected patchDraft(patch: Partial<Draft>): void {
    this.draft.update((d) => (d ? { ...d, ...patch } : d));
  }

  protected trackById(_: number, agent: Agent): string {
    return agent.id;
  }
}
