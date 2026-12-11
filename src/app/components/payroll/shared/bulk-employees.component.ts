import { Component, computed, input, model, signal } from '@angular/core';
import type { PayrollEmployee } from '../../../interface/payroll';

@Component({
  selector: 'app-payroll-bulk-employees',
  standalone: false,
  templateUrl: './bulk-employees.component.html',
  styleUrl: './bulk-employees.component.scss',
})
export class BulkEmployeesComponent {
  readonly employees = input.required<readonly PayrollEmployee[]>();
  readonly selection = model.required<readonly string[]>();
  protected readonly limit = 100;
  protected readonly search = signal('');
  protected readonly selected = computed(() => new Set(this.selection()));
  protected readonly visible = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.employees().filter(({ name, code }) =>
      `${name} ${code}`.toLowerCase().includes(query),
    );
  });
  protected readonly canSelectVisible = computed(
    () =>
      this.visible().some((row) => !this.selected().has(row._id)) &&
      this.selection().length +
        this.visible().filter((row) => !this.selected().has(row._id)).length <=
        this.limit,
  );

  protected toggle(id: string, checked: boolean) {
    if (!checked) this.selection.update((ids) => ids.filter((item) => item !== id));
    else if (this.selection().length < this.limit && !this.selected().has(id)) {
      this.selection.update((ids) => [...ids, id]);
    }
  }

  protected selectVisible() {
    if (this.canSelectVisible()) {
      this.selection.set([
        ...new Set([...this.selection(), ...this.visible().map((row) => row._id)]),
      ]);
    }
  }
}
