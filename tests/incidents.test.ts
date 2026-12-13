import { describe, expect, it } from 'vitest';
import { incidentTypes } from '../src/lib/incidents';

describe('incident catalog', () => {
  it('contains the 18 requested types without adoption', () => {
    expect(incidentTypes).toHaveLength(18);
    expect(new Set(incidentTypes.map(type => type.id)).size).toBe(18);
    expect(incidentTypes.some(type => type.id === 'adoption')).toBe(false);
  });
});
