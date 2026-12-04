import {
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnInit,
  Output,
  ViewChild,
  computed,
  forwardRef,
  inject,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface SelectOption {
  value: string;
  label: string;
  badge?: string;
  badgeTone?: 'blue' | 'amber' | 'green';
  group?: string;
}

export interface SelectGroupTab {
  key: string;
  label: string;
}

interface MenuPosition {
  top?: string;
  bottom?: string;
  left: string;
  minWidth: string;
  maxWidth: string;
  flip: boolean;
}

@Component({
  selector: 'app-select',
  standalone: false,
  templateUrl: './ui-select.component.html',
  styleUrl: './ui-select.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => UiSelectComponent),
      multi: true,
    },
  ],
})
export class UiSelectComponent implements ControlValueAccessor, OnInit {
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly optionsSig = signal<readonly SelectOption[]>([]);
  private readonly groupsSig = signal<readonly SelectGroupTab[]>([]);
  private readonly valueSig = signal<string>('');
  private readonly disabledSig = signal<boolean>(false);

  @ViewChild('triggerBtn', { read: ElementRef })
  private triggerBtn?: ElementRef<HTMLButtonElement>;

  @Input() placeholder = 'Select…';
  @Input() searchable: boolean | null = null;
  @Input() searchPlaceholder = 'Search…';
  @Input() ariaLabel = '';
  @Input() size: 'sm' | 'md' = 'md';

  @Input()
  set disabled(val: boolean | null | undefined) {
    this.disabledSig.set(!!val);
  }

  @Input()
  set options(list: readonly SelectOption[] | null | undefined) {
    this.optionsSig.set(list ?? []);
  }

  @Input()
  set groups(list: readonly SelectGroupTab[] | null | undefined) {
    const next = list ?? [];
    this.groupsSig.set(next);
    if (next.length > 0 && !next.some((g) => g.key === this.activeGroup())) {
      this.activeGroup.set(next[0].key);
    }
  }

  @Input()
  set value(v: string | number | null | undefined) {
    this.valueSig.set(v == null ? '' : String(v));
  }

  @Output() readonly valueChange = new EventEmitter<string>();

  protected readonly open = signal(false);
  protected readonly search = signal('');
  protected readonly activeGroup = signal('');
  protected readonly focusedIndex = signal(-1);
  protected readonly menuPos = signal<MenuPosition>({
    top: '0px',
    left: '0px',
    minWidth: '200px',
    maxWidth: '380px',
    flip: false,
  });
  protected readonly isDisabled = this.disabledSig.asReadonly();
  protected readonly currentValue = this.valueSig.asReadonly();
  protected readonly groupTabs = this.groupsSig.asReadonly();

  protected readonly showSearch = computed(() => {
    if (this.searchable !== null) return this.searchable;
    return this.optionsSig().length > 6;
  });

  protected readonly selectedOption = computed(() => {
    const val = this.valueSig();
    return this.optionsSig().find((o) => o.value === val) ?? null;
  });

  protected readonly filteredOptions = computed(() => {
    let list = this.optionsSig();
    const grp = this.activeGroup();
    if (this.groupsSig().length > 0 && grp) {
      list = list.filter((o) => o.group === grp);
    }
    const q = this.search().trim().toLowerCase();
    if (q) {
      list = list.filter((o) => o.label.toLowerCase().includes(q));
    }
    return list;
  });

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  ngOnInit(): void {
    if (typeof document === 'undefined') return;
    const onScroll = (evt: Event) => {
      if (!this.open()) return;
      const target = evt.target as Node | null;
      if (target && this.hostEl.nativeElement.contains(target)) {
        return;
      }
      this.computeMenuPosition();
    };
    document.addEventListener('scroll', onScroll, true);
    this.destroyRef.onDestroy(() => document.removeEventListener('scroll', onScroll, true));
  }

  @HostListener('window:resize')
  protected onResize(): void {
    if (this.open()) {
      this.computeMenuPosition();
    }
  }

  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if (!this.open()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    const opts = this.filteredOptions();
    if (opts.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.focusedIndex.update((i) => (i + 1) % opts.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.focusedIndex.update((i) => (i <= 0 ? opts.length - 1 : i - 1));
    } else if (event.key === 'Enter' && this.focusedIndex() >= 0) {
      const target = opts[this.focusedIndex()];
      if (target) {
        event.preventDefault();
        this.pickValue(target.value);
      }
    }
  }

  @HostListener('document:mousedown', ['$event'])
  protected onDocumentMouseDown(event: MouseEvent): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (target && !this.hostEl.nativeElement.contains(target)) {
      this.close();
    }
  }

  writeValue(val: string | number | null | undefined): void {
    this.valueSig.set(val == null ? '' : String(val));
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabledSig.set(isDisabled);
  }

  protected toggle(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.disabledSig()) return;
    const next = !this.open();
    if (next) {
      this.search.set('');
      const sel = this.selectedOption();
      if (sel?.group && this.groupsSig().some((g) => g.key === sel.group)) {
        this.activeGroup.set(sel.group);
      }
      const idx = this.filteredOptions().findIndex((o) => o.value === this.valueSig());
      this.focusedIndex.set(idx >= 0 ? idx : 0);
      this.computeMenuPosition();
      this.open.set(true);
    } else {
      this.close();
    }
  }

  protected close(): void {
    this.open.set(false);
    this.focusedIndex.set(-1);
    this.onTouched();
  }

  protected setGroup(event: MouseEvent, key: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.activeGroup.set(key);
    this.search.set('');
    this.focusedIndex.set(0);
  }

  protected pick(event: MouseEvent, opt: SelectOption): void {
    event.preventDefault();
    event.stopPropagation();
    this.pickValue(opt.value);
  }

  private pickValue(val: string): void {
    this.valueSig.set(val);
    this.onChange(val);
    this.valueChange.emit(val);
    this.open.set(false);
    this.focusedIndex.set(-1);
    this.onTouched();
  }

  private computeMenuPosition(): void {
    if (typeof window === 'undefined') return;
    const btn = this.triggerBtn?.nativeElement ?? this.hostEl.nativeElement.querySelector('button');
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = vh - r.bottom - 10;
    const spaceAbove = r.top - 10;
    const estHeight = Math.min(310, Math.max(2, this.optionsSig().length) * 36 + 58);
    const flip = spaceBelow < Math.min(220, estHeight) && spaceAbove > spaceBelow;
    const desiredMin = Math.max(r.width, this.size === 'sm' ? 210 : r.width);
    const maxW = Math.min(400, vw - 16);
    const minW = Math.min(desiredMin, maxW);
    const left = Math.max(8, Math.min(r.left, vw - minW - 8));
    this.menuPos.set({
      top: flip ? undefined : `${Math.round(r.bottom + 5)}px`,
      bottom: flip ? `${Math.round(vh - r.top + 5)}px` : undefined,
      left: `${Math.round(left)}px`,
      minWidth: `${Math.round(minW)}px`,
      maxWidth: `${Math.round(maxW)}px`,
      flip,
    });
  }
}
