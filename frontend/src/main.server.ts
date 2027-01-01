import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { type BootstrapContext, bootstrapApplication } from '@angular/platform-browser';

import { App } from './app/app';
import { config } from './app/app.config.server';

registerLocaleData(localeFr);

/** Runs during the build only: the public pages are written as HTML files (app.routes.server.ts). */
// Components cancel their animation when they are destroyed, started or not. There is no frame
// during the build, hence nothing to cancel.
globalThis.cancelAnimationFrame ??= () => undefined;

export default (context: BootstrapContext) => bootstrapApplication(App, config, context);
