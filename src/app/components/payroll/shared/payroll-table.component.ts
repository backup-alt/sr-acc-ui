import { Component, input, output } from '@angular/core';
import type { ListSortOption } from '../../../shared/list-sort';
import { employeeList } from '../../employees/shared/employee-list';

export interface PayrollColumn<Row> {
  label: string;
  value: (row: Row) => string | number;
  numeric?: boolean;
  badge?: (row: Row) => string;
}

@Component({
  selector: 'app-payroll-table',
  standalone: false,
  templateUrl: './payroll-table.component.html',
  styleUrl: './payroll-table.component.scss',
})
export class PayrollTableComponent<Row extends { _id: string }> {
  readonly rows = input.required<readonly Row[]>();
  readonly columns = input.required<readonly PayrollColumn<Row>[]>();
  readonly sorts = input.required<readonly ListSortOption<Row>[]>();
  readonly category = input.required<(row: Row) => string>();
  readonly filters = input.required<readonly { key: string; label: string }[]>();
  readonly label = input.required<string>();
  readonly action = input('');
  readonly canAct = input<(row: Row) => boolean>(() => true);
  readonly rowAction = output<Row>();

  protected readonly list = employeeList(
    this.rows,
    (row) => this.columns().map((column) => String(column.value(row))),
    (row) => this.category()(row),
    this.filters,
  );
}
