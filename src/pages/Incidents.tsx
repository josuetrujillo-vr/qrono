import { useState } from 'react';
import { addDays, addMonths, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { useAuth } from '../hooks/useAuth';
import { useQuery } from '../hooks/useQuery';
import { readAll, rpc } from '../lib/api';
import { incidentTypes } from '../lib/incidents';
import type { Member } from '../lib/types';
import { ActionForm, Empty, Field, Loading, Notice, PageTitle, useAction } from '../components/UI';

interface Incident { id: string; org_id: string; member_id: string; incident_type: string; start_date: string; end_date: string; start_time: string | null; end_time: string | null; reason: string; status: 'pending' | 'approved' | 'rejected'; review_note: string | null }
const statusLabels = { pending: 'Pendiente', approved: 'Aprobada', rejected: 'Rechazada' };
const label = (id: string) => incidentTypes.find(item => item.id === id)?.label ?? id;

export default function Incidents() {
  const { member, org } = useAuth();
  const admin = member?.role === 'admin' || member?.role === 'owner';
  const query = useQuery(() => readAll<Incident>('incident_requests', { org_id: org!.id }), [org!.id]);
  const people = useQuery(() => admin ? readAll<Member>('members', { org_id: org!.id }, 'user_id') : Promise.resolve([]), [org!.id, admin]);
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [start, setStart] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [end, setEnd] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [type, setType] = useState(incidentTypes[0].id);
  const [reason, setReason] = useState('');
  const [startTime, setStartTime] = useState(''); const [endTime, setEndTime] = useState('');
  const action = useAction();
  const first = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const entries = query.data ?? [];
  const selected = entries.filter(item => item.start_date <= start && item.end_date >= start);
  const names = new Map((people.data ?? []).map(person => [person.user_id, person.full_name]));
  const submit = () => action.run(async () => {
    if (Boolean(startTime) !== Boolean(endTime)) throw new Error('Indique tanto la hora inicial como la final.');
    if (start === end && startTime && endTime <= startTime) throw new Error('La hora final debe ser posterior a la inicial.');
    await rpc('create_incident_request', { p_type: type, p_start: start, p_end: end, p_reason: reason, p_start_time: startTime || null, p_end_time: endTime || null });
    setReason(''); setStartTime(''); setEndTime(''); query.reload();
  }, 'Solicitud registrada. Un administrador debe revisarla.');
  const review = (id: string, decision: 'approved' | 'rejected') => action.run(async () => {
    await rpc('review_incident_request', { p_id: id, p_decision: decision });
    query.reload();
  }, decision === 'approved' ? 'Solicitud aprobada.' : 'Solicitud rechazada.');
  return <><PageTitle eyebrow={admin ? 'ADMINISTRACIÓN' : 'MI JORNADA'} title="Incidencias" />
    <p className="lead">Seleccione un día para consultar o registrar incidencias. Las solicitudes requieren aprobación de administración.</p>
    {action.feedback}
    {admin && !query.loading && !query.error && <section className="card"><h2>Solicitudes pendientes</h2>{entries.filter(item => item.status === 'pending').length === 0 ? <Empty>No hay solicitudes pendientes.</Empty> : <div className="stack">{entries.filter(item => item.status === 'pending').map(item => <button className="text-button" key={item.id} onClick={() => { setStart(item.start_date); setEnd(item.start_date); setMonth(startOfMonth(new Date(`${item.start_date}T12:00:00`))); }}>{item.start_date} · {names.get(item.member_id) ?? 'Empleado'} · {label(item.incident_type)}</button>)}</div>}</section>}
    <section className="card"><div className="section-heading"><button className="button secondary small" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mes anterior">←</button><h2>{new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(month)}</h2><button className="button secondary small" onClick={() => setMonth(addMonths(month, 1))} aria-label="Mes siguiente">→</button></div>
      <div className="incident-calendar">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(day => <strong key={day}>{day}</strong>)}{days.map(day => { const date = format(day, 'yyyy-MM-dd'); const count = entries.filter(item => item.start_date <= date && item.end_date >= date).length; return <button type="button" key={date} className={`${!isSameMonth(day, month) ? 'other-month' : ''} ${date === start ? 'selected' : ''}`} onClick={() => { setStart(date); setEnd(date); if (!isSameMonth(day, month)) setMonth(startOfMonth(day)); }} aria-label={`${date}${count ? `, ${count} incidencias` : ''}`} aria-pressed={date === start}>{format(day, 'd')}{count > 0 && <small>{count}</small>}</button>; })}</div>
    </section>
    {query.loading ? <Loading /> : query.error ? <Notice>{query.error}</Notice> : <section className="card"><h2>Incidencias del {start}</h2>{selected.length === 0 ? <Empty>No hay incidencias para esta fecha.</Empty> : <div className="stack">{selected.map(item => <article className="incident-entry" key={item.id}><strong>{label(item.incident_type)}</strong> <span className="badge">{statusLabels[item.status]}</span><p>{admin ? `${names.get(item.member_id) ?? 'Empleado'} · ` : ''}{item.start_date} al {item.end_date}{item.start_time && item.end_time ? ` · ${item.start_time.slice(0, 5)} a ${item.end_time.slice(0, 5)}` : ''}</p><p>{item.reason}</p>{item.review_note && <p>Nota: {item.review_note}</p>}{admin && item.status === 'pending' && <div className="export-buttons"><button className="button small" disabled={action.busy} onClick={() => review(item.id, 'approved')}>Aprobar</button><button className="button secondary small" disabled={action.busy} onClick={() => review(item.id, 'rejected')}>Rechazar</button></div>}</article>)}</div>}</section>}
    {!admin && <section className="card"><h2>Nueva solicitud</h2><p className="muted">No adjunte información médica detallada. Estas solicitudes no modifican automáticamente sus marcas ni calculan nómina.</p><ActionForm onSubmit={submit} className="stack"><Field label="Tipo de incidencia"><select value={type} onChange={e => setType(e.target.value)}>{incidentTypes.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field><Field label="Fecha inicial"><input type="date" required value={start} onChange={e => { setStart(e.target.value); if (e.target.value) setMonth(startOfMonth(new Date(`${e.target.value}T12:00:00`))); }} /></Field><Field label="Fecha final"><input type="date" required min={start} value={end} onChange={e => setEnd(e.target.value)} /></Field><Field label="Hora inicial (opcional)"><input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} /></Field><Field label="Hora final (opcional)"><input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} /></Field><Field label="Motivo"><textarea required minLength={3} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></Field><button className="button" disabled={action.busy || !member?.active || !start || !end || end < start}>Enviar solicitud</button></ActionForm></section>}
  </>;
}
