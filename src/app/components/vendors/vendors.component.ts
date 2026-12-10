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
  type VendorDetailResponse,
  type VendorGstTreatment,
  type VendorPayload,
  type VendorRecord,
  type VendorStatus,
  type VendorType,
} from '../../interface/purchase';
import { INDIAN_GST_STATES, STATE_SELECT_OPTIONS } from '../../interface/sales';
import { PurchaseApiService, purchaseError } from '../../services/purchase-api.service';
import { SessionService } from '../../services/session.service';
import type { SelectOption } from '../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../utils/format';
import { alphabetical, highestFirst } from '../../shared/list-sort';

@Component({
  selector: 'app-vendors',
  standalone: false,
  templateUrl: './vendors.component.html',
  styleUrl: './vendors.component.scss',
})
export class VendorsComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  protected readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly pageMode = signal<'list' | 'create'>('list');

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly vendorTypeOptions: readonly SelectOption[] = [
    { value: 'raw_material', label: 'Raw Material' },
    { value: 'packaging', label: 'Packaging & Drums' },
    { value: 'transporter', label: 'Transporter / Logistics' },
    { value: 'service', label: 'Services / Job Work' },
    { value: 'other', label: 'Other' },
  ];
  protected readonly gstTreatmentOptions: readonly SelectOption[] = [
    { value: 'registered', label: 'Registered Business (Regular)' },
    { value: 'composition', label: 'Composition Scheme' },
    { value: 'unregistered', label: 'Unregistered' },
    { value: 'import', label: 'Import / Overseas' },
  ];
  protected readonly statusOptions: readonly SelectOption[] = [
    { value: 'active', label: 'Active' },
    { value: 'on_hold', label: 'On Hold' },
    { value: 'inactive', label: 'Inactive' },
  ];
  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly vendors = signal<VendorRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = [
    alphabetical<VendorRecord>('Name A–Z', (row) => row.name),
    alphabetical<VendorRecord>('Name Z–A', (row) => row.name, true),
    highestFirst<VendorRecord>('Highest outstanding', (row) => row.outstandingPayable),
    highestFirst<VendorRecord>('Highest credit limit', (row) => row.creditLimit),
  ];

  protected readonly detail = signal<VendorDetailResponse | null>(null);
  protected readonly detailTab = signal<'orders' | 'invoices' | 'returns' | 'debitNotes'>(
    'invoices',
  );
  protected readonly deleteTarget = signal<VendorRecord | null>(null);

  // 4-Step Wizard Modal
  protected readonly editorOpen = signal(false);
  protected readonly currentStep = signal<1 | 2 | 3 | 4>(1);
  protected readonly stepError = signal('');
  protected readonly wizardSteps = [
    { step: 1 as const, label: 'Basic & Contact', subtitle: 'Identity & primary contact' },
    { step: 2 as const, label: 'Tax & GST', subtitle: 'GSTIN, PAN & treatment' },
    { step: 3 as const, label: 'Addresses', subtitle: 'Billing & warehouse dispatch' },
    { step: 4 as const, label: 'Commercial & Bank', subtitle: 'Credit, terms & bank details' },
  ];

  protected readonly editingId = signal<string | null>(null);
  protected readonly editingCode = signal('');
  protected readonly formName = signal('');
  protected readonly formCompany = signal('');
  protected readonly formType = signal<VendorType>('raw_material');
  protected readonly formContact = signal('');
  protected readonly formPhone = signal('');
  protected readonly formAltPhone = signal('');
  protected readonly formEmail = signal('');
  protected readonly formGstin = signal('');
  protected readonly formPan = signal('');
  protected readonly formGstTreatment = signal<VendorGstTreatment>('registered');
  protected readonly formBillLine1 = signal('');
  protected readonly formBillLine2 = signal('');
  protected readonly formBillCity = signal('');
  protected readonly formBillStateCode = signal('33');
  protected readonly formBillPin = signal('');
  protected readonly formSameWarehouse = signal(true);
  protected readonly formWareLine1 = signal('');
  protected readonly formWareLine2 = signal('');
  protected readonly formWareCity = signal('');
  protected readonly formWareStateCode = signal('33');
  protected readonly formWarePin = signal('');
  protected readonly formCreditLimit = signal(500_000);
  protected readonly formPaymentTerms = signal(30);
  protected readonly formOpeningBal = signal(0);
  protected readonly formBankName = signal('');
  protected readonly formBankAccount = signal('');
  protected readonly formBankIfsc = signal('');
  protected readonly formStatus = signal<VendorStatus>('active');
  protected readonly formNotes = signal('');

  protected readonly statusTabs = computed(() => {
    const rows = this.vendors();
    const count = (s: VendorStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'active', label: 'Active', count: count('active') },
      { key: 'on_hold', label: 'On Hold', count: count('on_hold') },
      { key: 'inactive', label: 'Inactive', count: count('inactive') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.vendors().filter((v) => {
      if (st !== 'all' && v.status !== st) return false;
      if (!q) return true;
      return (
        v.vendorCode.toLowerCase().includes(q) ||
        v.name.toLowerCase().includes(q) ||
        (v.companyName || '').toLowerCase().includes(q) ||
        (v.gstin || '').toLowerCase().includes(q) ||
        (v.contactPerson || '').toLowerCase().includes(q) ||
        v.billingAddress.city.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.vendors();
    const active = rows.filter((r) => r.status === 'active').length;
    const totalPayable = rows.reduce((s, r) => s + r.outstandingPayable, 0);
    const totalBilled = rows.reduce((s, r) => s + r.totalBilled, 0);
    const totalLimit = rows.reduce((s, r) => s + r.creditLimit, 0);
    return { total: rows.length, active, totalPayable, totalBilled, totalLimit };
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
    this.loadVendors();
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => {
      const mode = data['mode'] === 'create' ? 'create' : 'list';
      this.pageMode.set(mode);
      if (mode === 'create' && this.session.can('purchase:write')) {
        this.openCreate();
      } else if (mode === 'list' && this.editorOpen() && !this.editingId()) {
        this.editorOpen.set(false);
      }
    });
  }

  protected closeEditor(): void {
    this.editorOpen.set(false);
    if (this.pageMode() === 'create') {
      void this.router.navigate(['/vendors/list']);
    }
  }

  protected loadVendors(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listVendors()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (rows) => this.vendors.set(rows),
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.editingCode.set('');
    this.currentStep.set(1);
    this.stepError.set('');
    this.formName.set('');
    this.formCompany.set('');
    this.formType.set('raw_material');
    this.formContact.set('');
    this.formPhone.set('');
    this.formAltPhone.set('');
    this.formEmail.set('');
    this.formGstin.set('');
    this.formPan.set('');
    this.formGstTreatment.set('registered');
    this.formBillLine1.set('');
    this.formBillLine2.set('');
    this.formBillCity.set('');
    this.formBillStateCode.set('33');
    this.formBillPin.set('');
    this.formSameWarehouse.set(true);
    this.formWareLine1.set('');
    this.formWareLine2.set('');
    this.formWareCity.set('');
    this.formWareStateCode.set('33');
    this.formWarePin.set('');
    this.formCreditLimit.set(500_000);
    this.formPaymentTerms.set(30);
    this.formOpeningBal.set(0);
    this.formBankName.set('');
    this.formBankAccount.set('');
    this.formBankIfsc.set('');
    this.formStatus.set('active');
    this.formNotes.set('');
    this.editorOpen.set(true);
  }

  protected openEdit(v: VendorRecord): void {
    this.editingId.set(v._id);
    this.editingCode.set(v.vendorCode);
    this.currentStep.set(1);
    this.stepError.set('');
    this.formName.set(v.name);
    this.formCompany.set(v.companyName || '');
    this.formType.set(v.vendorType);
    this.formContact.set(v.contactPerson || '');
    this.formPhone.set(v.phone);
    this.formAltPhone.set(v.altPhone || '');
    this.formEmail.set(v.email || '');
    this.formGstin.set(v.gstin || '');
    this.formPan.set(v.pan || '');
    this.formGstTreatment.set(v.gstTreatment);
    this.formBillLine1.set(v.billingAddress.line1);
    this.formBillLine2.set(v.billingAddress.line2 || '');
    this.formBillCity.set(v.billingAddress.city);
    this.formBillStateCode.set(v.billingAddress.stateCode || '33');
    this.formBillPin.set(v.billingAddress.pincode);
    const same =
      v.billingAddress.line1 === v.warehouseAddress.line1 &&
      v.billingAddress.city === v.warehouseAddress.city &&
      v.billingAddress.stateCode === v.warehouseAddress.stateCode;
    this.formSameWarehouse.set(same);
    this.formWareLine1.set(v.warehouseAddress.line1);
    this.formWareLine2.set(v.warehouseAddress.line2 || '');
    this.formWareCity.set(v.warehouseAddress.city);
    this.formWareStateCode.set(v.warehouseAddress.stateCode || '33');
    this.formWarePin.set(v.warehouseAddress.pincode);
    this.formCreditLimit.set(v.creditLimit);
    this.formPaymentTerms.set(v.paymentTermsDays);
    this.formOpeningBal.set(v.openingBalance);
    this.formBankName.set(v.bankName || '');
    this.formBankAccount.set(v.bankAccountNumber || '');
    this.formBankIfsc.set(v.bankIfsc || '');
    this.formStatus.set(v.status);
    this.formNotes.set(v.notes || '');
    this.editorOpen.set(true);
  }

  protected onGstinInput(raw: string): void {
    const gstin = raw.toUpperCase().trim();
    this.formGstin.set(gstin);
    if (gstin.length >= 2 && /^\d{2}/.test(gstin)) {
      const code = gstin.slice(0, 2);
      if (this.states.some((s) => s.code === code)) {
        this.formBillStateCode.set(code);
        if (this.formSameWarehouse()) {
          this.formWareStateCode.set(code);
        }
      }
    }
    if (gstin.length >= 12 && !this.formPan().trim()) {
      this.formPan.set(gstin.slice(2, 12));
    }
  }

  protected goToStep(target: 1 | 2 | 3 | 4): void {
    if (target > this.currentStep()) {
      for (let s = this.currentStep(); s < target; s += 1) {
        if (!this.validateStep(s as 1 | 2 | 3 | 4)) return;
      }
    }
    this.stepError.set('');
    this.currentStep.set(target);
  }

  protected nextStep(): void {
    const step = this.currentStep();
    if (!this.validateStep(step)) return;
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

  private validateStep(step: 1 | 2 | 3 | 4): boolean {
    if (step === 1) {
      if (this.formName().trim().length < 2) {
        this.stepError.set('Vendor display name must be at least 2 characters.');
        return false;
      }
      if (this.formPhone().trim().length < 5) {
        this.stepError.set('Enter a valid primary phone number (at least 5 characters).');
        return false;
      }
    }
    if (step === 2 && this.formGstTreatment() === 'registered') {
      const g = this.formGstin().trim();
      if (g && g.length !== 15) {
        this.stepError.set('Registered GSTIN should be 15 characters (or leave blank if pending).');
        return false;
      }
    }
    return true;
  }

  protected openDetail(v: VendorRecord): void {
    this.detailLoading.set(true);
    this.error.set('');
    this.detailTab.set('invoices');
    this.api
      .getVendorDetail(v._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.detailLoading.set(false)),
      )
      .subscribe({
        next: (d) => this.detail.set(d),
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected saveVendor(): void {
    for (const s of [1, 2, 3, 4] as const) {
      if (!this.validateStep(s)) {
        this.currentStep.set(s);
        return;
      }
    }
    const name = this.formName().trim();
    const phone = this.formPhone().trim();
    const stateName = (code: string) =>
      this.states.find((s) => s.code === code)?.name || 'Tamil Nadu';
    const same = this.formSameWarehouse();

    const payload: VendorPayload = {
      name,
      companyName: this.formCompany().trim(),
      vendorType: this.formType(),
      contactPerson: this.formContact().trim(),
      phone,
      altPhone: this.formAltPhone().trim(),
      email: this.formEmail().trim(),
      gstin: this.formGstin().trim().toUpperCase(),
      pan: this.formPan().trim().toUpperCase(),
      gstTreatment: this.formGstTreatment(),
      billingAddress: {
        line1: this.formBillLine1().trim(),
        line2: this.formBillLine2().trim(),
        city: this.formBillCity().trim(),
        stateCode: this.formBillStateCode(),
        state: stateName(this.formBillStateCode()),
        pincode: this.formBillPin().trim(),
      },
      warehouseAddress: {
        line1: same ? this.formBillLine1().trim() : this.formWareLine1().trim(),
        line2: same ? this.formBillLine2().trim() : this.formWareLine2().trim(),
        city: same ? this.formBillCity().trim() : this.formWareCity().trim(),
        stateCode: same ? this.formBillStateCode() : this.formWareStateCode(),
        state: stateName(same ? this.formBillStateCode() : this.formWareStateCode()),
        pincode: same ? this.formBillPin().trim() : this.formWarePin().trim(),
      },
      creditLimit: Number(this.formCreditLimit()) || 0,
      paymentTermsDays: Number(this.formPaymentTerms()) || 0,
      openingBalance: Number(this.formOpeningBal()) || 0,
      bankName: this.formBankName().trim(),
      bankAccountNumber: this.formBankAccount().trim(),
      bankIfsc: this.formBankIfsc().trim().toUpperCase(),
      status: this.formStatus(),
      notes: this.formNotes().trim(),
    };

    this.saving.set(true);
    this.error.set('');
    this.stepError.set('');
    const id = this.editingId();
    const req$ = id ? this.api.updateVendor(id, payload) : this.api.createVendor(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Vendor ${saved.name} (${saved.vendorCode}) saved.`);
          this.loadVendors();
          if (this.detail()?.vendor._id === saved._id) {
            this.openDetail(saved);
          }
          if (this.pageMode() === 'create') {
            void this.router.navigate(['/vendors/list']);
          }
        },
        error: (err: unknown) => this.stepError.set(purchaseError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteVendor(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Vendor ${target.name} removed.`);
          if (this.detail()?.vendor._id === target._id) {
            this.detail.set(null);
          }
          this.loadVendors();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected pillClass(status: string): string {
    if (status === 'active' || status === 'paid' || status === 'received' || status === 'applied') {
      return 'pill green';
    }
    if (
      status === 'on_hold' ||
      status === 'partially_received' ||
      status === 'partially_paid' ||
      status === 'issued'
    ) {
      return 'pill amber';
    }
    if (
      status === 'overdue' ||
      status === 'cancelled' ||
      status === 'rejected' ||
      status === 'inactive'
    ) {
      return 'pill red';
    }
    if (status === 'invoiced' || status === 'debited' || status === 'dispatched')
      return 'pill blue';
    return 'pill neutral';
  }

  protected typeLabel(t: VendorType): string {
    const map: Record<VendorType, string> = {
      raw_material: 'Raw Material',
      packaging: 'Packaging & Drums',
      transporter: 'Transporter',
      service: 'Services / Job Work',
      other: 'Other',
    };
    return map[t] ?? t;
  }

  protected exportCsv(): void {
    const headers = [
      'Vendor Code',
      'Name',
      'Type',
      'GSTIN',
      'State',
      'Phone',
      'Payment Terms (Days)',
      'Credit Limit',
      'Outstanding Payable',
      'Status',
    ];
    const rows = this.filtered().map((v) => [
      v.vendorCode,
      v.name,
      this.typeLabel(v.vendorType),
      v.gstin || 'Unregistered',
      v.billingAddress.state,
      v.phone,
      v.paymentTermsDays,
      v.creditLimit,
      v.outstandingPayable,
      v.status,
    ]);
    downloadCsv(`purchase-vendors-${todayIsoDate()}.csv`, headers, rows);
  }
}
