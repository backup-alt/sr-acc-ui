import { DestroyRef, Directive, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin, map, type Observable } from 'rxjs';
import type { EmployeeMaster, MasterInputs, MasterRecord } from '../../../interface/employees';
import { EmployeesApiService } from '../../../services/employees/employees-api.service';
import { accessError } from '../../../services/access-api.service';
import { SessionService } from '../../../services/session.service';
import { alphabetical } from '../../../shared/list-sort';
import { employeeList } from './employee-list';

export function recordName(records: readonly { _id: string; name: string }[], id: string | null) {
  return records.find((row) => row._id === id)?.name ?? '—';
}

@Directive()
export abstract class MasterEditor<M extends EmployeeMaster> {
  protected readonly api = inject(EmployeesApiService);
  protected readonly session = inject(SessionService);
  protected readonly destroyRef = inject(DestroyRef);
  protected abstract readonly resource: M;
  protected readonly rows = signal<MasterRecord<M>[]>([]);
  protected abstract filterKey(row: MasterRecord<M>): string;
  protected abstract filterChoices(): readonly { key: string; label: string }[];
  protected readonly list = employeeList(
    this.rows,
    (row) => [row.name, 'code' in row ? row.code : null],
    (row) => this.filterKey(row),
    () => this.filterChoices(),
  );
  protected readonly sortOptions = [
    alphabetical<MasterRecord<M>>('Name A–Z', (row) => row.name),
    alphabetical<MasterRecord<M>>('Name Z–A', (row) => row.name, true),
  ];
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly editing = signal<MasterRecord<M> | 'new' | null>(null);

  protected abstract resetEditor(row?: MasterRecord<M>): void;

  protected load(lookups?: Observable<unknown>) {
    this.loading.set(true);
    this.error.set('');
    const records = this.api.listMaster(this.resource);
    const request = lookups ? forkJoin([records, lookups]).pipe(map(([rows]) => rows)) : records;
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (rows) => this.rows.set(rows),
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }

  protected open(row?: MasterRecord<M>) {
    this.error.set('');
    this.notice.set('');
    this.resetEditor(row);
    this.editing.set(row ?? 'new');
  }

  protected closeEditor() {
    this.error.set('');
    this.editing.set(null);
  }

  protected persist(input: MasterInputs[M]) {
    const editing = this.editing();
    if (!editing || this.saving()) return;
    this.error.set('');
    this.notice.set('');
    this.saving.set(true);
    this.api
      .saveMaster(this.resource, input, editing === 'new' ? undefined : editing._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (row) => {
          this.rows.update((rows) =>
            [...rows.filter((item) => item._id !== row._id), row].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
          );
          this.editing.set(null);
          this.notice.set('Changes saved.');
        },
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }
}
