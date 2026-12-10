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
import { finalize } from 'rxjs';
import type {
  ProductCatalogueItem,
  ProductCataloguePayload,
  ProductCatalogueStatus,
} from '../../../interface/finished-goods';
import {
  FinishedGoodsApiService,
  finishedGoodsError,
} from '../../../services/finished-goods-api.service';
import { alphabetical, highestFirst } from '../../../shared/list-sort';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';

@Component({
  selector: 'app-product-catalogue',
  standalone: false,
  templateUrl: './product-catalogue.component.html',
  styleUrl: './product-catalogue.component.scss',
})
export class ProductCatalogueComponent implements OnInit {
  private readonly api = inject(FinishedGoodsApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;

  protected readonly statusOptions: readonly SelectOption[] = [
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Inactive' },
  ];

  protected readonly unitOptions: readonly SelectOption[] = [
    { value: 'kg', label: 'Kilograms (kg)' },
    { value: 'ltr', label: 'Litres (ltr)' },
    { value: 'drum', label: 'Drums' },
    { value: 'mt', label: 'Metric Tons (MT)' },
    { value: 'pcs', label: 'Pieces (pcs)' },
  ];

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly products = signal<ProductCatalogueItem[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');

  protected readonly sortOptions = [
    alphabetical<ProductCatalogueItem>('Product A–Z', (row) => row.productName),
    alphabetical<ProductCatalogueItem>('Product Z–A', (row) => row.productName, true),
    alphabetical<ProductCatalogueItem>('SKU A–Z', (row) => row.sku),
    highestFirst<ProductCatalogueItem>('Highest price', (row) => row.standardPrice),
  ];

  protected readonly selected = signal<ProductCatalogueItem | null>(null);
  protected readonly deleteTarget = signal<ProductCatalogueItem | null>(null);

  // Create / Edit modal state
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly formSku = signal('');
  protected readonly formProductName = signal('');
  protected readonly formCategory = signal('');
  protected readonly formGradeCode = signal('');
  protected readonly formSpecifications = signal('');
  protected readonly formUnit = signal('kg');
  protected readonly formStandardPrice = signal(0);
  protected readonly formPackagingSpec = signal('');
  protected readonly formStatus = signal<ProductCatalogueStatus>('active');
  protected readonly formNotes = signal('');

  protected readonly statusTabs = computed(() => {
    const rows = this.products();
    return [
      { key: 'all', label: 'All products', count: rows.length },
      { key: 'active', label: 'Active', count: rows.filter((r) => r.status === 'active').length },
      {
        key: 'inactive',
        label: 'Inactive',
        count: rows.filter((r) => r.status === 'inactive').length,
      },
    ];
  });

  protected readonly filtered = computed(() => {
    const status = this.statusFilter();
    const query = this.searchTerm().trim().toLowerCase();
    return this.products().filter((item) => {
      if (status !== 'all' && item.status !== status) return false;
      if (!query) return true;
      return (
        item.sku.toLowerCase().includes(query) ||
        item.productName.toLowerCase().includes(query) ||
        (item.category || '').toLowerCase().includes(query) ||
        (item.gradeCode || '').toLowerCase().includes(query) ||
        (item.packagingSpec || '').toLowerCase().includes(query)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.products();
    const active = rows.filter((r) => r.status === 'active').length;
    const categories = new Set(rows.map((r) => (r.category || '').trim()).filter(Boolean)).size;
    const avgPrice = rows.length
      ? rows.reduce((sum, item) => sum + Number(item.standardPrice || 0), 0) / rows.length
      : 0;
    return { total: rows.length, active, inactive: rows.length - active, categories, avgPrice };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadCatalogue();
  }

  protected loadCatalogue(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listProductCatalogue()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (rows) => this.products.set(rows),
        error: (err: unknown) => this.error.set(finishedGoodsError(err)),
      });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.modalError.set('');
    this.formSku.set('');
    this.formProductName.set('');
    this.formCategory.set('Unsaturated Polyester Resin');
    this.formGradeCode.set('');
    this.formSpecifications.set('');
    this.formUnit.set('kg');
    this.formStandardPrice.set(0);
    this.formPackagingSpec.set('200kg MS Drum');
    this.formStatus.set('active');
    this.formNotes.set('');
    this.editorOpen.set(true);
  }

  protected openEdit(item: ProductCatalogueItem): void {
    this.editingId.set(item._id);
    this.modalError.set('');
    this.formSku.set(item.sku);
    this.formProductName.set(item.productName);
    this.formCategory.set(item.category || '');
    this.formGradeCode.set(item.gradeCode || '');
    this.formSpecifications.set(item.specifications || '');
    this.formUnit.set(item.unit || 'kg');
    this.formStandardPrice.set(Number(item.standardPrice) || 0);
    this.formPackagingSpec.set(item.packagingSpec || '');
    this.formStatus.set(item.status);
    this.formNotes.set(item.notes || '');
    this.editorOpen.set(true);
  }

  protected saveProduct(): void {
    const sku = this.formSku().trim().toUpperCase();
    const productName = this.formProductName().trim();
    const standardPrice = Number(this.formStandardPrice());

    if (sku.length < 2) {
      this.modalError.set('SKU must be at least 2 characters.');
      return;
    }
    if (productName.length < 2) {
      this.modalError.set('Product name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(standardPrice) || standardPrice < 0) {
      this.modalError.set('Standard price must be zero or greater.');
      return;
    }

    const payload: ProductCataloguePayload = {
      sku,
      productName,
      category: this.formCategory().trim(),
      gradeCode: this.formGradeCode().trim(),
      specifications: this.formSpecifications().trim(),
      unit: this.formUnit().trim() || 'kg',
      standardPrice,
      packagingSpec: this.formPackagingSpec().trim(),
      status: this.formStatus(),
      notes: this.formNotes().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const request$ = id
      ? this.api.updateProductCatalogueItem(id, payload)
      : this.api.createProductCatalogueItem(payload);

    request$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Product ${saved.productName} (${saved.sku}) saved.`);
          if (this.selected()?._id === saved._id) {
            this.selected.set(saved);
          }
          this.loadCatalogue();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteProductCatalogueItem(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Product ${target.productName} (${target.sku}) removed.`);
          if (this.selected()?._id === target._id) {
            this.selected.set(null);
          }
          this.loadCatalogue();
        },
        error: (err: unknown) => this.error.set(finishedGoodsError(err)),
      });
  }

  protected statusBadgeTone(status: ProductCatalogueStatus): string {
    return status === 'active' ? 'converted' : 'expired';
  }

  protected statusLabel(status: ProductCatalogueStatus): string {
    return status === 'active' ? 'Active' : 'Inactive';
  }

  protected exportCsv(): void {
    const headers = [
      'SKU',
      'Product Name',
      'Category',
      'Grade Code',
      'Unit',
      'Standard Price',
      'Packaging Spec',
      'Status',
      'Specifications',
    ];
    const rows = this.filtered().map((item) => [
      item.sku,
      item.productName,
      item.category || '',
      item.gradeCode || '',
      item.unit,
      item.standardPrice,
      item.packagingSpec || '',
      item.status,
      item.specifications || '',
    ]);
    downloadCsv(`fg-product-catalogue-${todayIsoDate()}.csv`, headers, rows);
  }
}
