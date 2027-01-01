import { HttpBackend, HttpErrorResponse, type HttpRequest } from '@angular/common/http';
import { type ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { throwError } from 'rxjs';

import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { STRUCTURED_DATA } from './core/seo/seo-strategy';
import { structuredData } from './core/seo/structured-data';

/** No API during the build: every page must read well without it, then the browser asks for real. */
const NO_API = {
  handle: (request: HttpRequest<unknown>) =>
    throwError(() => new HttpErrorResponse({ status: 503, url: request.url })),
};

export const config: ApplicationConfig = mergeApplicationConfig(appConfig, {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    { provide: HttpBackend, useValue: NO_API },
    { provide: STRUCTURED_DATA, useValue: structuredData },
  ],
});
