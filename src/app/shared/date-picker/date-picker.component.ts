import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  type AbstractControl,
  type ControlValueAccessor,
  type Validator,
} from '@angular/forms';
import { todayIsoDate } from '../../utils/format';

type CalendarMode = 'date' | 'month';

const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(
    utcDate(2000, month, 1),
  ),
);
const FULL_DATE = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' });

function utcDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

function iso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function asDate(value: string, mode: CalendarMode) {
  if (!(mode === 'month' ? /^\d{4}-\d\d$/ : /^\d{4}-\d\d-\d\d$/).test(value)) return null;
  const [year, month, day = 1] = value.split('-').map(Number);
  const date = utcDate(year, month - 1, day);
  return iso(date) === (mode === 'month' ? value + '-01' : value) ? date : null;
}

@Component({
  selector: 'app-date-picker',
  standalone: false,
  templateUrl: './date-picker.component.html',
  styleUrl: './date-picker.component.scss',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DatePickerComponent), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => DatePickerComponent), multi: true },
  ],
  host: { '(window:resize)': 'position()', '(document:scroll)': 'position()' },
})
export class DatePickerComponent implements ControlValueAccessor, Validator {
  readonly mode = input<CalendarMode>('date');
  readonly min = input('');
  readonly max = input('');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly required = input(false, { transform: booleanAttribute });
  readonly label = input.required<string>();

  private readonly inputRef = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLDivElement>>('panel');
  private readonly injector = inject(Injector);
  private readonly formDisabled = signal(false);
  private onChange: (value: string) => void = () => {};
  private onTouched = () => {};
  private validatorChanged = () => {};
  protected readonly value = signal('');
  protected readonly opened = signal(false);
  protected readonly inactive = computed(() => this.disabled() || this.formDisabled());
  protected readonly today = todayIsoDate();
  protected readonly monthNames = MONTHS;
  protected readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  protected readonly view = signal(asDate(this.today, 'date')!);
  protected readonly focusKey = signal('');
  protected readonly year = computed(() => this.view().getUTCFullYear());
  protected readonly month = computed(() => this.view().getUTCMonth());
  protected readonly years = computed(() => {
    const todayYear = Number(this.today.slice(0, 4));
    const first = Math.min(
      todayYear - 120,
      Number(this.min().slice(0, 4)) || todayYear,
      this.year(),
    );
    const last = Math.max(todayYear + 30, Number(this.max().slice(0, 4)) || todayYear, this.year());
    return Array.from({ length: last - first + 1 }, (_, index) => first + index);
  });
  protected readonly days = computed(() => {
    const first = utcDate(this.year(), this.month(), 1);
    const offset = (first.getUTCDay() + 6) % 7;
    const count = utcDate(this.year(), this.month() + 1, 0).getUTCDate();
    return Array.from({ length: offset + count }, (_, index) => {
      const day = index - offset + 1;
      if (day < 1) return { key: 'empty-' + index, day: 0, label: '' };
      const date = utcDate(this.year(), this.month(), day);
      return { key: iso(date), day, label: FULL_DATE.format(date) };
    });
  });

  constructor() {
    effect(() => {
      this.mode();
      this.min();
      this.max();
      this.validatorChanged();
    });
  }

  writeValue(value: string | null) {
    this.value.set(value ?? '');
  }
  registerOnChange(callback: (value: string) => void) {
    this.onChange = callback;
  }
  registerOnTouched(callback: () => void) {
    this.onTouched = callback;
  }
  setDisabledState(disabled: boolean) {
    this.formDisabled.set(disabled);
    if (disabled && this.opened()) this.close(false);
  }

  validate(control: AbstractControl) {
    const value: unknown = control.value;
    if (!value) return null;
    if (typeof value !== 'string' || !asDate(value, this.mode())) return { calendarValue: true };
    return this.available(value) ? null : { calendarRange: true };
  }

  registerOnValidatorChange(callback: () => void) {
    this.validatorChanged = callback;
  }

  protected changed(value: string) {
    this.value.set(value);
    this.onChange(value);
  }

  protected touched() {
    this.onTouched();
  }

  protected available(value: string) {
    return (!this.min() || value >= this.min()) && (!this.max() || value <= this.max());
  }

  protected monthKey(index: number) {
    return iso(utcDate(this.year(), index, 1)).slice(0, 7);
  }

  protected toggle() {
    if (this.opened()) {
      this.close();
      return;
    }
    if (this.inactive()) return;
    const mode = this.mode();
    const current = asDate(this.value(), mode) ?? asDate(this.today, 'date')!;
    const key = this.key(current);
    const target =
      key < this.min() ? this.min() : this.max() && key > this.max() ? this.max() : key;
    const view = asDate(target, mode) ?? current;
    this.view.set(view);
    this.focusKey.set(this.key(view));
    this.panel().nativeElement.showPopover();
    this.opened.set(true);
    this.position();
    this.focusActive();
  }

  protected onToggle(event: Event) {
    const state = (event as ToggleEvent).newState;
    this.opened.set(state === 'open');
  }

  protected close(restoreFocus = true) {
    this.panel().nativeElement.hidePopover();
    this.opened.set(false);
    if (restoreFocus) this.trigger().nativeElement.focus();
  }

  protected select(key: string) {
    if (key && !this.available(key)) return;
    this.changed(key);
    this.touched();
    this.close();
  }

  protected changeMonth(month: number) {
    this.showPeriod(this.year(), month);
  }

  protected changeYear(year: number) {
    this.showPeriod(year, this.month());
  }

  protected stepPeriod(step: number) {
    const date =
      this.mode() === 'month'
        ? utcDate(this.year() + step, this.month(), 1)
        : utcDate(this.year(), this.month() + step, 1);
    this.showPeriod(date.getUTCFullYear(), date.getUTCMonth());
  }

  protected openWithKeyboard(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' || !event.altKey) return;
    event.preventDefault();
    this.toggle();
  }

  protected onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  protected moveCell(event: KeyboardEvent, key: string) {
    const increments: Record<string, number> =
      this.mode() === 'month'
        ? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }
        : { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const step = increments[event.key];
    if (!step) return;
    const date = asDate(key, this.mode());
    if (!date) return;
    event.preventDefault();
    if (this.mode() === 'month') date.setUTCMonth(date.getUTCMonth() + step);
    else date.setUTCDate(date.getUTCDate() + step);
    const next = this.key(date);
    if (!this.available(next) || !asDate(next, this.mode())) return;
    this.view.set(date);
    this.focusKey.set(next);
    this.focusActive();
  }

  protected position() {
    if (!this.opened()) return;
    const rect = this.inputRef().nativeElement.getBoundingClientRect();
    const panel = this.panel().nativeElement;
    const win = panel.ownerDocument.defaultView;
    if (!win) return;
    const gap = 6;
    const left = Math.max(gap, Math.min(rect.left, win.innerWidth - panel.offsetWidth - gap));
    const above = rect.top - panel.offsetHeight - gap;
    const below = rect.bottom + gap;
    const top = below + panel.offsetHeight > win.innerHeight - gap && above >= gap ? above : below;
    panel.style.left = left + 'px';
    panel.style.top =
      Math.max(gap, Math.min(top, win.innerHeight - panel.offsetHeight - gap)) + 'px';
  }

  private showPeriod(year: number, month: number) {
    if (year < 1 || year > 9999) return;
    const date = utcDate(year, month, 1);
    this.view.set(date);
    const key = this.key(date);
    const firstAvailable =
      this.mode() === 'date'
        ? this.days().find((day) => day.day && this.available(day.key))?.key
        : MONTHS.map((_, index) => this.monthKey(index)).find((value) => this.available(value));
    this.focusKey.set(firstAvailable ?? key);
  }

  private focusActive() {
    afterNextRender(
      () => {
        if (!this.opened()) return;
        const element = this.panel().nativeElement.querySelector<HTMLElement>(
          '[data-calendar-cell][tabindex="0"]',
        );
        (element ?? this.panel().nativeElement.querySelector<HTMLElement>('select'))?.focus();
      },
      { injector: this.injector },
    );
  }

  private key(date: Date) {
    return this.mode() === 'month' ? iso(date).slice(0, 7) : iso(date);
  }
}
