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
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { UserResponse, UsersService } from '../../../../core/services/users.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { Role } from '../../../../core/services/auth.service';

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
  showPasswordModal = signal(false);
  passwordForm: FormGroup;
  showPassword = false;
  showConfirmPassword = false;

  constructor(
    private route: ActivatedRoute,
    private userService: UsersService,
    private fb: FormBuilder,
    private router: Router,
    private toastService: ToastService,
  ) {
    this.userUpdateForm = this.fb.group({
      firstname: [''],
      lastname: [''],
      email: [''],
      role: [''],
    });
    this.passwordForm = this.fb.group(
      {
        password: [''],
        confirmPassword: [''],
      },
      {
        validators: [this.passwordMatchValidator.bind(this)],
      },
    );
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

  onChangePassword() {
    if (this.passwordForm.invalid) return;
    const id = this.user()!.id;
    this.userService
      .updateUserById(id, {
        password: this.passwordForm.value.password,
      })
      .subscribe({
        next: () => {
          this.showPasswordModal.set(false);
          this.passwordForm.reset();
        },
      });
  }

  passwordMatchValidator(form: AbstractControl) {
    const p = form.get('password')?.value;
    const c = form.get('confirmPassword')?.value;
    return p === c ? null : { passwordMismatch: true };
  }

  openUpdateModal() {
    const u = this.user();
    if (!u) return;
    this.userUpdateForm.patchValue({
      firstname: u.firstname,
      lastname: u.lastname,
      email: u.email,
      role: u.role,
    });
    this.showUpdateModal.set(true);
  }

  onSubmit() {
    if (this.userUpdateForm.invalid) return;
    const id = this.user()!.id;
    this.userService.updateUserById(id, this.userUpdateForm.value).subscribe({
      next: (updatedUser) => {
        this.user.set(updatedUser);
        this.showUpdateModal.set(false);
      },
    });
  }
}
