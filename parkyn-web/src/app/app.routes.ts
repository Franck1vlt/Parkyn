import { Routes } from '@angular/router';
import { authRoutes } from './auth/auth.routes';
import { LoginComponent } from './auth/components/login/login.component';
import { AuthGuard } from './core/guards/auth.guard';
import { driverHomeGuard } from './core/guards/permission.guard';
import { ReservationsComponent } from './features/reservations/components/reservations/reservations.component';
import { reservationsRoutes } from './features/reservations/reservations.routes';
import { vehiclesRoutes } from './features/vehicles/vehicles.routes';
import { ProfileComponent } from './features/profile/profile.component';
import { HomeDriverComponent } from './features/home/home-driver.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { SessionsComponent } from './features/sessions/sessions.component';
import { NotFoundPageComponent } from './core/components/not-found-page/not-found-page.component';
import { usersRoutes } from './features/users/users.routes';

export const routes: Routes = [
  ...usersRoutes,
  ...vehiclesRoutes,
  ...reservationsRoutes,
  ...authRoutes,
  {
    path: 'profile',
    component: ProfileComponent,
    canActivate: [AuthGuard],
  },
  // Les sessions sont celles de l'utilisateur lui-même : aucune permission requise
  {
    path: 'profile/sessions',
    component: SessionsComponent,
    canActivate: [AuthGuard],
  },
  // Accueil du conducteur : choisi par permission, jamais par le rôle
  {
    path: '',
    component: HomeDriverComponent,
    canMatch: [driverHomeGuard],
    canActivate: [AuthGuard],
  },
  { path: '', component: DashboardComponent, canActivate: [AuthGuard] },
  // Toujours en dernier : toute URL inconnue, réservée aux utilisateurs connectés
  { path: '**', component: NotFoundPageComponent, canActivate: [AuthGuard] },
];
