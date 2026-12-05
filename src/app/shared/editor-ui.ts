import { Component, Directive, contentChild, input } from '@angular/core';
import { formatMoney } from '../utils/format';
import { LineItemsEditorComponent } from './line-items-editor/line-items-editor.component';

@Directive({
  selector: '[appRecordEditor]',
  exportAs: 'recordEditor',
  host: { class: 'ds-editor' },
})
export class RecordEditorDirective {
  readonly lines = contentChild(LineItemsEditorComponent, { descendants: true });
}

@Component({
  selector: 'app-editor-total',
  template: `
    @let value = total();
    @if (value !== undefined) {
      <div class="ds-editor-total">
        <span>Grand total</span>
        <strong>{{ money(value) }}</strong>
      </div>
    }
  `,
})
export class EditorTotalComponent {
  readonly total = input<number>();
  protected readonly money = formatMoney;
}
