import { Component, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { HeaderComponent } from '../../../../core/components/header/header.component';
import { NotFoundComponent } from '../../../../core/components/not-found/not-found.component';
import {
  describeHttpError,
  httpErrorContext,
  isHandledHttpError,
} from '../../../../core/errors/http-error-messages';
import { ModalDialogDirective } from '../../../../core/directives/modal-dialog.directive';
import { ToastService } from '../../../../core/services/toast.service';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  UserResponse,
  UsersService,
  UserUpdateRequest,
} from '../../../../core/services/users.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { Role } from '../../../../core/services/auth.service';
import { InlineErrorComponent } from '../../../../core/components/inline-error/inline-error.component';
import {
  parseValidationErrors,
  splitValidationErrors,
} from '../../../../core/errors/validation-errors';

// Champs de la modale qui ont leur zone d'erreur ; toute autre clé va dans l'alerte du haut
const SERVER_FIELDS: readonly string[] = ['firstname', 'lastname', 'email', 'role'];

const REQUIRED_MESSAGES: Record<string, string> = {
  firstname: 'Le prénom est obligatoire.',
  lastname: 'Le nom est obligatoire.',
};

@Component({
  selector: 'app-details-user',
  standalone: true,
  imports: [
    HeaderComponent,
    NotFoundComponent,
    ReactiveFormsModule,
    RouterLink,
    DatePipe,
    ModalDialogDirective,
    InlineErrorComponent,
  ],
  templateUrl: './details-user.component.html',
  styleUrl: './details-user.component.css',
})
export class DetailsUserComponent {
  // État du chargement de l'utilisateur : la page n'est affichée que si 'ok'
  loadState = signal<'ok' | 'notFound' | 'failed'>('ok');
  user = signal<UserResponse | undefined>(undefined);
  showDeleteModal = signal(false);
  isSubmitting = signal(false);
  showUpdateModal = signal(false);
  userUpdateForm: FormGroup;
  // Erreurs du serveur par champ de la modale de modification
  serverErrors = signal<Record<string, string[]>>({});
  // Alerte du haut de la modale : 400 illisible ou clé inconnue
  alertMessages = signal<string[]>([]);

  constructor(
    private route: ActivatedRoute,
    private userService: UsersService,
    private fb: FormBuilder,
    private router: Router,
    private toastService: ToastService,
  ) {
    this.userUpdateForm = this.fb.group({
      firstname: ['', Validators.required],
      lastname: ['', Validators.required],
      email: [''],
      role: [''],
    });
    // Modifier un champ efface ses erreurs serveur
    for (const field of SERVER_FIELDS) {
      this.userUpdateForm.get(field)!.valueChanges.subscribe(() => this.clearServerErrors(field));
    }
  }

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.userService.getUserById(id, httpErrorContext('load-user')).subscribe({
      next: (u) => this.user.set(u),
      error: (err: HttpErrorResponse) => {
        // 403 et 404 : page introuvable ; autres erreurs : le toast global suffit
        this.loadState.set(isHandledHttpError(err, 'load-user') ? 'notFound' : 'failed');
      },
    });
  }

  getRoleLabel(role: Role): string {
    const labels: Record<Role, string> = {
      ADMIN: 'Administrateur',
      AGENT: 'Agent',
      DRIVER: 'Conducteur',
    };
    return labels[role];
  }

  getRoleClass(role: Role): string {
    const classes: Record<Role, string> = {
      ADMIN: 'text-purple-700',
      AGENT: 'text-blue-700',
      DRIVER: 'text-green-700',
    };
    return classes[role];
  }

  getStatusLabel(active: boolean): string {
    return active ? 'Actif' : 'Inactif';
  }

  getStatusClass(active: boolean): string {
    return active ? 'text-green-700' : 'text-red-500';
  }

  deleteUser(id: string) {
    // Garde anti double envoi
    if (this.isSubmitting()) return;
    this.isSubmitting.set(true);
    this.userService.deleteUserById(id, httpErrorContext('delete-user')).subscribe({
      next: () => {
        // Utilisateur supprimé : retour à la liste sans toast
        this.isSubmitting.set(false);
        this.showDeleteModal.set(false);
        this.router.navigate(['/users']);
      },
      error: (err: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        // 0 et 5xx : le toast de l'intercepteur suffit, la modale reste ouverte
        if (!isHandledHttpError(err, 'delete-user')) return;
        this.showDeleteModal.set(false);
        this.toastService.show(describeHttpError(err, 'delete-user'));
        // 404 : l'utilisateur n'existe plus, retour à la liste
        if (err.status === 404) this.router.navigate(['/users']);
      },
    });
  }

  openUpdateModal() {
    const u = this.user();
    if (!u) return;
    this.serverErrors.set({});
    this.alertMessages.set([]);
    // reset remet aussi les champs à « non touchés » : pas de vieux messages
    this.userUpdateForm.reset({
      firstname: u.firstname,
      lastname: u.lastname,
      email: u.email,
      role: u.role,
    });
    this.showUpdateModal.set(true);
  }

  onSubmit() {
    if (this.isSubmitting()) return;
    if (this.userUpdateForm.invalid) {
      // Fait apparaître les messages « obligatoire » des champs vides
      this.userUpdateForm.markAllAsTouched();
      return;
    }

    const user = this.user()!;
    const changes = this.modifiedFields(user);
    // Rien à enregistrer : on ferme la modale sans requête
    if (Object.keys(changes).length === 0) {
      this.showUpdateModal.set(false);
      return;
    }

    this.isSubmitting.set(true);
    this.serverErrors.set({});
    this.alertMessages.set([]);
    this.userService.updateUserById(user.id, changes, httpErrorContext('update-user')).subscribe({
      next: (updatedUser) => {
        this.isSubmitting.set(false);
        this.user.set(updatedUser);
        this.showUpdateModal.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        this.showUpdateError(err);
      },
    });
  }

  // Messages sous un champ : erreurs du serveur, sinon « obligatoire » après blur ou soumission
  fieldMessages(field: string): string[] {
    const server = this.serverErrors()[field];
    if (server?.length) return server;

    const control = this.userUpdateForm.get(field)!;
    if (control.touched && control.hasError('required')) {
      return [REQUIRED_MESSAGES[field]];
    }
    return [];
  }

  // Seuls les champs différents de l'utilisateur affiché partent dans le PATCH
  private modifiedFields(user: UserResponse): UserUpdateRequest {
    const value = this.userUpdateForm.value;
    const changes: UserUpdateRequest = {};
    if (value.firstname !== user.firstname) changes.firstname = value.firstname;
    if (value.lastname !== user.lastname) changes.lastname = value.lastname;
    if (value.email !== user.email) changes.email = value.email;
    if (value.role !== user.role) changes.role = value.role;
    return changes;
  }

  private showUpdateError(err: HttpErrorResponse) {
    // 0 et 5xx : le toast de l'intercepteur suffit, la modale reste ouverte
    if (!isHandledHttpError(err, 'update-user')) return;

    if (err.status === 400) {
      this.showRejectedForm(err);
      return;
    }

    this.toastService.show(describeHttpError(err, 'update-user'));
    // 409 : la modale reste ouverte avec les saisies
    if (err.status === 409) return;
    this.showUpdateModal.set(false);
    // 404 : l'utilisateur n'existe plus, retour à la liste
    if (err.status === 404) this.router.navigate(['/users']);
  }

  private showRejectedForm(err: HttpErrorResponse) {
    const { fields, alerts } = splitValidationErrors(
      parseValidationErrors(err.error),
      SERVER_FIELDS,
    );
    if (alerts.length > 0 || Object.keys(fields).length > 0) {
      this.serverErrors.set(fields);
      this.alertMessages.set(alerts);
    } else {
      // Corps illisible : texte fixe de l'action, jamais le corps de l'API
      this.alertMessages.set([describeHttpError(err, 'update-user')]);
    }
  }

  // Un champ modifié perd ses erreurs serveur
  private clearServerErrors(field: string) {
    if (!this.serverErrors()[field]) return;
    const remaining = { ...this.serverErrors() };
    delete remaining[field];
    this.serverErrors.set(remaining);
  }
}
