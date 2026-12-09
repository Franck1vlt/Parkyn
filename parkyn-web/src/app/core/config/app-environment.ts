import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

// Environnement injectable : permet de le remplacer dans les tests
export const APP_ENVIRONMENT = new InjectionToken<{ production: boolean; apiUrl: string }>(
  'APP_ENVIRONMENT',
  { providedIn: 'root', factory: () => environment },
);
