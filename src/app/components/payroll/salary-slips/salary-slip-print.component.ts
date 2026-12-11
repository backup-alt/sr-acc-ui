import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { SalarySlip } from '../../../interface/payroll';
import { PayrollPage } from '../shared/payroll-page';

@Component({
  selector: 'app-salary-slip-print',
  standalone: false,
  templateUrl: './salary-slip-print.component.html',
  styleUrl: './salary-slip-print.component.scss',
})
export class SalarySlipPrintComponent extends PayrollPage {
  private readonly route = inject(ActivatedRoute);
  protected readonly selected = signal<SalarySlip | null>(null);

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.read(this.api.slip(id), (slip) => this.selected.set(slip));
  }

  protected print() {
    window.print();
  }
}
