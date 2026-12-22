import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ResponsiveTable } from './responsive-table';

@Component({
  imports: [ResponsiveTable],
  template: `
    <table class="pq-table">
      <thead>
        <tr>
          <th>Nom</th>
          <th>Site</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Awa</td>
          <td></td>
          <td><button>Modifier</button></td>
        </tr>
      </tbody>
    </table>
  `,
})
class Host {}

describe('ResponsiveTable', () => {
  it('labels each cell with its column and marks the empty ones', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const cells = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('tbody td'),
    ];
    expect(cells.map((c) => c.dataset['label'])).toEqual(['Nom', 'Site', '']);
    expect(cells.map((c) => c.hasAttribute('data-empty'))).toEqual([false, true, false]);
    expect(cells[0]?.getAttribute('role')).toBe('cell');
  });
});
