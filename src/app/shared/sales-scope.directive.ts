import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';
import { SessionService } from '../services/session.service';

type SalesMutationScope = 'write' | 'update' | 'delete';
type SalesAction = SalesMutationScope | 'convert';

@Directive({ selector: '[salesScope]', standalone: true })
export class SalesScopeDirective {
  readonly salesScope = input.required<SalesAction>();

  private readonly session = inject(SessionService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      const action = this.salesScope();
      const allowed = action === 'convert'
        ? this.session.can('sales:write') && this.session.can('sales:update')
        : this.session.can(`sales:${action}`);
      if (allowed && this.container.length === 0) this.container.createEmbeddedView(this.template);
      if (!allowed && this.container.length > 0) this.container.clear();
    });
  }
}
