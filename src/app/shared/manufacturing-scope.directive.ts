import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';
import { SessionService } from '../services/session.service';

type ManufacturingAction = 'write' | 'update' | 'delete';

@Directive({ selector: '[manufacturingScope]', standalone: true })
export class ManufacturingScopeDirective {
  readonly manufacturingScope = input.required<ManufacturingAction>();

  private readonly session = inject(SessionService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      const action = this.manufacturingScope();
      const allowed = this.session.can(`manufacturing:${action}`);
      if (allowed && this.container.length === 0) {
        this.container.createEmbeddedView(this.template);
      }
      if (!allowed && this.container.length > 0) {
        this.container.clear();
      }
    });
  }
}
