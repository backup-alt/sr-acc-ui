import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { NgModule, provideBrowserGlobalErrorListeners } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { App } from './app';
import { AppRoutingModule } from './app-routing-module';
import { demoApiInterceptor } from './demo/demo-api.interceptor';
import { expiredSession } from './guards/session.guard';
import { LayoutModule } from './layout/layout.module';

@NgModule({
  declarations: [App],
  imports: [BrowserModule, LayoutModule, AppRoutingModule],
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([demoApiInterceptor, expiredSession])),
  ],
  bootstrap: [App],
})
export class AppModule {}
