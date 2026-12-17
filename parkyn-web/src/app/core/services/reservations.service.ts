import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Page } from '../models/page.model';

export interface ReservationRequest {
  vehicleId: string;
  driverId: string;
  driverFirstName: string;
  driverLastName: string;
  driverEmail: string;
  startDate: string;
  endDate: string;
  notesBefore: string;
}

export interface ReturnVehicleRequest {
  conditionAfter: string;
  mileageEnd: number;
  damageReported: boolean;
  damageDetails: string;
  notesAfter: string;
}

export type ReservationStatus =
  | 'UPCOMING'
  | 'AWAITING_HANDOVER'
  | 'ON_HOLD'
  | 'IN_PROGRESS'
  | 'RETURNED'
  | 'CANCELLED';

export interface HandoverRequest {
  mileageStart: number;
}

export interface ReservationResponse {
  id: string;
  vehicleId: string;
  driverId: string;
  driverFirstName: string;
  driverLastName: string;
  agentId: string;
  agentFirstName: string | null;
  agentLastName: string | null;
  startDate: string;
  endDate: string;
  returnedAt: string | null;
  conditionBefore: string;
  mileageStart: number | null;
  notesBefore: string | null;
  conditionAfter: string | null;
  mileageEnd: number | null;
  damageReported: boolean | null;
  damageDetails: string | null;
  notesAfter: string | null;
  status: ReservationStatus;
  cancelledAt: string | null;
  handedOverAt: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class ReservationsService {
  private readonly API_URL = `${environment.apiUrl}/reservations`;

  constructor(private http: HttpClient) {}

  getReservations(
    page: number = 0,
    size: number = 10,
    status?: string,
    context?: HttpContext,
    sort?: string,
  ): Observable<Page<ReservationResponse>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (status) {
      params = params.set('status', status);
    }
    if (sort) {
      params = params.set('sort', sort);
    }
    return this.http.get<Page<ReservationResponse>>(this.API_URL, { params, context });
  }

  addReservation(
    request: ReservationRequest,
    context?: HttpContext,
  ): Observable<ReservationResponse> {
    return this.http.post<ReservationResponse>(this.API_URL, request, { context });
  }

  getReservationById(id: string, context?: HttpContext): Observable<ReservationResponse> {
    return this.http.get<ReservationResponse>(`${this.API_URL}/${id}`, { context });
  }

  getReservationsByVehicle(
    vehicleId: string,
    page = 0,
    size = 10,
  ): Observable<Page<ReservationResponse>> {
    const params = new HttpParams().set('vehicleId', vehicleId).set('page', page).set('size', size);
    return this.http.get<Page<ReservationResponse>>(this.API_URL, { params });
  }

  returnVehicle(
    id: string,
    request: ReturnVehicleRequest,
    context?: HttpContext,
  ): Observable<ReservationResponse> {
    return this.http.post<ReservationResponse>(`${this.API_URL}/${id}/return`, request, {
      context,
    });
  }

  handOver(
    id: string,
    request: HandoverRequest,
    context?: HttpContext,
  ): Observable<ReservationResponse> {
    return this.http.post<ReservationResponse>(`${this.API_URL}/${id}/handover`, request, {
      context,
    });
  }

  cancelReservation(id: string, context?: HttpContext): Observable<ReservationResponse> {
    return this.http.post<ReservationResponse>(`${this.API_URL}/${id}/cancel`, {}, { context });
  }
}
