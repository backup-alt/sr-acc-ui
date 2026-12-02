import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { AppShellComponent } from './app-shell/app-shell.component';

@NgModule({
  declarations: [AppShellComponent],
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  exports: [AppShellComponent],
})
export class LayoutModule {}
