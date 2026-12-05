/**
 * The disclaimer is shown before any page and its wording is specified.
 * If this test fails because the text changed, decide whether the change is
 * material (see src/lib/disclaimer.ts), then update DISCLAIMER_TEXT_SHA256.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { fil } from '../src/i18n/fil';
import { DISCLAIMER_TEXT_KEYS, DISCLAIMER_TEXT_SHA256 } from '../src/lib/disclaimer';

const strip = (s: string) => s.replace(/<[^>]+>/g, '');

// The four statements, exactly as specified for the first-visit modal.
const SPECIFIED = [
  'HealthWatch by BetterGov.PH is an independent, open-data public health intelligence platform developed for informational, educational, research, and public awareness purposes.',
  'Information is derived from publicly available and attributed health datasets published by recognized government agencies, healthcare institutions, and research organizations.',
  'HealthWatch does not provide medical advice, diagnoses, treatment recommendations, or emergency medical services. Information should not replace professional medical consultation.',
  'Reported statistics may be subject to reporting delays, revisions, methodological differences, and data availability limitations. Consult original sources and qualified healthcare professionals when making medical, research, or policy-related decisions.',
];

describe('disclaimer', () => {
  it('English text matches the specified copy word for word', () => {
    expect([en['gate.point.1'], en['gate.point.2'], en['gate.point.3'], en['gate.point.4']].map(strip)).toEqual(SPECIFIED);
  });

  it('Filipino has all four statements and the emergency line', () => {
    for (const k of ['gate.point.1', 'gate.point.2', 'gate.point.3', 'gate.point.4', 'gate.emergency', 'gate.checkbox'] as const) expect(fil[k], k).toBeTruthy();
    expect(fil['gate.emergency']).toMatch(/911/);
  });

  it('has not changed without a decision on its version', () => {
    const text = (['en', 'fil'] as const)
      .flatMap(l => Object.entries(l === 'en' ? en : fil).filter(([k]) => DISCLAIMER_TEXT_KEYS.test(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${l}:${k}=${v}`))
      .join('\n');
    expect(createHash('sha256').update(text).digest('hex')).toBe(DISCLAIMER_TEXT_SHA256);
  });
});
