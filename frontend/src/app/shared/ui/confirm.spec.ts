import { TestBed } from '@angular/core/testing';

import { ConfirmService } from './confirm';

describe('ConfirmService', () => {
  it('answers true when the action is accepted and false when cancelled', async () => {
    const confirm = TestBed.inject(ConfirmService);
    const accepted = confirm.ask({ title: 'Supprimer ?', action: 'Supprimer' });
    confirm.settle('');
    expect(await accepted).toBe(true);
    const cancelled = confirm.ask({ title: 'Supprimer ?', action: 'Supprimer' });
    confirm.settle(null);
    expect(await cancelled).toBe(false);
    expect(confirm.pending()).toBeNull();
  });

  it('gives back the text, and cancels a question replaced by another one', async () => {
    const confirm = TestBed.inject(ConfirmService);
    const first = confirm.ask({ title: 'Première', action: 'Oui' });
    const second = confirm.askText({ title: 'Note', action: 'Enregistrer', field: 'Note' });
    expect(await first).toBe(false);
    confirm.settle('vu avec le client');
    expect(await second).toBe('vu avec le client');
  });
});
