import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import type { AbstractControl } from '@angular/forms';

export function validateEmployeeForm(form: AbstractControl, error: WritableSignal<string>) {
  if (form.valid) return true;
  form.markAllAsTouched();
  error.set('Check the highlighted fields before continuing.');
  return false;
}

@Component({
  selector: 'app-employee-editor',
  standalone: false,
  templateUrl: './employee-editor.component.html',
  styleUrl: './employee-editor.component.scss',
})
export class EmployeeEditorComponent {
  readonly title = input.required<string>();
  readonly section = input('Employees');
  readonly saving = input(false);
  readonly error = input('');
  readonly dismissed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      const trigger = dialog.ownerDocument.activeElement;
      dialog.showModal();
      dialog.querySelector<HTMLElement>('input:enabled:not([readonly]), select:enabled, textarea:enabled:not([readonly])')?.focus();
      destroy.onDestroy(() => {
        dialog.close();
        queueMicrotask(() => {
          if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
        });
      });
    });
  }

  protected cancel(event: Event) {
    event.preventDefault();
    if (!this.saving()) this.dismissed.emit();
  }
}
