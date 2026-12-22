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
  withViewTransitions,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';

import { provideApiConfiguration } from './api/api-configuration';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth-interceptor';
import { kioskInterceptor } from './kiosk/kiosk-interceptor';
import { Session } from './core/auth/session';
import { PwaInstall } from './core/pwa/pwa-install';
import { ThemeService } from './core/theme/theme';
import { MotionService } from './shared/motion/motion-service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // French dates and numbers everywhere (« lundi 16 novembre 2026 »).
    { provide: LOCALE_ID, useValue: 'fr-FR' },
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, kioskInterceptor])),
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
          // Skipping rejects `ready`; a page opened before the end of a transition skips it too.
          transition.ready.catch(() => undefined);
          if (inject(MotionService).reduced()) transition.skipTransition();
        },
      }),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
    // Restore the session from the HttpOnly refresh cookie before the first navigation.
    provideAppInitializer(() => {
      inject(ThemeService);
      // Listen for the browser's install prompt before any page asks for it (EF-57).
      inject(PwaInstall);
      return inject(Session).restore();
    }),
  ],
};
