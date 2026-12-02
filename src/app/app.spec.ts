import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { RouterModule } from '@angular/router';
import { App } from './app';
import { SessionService } from './services/session.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RouterModule.forRoot([])],
      declarations: [App],
      providers: [provideHttpClient()],
    }).compileComponents();
  });

  it('keeps the navigation hidden when signed out', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(TestBed.inject(SessionService).user()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('nav')).toBeNull();
  });
});
