import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';
import { SessionService } from '../services/session.service';

type ManagementAction = 'credit_clear' | 'remarks';

@Directive({ selector: '[managementScope]', standalone: true })
export class ManagementScopeDirective {
  readonly managementScope = input.required<ManagementAction>();

  private readonly session = inject(SessionService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      const allowed = this.session.can(`management:${this.managementScope()}`);
      if (allowed && this.container.length === 0) this.container.createEmbeddedView(this.template);
      if (!allowed && this.container.length > 0) this.container.clear();
    });
  }
}
