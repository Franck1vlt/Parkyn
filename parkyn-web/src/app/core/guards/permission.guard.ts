import { inject } from '@angular/core';
import { CanMatchFn } from '@angular/router';
import { AuthService } from '../services/auth.service';

// Refus par défaut : sans liste de permissions dans data, la route ne matche pas
export const permissionGuard: CanMatchFn = (route) => {
  const permissions: unknown = route.data?.['permissions'];
  if (!Array.isArray(permissions) || permissions.length === 0) {
    return false;
  }
  return inject(AuthService).hasPermission(...(permissions as string[]));
};

// Empêche `:id` d'absorber `new` quand la route `new` est refusée (le refus tombe alors sur `**`)
export const notNewSegmentGuard: CanMatchFn = (_route, segments) => segments[1]?.path !== 'new';
