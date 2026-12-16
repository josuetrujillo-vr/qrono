import { useEffect, useRef, useState } from 'react';
import { addDays, addMonths, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { useAuth } from '../hooks/useAuth';
import { useQuery } from '../hooks/useQuery';
import { readAll, rpc } from '../lib/api';
import { countByStatus, sortTypes, statusLabels, statusTones, timeRangeError } from '../lib/incidents';
import type { Incident, IncidentStatus, IncidentType } from '../lib/incidents';
import type { Member } from '../lib/types';
import { ActionForm, Empty, Field, Loading, Notice, PageTitle, useAction } from '../components/UI';
import IncidentCatalog from '../components/IncidentCatalog';

const statuses = Object.keys(statusLabels) as IncidentStatus[];

export default function Incidents() {
  const { member, org } = useAuth();
  const admin = member?.role === 'admin' || member?.role === 'owner';
  const query = useQuery(() => readAll<Incident>('incident_requests', { org_id: org!.id }), [org!.id]);
  const catalog = useQuery(() => readAll<IncidentType>('incident_types', { org_id: org!.id }, 'code'), [org!.id]);
  const people = useQuery(() => admin ? readAll<Member>('members', { org_id: org!.id }, 'user_id') : Promise.resolve([]), [org!.id, admin]);
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [start, setStart] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [requestOpen, setRequestOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const action = useAction();
  const first = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const entries = query.data ?? [];
  const types = sortTypes(catalog.data ?? []);
  const available = types.filter(item => item.active);
  const pending = entries.filter(item => item.status === 'pending').sort((a, b) => a.start_date.localeCompare(b.start_date));
  const selected = entries.filter(item => item.start_date <= start && item.end_date >= start);
  const names = new Map((people.data ?? []).map(person => [person.user_id, person.full_name]));
  const review = (id: string, decision: 'approved' | 'rejected') => action.run(async () => {
    await rpc('review_incident_request', { p_id: id, p_decision: decision });
    query.reload();
  }, decision === 'approved' ? 'Solicitud aprobada.' : 'Solicitud rechazada.');
  const entry = (item: Incident) => <article className="incident-entry" key={item.id}>
    <strong>{item.incident_label}</strong> <span className={`badge ${statusTones[item.status]}`}>{statusLabels[item.status]}</span>
    <p>{admin ? `${names.get(item.member_id) ?? 'Empleado'} · ` : ''}{item.start_date} al {item.end_date}{item.start_time && item.end_time ? ` · ${item.start_time.slice(0, 5)} a ${item.end_time.slice(0, 5)}` : ''}</p>
    <p>{item.reason}</p>
    {item.reviewed_at && <p className="muted">{statusLabels[item.status]} {item.reviewed_by && names.has(item.reviewed_by) ? `por ${names.get(item.reviewed_by)} ` : ''}el {formatInTimeZone(item.reviewed_at, org!.timezone, 'dd/MM/yyyy HH:mm')}</p>}
    {item.review_note && <p>Nota: {item.review_note}</p>}
    {admin && item.status === 'pending' && <div className="export-buttons"><button className="button small" disabled={action.busy} onClick={() => review(item.id, 'approved')}>Aprobar</button><button className="button secondary small" disabled={action.busy} onClick={() => review(item.id, 'rejected')}>Rechazar</button></div>}
  </article>;
  const loading = query.loading && !query.data;
  return <><PageTitle eyebrow={admin ? 'ADMINISTRACIÓN' : 'MI JORNADA'} title="Incidencias" />
    <p className="lead">{admin ? 'Revise las solicitudes de su empresa y personalice los tipos de incidencia.' : 'Seleccione un día para consultar o registrar incidencias. Las solicitudes requieren aprobación de administración.'}</p>
    {action.feedback}
    {query.error && <Notice>{query.error}</Notice>}
    {catalog.error && <Notice>{catalog.error}</Notice>}
    {admin && query.data && <section className="card"><h2>Solicitudes pendientes</h2>{pending.length === 0 ? <Empty>No hay solicitudes pendientes.</Empty> : <div>{pending.map(entry)}</div>}</section>}
    <section className="card"><div className="section-heading"><button className="button secondary small" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mes anterior">←</button><h2>{new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(month)}</h2><button className="button secondary small" onClick={() => setMonth(addMonths(month, 1))} aria-label="Mes siguiente">→</button></div>
      <div className="incident-calendar">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(day => <strong key={day}>{day}</strong>)}{days.map(day => {
        const date = format(day, 'yyyy-MM-dd'); const counts = countByStatus(entries, date); const present = statuses.filter(status => counts[status] > 0);
        return <button type="button" key={date} className={`${!isSameMonth(day, month) ? 'other-month' : ''} ${date === start ? 'selected' : ''}`} onClick={() => { setStart(date); setSent(false); if (!admin) setRequestOpen(true); if (!isSameMonth(day, month)) setMonth(startOfMonth(day)); }} aria-label={[date, ...present.map(status => `${statusLabels[status]}: ${counts[status]}`)].join(', ')} aria-pressed={date === start}>{format(day, 'd')}{present.length > 0 && <span className="incident-marks">{present.map(status => <small key={status} className={status}>{counts[status]}</small>)}</span>}</button>;
      })}</div>
      <p className="incident-legend">{statuses.map(status => <span key={status}><i className={status} />{statusLabels[status]}</span>)}</p>
    </section>
    {sent && <Notice tone="success">Solicitud registrada. Un administrador debe revisarla.</Notice>}
    {loading ? <Loading /> : query.data && <section className="card"><h2>Incidencias del {start}</h2>{selected.length === 0 ? <Empty>No hay incidencias para esta fecha.</Empty> : <div>{selected.map(entry)}</div>}</section>}
    {!admin && requestOpen && <RequestDialog start={start} types={available} active={!!member?.active}
      loading={catalog.loading} error={catalog.error} close={() => setRequestOpen(false)}
      saved={() => { setSent(true); query.reload(); }} />}
    {admin && catalog.data && <IncidentCatalog types={types} saved={catalog.reload} />}
  </>;
}

function RequestDialog({ start, types, active, loading, error, close, saved }: {
  start: string; types: IncidentType[]; active: boolean; loading: boolean;
  error?: string | null; close: () => void; saved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState('');
  const [hourly, setHourly] = useState(false);
  const [end, setEnd] = useState(start);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [reason, setReason] = useState('');
  const action = useAction();
  const label = new Intl.DateTimeFormat('es-MX', { dateStyle: 'full' }).format(new Date(start + 'T12:00:00'));
  const invalid = hourly && timeRangeError(start, start, startTime, endTime);
  useEffect(() => { dialog.current?.showModal(); }, []);

  const submit = () => action.run(async () => {
    if (!active || invalid || !types.length) return;
    await rpc('create_incident_request', {
      p_type: type, p_start: start, p_end: hourly ? start : end, p_reason: reason.trim(),
      p_start_time: hourly ? startTime : null, p_end_time: hourly ? endTime : null,
    });
    dialog.current?.close();
    saved();
  });

  return <dialog className="request-dialog" ref={dialog} aria-labelledby="request-title" onClose={close}
    onCancel={event => { if (action.busy) event.preventDefault(); }}>
    <header><div><h2 id="request-title">Nueva solicitud</h2><time dateTime={start}>{label}</time></div>
      <button className="icon-button" aria-label="Cerrar" disabled={action.busy} onClick={() => dialog.current?.close()}>×</button>
    </header>
    {loading ? <Loading /> : error ? <Notice>{error}</Notice> : !types.length ?
      <Empty>Su empresa no tiene tipos de incidencia activos.</Empty> :
      <ActionForm onSubmit={submit} className="stack">
        <Field label="Tipo de incidencia"><select required value={type} onChange={e => setType(e.target.value)}>
          <option disabled value="">Seleccione un tipo</option>
          {types.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
        </select></Field>
        <div className="request-mode" role="group" aria-label="Duración">
          <button type="button" aria-pressed={!hourly} onClick={() => setHourly(false)}>Por día</button>
          <button type="button" aria-pressed={hourly} onClick={() => setHourly(true)}>Por hora</button>
        </div>
        {hourly ? <div className="request-times">
          <Field label="Hora inicial"><input type="time" required value={startTime} onChange={e => setStartTime(e.target.value)} /></Field>
          <Field label="Hora final"><input type="time" required value={endTime} onChange={e => setEndTime(e.target.value)} /></Field>
        </div> : <Field label="Fecha final" hint="Para un solo día, conserve la fecha seleccionada.">
          <input type="date" required min={start} value={end} onChange={e => setEnd(e.target.value)} />
        </Field>}
        {invalid && startTime && endTime && <Notice>{invalid}</Notice>}
        <Field label="Motivo" hint="Evite incluir información médica detallada."><textarea required minLength={3} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></Field>
        <small>La solicitud requiere aprobación. No modifica automáticamente sus marcas ni calcula nómina.</small>
        {action.feedback}
        <button className="button" disabled={action.busy || !active || !!invalid || reason.trim().length < 3}>Enviar solicitud</button>
      </ActionForm>}
  </dialog>;
}
