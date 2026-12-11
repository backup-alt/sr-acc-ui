import { Component, computed, input, signal } from '@angular/core';
import { todayIsoDate } from '../utils/format';
import type { SelectOption } from './ui-select/ui-select.component';

export interface ListSortOption<Row> extends SelectOption {
  compare: (a: Row, b: Row) => number;
}

type DateValue<Row> = (row: Row) => string | null | undefined;

function sortOption<Row>(
  label: string,
  compare: ListSortOption<Row>['compare'],
): ListSortOption<Row> {
  return { value: label, label, compare };
}

export function dateSorts<Row>(date: DateValue<Row>, ...options: ListSortOption<Row>[]) {
  const day = (row: Row) => date(row)?.slice(0, 10) ?? '';
  const compare = (a: Row, b: Row, direction: number) => {
    const first = day(a);
    const second = day(b);
    if (!first || !second) return Number(!first) - Number(!second);
    return direction * first.localeCompare(second);
  };
  return [
    sortOption<Row>('Newest first', (a, b) => compare(a, b, -1)),
    sortOption<Row>('Oldest first', (a, b) => compare(a, b, 1)),
    ...options,
  ];
}

export function highestFirst<Row>(label: string, value: (row: Row) => number) {
  return sortOption<Row>(label, (a, b) => value(b) - value(a));
}

export function earliestUpcoming<Row>(label: string, date: DateValue<Row>) {
  return sortOption<Row>(label, (a, b) => {
    const today = Date.parse(todayIsoDate());
    const deadline = (row: Row) => {
      const value = Date.parse(date(row)?.slice(0, 10) ?? '');
      return value >= today ? value : Number.MAX_SAFE_INTEGER;
    };
    return deadline(a) - deadline(b);
  });
}

export function alphabetical<Row>(label: string, name: (row: Row) => string, descending = false) {
  return sortOption<Row>(label, (a, b) => (descending ? -1 : 1) * name(a).localeCompare(name(b)));
}

@Component({
  selector: 'app-list-sort',
  standalone: false,
  template: `
    @if (activeOption(); as active) {
      <app-select
        [ariaLabel]="'Sort: ' + active.label"
        [attr.title]="'Sort: ' + active.label"
        [class.has-custom-sort]="active !== options()[0]"
        [options]="options()"
        [searchable]="false"
        [value]="active.value"
        (valueChange)="selection.set($event)"
      />
    }
  `,
})
export class ListSortComponent<Row> {
  readonly rows = input.required<readonly Row[]>();
  readonly options = input.required<readonly ListSortOption<Row>[]>();
  protected readonly selection = signal('');
  protected readonly activeOption = computed(
    () => this.options().find((option) => option.value === this.selection()) ?? this.options()[0],
  );
  readonly sortedRows = computed(() => {
    const rows = this.rows();
    const option = this.activeOption();
    return option ? [...rows].sort(option.compare) : rows;
  });
}
