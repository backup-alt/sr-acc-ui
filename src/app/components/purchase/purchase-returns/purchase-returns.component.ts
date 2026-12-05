import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import type { StockOptionProduct } from '../../../interface/others';
import type {
  PurchaseInvoiceRecord,
  PurchaseReturnItemInput,
  PurchaseReturnPayload,
  PurchaseReturnQcStatus,
  PurchaseReturnReason,
  PurchaseReturnRecord,
  PurchaseReturnReplacementItemInput,
  PurchaseReturnSettlementType,
  PurchaseReturnStatus,
  PurchaseStockEntryPayload,
  VendorRecord,
} from '../../../interface/purchase';
import {
  INDIAN_GST_STATES,
  PAYMENT_MODE_SELECT_OPTIONS,
  STATE_SELECT_OPTIONS,
  type CatalogItemRecord,
  type PaymentMode,
  type ReturnItemCondition,
  type TaxLineItemInput,
} from '../../../interface/sales';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import type { StockTransferSourceLine } from '../../../shared/stock-transfer-modal/stock-transfer-modal.component';
import { PurchaseApiService, purchaseError } from '../../../services/purchase-api.service';
import { hasCompleteBillingLines } from '../../../shared/billing-lines';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';

interface PendingReturnAction {
  kind: 'create_debit_note' | 'mark_dispatched' | 'approve_qc' | 'reject_qc';
  ret: PurchaseReturnRecord;
  title: string;
  message: string;
  confirmLabel: string;
  flowFrom?: string;
  flowTo?: string;
  tone: 'primary' | 'danger';
}

interface ConversionSource {
  sourceLabel: string;
  backLabel: string;
  backRoute: string;
}

interface TransitionBanner {
  message: string;
  backLabel: string;
  backRoute: string;
}
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-purchase-returns',
  standalone: false,
  templateUrl: './purchase-returns.component.html',
  styleUrl: './purchase-returns.component.scss',
})
export class PurchaseReturnsComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private prefillHandled = false;

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly paymentModeOptions = PAYMENT_MODE_SELECT_OPTIONS;
  protected readonly settlementOptions: readonly SelectOption[] = [
    { value: 'debit_note', label: 'Debit Note' },
    { value: 'refund', label: 'Supplier Refund' },
    { value: 'replacement', label: 'Supplier Replacement' },
  ];
  protected readonly reasonOptions: readonly SelectOption[] = [
    { value: 'quality_off_spec', label: 'Quality Off-Spec' },
    { value: 'damaged_on_arrival', label: 'Damaged on Arrival' },
    { value: 'excess_quantity', label: 'Excess Quantity' },
    { value: 'wrong_material', label: 'Wrong Material' },
    { value: 'short_expiry', label: 'Short Expiry / Shelf Life' },
    { value: 'other', label: 'Other' },
  ];
  protected readonly qcOptions: readonly SelectOption[] = [
    { value: 'pending', label: 'Pending Review' },
    { value: 'approved_return', label: 'Approved for Return' },
    { value: 'rejected', label: 'Rejected' },
  ];
  protected readonly conditionOptions: readonly SelectOption[] = [
    { value: 'off_spec', label: 'Off-Spec' },
    { value: 'damaged', label: 'Damaged' },
    { value: 'good', label: 'Good / Unopened' },
  ];
  protected readonly invoiceOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None / Direct Return' },
    ...this.invoices().map((inv) => ({
      value: inv._id,
      label: `${inv.invoiceNumber} — ${inv.vendorSnapshot.name}`,
    })),
  ]);
  protected readonly vendorOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select vendor…' },
    ...this.vendors().map((v) => ({ value: v._id, label: `${v.name} (${v.vendorCode})` })),
  ]);
  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');
  protected readonly conversionSource = signal<ConversionSource | null>(null);
  protected readonly transitionBanner = signal<TransitionBanner | null>(null);

  protected readonly returns = signal<PurchaseReturnRecord[]>([]);
  protected readonly vendors = signal<VendorRecord[]>([]);
  protected readonly invoices = signal<PurchaseInvoiceRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<PurchaseReturnRecord>(
    (row) => row.returnDate,
    highestFirst<PurchaseReturnRecord>('Highest total', (row) => row.totals.grandTotal),
    alphabetical<PurchaseReturnRecord>('Vendor A–Z', (row) => row.vendorSnapshot.name),
  );

  protected readonly selected = signal<PurchaseReturnRecord | null>(null);
  protected readonly deleteTarget = signal<PurchaseReturnRecord | null>(null);
  protected readonly pendingAction = signal<PendingReturnAction | null>(null);

  // Create / Edit Modal
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formInvoiceId = signal('');
  protected readonly formVendorId = signal('');
  protected readonly formReturnDate = signal(todayIsoDate());
  protected readonly formPlaceCode = signal('33');
  protected readonly formReason = signal<PurchaseReturnReason>('quality_off_spec');
  protected readonly formReasonDetails = signal('');
  protected readonly formSettlementType = signal<PurchaseReturnSettlementType>('debit_note');
  protected readonly formQcStatus = signal<PurchaseReturnQcStatus>('pending');
  protected readonly formFreight = signal(0);
  protected readonly formPacking = signal(0);
  protected readonly formNotes = signal('');
  protected readonly formItems = signal<TaxLineItemInput[]>([]);
  protected readonly itemMeta = signal<Array<{ batchNumber: string; condition: ReturnItemCondition }>>([]);

  // Refund Settlement form (inside detail drawer)
  protected readonly refundOpen = signal(false);
  protected readonly refundDate = signal(todayIsoDate());
  protected readonly refundAmount = signal(0);
  protected readonly refundMode = signal<PaymentMode>('neft');
  protected readonly refundRef = signal('');
  protected readonly refundNotes = signal('');

  // Replacement Settlement form (inside detail drawer)
  protected readonly replacementOpen = signal(false);
  protected readonly replacementDate = signal(todayIsoDate());
  protected readonly replacementNotes = signal('');
  protected readonly replacementItems = signal<PurchaseReturnReplacementItemInput[]>([]);

  // Replacement → Stock Transfer modal
  protected readonly stockModalTarget = signal<PurchaseReturnRecord | null>(null);
  protected readonly stockOptions = signal<StockOptionProduct[]>([]);
  protected readonly stockBusy = signal(false);
  protected readonly stockError = signal('');
  protected readonly stockModalLines = computed<StockTransferSourceLine[]>(() => {
    const target = this.stockModalTarget();
    const items = target?.replacement?.items ?? [];
    return items.map((item, idx) => ({
      lineIndex: idx,
      itemName: item.itemName,
      sku: item.sku,
      hsnCode: item.hsnCode,
      unit: item.unit || 'kg',
      totalQty: item.quantity,
      stockedQty: item.stockedQty || 0,
      unitPrice: item.unitPrice,
    }));
  });

  protected readonly statusTabs = computed(() => {
    const rows = this.returns();
    const count = (s: PurchaseReturnStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'initiated', label: 'Initiated', count: count('initiated') },
      { key: 'dispatched', label: 'Dispatched', count: count('dispatched') },
      { key: 'debited', label: 'Debited', count: count('debited') },
      { key: 'refunded', label: 'Refunded', count: count('refunded') },
      { key: 'replaced', label: 'Replaced', count: count('replaced') },
      { key: 'closed', label: 'Closed', count: count('closed') },
      { key: 'rejected', label: 'Rejected', count: count('rejected') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.returns().filter((r) => {
      if (st !== 'all' && r.status !== st) return false;
      if (!q) return true;
      return (
        r.returnNumber.toLowerCase().includes(q) ||
        r.vendorSnapshot.name.toLowerCase().includes(q) ||
        (r.purchaseInvoiceNumber || '').toLowerCase().includes(q) ||
        (r.debitNoteNumber || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.returns();
    const totalValue = rows.reduce((s, r) => s + r.totals.grandTotal, 0);
    const pendingQc = rows.filter((r) => r.qcStatus === 'pending').length;
    const settledStatuses: PurchaseReturnStatus[] = ['debited', 'refunded', 'replaced', 'closed'];
    const settled = rows.filter((r) => settledStatuses.includes(r.status)).length;
    const unsettled = rows.filter(
      (r) => !settledStatuses.includes(r.status) && r.status !== 'rejected',
    ).length;
    return { totalValue, pendingQc, unsettled, settled };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget() || this.pendingAction()) return;
    if (this.stockModalTarget() && !this.stockBusy()) {
      this.closeStockModal();
      return;
    }
    if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadAll();
    this.api.listOptionalCatalog()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((catalog) => this.catalog.set(catalog));
  }

  protected loadAll(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      returns: this.api.listPurchaseReturns(),
      vendors: this.api.listVendors({ status: 'active' }),
      invoices: this.api.listPurchaseInvoices(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ returns, vendors, invoices }) => {
          this.returns.set(returns);
          this.vendors.set(vendors);
          this.invoices.set(invoices);

          const fromInvoiceId = this.route.snapshot.queryParamMap.get('fromInvoiceId');
          if (fromInvoiceId && !this.prefillHandled) {
            this.prefillHandled = true;
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: {},
              replaceUrl: true,
            });
            this.openCreate(fromInvoiceId);
          } else if (this.selected()) {
            this.selected.set(returns.find((r) => r._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected openCreate(fromInvoiceId = ''): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.modalError.set('');
    this.conversionSource.set(null);
    this.formReturnDate.set(todayIsoDate());
    this.formReason.set('quality_off_spec');
    this.formReasonDetails.set('');
    this.formSettlementType.set('debit_note');
    this.formQcStatus.set('pending');
    this.formFreight.set(0);
    this.formPacking.set(0);
    this.formNotes.set('');

    if (fromInvoiceId) {
      const inv = this.invoices().find((i) => i._id === fromInvoiceId);
      if (inv) {
        this.formInvoiceId.set(inv._id);
        this.formVendorId.set(inv.vendorId);
        this.formPlaceCode.set(inv.placeOfSupplyCode);
        this.formItems.set(
          inv.items.map((item) => ({
            catalogItemId: item.catalogItemId,
            sku: item.sku,
            itemName: item.itemName,
            description: item.description,
            hsnCode: item.hsnCode,
            unit: item.unit,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountPercent: item.discountPercent,
            gstRate: item.gstRate,
          })),
        );
        this.itemMeta.set(inv.items.map(() => ({ batchNumber: '', condition: 'off_spec' as ReturnItemCondition })));
        this.conversionSource.set({
          sourceLabel: `Bill ${inv.invoiceNumber}`,
          backLabel: 'Back to Purchase Invoices',
          backRoute: '/purchase/invoices',
        });
        this.editorOpen.set(true);
        return;
      }
    }

    const v = this.vendors()[0];
    this.formInvoiceId.set('');
    this.formVendorId.set(v?._id ?? '');
    this.formPlaceCode.set(v?.billingAddress.stateCode || '33');
    this.formItems.set([
      {
        sku: '',
        itemName: '',
        description: '',
        hsnCode: '29103000',
        unit: 'kg',
        quantity: 10,
        unitPrice: Number.NaN,
        discountPercent: 0,
        gstRate: 18,
      },
    ]);
    this.itemMeta.set([{ batchNumber: '', condition: 'off_spec' }]);
    this.editorOpen.set(true);
  }

  protected openEdit(r: PurchaseReturnRecord): void {
    this.editingId.set(r._id);
    this.editingNumber.set(r.returnNumber);
    this.modalError.set('');
    this.conversionSource.set(null);
    this.formInvoiceId.set(r.purchaseInvoiceId || '');
    this.formVendorId.set(r.vendorId);
    this.formReturnDate.set(r.returnDate.slice(0, 10));
    this.formPlaceCode.set(r.placeOfSupplyCode);
    this.formReason.set(r.reason);
    this.formReasonDetails.set(r.reasonDetails || '');
    this.formSettlementType.set(r.settlementType || 'debit_note');
    this.formQcStatus.set(r.qcStatus);
    this.formFreight.set(r.totals.freightCharges);
    this.formPacking.set(r.totals.packingCharges);
    this.formNotes.set(r.notes || '');
    this.formItems.set(
      r.items.map((item) => ({
        catalogItemId: item.catalogItemId,
        sku: item.sku,
        itemName: item.itemName,
        description: item.description,
        hsnCode: item.hsnCode,
        unit: item.unit,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        gstRate: item.gstRate,
      })),
    );
    this.itemMeta.set(
      r.items.map((item) => ({ batchNumber: item.batchNumber || '', condition: item.condition })),
    );
    this.editorOpen.set(true);
  }

  protected onItemsChange(items: TaxLineItemInput[]): void {
    this.formItems.set(items);
    const current = this.itemMeta();
    this.itemMeta.set(
      items.map((_, idx) => current[idx] ?? { batchNumber: '', condition: 'off_spec' as ReturnItemCondition }),
    );
  }

  protected updateItemBatch(index: number, batchNumber: string): void {
    this.itemMeta.update((rows) =>
      rows.map((r, i) => (i === index ? { ...r, batchNumber } : r)),
    );
  }

  protected updateItemCondition(index: number, condition: ReturnItemCondition): void {
    this.itemMeta.update((rows) =>
      rows.map((r, i) => (i === index ? { ...r, condition } : r)),
    );
  }

  protected onInvoicePicked(invoiceId: string): void {
    this.formInvoiceId.set(invoiceId);
    if (!invoiceId) return;
    const inv = this.invoices().find((i) => i._id === invoiceId);
    if (!inv) return;
    this.formVendorId.set(inv.vendorId);
    this.formPlaceCode.set(inv.placeOfSupplyCode);
    this.onItemsChange(
      inv.items.map((item) => ({
        catalogItemId: item.catalogItemId,
        sku: item.sku,
        itemName: item.itemName,
        description: item.description,
        hsnCode: item.hsnCode,
        unit: item.unit,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        gstRate: item.gstRate,
      })),
    );
  }

  protected onVendorChange(vendorId: string): void {
    this.formVendorId.set(vendorId);
    const v = this.vendors().find((row) => row._id === vendorId);
    if (v) {
      this.formPlaceCode.set(v.billingAddress.stateCode || '33');
    }
  }

  protected saveReturn(): void {
    const id = this.editingId();
    const vendorId = this.formVendorId();
    if (!id && !vendorId) {
      this.modalError.set('Select a vendor before saving the purchase return.');
      return;
    }
    if (!hasCompleteBillingLines(this.formItems())) {
      this.modalError.set('Every line item requires an item name, positive quantity, and positive rate.');
      return;
    }

    const meta = this.itemMeta();
    const items: PurchaseReturnItemInput[] = this.formItems().map((item, idx) => ({
      ...item,
      batchNumber: (meta[idx]?.batchNumber || '').trim(),
      condition: meta[idx]?.condition ?? 'off_spec',
    }));
    const state = this.states.find((s) => s.code === this.formPlaceCode())?.name || 'Tamil Nadu';
    const payload: PurchaseReturnPayload = {
      purchaseInvoiceId: this.formInvoiceId() || undefined,
      vendorId,
      returnDate: this.formReturnDate(),
      placeOfSupplyCode: this.formPlaceCode(),
      placeOfSupply: state,
      reason: this.formReason(),
      reasonDetails: this.formReasonDetails().trim(),
      settlementType: this.formSettlementType(),
      qcStatus: this.formQcStatus(),
      items,
      freightCharges: Number(this.formFreight()) || 0,
      packingCharges: Number(this.formPacking()) || 0,
      notes: this.formNotes().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    const source = this.conversionSource();
    const req$ = id
      ? this.api.updatePurchaseReturn(id, {
          returnDate: payload.returnDate,
          placeOfSupplyCode: payload.placeOfSupplyCode,
          placeOfSupply: payload.placeOfSupply,
          reason: payload.reason,
          reasonDetails: payload.reasonDetails,
          settlementType: payload.settlementType,
          qcStatus: payload.qcStatus,
          items: payload.items,
          freightCharges: payload.freightCharges,
          packingCharges: payload.packingCharges,
          notes: payload.notes,
        })
      : this.api.createPurchaseReturn(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.conversionSource.set(null);
          if (!id && source) {
            this.transitionBanner.set({
              message: `Created Purchase Return ${saved.returnNumber} from ${source.sourceLabel}. You are now viewing Purchase Returns.`,
              backLabel: source.backLabel,
              backRoute: source.backRoute,
            });
          } else {
            this.notice.set(`Purchase Return ${saved.returnNumber} saved.`);
          }
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(purchaseError(err)),
      });
  }

  protected requestDispatch(ret: PurchaseReturnRecord): void {
    this.pendingAction.set({
      kind: 'mark_dispatched',
      ret,
      title: `Dispatch Return ${ret.returnNumber}?`,
      message: `Confirm physical return dispatch of ${ret.returnNumber} back to ${ret.vendorSnapshot.name}?`,
      confirmLabel: 'Mark Dispatched',
      tone: 'primary',
    });
  }

  protected requestApproveQc(ret: PurchaseReturnRecord): void {
    this.pendingAction.set({
      kind: 'approve_qc',
      ret,
      title: `Approve QC Return ${ret.returnNumber}?`,
      message: `Confirm QC approval for ${ret.returnNumber} so a Debit Note can be issued to vendor.`,
      confirmLabel: 'Approve QC',
      tone: 'primary',
    });
  }

  protected requestIssueDebitNote(ret: PurchaseReturnRecord): void {
    this.pendingAction.set({
      kind: 'create_debit_note',
      ret,
      title: `Issue Debit Note from ${ret.returnNumber}?`,
      message: `Are you sure you want to issue a Debit Note for ${ret.returnNumber} (${this.money(ret.totals.grandTotal)})? You will move to Debit Notes with prefilled items.`,
      confirmLabel: 'Proceed to Debit Note',
      flowFrom: `Return ${ret.returnNumber}`,
      flowTo: 'Debit Notes',
      tone: 'primary',
    });
  }

  protected confirmPendingAction(): void {
    const action = this.pendingAction();
    if (!action) return;
    if (action.kind === 'create_debit_note') {
      const id = action.ret._id;
      this.pendingAction.set(null);
      this.selected.set(null);
      void this.router.navigate(['/purchase/debit-notes'], { queryParams: { fromReturnId: id } });
      return;
    }
    const patch =
      action.kind === 'mark_dispatched'
        ? { status: 'dispatched' as const }
        : action.kind === 'approve_qc'
          ? { qcStatus: 'approved_return' as const }
          : { qcStatus: 'rejected' as const, status: 'rejected' as const };
    this.saving.set(true);
    this.api
      .updatePurchaseReturnStatus(action.ret._id, patch)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.pendingAction.set(null);
        }),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(`Purchase Return ${updated.returnNumber} updated.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deletePurchaseReturn(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Purchase Return ${target.returnNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected openDetail(r: PurchaseReturnRecord): void {
    this.selected.set(r);
    this.refundOpen.set(false);
    this.replacementOpen.set(false);
  }

  protected settlementLabel(type?: PurchaseReturnSettlementType): string {
    if (type === 'refund') return 'Refund';
    if (type === 'replacement') return 'Replacement';
    return 'Debit Note';
  }

  protected hasRemainingReplacementToStock(r: PurchaseReturnRecord): boolean {
    const items = r.replacement?.items ?? [];
    if (items.length === 0) return false;
    return items.some((i) => i.quantity > (i.stockedQty || 0));
  }

  protected canEditReturn(r: PurchaseReturnRecord): boolean {
    if (r.debitNoteId || r.refund?.status === 'recorded') return false;
    const anyStocked = (r.replacement?.items ?? []).some((i) => (i.stockedQty || 0) > 0);
    if (anyStocked) return false;
    return r.status === 'initiated' || r.status === 'dispatched';
  }

  protected canDeleteReturn(r: PurchaseReturnRecord): boolean {
    if (r.debitNoteId || r.status === 'debited' || r.refund?.status === 'recorded') return false;
    return !(r.replacement?.items ?? []).some((i) => (i.stockedQty || 0) > 0);
  }

  protected canRecordRefund(r: PurchaseReturnRecord): boolean {
    if (r.status === 'rejected' || r.debitNoteId || r.status === 'debited') return false;
    if (r.refund?.status === 'recorded') return false;
    if (r.replacement && r.replacement.status !== 'pending') return false;
    return true;
  }

  protected canRecordReplacement(r: PurchaseReturnRecord): boolean {
    if (r.status === 'rejected' || r.debitNoteId || r.status === 'debited') return false;
    if (r.refund?.status === 'recorded') return false;
    if (r.replacement && r.replacement.status !== 'pending') return false;
    return true;
  }

  protected canIssueDebitNote(r: PurchaseReturnRecord): boolean {
    if (r.debitNoteId || r.status === 'rejected') return false;
    if (r.refund?.status === 'recorded') return false;
    if (r.replacement && r.replacement.status !== 'pending') return false;
    return true;
  }

  protected openRefundForm(r: PurchaseReturnRecord): void {
    this.replacementOpen.set(false);
    this.refundDate.set(todayIsoDate());
    this.refundAmount.set(r.totals.grandTotal);
    this.refundMode.set('neft');
    this.refundRef.set('');
    this.refundNotes.set('');
    this.refundOpen.set(true);
  }

  protected submitRefund(r: PurchaseReturnRecord): void {
    if (this.saving()) return;
    const amount = Number(this.refundAmount());
    if (!amount || amount <= 0) {
      this.error.set('Enter a positive refund amount.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api
      .recordPurchaseReturnRefund(r._id, {
        refundDate: this.refundDate() || todayIsoDate(),
        amount,
        mode: this.refundMode(),
        referenceNumber: this.refundRef().trim() || undefined,
        notes: this.refundNotes().trim() || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.refundOpen.set(false);
          this.selected.set(updated);
          this.notice.set(
            `Recorded supplier refund of ${this.money(updated.refund?.amount ?? amount)} for ${updated.returnNumber}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected openReplacementForm(r: PurchaseReturnRecord): void {
    this.refundOpen.set(false);
    this.replacementDate.set(todayIsoDate());
    this.replacementNotes.set('');
    this.replacementItems.set(
      r.items.map((item) => ({
        itemName: item.itemName,
        sku: item.sku || '',
        hsnCode: item.hsnCode || '',
        unit: item.unit || 'kg',
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    );
    this.replacementOpen.set(true);
  }

  protected addReplacementRow(): void {
    this.replacementItems.update((rows) => [
      ...rows,
      { itemName: '', sku: '', hsnCode: '', unit: 'kg', quantity: 1, unitPrice: 0 },
    ]);
  }

  protected removeReplacementRow(index: number): void {
    this.replacementItems.update((rows) => rows.filter((_, i) => i !== index));
  }

  protected updateReplacementRow(index: number, patch: Partial<PurchaseReturnReplacementItemInput>): void {
    this.replacementItems.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  protected submitReplacement(r: PurchaseReturnRecord): void {
    if (this.saving()) return;
    const cleaned = this.replacementItems()
      .map((item) => ({
        ...item,
        itemName: item.itemName.trim(),
        unit: item.unit.trim() || 'kg',
        quantity: Number(item.quantity) || 0,
        unitPrice: Math.max(0, Number(item.unitPrice) || 0),
      }))
      .filter((item) => item.itemName.length > 0 && item.quantity > 0);
    if (cleaned.length === 0) {
      this.error.set('Add at least one replacement product with a name and positive quantity.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.api
      .recordPurchaseReturnReplacement(r._id, {
        receivedDate: this.replacementDate() || todayIsoDate(),
        notes: this.replacementNotes().trim() || undefined,
        items: cleaned,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.replacementOpen.set(false);
          this.selected.set(updated);
          this.notice.set(
            `Recorded ${cleaned.length} replacement item(s) for ${updated.returnNumber}. You can now add them to Stock.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected openReplacementStockModal(r: PurchaseReturnRecord): void {
    this.stockError.set('');
    this.stockModalTarget.set(r);
    this.api
      .listStockOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (opts) => this.stockOptions.set(opts),
        error: (err: unknown) => this.stockError.set(purchaseError(err)),
      });
  }

  protected closeStockModal(): void {
    if (this.stockBusy()) return;
    this.stockModalTarget.set(null);
    this.stockError.set('');
  }

  protected submitReplacementStockTransfer(entries: PurchaseStockEntryPayload[]): void {
    const target = this.stockModalTarget();
    if (!target || this.stockBusy()) return;
    this.stockBusy.set(true);
    this.stockError.set('');
    this.api
      .addPurchaseReturnReplacementToStock(target._id, { entries })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.stockBusy.set(false)),
      )
      .subscribe({
        next: ({ purchaseReturn, transfers }) => {
          this.stockModalTarget.set(null);
          this.selected.set(purchaseReturn);
          this.notice.set(
            `Added ${transfers.length} replacement line(s) from ${purchaseReturn.returnNumber} into Stock.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.stockError.set(purchaseError(err)),
      });
  }

  protected pillClass(status: string): string {
    if (
      status === 'debited' ||
      status === 'refunded' ||
      status === 'replaced' ||
      status === 'approved_return' ||
      status === 'closed'
    ) {
      return 'pill green';
    }
    if (status === 'dispatched') return 'pill blue';
    if (status === 'initiated' || status === 'pending') return 'pill amber';
    if (status === 'rejected') return 'pill red';
    return 'pill neutral';
  }

  protected exportCsv(): void {
    const headers = ['Return #', 'Vendor', 'Invoice #', 'Return Date', 'Reason', 'Settlement', 'QC', 'Total', 'Status'];
    const rows = this.filtered().map((r) => [
      r.returnNumber,
      r.vendorSnapshot.name,
      r.purchaseInvoiceNumber || 'Direct',
      this.dateFmt(r.returnDate),
      r.reason,
      this.settlementLabel(r.settlementType),
      r.qcStatus,
      r.totals.grandTotal,
      r.status,
    ]);
    downloadCsv(`purchase-returns-${todayIsoDate()}.csv`, headers, rows);
  }
}
