import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Component, inject, computed, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import type {
  PayrollEmployee,
  PayComponent,
  SalaryAssignment,
  SalaryStructure,
} from '../../../interface/payroll';
import { alphabetical, dateSorts } from '../../../shared/list-sort';
import { amountToIndianWords } from '../../../utils/number-to-words';
import { currentMonth, minorUnits, PayrollPage } from '../shared/payroll-page';
import type { PayrollColumn } from '../shared/payroll-table.component';

type StructureComponentInput = Pick<PayComponent, 'label' | 'kind'> &
  Partial<Pick<PayComponent, 'amountMinor'>>;

const COMPONENT_GROUPS = [
  {
    kind: 'earning',
    title: 'Earnings',
    addLabel: '+ Add earning',
    defaults: [
      'Basic Salary',
      'House Rent Allowance',
      'Conveyance Allowance',
      'Medical Allowance',
      'Special Allowance',
    ],
  },
  {
    kind: 'statutory',
    title: 'Deductions',
    addLabel: '+ Add deduction',
    defaults: ['EPF', 'Health Insurance', 'Professional Tax', 'TDS'],
  },
] as const;

function componentForm(component: StructureComponentInput) {
  return new FormGroup({
    label: new FormControl(component.label, {
      nonNullable: true,
      validators: [Validators.maxLength(120)],
    }),
    kind: new FormControl<PayComponent['kind']>(component.kind, {
      nonNullable: true,
    }),
    amount: new FormControl<number | null>(
      component.amountMinor === undefined ? null : component.amountMinor / 100,
      {
        validators: [
          Validators.min(0),
          Validators.max(1_000_000_000),
          Validators.pattern(/^\d+(\.\d{1,2})?$/),
        ],
      },
    ),
  });
}

@Component({
  selector: 'app-salary-structures',
  standalone: false,
  templateUrl: './salary-structures.component.html',
  styleUrl: './salary-structures.component.scss',
})
export class SalaryStructuresComponent extends PayrollPage {
  private readonly route = inject(ActivatedRoute);
  protected readonly structures = signal<SalaryStructure[]>([]);
  protected readonly assignments = signal<SalaryAssignment[]>([]);
  protected readonly employees = signal<PayrollEmployee[]>([]);
  protected readonly employeeById = computed(
    () => new Map(this.employees().map((employee) => [employee._id, employee])),
  );
  protected readonly tab = signal<'structures' | 'assignments'>('structures');
  protected readonly editing = signal<'structure' | 'assignment' | 'bulk' | null>(null);
  protected readonly bulkSelection = signal<readonly string[]>([]);
  protected readonly reviewingBulk = signal(false);
  protected readonly bulkNames = computed(() =>
    this.employees().filter((row) => this.bulkSelection().includes(row._id)),
  );
  protected readonly editId = signal<string | undefined>(undefined);
  protected readonly structureForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    components: new FormArray<ReturnType<typeof componentForm>>([]),
  });
  protected readonly assignmentForm = new FormGroup({
    employeeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    structureId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    effectiveMonth: new FormControl(currentMonth(), {
      nonNullable: true,
      validators: Validators.required,
    }),
  });

  protected readonly componentGroups = COMPONENT_GROUPS;
  protected readonly structureValues = toSignal(this.structureForm.valueChanges);
  protected readonly structureTotals = computed(() => {
    this.structureValues();
    const rows = this.structureForm.controls.components.getRawValue();
    const gross = rows
      .filter((row) => row.kind === 'earning')
      .reduce((sum, row) => sum + minorUnits(row.amount || 0), 0);
    const statutory = rows
      .filter((row) => row.kind === 'statutory')
      .reduce((sum, row) => sum + minorUnits(row.amount || 0), 0);
    return { gross, statutory, baseline: gross - statutory };
  });
  protected readonly netInWords = computed(() => {
    const net = this.structureTotals().baseline;
    return net === 0 ? '' : (net < 0 ? 'Minus ' : '') + amountToIndianWords(Math.abs(net) / 100);
  });
  protected readonly assignmentValues = toSignal(this.assignmentForm.valueChanges);
  protected readonly chosenStructure = computed(() => {
    this.assignmentValues();
    return this.structures().find(
      (row) => row._id === this.assignmentForm.controls.structureId.value,
    );
  });
  private readonly employeeSearch = signal('');
  protected readonly visibleAssignments = computed(() => {
    const code = this.employeeSearch();
    return code
      ? this.assignments().filter((row) => this.employeeById().get(row.employeeId)?.code === code)
      : this.assignments();
  });

  protected readonly structureColumns: PayrollColumn<SalaryStructure>[] = [
    { label: 'Structure', value: (row) => row.name },
    { label: 'Components', value: (row) => row.components.length, numeric: true },
    {
      label: 'Monthly gross',
      value: (row) => this.money(this.gross(row.components)),
      numeric: true,
    },
  ];
  protected readonly structureSorts = [
    alphabetical<SalaryStructure>('Name A–Z', (row) => row.name),
    alphabetical<SalaryStructure>('Name Z–A', (row) => row.name, true),
  ];
  protected readonly structureKey = (row: SalaryStructure) =>
    row.components.some((item) => item.kind === 'statutory') ? 'with' : 'without';
  protected readonly structureFilters = [
    { key: 'with', label: 'With statutory items' },
    { key: 'without', label: 'Without statutory items' },
  ];
  protected readonly assignmentColumns: PayrollColumn<SalaryAssignment>[] = [
    { label: 'Employee', value: (row) => this.person(row.employeeId) },
    { label: 'Structure', value: (row) => row.structureName },
    { label: 'Effective month', value: (row) => row.effectiveMonth },
    {
      label: 'Monthly gross',
      value: (row) => this.money(this.gross(row.components)),
      numeric: true,
    },
  ];
  protected readonly assignmentSorts = dateSorts<SalaryAssignment>(
    (row) => row.effectiveMonth,
    alphabetical('Employee A–Z', (row) => this.person(row.employeeId)),
  );
  protected readonly assignmentKey = (row: SalaryAssignment) =>
    this.employeeById().get(row.employeeId)?.status ?? 'inactive';
  protected readonly assignmentFilters = [
    { key: 'active', label: 'Active employees' },
    { key: 'inactive', label: 'Inactive employees' },
  ];

  ngOnInit() {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('tab') === 'assignments') this.tab.set('assignments');
    this.employeeSearch.set(params.get('search') ?? '');
    this.load();
  }

  protected showAllAssignments() {
    this.employeeSearch.set('');
  }

  protected readonly filteredAssignments = this.employeeSearch.asReadonly();

  protected openStructure(row?: SalaryStructure, copy = false) {
    this.error.set('');
    this.editId.set(copy ? undefined : row?._id);
    this.structureForm.controls.name.reset(
      copy && row ? `${row.name.slice(0, 113)} (copy)` : (row?.name ?? ''),
    );
    this.structureForm.controls.components.clear();
    if (row) {
      row.components.forEach((component) => this.addComponent(component));
    } else {
      for (const { kind, defaults } of this.componentGroups) {
        defaults.forEach((label) => this.addComponent({ label, kind }));
      }
    }
    this.editing.set('structure');
  }

  protected copyStructure() {
    const row = this.structures().find((item) => item._id === this.editId());
    if (row) this.openStructure(row, true);
  }

  protected openAssignment(row?: SalaryAssignment) {
    this.error.set('');
    this.assignmentForm.reset(
      row ?? {
        employeeId: this.route.snapshot.queryParamMap.get('employeeId') ?? '',
        structureId: this.structures().length === 1 ? this.structures()[0]._id : '',
        effectiveMonth: this.payPeriod.month(),
      },
    );
    const { employeeId, effectiveMonth } = this.assignmentForm.controls;
    if (row) {
      employeeId.disable();
      effectiveMonth.disable();
    } else {
      employeeId.enable();
      effectiveMonth.enable();
    }
    this.editing.set('assignment');
  }

  protected openBulk() {
    this.openAssignment();
    this.assignmentForm.controls.employeeId.disable();
    this.bulkSelection.set([]);
    this.reviewingBulk.set(false);
    this.editing.set('bulk');
  }

  protected close() {
    this.error.set('');
    this.editing.set(null);
    this.reviewingBulk.set(false);
  }

  protected addComponent(component: StructureComponentInput) {
    if (this.structureForm.controls.components.length < 30)
      this.structureForm.controls.components.push(componentForm(component));
  }

  protected saveStructure() {
    if (!this.valid(this.structureForm)) return;
    const { name, components: entered } = this.structureForm.getRawValue();
    const components = entered
      .map(({ label, kind, amount }) => ({
        label: label.trim(),
        kind,
        amountMinor: minorUnits(amount ?? 0),
      }))
      .filter(({ amountMinor }) => amountMinor > 0);
    if (!components.some((row) => row.kind === 'earning')) {
      this.error.set('Enter a positive amount for at least one earning.');
      return;
    }
    const names = components.map(({ label }) => label.trim().toLowerCase());
    if (!name.trim() || names.some((label) => !label) || new Set(names).size !== names.length) {
      this.error.set('Enter a structure name and a different name for each pay component.');
      return;
    }
    this.write(
      this.api.saveStructure(
        {
          name,
          components,
        },
        this.editId(),
      ),
      () => this.saved('Salary structure saved.'),
    );
  }

  protected assign() {
    if (!this.valid(this.assignmentForm)) return;
    const { employeeId, ...assignment } = this.assignmentForm.getRawValue();
    if (this.editing() === 'bulk') {
      const employeeIds = [...this.bulkSelection()];
      if (!employeeIds.length) {
        this.error.set('Select at least one employee.');
        return;
      }
      if (!this.reviewingBulk()) {
        this.error.set('');
        this.reviewingBulk.set(true);
        return;
      }
      this.write(this.api.assignBulk({ ...assignment, employeeIds }), ({ created }) =>
        this.saved(`Salary structures assigned to ${created} employee(s).`),
      );
      return;
    }
    this.write(this.api.assign({ ...assignment, employeeId }), () =>
      this.saved('Salary assignment saved.'),
    );
  }

  private load() {
    this.read(
      forkJoin({
        structures: this.api.structures(),
        assignments: this.api.assignments(),
        employees: this.api.employees(),
      }),
      ({ structures, assignments, employees }) => {
        this.structures.set(structures);
        this.assignments.set(assignments);
        this.employees.set(employees);
      },
    );
  }

  private saved(message: string) {
    this.close();
    this.notice.set(message);
    this.load();
  }

  private person(id: string) {
    const employee = this.employeeById().get(id);
    return employee ? `${employee.name} · ${employee.code}` : '—';
  }

  protected gross(rows: PayComponent[]) {
    return rows
      .filter((row) => row.kind === 'earning')
      .reduce((total, row) => total + row.amountMinor, 0);
  }
}
