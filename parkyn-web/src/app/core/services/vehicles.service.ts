import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Page } from '../models/page.model';

export type VehicleStatus = 'AVAILABLE' | 'MAINTENANCE' | 'RETIRED';

// Plage horaire (instants ISO) pour ne chercher que les véhicules libres
export interface VehicleRange {
  from: string;
  to: string;
}

// RESERVED est calculé par l'API (véhicule dehors) : jamais envoyé en écriture
export type VehicleDisplayedStatus = VehicleStatus | 'RESERVED';

export interface VehicleRequest {
  plateNumber: string;
  brand: string;
  model: string;
  year: number;
  mileageKM: number;
  condition: string;
  commissionedAt: string;
}

export interface VehicleUpdateRequest {
  plateNumber?: string;
  brand?: string;
  model?: string;
  year?: number;
  mileageKM?: number;
  condition?: string;
  commissionedAt?: string;
}

export interface VehicleStatusRequest {
  status: VehicleStatus;
}

export interface VehicleResponse {
  id: string;
  plateNumber: string;
  brand: string;
  model: string;
  year: number;
  mileageKM: number;
  condition: string;
  status: VehicleDisplayedStatus;
  commissionedAt: string;
  createdAt: string;
}

@Injectable({
  providedIn: 'root',
})
export class VehicleService {
  private readonly API_URL = `${environment.apiUrl}/vehicles`;

  constructor(private http: HttpClient) {}

  getVehicles(
    page: number = 0,
    size: number = 10,
    status?: string,
    context?: HttpContext,
  ): Observable<Page<VehicleResponse>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (status) {
      params = params.set('status', status);
    }
    return this.http.get<Page<VehicleResponse>>(this.API_URL, { params, context });
  }

  addVehicle(request: VehicleRequest, context?: HttpContext): Observable<VehicleResponse> {
    return this.http.post<VehicleResponse>(this.API_URL, request, { context });
  }

  getVehicleById(id: string, context?: HttpContext): Observable<VehicleResponse> {
    return this.http.get<VehicleResponse>(`${this.API_URL}/${id}`, { context });
  }

  updateVehicleById(
    id: string,
    request: VehicleUpdateRequest,
    context?: HttpContext,
  ): Observable<VehicleResponse> {
    return this.http.patch<VehicleResponse>(`${this.API_URL}/${id}`, request, { context });
  }

  deleteVehicleById(id: string, context?: HttpContext): Observable<void> {
    return this.http.delete<void>(`${this.API_URL}/${id}`, { context });
  }

  updateVehicleStatus(
    id: string,
    request: VehicleStatusRequest,
    context?: HttpContext,
  ): Observable<VehicleResponse> {
    return this.http.patch<VehicleResponse>(`${this.API_URL}/${id}/status`, request, { context });
  }

  searchVehicles(
    query: string,
    context?: HttpContext,
    range?: VehicleRange | null,
  ): Observable<Page<VehicleResponse>> {
    let params = new HttpParams().set('search', query).set('status', 'AVAILABLE').set('size', '10');
    if (range) {
      params = params.set('from', range.from).set('to', range.to);
    }
    return this.http.get<Page<VehicleResponse>>(this.API_URL, { params, context });
  }
}
