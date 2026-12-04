import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { UiSelectComponent, type SelectOption } from './ui-select.component';

describe('UiSelectComponent', () => {
  const sampleOptions: SelectOption[] = [
    { value: '', label: 'Select vendor…' },
    { value: 'v1', label: 'Manali Petrochemicals (VEND-0001)' },
    { value: 'v2', label: 'Ankleshwar Resins & Solvents (VEND-0002)' },
    { value: 'v3', label: 'Kovai Steel Drums (VEND-0003)' },
    { value: 'v4', label: 'Chennai Pigments (VEND-0004)' },
    { value: 'v5', label: 'Madurai Solvents (VEND-0005)' },
    { value: 'v6', label: 'Salem Fillers (VEND-0006)' },
    { value: 'v7', label: 'Trichy Packaging (VEND-0007)' },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommonModule, FormsModule],
      declarations: [UiSelectComponent],
    }).compileComponents();
  });

  it('opens menu, filters searchable options, and emits selected value', () => {
    const fixture = TestBed.createComponent(UiSelectComponent);
    const comp = fixture.componentInstance;
    comp.options = sampleOptions;
    comp.value = '';
    const emitted: string[] = [];
    comp.valueChange.subscribe((v) => emitted.push(v));
    fixture.detectChanges();

    const trigger = fixture.nativeElement.querySelector('.ui-select-trigger') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();

    const searchInput = fixture.nativeElement.querySelector('.ui-select-search input') as HTMLInputElement;
    expect(searchInput).toBeTruthy();

    searchInput.value = 'Kovai';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const options = fixture.nativeElement.querySelectorAll('.ui-select-option') as NodeListOf<HTMLButtonElement>;
    expect(options.length).toBe(1);
    options[0].click();
    fixture.detectChanges();

    expect(emitted).toEqual(['v3']);
    expect(fixture.nativeElement.querySelector('.ui-select-menu')).toBeNull();
  });

  it('does not open menu when disabled', () => {
    const fixture = TestBed.createComponent(UiSelectComponent);
    const comp = fixture.componentInstance;
    comp.options = sampleOptions;
    comp.disabled = true;
    fixture.detectChanges();

    const trigger = fixture.nativeElement.querySelector('.ui-select-trigger') as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    trigger.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.ui-select-menu')).toBeNull();
  });
});
