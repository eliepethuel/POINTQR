import { TestBed } from '@angular/core/testing';

import { Api } from '../../api/api';
import { reportSchedulesCreate } from '../../api/fn/report-schedules/report-schedules-create';
import type { ReportKindEnum } from '../../api/models/report-kind-enum';
import { Session } from '../../core/auth/session';
import { SchedulesPanel } from './schedules-panel';

const KINDS: { value: ReportKindEnum; label: string }[] = [
  { value: 'punctuality', label: 'Ponctualité' },
  { value: 'payroll', label: 'Éléments de paie' },
  { value: 'badges', label: 'Badges QR' },
];

describe('SchedulesPanel', () => {
  const sent: unknown[] = [];

  async function setup() {
    sent.length = 0;
    const invoke = (fn: unknown, params: { body?: unknown }) => {
      if (fn === reportSchedulesCreate) sent.push(params.body);
      return Promise.resolve({ results: [] });
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { invoke } },
        { provide: Session, useValue: { hasRole: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(SchedulesPanel);
    fixture.componentRef.setInput('kinds', KINDS);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const boxes = () => [...root.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    const click = async (index: number) => {
      boxes()[index]?.click();
      await fixture.whenStable();
    };
    return { fixture, root, boxes, click };
  }

  it('offers all the reports at once, without the documents that cannot be scheduled', async () => {
    const { root, boxes, click } = await setup();
    expect(boxes().map((b) => b.checked)).toEqual([false, true, false]);
    expect(boxes()[0]?.indeterminate).toBe(true);
    await click(0);
    expect(boxes().map((b) => b.checked)).toEqual([true, true, true]);
    expect(root.querySelector('.summary')?.textContent).toContain('Tous les rapports');
    await click(0);
    expect(boxes().map((b) => b.checked)).toEqual([false, false, false]);
    expect(root.querySelector('.summary')?.textContent).toContain('au moins un rapport');
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true);
  });

  it('sends the chosen reports', async () => {
    const { fixture, root, click } = await setup();
    await click(2);
    const recipients = root.querySelector('input[name=recipients]') as HTMLInputElement;
    recipients.value = 'rh@entreprise.ci';
    recipients.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('button[type=submit]')?.click();
    await fixture.whenStable();
    expect(sent).toEqual([
      expect.objectContaining({
        kinds: ['punctuality', 'payroll'],
        recipients: ['rh@entreprise.ci'],
      }),
    ]);
  });
});
