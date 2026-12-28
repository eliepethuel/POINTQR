import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { LucideBuilding2, LucideChevronDown, LucideNetwork, LucideUsers } from '@lucide/angular';

import type { OrgTreeNode } from '../../api/models/org-tree-node';

/** Recursive, collapsible organisation tree; branches unfold with a staggered cascade. */
@Component({
  selector: 'pq-org-tree',
  imports: [LucideBuilding2, LucideChevronDown, LucideNetwork, LucideUsers],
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
                <svg lucideChevronDown [size]="18" [class.closed]="isClosed(node.id)"></svg>
              </button>
            } @else if (branched()) {
              <span class="toggle-space"></span>
            }
            <span class="pq-tile" aria-hidden="true">
              @switch (node.kind) {
                @case ('direction') {
                  <svg lucideBuilding2 [size]="18"></svg>
                }
                @case ('service') {
                  <svg lucideNetwork [size]="18"></svg>
                }
                @default {
                  <svg lucideUsers [size]="18"></svg>
                }
              }
            </span>
            <span class="names">
              <strong>{{ node.name }}</strong>
              <span class="kind"
                >{{ kindLabel[node.kind] ?? node.kind
                }}{{ node.manager_name ? ' · ' + node.manager_name : '' }}</span
              >
            </span>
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
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* Branches: a line comes down from the parent and turns to each child. */
    .tree:not(.root) {
      margin: 8px 0 0 32px;
    }
    li {
      position: relative;
      animation: branch var(--pq-dur-slow) var(--pq-ease-out-expo) both;
    }
    .tree:not(.root) > li::before {
      content: '';
      position: absolute;
      top: -8px;
      left: -14px;
      width: 14px;
      height: 40px;
      border: solid var(--pq-border-strong);
      border-width: 0 0 1px 1px;
      border-bottom-left-radius: 10px;
    }
    .tree:not(.root) > li:not(:last-child)::after {
      content: '';
      position: absolute;
      top: 24px;
      bottom: -8px;
      left: -14px;
      width: 1px;
      background: var(--pq-border-strong);
    }
    .node {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      min-height: 64px;
      padding: 10px 14px 10px 12px;
      border: 1px solid var(--pq-border);
      border-radius: var(--pq-radius);
      background: var(--pq-card-quiet);
      transition:
        border-color var(--pq-dur-fast) ease,
        background-color var(--pq-dur-fast) ease;
    }
    .node:hover {
      border-color: var(--pq-accent-line);
      background: var(--pq-hover);
    }
    .node[data-kind='service'] {
      --tone: var(--pq-info);
    }
    .node[data-kind='team'] {
      --tone: var(--pq-success);
    }
    .names {
      flex: 1 1 140px;
      display: grid;
      gap: 1px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .kind {
      color: var(--pq-text-muted);
      font-size: var(--pq-text-sm);
    }
    .end {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      margin-left: auto;
    }
    .toggle {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      margin: -6px;
      border: 0;
      border-radius: var(--pq-radius-xs);
      background: transparent;
      color: var(--pq-text-muted);
      cursor: pointer;
    }
    .toggle:hover {
      color: var(--pq-text);
    }
    .toggle svg {
      transition: transform var(--pq-dur-base) var(--pq-ease-out-expo);
    }
    .toggle svg.closed {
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
    @media (max-width: 600px) {
      .tree:not(.root) {
        margin-left: 18px;
      }
      .node {
        padding: 10px;
      }
      .pq-tile,
      .toggle-space {
        display: none;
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
