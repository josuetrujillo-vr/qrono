// El catálogo vive en la base de datos (incident_types) y cada empresa lo personaliza.
export interface IncidentType { org_id: string; code: string; label: string; active: boolean; position: number }
export type IncidentStatus = 'pending' | 'approved' | 'rejected';
export interface Incident {
  id: string; org_id: string; member_id: string; incident_type: string; incident_label: string;
  start_date: string; end_date: string; start_time: string | null; end_time: string | null; reason: string;
  status: IncidentStatus; reviewed_by: string | null; reviewed_at: string | null; review_note: string | null;
}
export const statusLabels: Record<IncidentStatus, string> = { pending: 'Pendiente', approved: 'Aprobada', rejected: 'Rechazada' };
export const statusTones: Record<IncidentStatus, string> = { pending: 'warning', approved: 'success', rejected: 'error' };

export function sortTypes(types: IncidentType[]) {
  return [...types].sort((a, b) => a.position - b.position || a.label.localeCompare(b.label, 'es'));
}

export function countByStatus(entries: Incident[], date: string) {
  const counts: Record<IncidentStatus, number> = { pending: 0, approved: 0, rejected: 0 };
  for (const item of entries) if (item.start_date <= date && item.end_date >= date) counts[item.status]++;
  return counts;
}

/** El servidor repite esta validación; aquí solo evita un viaje con datos incompletos. */
export function timeRangeError(start: string, end: string, startTime: string, endTime: string) {
  if (Boolean(startTime) !== Boolean(endTime)) return 'Indique tanto la hora inicial como la final.';
  if (start === end && startTime && endTime <= startTime) return 'La hora final debe ser posterior a la inicial.';
  return '';
}
