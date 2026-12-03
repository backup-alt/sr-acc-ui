import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';

@Component({
  selector: 'app-confirm-dialog',
  standalone: false,
  templateUrl: './confirm-dialog.component.html',
  styleUrl: './confirm-dialog.component.scss',
})
export class ConfirmDialogComponent {
  @Input() open = false;
  @Input() title = 'Delete record';
  @Input() message = 'Are you sure you want to permanently delete this record?';
  @Input() confirmLabel = 'Delete';
  @Input() busyLabel = '';
  @Input() badgeLabel = '';
  @Input() flowFrom = '';
  @Input() flowTo = '';
  @Input() tone: 'danger' | 'primary' = 'danger';
  @Input() busy = false;

  @Output() readonly confirmed = new EventEmitter<void>();
  @Output() readonly cancelled = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open && !this.busy) {
      this.cancelled.emit();
    }
  }
}
