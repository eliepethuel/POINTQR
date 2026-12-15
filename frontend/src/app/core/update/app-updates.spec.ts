import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { SwUpdate, type VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';

import { AppUpdates, RELOAD_PAGE, RETRY_EVERY_MS } from './app-updates';

/** A document whose path and visibility the test chooses. */
function fakeDocument(path: string) {
  const listeners: (() => void)[] = [];
  const doc = {
    location: { pathname: path },
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (_: string, fn: () => void) => listeners.push(fn),
    removeEventListener: () => undefined,
    hide() {
      doc.visibilityState = 'hidden';
      listeners.forEach((fn) => fn());
    },
  };
  return doc;
}

function setup(path: string) {
  const versionUpdates = new Subject<VersionEvent>();
  const unrecoverable = new Subject<{ type: 'UNRECOVERABLE_STATE'; reason: string }>();
  const reload = vi.fn();
  const doc = fakeDocument(path);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SwUpdate,
        useValue: {
          isEnabled: true,
          versionUpdates,
          unrecoverable,
          checkForUpdate: vi.fn().mockResolvedValue(false),
        },
      },
      { provide: DOCUMENT, useValue: doc },
      { provide: RELOAD_PAGE, useValue: reload },
    ],
  });
  const updates = TestBed.inject(AppUpdates);
  const newVersion = () =>
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    });
  return { updates, reload, doc, newVersion, unrecoverable };
}

describe('AppUpdates', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('offers the new version in the back-office without reloading on its own', () => {
    const { updates, reload, newVersion } = setup('/app/tableau-de-bord');
    newVersion();
    expect(updates.mode()).toBe('banner');
    expect(updates.ready()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    updates.applyNow();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads the kiosk on its own, once no scan is in progress', () => {
    const { updates, reload, newVersion } = setup('/kiosk');
    let scanning = true;
    updates.holdWhile(() => scanning);
    newVersion();
    expect(reload).not.toHaveBeenCalled();
    scanning = false;
    vi.advanceTimersByTime(RETRY_EVERY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads the agent app only when it goes to the background', () => {
    const { reload, doc, newVersion } = setup('/agent');
    newVersion();
    expect(reload).not.toHaveBeenCalled();
    doc.hide();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads cleanly when the cached copy is broken', () => {
    const { reload, unrecoverable } = setup('/app/agents');
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'missing file' });
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
