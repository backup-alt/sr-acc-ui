import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';
import { SessionService } from '../services/session.service';

export type FinishedGoodsScopeAction = 'write' | 'update' | 'approve' | 'delete';

@Directive({ selector: '[finishedGoodsScope]', standalone: true })
export class FinishedGoodsScopeDirective {
  readonly finishedGoodsScope = input.required<FinishedGoodsScopeAction>();

  private readonly session = inject(SessionService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      const allowed = this.session.can(`finished_goods:${this.finishedGoodsScope()}`);
      if (allowed && this.container.length === 0) {
        this.container.createEmbeddedView(this.template);
      }
      if (!allowed && this.container.length > 0) {
        this.container.clear();
      }
    });
  }
}
