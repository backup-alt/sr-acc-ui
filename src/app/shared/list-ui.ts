import { Component, ElementRef, inject, input, output } from '@angular/core';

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
    <div class="ds-filter-tabs" role="group" [attr.aria-label]="label()">
      @for (option of options(); track option.key) {
        <button
          type="button"
          [attr.aria-pressed]="selected() === option.key"
          (click)="selectedChange.emit(option.key)"
        >
          {{ option.label }} <span>{{ option.count }}</span>
        </button>
      }
    </div>
  `,
})
export class FilterTabsComponent {
  readonly label = input('Filter by status');
  readonly options = input.required<readonly FilterOption[]>();
  readonly selected = input.required<string>();
  readonly selectedChange = output<string>();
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
      <button
        type="button"
        class="btn sm"
        [attr.aria-label]="viewLabel() + ' ' + recordLabel()"
        (click)="view.emit($event)"
      >
        {{ viewLabel() }}
      </button>
      @if (hasMenu()) {
        <button
          #trigger
          type="button"
          class="ds-row-trigger"
          [attr.popovertarget]="menuId()"
          [attr.aria-label]="'More actions for ' + recordLabel()"
          (click)="positionFallback(trigger, menu)"
        >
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
