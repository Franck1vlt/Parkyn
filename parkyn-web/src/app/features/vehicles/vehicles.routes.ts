import { Routes } from '@angular/router';
import { VehiclesComponent } from './components/vehicles/vehicles.component';
import { NewVehicleComponent } from './components/new-vehicle/new-vehicle.component';
import { DetailsVehicleComponent } from './components/details-vehicle/details-vehicle.component';
import { AuthGuard } from '../../core/guards/auth.guard';
import { notNewSegmentGuard, permissionGuard } from '../../core/guards/permission.guard';

export const vehiclesRoutes: Routes = [
  {
    path: 'vehicles/new',
    component: NewVehicleComponent,
    canMatch: [permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['vehicle:create'] },
  },
  {
    path: 'vehicles/:id',
    component: DetailsVehicleComponent,
    canMatch: [notNewSegmentGuard, permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['vehicle:read'] },
  },
  {
    path: 'vehicles',
    component: VehiclesComponent,
    canMatch: [permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['vehicle:read'] },
  },
];
