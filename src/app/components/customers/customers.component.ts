import {
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import {
  INDIAN_GST_STATES,
  STATE_SELECT_OPTIONS,
  type CreditClearanceStatus,
  type CustomerDetailResponse,
  type CustomerPayload,
  type CustomerRecord,
  type CustomerRemarkCategory,
  type CustomerStatus,
  type CustomerType,
  type GstTreatment,
} from '../../interface/sales';
import { SalesApiService, salesError } from '../../services/sales-api.service';
import { SessionService } from '../../services/session.service';
import type { SelectOption } from '../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../utils/format';
import { alphabetical, highestFirst } from '../../shared/list-sort';

@Component({
  selector: 'app-customers',
  standalone: false,
  templateUrl: './customers.component.html',
  styleUrl: './customers.component.scss',
})
export class CustomersComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  protected readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly pageMode = signal<'list' | 'create'>('list');

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly customerTypeOptions: readonly SelectOption[] = [
    { value: 'existing', label: 'Existing' },
    { value: 'new', label: 'New' },
    { value: 'distributor', label: 'Distributor' },
    { value: 'export', label: 'Export' },
  ];
  protected readonly gstTreatmentOptions: readonly SelectOption[] = [
    { value: 'registered', label: 'Registered Regular' },
    { value: 'unregistered', label: 'Unregistered' },
    { value: 'sez', label: 'SEZ' },
    { value: 'export', label: 'Export' },
  ];
  protected readonly statusOptions: readonly SelectOption[] = [
    { value: 'active', label: 'Active' },
    { value: 'on_hold', label: 'Credit Hold' },
    { value: 'inactive', label: 'Inactive' },
  ];
  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly customers = signal<CustomerRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = [
    alphabetical<CustomerRecord>('Name A–Z', (row) => row.name),
    alphabetical<CustomerRecord>('Name Z–A', (row) => row.name, true),
    highestFirst<CustomerRecord>('Highest outstanding', (row) => row.outstandingBalance ?? 0),
    highestFirst<CustomerRecord>('Highest credit limit', (row) => row.creditLimit),
  ];

  protected readonly detail = signal<CustomerDetailResponse | null>(null);
  protected readonly detailTab = signal<
    'quotations' | 'orders' | 'invoices' | 'creditNotes' | 'remarks'
  >('invoices');
  protected readonly activityFilter = signal<'all' | 'remark' | 'payment'>('all');
  protected readonly remarkText = signal('');
  protected readonly remarkCategory = signal<CustomerRemarkCategory>('payment_followup');
  protected readonly remarkFollowUpDate = signal('');
  protected readonly creditClearRemarks = signal('');
  protected readonly remarkSaving = signal(false);
  protected readonly deleteTarget = signal<CustomerRecord | null>(null);

  protected readonly filteredActivityLog = computed(() => {
    const entries = this.detail()?.activityLog ?? [];
    const kind = this.activityFilter();
    return kind === 'all' ? entries : entries.filter((e) => e.kind === kind);
  });

  // Blurred Create / Edit Modal (Multi-step wizard)
  protected readonly editorOpen = signal(false);
  protected readonly currentStep = signal<1 | 2 | 3 | 4>(1);
  protected readonly stepError = signal('');
  protected readonly wizardSteps = [
    { step: 1 as const, label: 'Basic & Contact', subtitle: 'Identity & primary contact' },
    { step: 2 as const, label: 'Tax & GST', subtitle: 'GSTIN, PAN & treatment' },
    { step: 3 as const, label: 'Addresses', subtitle: 'Billing & shipping locations' },
    { step: 4 as const, label: 'Commercial', subtitle: 'Credit limit, terms & notes' },
  ];
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingCode = signal('');
  protected readonly formName = signal('');
  protected readonly formCompany = signal('');
  protected readonly formType = signal<CustomerType>('existing');
  protected readonly formContact = signal('');
  protected readonly formPhone = signal('');
  protected readonly formEmail = signal('');
  protected readonly formGstin = signal('');
  protected readonly formPan = signal('');
  protected readonly formGstTreatment = signal<GstTreatment>('registered');
  protected readonly formBillLine1 = signal('');
  protected readonly formBillCity = signal('');
  protected readonly formBillStateCode = signal('33');
  protected readonly formBillPin = signal('');
  protected readonly formSameShipping = signal(true);
  protected readonly formShipLine1 = signal('');
  protected readonly formShipCity = signal('');
  protected readonly formShipStateCode = signal('33');
  protected readonly formShipPin = signal('');
  protected readonly formCreditLimit = signal(500_000);
  protected readonly formPaymentTerms = signal(30);
  protected readonly formOpeningBal = signal(0);
  protected readonly formSalesOwner = signal('');
  protected readonly formStatus = signal<CustomerStatus>('active');
  protected readonly formNotes = signal('');

  protected readonly statusTabs = computed(() => {
    const rows = this.customers();
    const count = (s: CustomerStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'active', label: 'Active', count: count('active') },
      { key: 'on_hold', label: 'Credit Hold', count: count('on_hold') },
      { key: 'inactive', label: 'Inactive', count: count('inactive') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.customers().filter((c) => {
      if (st !== 'all' && c.status !== st) return false;
      if (!q) return true;
      return (
        c.customerCode.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        c.billingAddress.city.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.customers();
    const active = rows.filter((r) => r.status === 'active').length;
    const totalReceivables = rows.reduce((s, r) => s + (r.outstandingBalance ?? 0), 0);
    const overLimit = rows.filter(
      (r) => r.creditLimit > 0 && (r.outstandingBalance ?? 0) > r.creditLimit,
    ).length;
    const newCount = rows.filter((r) => r.customerType === 'new').length;
    return { active, totalReceivables, overLimit, newCount };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.editorOpen() && !this.saving()) {
      this.closeEditor();
    } else if (this.detail()) {
      this.detail.set(null);
    }
  }

  ngOnInit(): void {
    this.loadCustomers();
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => {
      const mode = data['mode'] === 'create' ? 'create' : 'list';
      this.pageMode.set(mode);
      if (mode === 'create' && this.session.can('sales:write')) {
        this.openCreate();
      } else if (mode === 'list' && this.editorOpen() && !this.editingId()) {
        this.editorOpen.set(false);
      }
    });
  }

  protected closeEditor(): void {
    this.editorOpen.set(false);
    if (this.pageMode() === 'create') {
      void this.router.navigate(['/customers/list']);
    }
  }

  protected loadCustomers(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listCustomers()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (rows) => this.customers.set(rows),
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(): void {
    this.currentStep.set(1);
    this.stepError.set('');
    this.editingId.set(null);
    this.editingCode.set('');
    this.formName.set('');
    this.formCompany.set('');
    this.formType.set('existing');
    this.formContact.set('');
    this.formPhone.set('');
    this.formEmail.set('');
    this.formGstin.set('');
    this.formPan.set('');
    this.formGstTreatment.set('registered');
    this.formBillLine1.set('');
    this.formBillCity.set('');
    this.formBillStateCode.set('33');
    this.formBillPin.set('');
    this.formSameShipping.set(true);
    this.formShipLine1.set('');
    this.formShipCity.set('');
    this.formShipStateCode.set('33');
    this.formShipPin.set('');
    this.formCreditLimit.set(500_000);
    this.formPaymentTerms.set(30);
    this.formOpeningBal.set(0);
    this.formSalesOwner.set('');
    this.formStatus.set('active');
    this.formNotes.set('');
    this.editorOpen.set(true);
  }

  protected openEdit(c: CustomerRecord, event?: Event): void {
    event?.stopPropagation();
    this.currentStep.set(1);
    this.stepError.set('');
    this.editingId.set(c._id);
    this.editingCode.set(c.customerCode);
    this.formName.set(c.name);
    this.formCompany.set(c.companyName);
    this.formType.set(c.customerType);
    this.formContact.set(c.contactPerson);
    this.formPhone.set(c.phone);
    this.formEmail.set(c.email);
    this.formGstin.set(c.gstin);
    this.formPan.set(c.pan);
    this.formGstTreatment.set(c.gstTreatment);
    this.formBillLine1.set(c.billingAddress.line1);
    this.formBillCity.set(c.billingAddress.city);
    this.formBillStateCode.set(c.billingAddress.stateCode || '33');
    this.formBillPin.set(c.billingAddress.pincode);
    this.formSameShipping.set(false);
    this.formShipLine1.set(c.shippingAddress.line1);
    this.formShipCity.set(c.shippingAddress.city);
    this.formShipStateCode.set(c.shippingAddress.stateCode || c.billingAddress.stateCode || '33');
    this.formShipPin.set(c.shippingAddress.pincode);
    this.formCreditLimit.set(c.creditLimit);
    this.formPaymentTerms.set(c.paymentTermsDays);
    this.formOpeningBal.set(c.openingBalance);
    this.formSalesOwner.set(c.salesOwner);
    this.formStatus.set(c.status);
    this.formNotes.set(c.notes);
    this.detail.set(null);
    this.editorOpen.set(true);
  }

  protected goToStep(step: 1 | 2 | 3 | 4): void {
    if (step > 1 && (!this.formName().trim() || !this.formPhone().trim())) {
      this.stepError.set('Enter Display Name and Phone number before continuing.');
      this.currentStep.set(1);
      return;
    }
    this.stepError.set('');
    this.currentStep.set(step);
  }

  protected nextStep(): void {
    const step = this.currentStep();
    if (step === 1 && (!this.formName().trim() || !this.formPhone().trim())) {
      this.stepError.set('Display Name and Phone number are required.');
      return;
    }
    this.stepError.set('');
    if (step < 4) {
      this.currentStep.set((step + 1) as 1 | 2 | 3 | 4);
    }
  }

  protected prevStep(): void {
    const step = this.currentStep();
    this.stepError.set('');
    if (step > 1) {
      this.currentStep.set((step - 1) as 1 | 2 | 3 | 4);
    }
  }

  protected onGstinInput(raw: string): void {
    const val = raw.toUpperCase().trim();
    this.formGstin.set(val);
    if (val.length >= 2 && /^\d{2}/.test(val)) {
      const code = val.slice(0, 2);
      if (this.states.some((s) => s.code === code)) {
        this.formBillStateCode.set(code);
        if (this.formSameShipping()) {
          this.formShipStateCode.set(code);
        }
      }
    }
    if (val.length >= 12 && !this.formPan()) {
      this.formPan.set(val.slice(2, 12));
    }
  }

  protected saveCustomer(): void {
    if (this.saving()) return;
    if (!this.formName().trim() || !this.formPhone().trim()) {
      this.error.set('Customer name and phone number are required.');
      return;
    }

    const billStateName =
      this.states.find((s) => s.code === this.formBillStateCode())?.name ?? 'Tamil Nadu';
    const shipCode = this.formSameShipping() ? this.formBillStateCode() : this.formShipStateCode();
    const shipStateName = this.states.find((s) => s.code === shipCode)?.name ?? billStateName;

    const payload: CustomerPayload = {
      name: this.formName().trim(),
      companyName: this.formCompany().trim() || this.formName().trim(),
      customerType: this.formType(),
      contactPerson: this.formContact().trim(),
      phone: this.formPhone().trim(),
      altPhone: '',
      email: this.formEmail().trim(),
      gstin: this.formGstin().trim(),
      pan: this.formPan().trim(),
      gstTreatment: this.formGstTreatment(),
      billingAddress: {
        line1: this.formBillLine1().trim(),
        line2: '',
        city: this.formBillCity().trim(),
        state: billStateName,
        stateCode: this.formBillStateCode(),
        pincode: this.formBillPin().trim(),
      },
      shippingAddress: this.formSameShipping()
        ? {
            line1: this.formBillLine1().trim(),
            line2: '',
            city: this.formBillCity().trim(),
            state: billStateName,
            stateCode: this.formBillStateCode(),
            pincode: this.formBillPin().trim(),
          }
        : {
            line1: this.formShipLine1().trim(),
            line2: '',
            city: this.formShipCity().trim(),
            state: shipStateName,
            stateCode: shipCode,
            pincode: this.formShipPin().trim(),
          },
      creditLimit: Number(this.formCreditLimit()) || 0,
      paymentTermsDays: Number(this.formPaymentTerms()) || 30,
      openingBalance: Number(this.formOpeningBal()) || 0,
      salesOwner: this.formSalesOwner().trim(),
      notes: this.formNotes().trim(),
      status: this.formStatus(),
    };

    this.saving.set(true);
    this.error.set('');
    const editId = this.editingId();
    const req$ = editId
      ? this.api.updateCustomer(editId, payload)
      : this.api.createCustomer(payload);

    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.editingId.set(null);
          this.notice.set(
            editId
              ? `Updated customer ${saved.name}.`
              : `Added customer ${saved.name} (${saved.customerCode}).`,
          );
          this.loadCustomers();
          if (this.pageMode() === 'create') {
            void this.router.navigate(['/customers/list']);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openDetail(c: CustomerRecord, event?: Event): void {
    event?.stopPropagation();
    this.detailLoading.set(true);
    this.detailTab.set('invoices');
    this.activityFilter.set('all');
    this.remarkText.set('');
    this.remarkFollowUpDate.set('');
    this.creditClearRemarks.set(c.creditClearanceRemarks ?? '');
    this.api
      .getCustomerDetail(c._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.detailLoading.set(false)),
      )
      .subscribe({
        next: (res) => this.detail.set(res),
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected submitCustomerCreditClearance(
    c: CustomerRecord,
    status: CreditClearanceStatus,
  ): void {
    if (this.saving()) return;
    const remarks = this.creditClearRemarks().trim();
    if (status === 'rejected' && !remarks) {
      this.error.set('Enter remarks explaining why credit clearance is rejected or held.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api
      .reviewCustomerCredit(c._id, { status, remarks })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(`Customer credit clearance updated to ${status} for ${updated.name}.`);
          this.loadCustomers();
          this.openDetail(updated);
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected submitCustomerRemark(
    c: CustomerRecord,
    categoryOverride?: CustomerRemarkCategory,
  ): void {
    if (this.remarkSaving()) return;
    const remark = this.remarkText().trim();
    if (remark.length < 2) {
      this.error.set('Enter a management remark of at least 2 characters.');
      return;
    }
    this.remarkSaving.set(true);
    this.error.set('');
    this.api
      .addCustomerRemark(c._id, {
        remark,
        category: categoryOverride ?? this.remarkCategory(),
        followUpDate: this.remarkFollowUpDate() || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.remarkSaving.set(false)),
      )
      .subscribe({
        next: () => {
          this.remarkText.set('');
          this.remarkFollowUpDate.set('');
          this.notice.set(`Added Management remark for ${c.name}.`);
          this.api
            .getCustomerDetail(c._id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({ next: (res) => this.detail.set(res) });
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected creditPillClass(status?: CreditClearanceStatus): string {
    switch (status) {
      case 'cleared':
        return 'pill green';
      case 'rejected':
        return 'pill red';
      default:
        return 'pill amber';
    }
  }

  protected requestDelete(c: CustomerRecord, event?: Event): void {
    event?.stopPropagation();
    this.deleteTarget.set(c);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .deleteCustomer(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleteTarget.set(null);
          if (this.detail()?.customer._id === target._id) this.detail.set(null);
          this.notice.set(`Deleted customer ${target.name}.`);
          this.loadCustomers();
        },
        error: (err: unknown) => {
          this.deleteTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected exportCsv(): void {
    downloadCsv(
      `customers-${todayIsoDate()}.csv`,
      [
        'Code',
        'Customer',
        'GSTIN',
        'City',
        'State',
        'Terms (Days)',
        'Credit Limit',
        'Outstanding',
        'Status',
      ],
      this.filtered().map((c) => [
        c.customerCode,
        c.name,
        c.gstin,
        c.billingAddress.city,
        c.billingAddress.state,
        c.paymentTermsDays,
        c.creditLimit,
        c.outstandingBalance ?? 0,
        c.status,
      ]),
    );
  }

  protected pillClass(status: CustomerStatus): string {
    switch (status) {
      case 'active':
        return 'pill green';
      case 'on_hold':
        return 'pill amber';
      default:
        return 'pill red';
    }
  }
}
