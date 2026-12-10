import { computed, signal } from '@angular/core';

interface FilterChoice {
  key: string;
  label: string;
}

export function employeeList<Row>(
  records: () => readonly Row[],
  searchFields: (row: Row) => (string | null | undefined)[],
  category: (row: Row) => string,
  choices: () => readonly FilterChoice[],
) {
  const search = signal('');
  const filter = signal('all');
  const matches = computed(() => {
    const query = search().trim().toLowerCase();
    return query
      ? records().filter((row) =>
          searchFields(row).some((field) => field?.toLowerCase().includes(query)),
        )
      : records();
  });
  const filters = computed(() => {
    const counts = new Map<string, number>();
    for (const row of matches()) {
      const key = category(row);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [
      { key: 'all', label: 'All', count: matches().length },
      ...choices().map((choice) => ({ ...choice, count: counts.get(choice.key) ?? 0 })),
    ];
  });
  const rows = computed(() => {
    const key = filter();
    return key === 'all' ? matches() : matches().filter((row) => category(row) === key);
  });
  const narrowed = computed(() => Boolean(search().trim()) || filter() !== 'all');

  function reset() {
    search.set('');
    filter.set('all');
  }

  return { search, filter, filters, rows, narrowed, reset };
}
