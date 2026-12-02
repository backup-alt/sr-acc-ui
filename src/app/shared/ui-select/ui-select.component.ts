import {
  Component,
  computed,
  ElementRef,
  EventEmitter,
  forwardRef,
  HostListener,
  inject,
  Input,
  Output,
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
export class UiSelectComponent implements ControlValueAccessor {
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly optionsSig = signal<readonly SelectOption[]>([]);
  private readonly groupsSig = signal<readonly SelectGroupTab[]>([]);
  private readonly valueSig = signal<string>('');
  private readonly disabledSig = signal<boolean>(false);

  @Input() placeholder = 'Select…';
  @Input() searchable: boolean | null = null;
  @Input() searchPlaceholder = 'Search…';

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

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open()) this.close();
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
    this.open.set(next);
    if (next) {
      this.search.set('');
      const sel = this.selectedOption();
      if (sel?.group && this.groupsSig().some((g) => g.key === sel.group)) {
        this.activeGroup.set(sel.group);
      }
    } else {
      this.onTouched();
    }
  }

  protected close(): void {
    this.open.set(false);
    this.onTouched();
  }

  protected setGroup(event: MouseEvent, key: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.activeGroup.set(key);
    this.search.set('');
  }

  protected pick(event: MouseEvent, opt: SelectOption): void {
    event.preventDefault();
    event.stopPropagation();
    this.valueSig.set(opt.value);
    this.onChange(opt.value);
    this.valueChange.emit(opt.value);
    this.open.set(false);
    this.onTouched();
  }
}
