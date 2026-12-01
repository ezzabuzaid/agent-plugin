export type DoctorCheckStatus = 'pass' | 'warn' | 'fail';

export interface DoctorCheck {
  detail: string;
  label: string;
  status: DoctorCheckStatus;
}

export interface DoctorReport {
  checks: DoctorCheck[];
  ok: boolean;
}
