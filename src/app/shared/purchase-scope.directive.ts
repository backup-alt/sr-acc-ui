import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';
import { SessionService } from '../services/session.service';

type PurchaseMutationScope = 'write' | 'update' | 'delete';
type PurchaseAction = PurchaseMutationScope | 'convert';

@Directive({ selector: '[purchaseScope]', standalone: true })
export class PurchaseScopeDirective {
  readonly purchaseScope = input.required<PurchaseAction>();

  private readonly session = inject(SessionService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      const action = this.purchaseScope();
      const allowed = action === 'convert'
        ? this.session.can('purchase:write') && this.session.can('purchase:update')
        : this.session.can(`purchase:${action}`);
      if (allowed && this.container.length === 0) this.container.createEmbeddedView(this.template);
      if (!allowed && this.container.length > 0) this.container.clear();
    });
  }
}
