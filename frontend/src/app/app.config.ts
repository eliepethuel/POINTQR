import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  type ApplicationConfig,
  LOCALE_ID,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withViewTransitions,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';

import { provideApiConfiguration } from './api/api-configuration';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth-interceptor';
import { ButtonFeedback, activityInterceptor } from './core/http/activity';
import { kioskInterceptor } from './kiosk/kiosk-interceptor';
import { Session } from './core/auth/session';
import { PwaInstall } from './core/pwa/pwa-install';
import { ThemeService } from './core/theme/theme';
import { LoadFailure } from './core/routing/load-failure';
import { MotionService } from './shared/motion/motion-service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // French dates and numbers everywhere (« lundi 16 novembre 2026 »).
    { provide: LOCALE_ID, useValue: 'fr-FR' },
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
      inject(ButtonFeedback);
      // Listen for the browser's install prompt before any page asks for it (EF-57).
      inject(PwaInstall);
      void inject(Session).restore();
    }),
  ],
};
