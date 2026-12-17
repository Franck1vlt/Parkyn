import { Routes } from '@angular/router';
import { AuthGuard } from '../../core/guards/auth.guard';
import { notNewSegmentGuard, permissionGuard } from '../../core/guards/permission.guard';
import { UsersComponent } from './components/users/users.component';
import { NewUserComponent } from './components/new-user/new-user.component';
import { DetailsUserComponent } from './components/details-user/details-user.component';

export const usersRoutes: Routes = [
  {
    path: 'users/new',
    component: NewUserComponent,
    canMatch: [permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['user:create'] },
  },
  {
    path: 'users/:id',
    component: DetailsUserComponent,
    canMatch: [notNewSegmentGuard, permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['user:read:all'] },
  },
  {
    path: 'users',
    component: UsersComponent,
    canMatch: [permissionGuard],
    canActivate: [AuthGuard],
    data: { permissions: ['user:read:all'] },
  },
];
