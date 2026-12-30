import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

registerLocaleData(localeFr);

// Too old for the application: index.html already says so, an unstyled page would hide it.
if (!document.documentElement.hasAttribute('data-too-old')) {
  bootstrapApplication(App, appConfig).catch((err) => {
    console.error(err);
    document.dispatchEvent(new Event('pq-boot-failed'));
  });
}
