import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import type { OrgTreeNode } from '../../api/models/org-tree-node';

/** Recursive, collapsible organisation tree; branches unfold with a staggered cascade. */
@Component({
  selector: 'pq-org-tree',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="tree" [class.root]="depth() === 0">
      @for (node of nodes(); track node.id; let i = $index) {
        <li [style.animation-delay.ms]="i * 70">
          <div class="node" [attr.data-kind]="node.kind">
            @if (hasChildren(node)) {
              <button
                type="button"
                class="toggle"
                (click)="toggle(node.id)"
                [attr.aria-expanded]="!isClosed(node.id)"
                [attr.aria-label]="isClosed(node.id) ? 'Déplier' : 'Replier'"
              >
                <span [class.closed]="isClosed(node.id)">▾</span>
              </button>
            } @else if (branched()) {
              <span class="toggle-space"></span>
            }
            <strong>{{ node.name }}</strong>
            <span class="kind">{{ kindLabel[node.kind] ?? node.kind }}</span>
            <span class="end">
              <span class="pq-badge"
                >{{ node.agent_count }} {{ node.agent_count > 1 ? 'agents' : 'agent' }}</span
              >
              @if (canInvite()) {
                <button
                  type="button"
                  class="pq-btn pq-btn-sm"
                  [attr.aria-label]="'Inviter dans ' + node.name"
                  (click)="invite.emit(node)"
                >
                  Inviter
                </button>
              }
            </span>
            @if (node.manager_name) {
              <span class="manager">Responsable : {{ node.manager_name }}</span>
            }
          </div>
          @if (hasChildren(node) && !isClosed(node.id)) {
            <pq-org-tree
              [nodes]="children(node)"
              [depth]="depth() + 1"
              [canInvite]="canInvite()"
              (invite)="invite.emit($event)"
            />
          }
        </li>
      }
    </ul>
  `,
  styles: `
    .tree {
      list-style: none;
      margin: 0;
      padding-left: 22px;
      border-left: 1px solid var(--pq-border);
    }
    .tree.root {
      padding-left: 0;
      border-left: 0;
    }
    li {
      animation: branch var(--pq-dur-slow) var(--pq-ease-out-expo) both;
    }
    .node {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 10px;
      padding: 12px 4px;
      border-bottom: 1px solid var(--pq-border);
    }
    .node strong::before {
      content: '';
      display: inline-block;
      width: 10px;
      height: 10px;
      margin-right: 10px;
      border-radius: 3px;
      background: var(--pq-surface-2);
      box-shadow: inset 0 0 0 1.5px var(--pq-text-muted);
    }
    .node[data-kind='direction'] strong::before {
      background: var(--pq-accent-fill);
      box-shadow: none;
    }
    .node[data-kind='service'] strong::before {
      background: var(--pq-accent-soft);
      box-shadow: inset 0 0 0 1.5px var(--pq-accent-text);
    }
    .end {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      margin-left: auto;
    }
    .manager {
      flex-basis: 100%;
      padding-left: 54px;
    }
    .kind {
      font-size: var(--pq-text-xs);
      color: var(--pq-text-muted);
    }
    .manager {
      font-size: 0.8125rem;
      color: var(--pq-text-muted);
    }
    .toggle {
      width: 36px;
      height: 36px;
      margin: -6px;
      border: 0;
      border-radius: var(--pq-radius-xs);
      background: transparent;
      color: var(--pq-text);
      cursor: pointer;
    }
    .toggle span {
      display: inline-block;
      transition: transform var(--pq-dur-base) var(--pq-ease-out-back);
    }
    .toggle span.closed {
      transform: rotate(-90deg);
    }
    .toggle-space {
      width: 24px;
    }
    @keyframes branch {
      from {
        opacity: 0;
        transform: translateX(-10px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      li {
        animation: none;
      }
    }
  `,
})
export class OrgTree {
  readonly nodes = input.required<readonly OrgTreeNode[]>();
  readonly depth = input(0);
  readonly canInvite = input(false);
  readonly invite = output<OrgTreeNode>();
  private readonly closed = signal<ReadonlySet<string>>(new Set());
  protected readonly kindLabel: Record<string, string> = {
    direction: 'Direction',
    service: 'Service',
    team: 'Équipe',
  };

  /** Room for the arrows only where a sibling has one: a flat list stays flush left. */
  protected readonly branched = computed(() => this.nodes().some((n) => this.hasChildren(n)));

  protected hasChildren(node: OrgTreeNode): boolean {
    return (node.children?.length ?? 0) > 0;
  }

  protected children(node: OrgTreeNode): OrgTreeNode[] {
    return (node.children ?? []) as unknown as OrgTreeNode[];
  }

  protected isClosed(id: string): boolean {
    return this.closed().has(id);
  }

  protected toggle(id: string): void {
    this.closed.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
}
