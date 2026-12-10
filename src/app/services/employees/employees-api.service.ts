import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AttendanceEdit,
  AttendanceInput,
  AttendanceList,
  AttendanceRow,
  EmployeeMaster,
  LeaveAllocation,
  LeaveBalance,
  LeaveDecision,
  LeaveInput,
  LeaveRequest,
  MasterInputs,
  MasterRecord,
} from '../../interface/employees';

@Injectable({ providedIn: 'root' })
export class EmployeesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/employees';

  listMaster<M extends EmployeeMaster>(resource: M) {
    return this.http.get<MasterRecord<M>[]>(`${this.base}/${resource}`);
  }

  saveMaster<M extends EmployeeMaster>(resource: M, body: MasterInputs[M], id?: string) {
    const url = `${this.base}/${resource}`;
    return id
      ? this.http.put<MasterRecord<M>>(`${url}/${id}`, body)
      : this.http.post<MasterRecord<M>>(url, body);
  }

  attendance(month: string, employeeId: string) {
    const params: Record<string, string> = { month };
    if (employeeId) params['employeeId'] = employeeId;
    return this.http.get<AttendanceList>(`${this.base}/attendance`, { params });
  }

  createAttendance(body: AttendanceInput) {
    return this.http.post<AttendanceRow>(`${this.base}/attendance`, body);
  }

  updateAttendance(id: string, body: AttendanceEdit) {
    return this.http.put<AttendanceRow>(`${this.base}/attendance/${id}`, body);
  }

  leaveRequests() {
    return this.http.get<LeaveRequest[]>(`${this.base}/leave/requests`);
  }

  leaveBalances() {
    return this.http.get<LeaveBalance[]>(`${this.base}/leave/balances`);
  }

  allocateLeave(body: LeaveAllocation) {
    return this.http.put<LeaveBalance>(`${this.base}/leave/balances`, body);
  }

  submitLeave(body: LeaveInput) {
    return this.http.post<LeaveRequest>(`${this.base}/leave/requests`, body);
  }

  reviewLeave(id: string, status: LeaveDecision, reviewNote: string) {
    return this.http.put<LeaveRequest>(`${this.base}/leave/requests/${id}/review`, {
      status,
      reviewNote,
    });
  }
}
