import { useState } from 'react';
import { rpc } from '../lib/api';
import type { IncidentType } from '../lib/incidents';
import { ActionForm, Field, useAction } from './UI';

function TypeRow({ type, saved }: { type: IncidentType; saved: () => void }) {
  const [name, setName] = useState(type.label); const action = useAction();
  const save = (label: string, active: boolean, message: string) => action.run(async () => {
    await rpc('save_incident_type', { p_code: type.code, p_label: label, p_active: active });
    saved();
  }, message);
  return <li className="incident-type">{action.feedback}<ActionForm onSubmit={() => save(name, type.active, 'Nombre actualizado.')} className="incident-type-form">
    <input aria-label={`Nombre de ${type.label}`} required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)} />
    <span className={`badge ${type.active ? 'success' : ''}`}>{type.active ? 'Activo' : 'Inactivo'}</span>
    <button className="button secondary small" disabled={action.busy || name.trim() === type.label}>Guardar</button>
    <button type="button" className="button secondary small" disabled={action.busy} aria-label={`${type.active ? 'Desactivar' : 'Activar'} ${type.label}`} onClick={() => save(type.label, !type.active, type.active ? 'Tipo desactivado.' : 'Tipo activado.')}>{type.active ? 'Desactivar' : 'Activar'}</button>
  </ActionForm></li>;
}

export default function IncidentCatalog({ types, saved }: { types: IncidentType[]; saved: () => void }) {
  const [name, setName] = useState(''); const action = useAction();
  const add = () => action.run(async () => {
    await rpc('save_incident_type', { p_code: null, p_label: name, p_active: true });
    setName(''); saved();
  }, 'Tipo agregado.');
  return <section className="card"><h2>Tipos de incidencia de la empresa</h2>
    <p className="muted">Los tipos inactivos dejan de ofrecerse a los empleados. Las solicitudes ya registradas conservan el nombre que tenían.</p>
    {action.feedback}
    <ActionForm onSubmit={add} className="filters"><Field label="Nuevo tipo"><input required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field><button className="button" disabled={action.busy}>Agregar tipo</button></ActionForm>
    <ul className="incident-types">{types.map(type => <TypeRow key={`${type.code}:${type.label}`} type={type} saved={saved} />)}</ul>
  </section>;
}
