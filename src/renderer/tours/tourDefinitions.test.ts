import { describe, it, expect } from 'vitest';
import { PIPELINE_PHASES } from '@domain/constants';
import { TOUR_DEFINITIONS } from './tourDefinitions';

describe('pipeline tour', () => {
  const overview = TOUR_DEFINITIONS['pipeline-intro'][0];

  it('states the real phase count, not a literal', () => {
    const n = PIPELINE_PHASES.length;
    expect(overview.title).toBe(`The ${n}-Phase Pipeline`);
    expect(overview.body).toContain(`${n} phases`);
  });

  it('names the first and last phases', () => {
    expect(overview.body).toContain(PIPELINE_PHASES[0].label);
    expect(overview.body).toContain(PIPELINE_PHASES[PIPELINE_PHASES.length - 1].label);
  });

  it("doesn't claim every phase has an agent", () => {
    expect(PIPELINE_PHASES.some((p) => p.agent === null)).toBe(true);
    expect(overview.body).not.toMatch(/each phase is handled by/i);
  });
});
