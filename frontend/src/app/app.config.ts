import { isPlatformBrowser } from '@angular/common';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  type ApplicationConfig,
  Injector,
  LOCALE_ID,
  PLATFORM_ID,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideClientHydration,
  withNoHttpTransferCache,
  withNoIncrementalHydration,
} from '@angular/platform-browser';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withViewTransitions,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';

import { provideApiConfiguration } from './api/api-configuration';
import { routes } from './app.routes';
import { MEASUREMENT_ID } from './core/analytics/config';
import { authInterceptor } from './core/auth/auth-interceptor';
import { ButtonFeedback, activityInterceptor } from './core/http/activity';
import { kioskInterceptor } from './kiosk/kiosk-interceptor';
import { Session } from './core/auth/session';
import { PwaInstall } from './core/pwa/pwa-install';
import { ThemeService } from './core/theme/theme';
import { SeoStrategy } from './core/seo/seo-strategy';
import { LoadFailure } from './core/routing/load-failure';
import { MotionService } from './shared/motion/motion-service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // French dates and numbers everywhere (« lundi 16 novembre 2026 »).
    { provide: LOCALE_ID, useValue: 'fr-FR' },
    // The public pages arrive already written (app.routes.server.ts): kept, not drawn again.
    provideClientHydration(withNoHttpTransferCache(), withNoIncrementalHydration()),
    { provide: TitleStrategy, useExisting: SeoStrategy },
    provideHttpClient(
      withFetch(),
      withInterceptors([activityInterceptor, authInterceptor, kioskInterceptor]),
    ),
    // Offline shell for the agent PWA and the kiosk (production builds only).
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    // Same-origin API: proxied by the dev server, by the reverse proxy in production.
    provideApiConfiguration(''),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withViewTransitions({
        skipInitialTransition: true,
        // Reduced motion: plain navigation, no cross-fade between pages.
        onViewTransitionCreated: ({ transition }) => {
          if (inject(MotionService).reduced()) transition.skipTransition();
        },
      }),
      withNavigationErrorHandler((error) => inject(LoadFailure).report(error)),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
    // Restore the session from the HttpOnly refresh cookie. Not awaited here: the guards of the
    // protected pages wait for it, the public pages must show even when the API is silent.
    provideAppInitializer(() => {
      inject(ThemeService);
      if (!isPlatformBrowser(inject(PLATFORM_ID))) return; // prerendering: nobody to listen to
      inject(ButtonFeedback);
      // Listen for the browser's install prompt before any page asks for it (EF-57).
      inject(PwaInstall);
      if (MEASUREMENT_ID) {
        const injector = inject(Injector);
        void import('./core/analytics/analytics').then((m) => injector.get(m.Analytics).start());
      }
      void inject(Session).restore();
    }),
  ],
};
