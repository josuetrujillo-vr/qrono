import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countByStatus, sortTypes, timeRangeError } from '../src/lib/incidents';
import type { Incident, IncidentType } from '../src/lib/incidents';

const migration = readFileSync('supabase/migrations/202612130002_incident_catalog.sql', 'utf8');
const defaults = [...migration.matchAll(/\(p_org,'([a-z_]+)','([^']+)',\d+\)/g)].map(match => ({ code: match[1], label: match[2] }));

describe('catálogo inicial de incidencias', () => {
  it('contiene los 18 tipos solicitados sin adopción', () => {
    expect(defaults).toHaveLength(18);
    expect(new Set(defaults.map(type => type.code)).size).toBe(18);
    expect(new Set(defaults.map(type => type.label.toLowerCase())).size).toBe(18);
    expect(defaults.some(type => type.code === 'adoption' || /adopci/i.test(type.label))).toBe(false);
  });
  it('ordena por posición y después por nombre', () => {
    const type = (code: string, position: number): IncidentType => ({ org_id: 'o', code, label: code, active: true, position });
    expect(sortTypes([type('zeta', 1000), type('base', 10), type('alfa', 1000)]).map(item => item.code)).toEqual(['base', 'alfa', 'zeta']);
  });
});

describe('calendario y horas', () => {
  it('cuenta por estado las solicitudes que cubren el día', () => {
    const request = (status: Incident['status'], start_date: string, end_date: string) => ({ status, start_date, end_date }) as Incident;
    const entries = [request('pending', '2026-12-01', '2026-12-03'), request('approved', '2026-12-02', '2026-12-02'), request('rejected', '2026-12-04', '2026-12-04')];
    expect(countByStatus(entries, '2026-12-02')).toEqual({ pending: 1, approved: 1, rejected: 0 });
  });
  it('exige ambas horas y un intervalo válido', () => {
    expect(timeRangeError('2026-12-01', '2026-12-01', '', '')).toBe('');
    expect(timeRangeError('2026-12-01', '2026-12-01', '09:00', '')).not.toBe('');
    expect(timeRangeError('2026-12-01', '2026-12-01', '18:00', '17:00')).not.toBe('');
    expect(timeRangeError('2026-12-01', '2026-12-02', '22:00', '06:00')).toBe('');
  });
});
