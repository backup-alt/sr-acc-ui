import { Component, inject } from '@angular/core';
import { SessionService } from './services/session.service';

@Component({
  selector: 'app-root',
  standalone: false,
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly session = inject(SessionService);
}
