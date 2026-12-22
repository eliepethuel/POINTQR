import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';

import { Api } from '../../api/api';
import { authAvatarDelete } from '../../api/fn/auth/auth-avatar-delete';
import { authAvatarUpload } from '../../api/fn/auth/auth-avatar-upload';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../ui/toast';
import { Avatar } from './avatar';
import { PhotoCropper } from './photo-cropper';
import { PhotoViewer } from './photo-viewer';

const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Profile photo of the signed-in person: choose a picture, frame it in the cropper, then send
 * it (the server stores the circle), or go back to the initials. The new photo shows at once in the menu and the top bar.
 */
@Component({
  selector: 'pq-avatar-editor',
  imports: [Avatar, PhotoCropper, PhotoViewer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="editor">
      <div class="pick" [class.busy]="busy()">
        @if (current()) {
          <button
            type="button"
            class="view"
            title="Voir la photo"
            aria-label="Voir ma photo en grand"
            (click)="viewing.set(true)"
          >
            <pq-avatar [url]="current()" [name]="name()" [size]="size()" />
          </button>
        } @else {
          <pq-avatar [url]="null" [name]="name()" [size]="size()" />
        }
        <label class="badge" title="Choisir une photo">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"
            />
            <circle cx="12" cy="13" r="3" />
          </svg>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic"
            (change)="pick($event)"
            [disabled]="busy()"
            aria-label="Choisir une photo de profil"
          />
        </label>
      </div>
      <div class="actions">
        <strong>Photo de profil</strong>
        <span class="muted">JPEG, PNG ou WebP, 8 Mo au plus. Vous la recadrez avant l'envoi.</span>
        <div class="row">
          <label class="pq-btn pq-btn-sm file-btn">
            {{ busy() ? 'Envoi…' : current() ? 'Changer' : 'Ajouter une photo' }}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              (change)="pick($event)"
              [disabled]="busy()"
            />
          </label>
          @if (current()) {
            <button type="button" class="pq-btn pq-btn-ghost pq-btn-sm" (click)="viewing.set(true)">
              Voir
            </button>
            <button
              type="button"
              class="pq-btn pq-btn-ghost pq-btn-sm"
              [disabled]="busy()"
              (click)="remove()"
            >
              Retirer
            </button>
          }
        </div>
      </div>
    </div>
    @if (viewing() && current(); as photo) {
      <pq-photo-viewer [url]="photo" [name]="name().trim()" (closed)="viewing.set(false)" />
    }
    @if (pending(); as file) {
      <pq-photo-cropper
        [file]="file"
        (cropped)="upload($event, file.name)"
        (unreadable)="upload(file, file.name)"
        (cancelled)="pending.set(null)"
      />
    }
  `,
  styles: `
    .editor {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      min-width: 0;
    }
    .pick {
      position: relative;
      border-radius: 50%;
    }
    .view {
      display: block;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: none;
      cursor: zoom-in;
    }
    .pick.busy {
      opacity: 0.6;
    }
    .badge input,
    .file-btn input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
    }
    .badge {
      position: absolute;
      right: -2px;
      bottom: -2px;
      display: grid;
      place-items: center;
      overflow: hidden;
      cursor: pointer;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--pq-surface);
      border: 1px solid var(--pq-border);
      color: var(--pq-text);
    }
    .badge:focus-within {
      outline: 2px solid var(--pq-accent);
      outline-offset: 2px;
    }
    .actions {
      flex: 1 1 180px;
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 4px;
    }
    .file-btn {
      position: relative;
      overflow: hidden;
    }
  `,
})
export class AvatarEditor {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly toast = inject(ToastService);
  readonly url = input<string | null | undefined>(null);
  readonly name = input('');
  readonly size = input(72);
  readonly changed = output<string | null>();
  protected readonly busy = signal(false);
  protected readonly viewing = signal(false);
  /** The chosen picture, waiting to be framed. */
  protected readonly pending = signal<File | null>(null);
  private readonly override = signal<string | null | undefined>(undefined);
  protected current(): string | null {
    const o = this.override();
    return o === undefined ? (this.url() ?? null) : o;
  }

  protected async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      this.toast.error('Photo trop lourde : 8 Mo au maximum.');
      return;
    }
    this.pending.set(file);
  }

  protected async upload(photo: Blob, name: string): Promise<void> {
    this.pending.set(null);
    const file =
      photo instanceof File
        ? photo
        : new File([photo], name.replace(/\.\w+$/, '') + '.jpg', {
            type: photo.type,
          });
    await this.run(async () => {
      const res = await this.api.invoke(authAvatarUpload, { body: { photo: file } });
      this.apply(res.avatar_url ?? null);
      this.toast.success('Photo de profil mise à jour.');
    });
  }

  protected async remove(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(authAvatarDelete);
      this.apply(null);
    });
  }

  private apply(url: string | null): void {
    this.override.set(url);
    this.session.user.update((u) => (u ? { ...u, avatar_url: url } : u));
    this.changed.emit(url);
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await work();
    } catch (err) {
      this.toast.error(problemMessage(err, 'Photo refusée.'));
    } finally {
      this.busy.set(false);
    }
  }
}
