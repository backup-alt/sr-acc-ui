import {
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

@Component({
  selector: 'app-page-header',
  template: `
    <header class="ds-page-header">
      <div>
        <h1>{{ title() }}</h1>
        @if (description()) {
          <p>{{ description() }}</p>
        }
      </div>
      <div class="ds-page-actions"><ng-content /></div>
    </header>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly description = input('');
}

@Component({
  selector: 'app-stat-card',
  host: { '[attr.data-tone]': 'tone()' },
  template: `
    <div class="ds-stat-heading">
      <span>{{ label() }}</span>
      @if (icon()) {
        <span class="ds-stat-icon" aria-hidden="true">{{ icon() }}</span>
      }
    </div>
    <strong class="ds-stat-value">{{ value() }}</strong>
    <p class="ds-stat-note">{{ note() }}</p>
  `,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly note = input('');
  readonly icon = input('');
  readonly tone = input<'default' | 'primary' | 'warning' | 'success'>('default');
}

interface FilterOption {
  key: string;
  label: string;
  count: number;
}

@Component({
  selector: 'app-filter-tabs',
  template: `
    <div class="ds-filter-anchor">
      <button
        #trigger
        type="button"
        class="ds-filter-trigger"
        [class.active]="open() || isFiltered()"
        [attr.aria-expanded]="open()"
        aria-haspopup="true"
        [attr.aria-label]="triggerLabel()"
        [attr.title]="triggerLabel()"
        (click)="togglePanel(trigger)"
      >
        <svg
          class="ds-filter-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
        </svg>
        <span class="ds-filter-label">Filter</span>
        @if (isFiltered()) {
          <span class="ds-filter-dot" aria-hidden="true"></span>
        }
      </button>

      @if (open()) {
        <div
          class="ds-filter-panel"
          role="group"
          [attr.aria-label]="label()"
          [style.left.px]="panelLeft()"
          [style.top.px]="panelTop()"
        >
          <div class="ds-filter-panel-head">
            <span>{{ label() }}</span>
            @if (isFiltered()) {
              <button type="button" class="ds-filter-reset" (click)="select('all')">Reset</button>
            }
          </div>
          <div class="ds-filter-panel-list">
            @for (option of options(); track option.key) {
              <button
                type="button"
                class="ds-filter-option"
                [attr.aria-pressed]="selected() === option.key"
                (click)="select(option.key)"
              >
                <span>{{ option.label }}</span>
                <span class="ds-filter-count">{{ option.count }}</span>
              </button>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class FilterTabsComponent {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly label = input('Filter by status');
  readonly options = input.required<readonly FilterOption[]>();
  readonly selected = input.required<string>();
  readonly selectedChange = output<string>();

  protected readonly open = signal(false);
  protected readonly panelLeft = signal(16);
  protected readonly panelTop = signal(16);

  protected readonly activeOption = computed(
    () => this.options().find((option) => option.key === this.selected()) ?? this.options()[0],
  );
  protected readonly isFiltered = computed(() => {
    const first = this.options()[0]?.key ?? 'all';
    return this.selected() !== first;
  });
  protected readonly triggerLabel = computed(() => {
    const active = this.activeOption();
    return this.isFiltered() && active ? `Filter: ${active.label}` : 'Filter';
  });

  protected togglePanel(trigger: HTMLElement): void {
    const next = !this.open();
    if (next) {
      const rect = trigger.getBoundingClientRect();
      const panelWidth = 236;
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - panelWidth - 12));
      const top = Math.min(rect.bottom + 6, window.innerHeight - 280);
      this.panelLeft.set(Math.round(left));
      this.panelTop.set(Math.round(Math.max(12, top)));
    }
    this.open.set(next);
  }

  protected select(key: string): void {
    this.selectedChange.emit(key);
    this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open()) this.open.set(false);
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (target && !this.element.nativeElement.contains(target)) {
      this.open.set(false);
    }
  }
}

@Component({
  selector: 'app-data-table',
  template: `
    <div class="ds-table-scroll" role="region" tabindex="0" [attr.aria-label]="label()">
      <ng-content select="table" />
    </div>
  `,
})
export class DataTableComponent {
  readonly label = input.required<string>();
}

@Component({
  selector: 'app-status-badge',
  template: `<span class="ds-status-badge" [attr.data-status]="status()">{{
    label() || status().slice(0, 1).toUpperCase() + status().slice(1)
  }}</span>`,
})
export class StatusBadgeComponent {
  readonly status = input.required<string>();
  readonly label = input('');
}

@Component({
  selector: 'app-row-actions',
  template: `
    <div class="ds-row-actions" (click)="$event.stopPropagation()">
      @if (!menuOnly()) {
        <button
          type="button"
          class="btn sm"
          [attr.aria-label]="viewLabel() + ' ' + recordLabel()"
          (click)="view.emit($event)"
        >
          {{ viewLabel() }}
        </button>
      }
      @if (hasMenu()) {
        <button
          #trigger
          type="button"
          [class]="menuOnly() ? 'btn sm ds-row-trigger ds-row-trigger-labeled' : 'ds-row-trigger'"
          [attr.popovertarget]="menuId()"
          [attr.aria-label]="(menuOnly() ? 'Actions for ' : 'More actions for ') + recordLabel()"
          (click)="positionFallback(trigger, menu)"
        >
          @if (menuOnly()) {
            <span>Actions</span>
          }
          <span aria-hidden="true">···</span>
        </button>
        <div
          #menu
          popover="auto"
          [id]="menuId()"
          class="ds-row-menu"
          role="group"
          [attr.aria-label]="'Actions for ' + recordLabel()"
        >
          <ng-content />
        </div>
      }
    </div>
  `,
})
export class RowActionsComponent {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly recordLabel = input.required<string>();
  readonly menuId = input.required<string>();
  readonly hasMenu = input(true);
  readonly menuOnly = input(false);
  readonly viewLabel = input('View');
  readonly view = output<MouseEvent>();

  closeMenu(): void {
    this.element.nativeElement.querySelector<HTMLElement>('[popover]')?.hidePopover?.();
  }

  protected positionFallback(trigger: HTMLElement, menu: HTMLElement): void {
    if (CSS.supports('position-area: block-end span-inline-start')) return;
    const { right, bottom, top } = trigger.getBoundingClientRect();
    menu.style.setProperty('--menu-right', `${window.innerWidth - right}px`);
    menu.style.setProperty('--menu-top', `${bottom}px`);
    menu.style.setProperty('--menu-bottom', `${window.innerHeight - top}px`);
    menu.classList.toggle('open-above', bottom > window.innerHeight / 2);
  }
}

@Component({
  selector: 'app-empty-state',
  template: `
    <div class="ds-empty-state">
      <h2>{{ title() }}</h2>
      @if (description()) {
        <p>{{ description() }}</p>
      }
      <ng-content />
    </div>
  `,
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly description = input('');
}
