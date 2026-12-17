import { Routes } from '@angular/router';
import { DetailsReservationComponent } from './components/details-reservation/details-reservation.component';
import { NewReservationComponent } from './components/new-reservation/new-reservation.component';
import { ReservationsComponent } from './components/reservations/reservations.component';
import { AuthGuard } from '../../core/guards/auth.guard';
import { notNewSegmentGuard, permissionGuard } from '../../core/guards/permission.guard';

export const reservationsRoutes: Routes = [
  {
    path: 'reservations/new',
    component: NewReservationComponent,
    canMatch: [permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['reservation:create:all', 'reservation:create:own'] },
  },
  {
    path: 'reservations/:id',
    component: DetailsReservationComponent,
    canMatch: [notNewSegmentGuard, permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['reservation:read:all', 'reservation:read:own'] },
  },
  {
    path: 'reservations',
    component: ReservationsComponent,
    canMatch: [permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['reservation:read:all', 'reservation:read:own'] },
  },
];
