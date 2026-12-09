import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface Session {
  id: string;
  user_agent: string | null;
  ip: string | null;
  signed_in_at: string;
  last_active_at: string;
  current: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class SessionsService {
  private readonly http = inject(HttpClient);
  private readonly API_URL = `${environment.apiUrl}/auth/sessions`;

  getSessions(context?: HttpContext): Observable<Session[]> {
    return this.http.get<Session[]>(this.API_URL, { context });
  }

  revokeSession(id: string, context?: HttpContext): Observable<void> {
    return this.http.delete<void>(`${this.API_URL}/${id}`, { context });
  }

  // Sans identifiant : l'API révoque toutes les sessions sauf celle de l'appareil courant
  revokeOtherSessions(context?: HttpContext): Observable<void> {
    return this.http.delete<void>(this.API_URL, { context });
  }
}
