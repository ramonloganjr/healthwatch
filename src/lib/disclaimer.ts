/**
 * Medical and data disclaimer: version and acknowledgment storage.
 *
 * Every page requires the disclaimer to be acknowledged, once per version
 * (DisclaimerGate.astro). The acknowledgment is kept only in the visitor's
 * own browser (localStorage, or sessionStorage when localStorage is
 * unavailable): the version and the time, nothing that identifies anyone,
 * never sent anywhere. Declining stores nothing.
 *
 * Changing the disclaimer text (keys matching DISCLAIMER_TEXT_KEYS) fails
 * tests/disclaimer.test.ts until someone decides whether the change is
 * material: if it is, set DISCLAIMER_VERSION to the date it takes effect so
 * every visitor is asked again; either way update DISCLAIMER_TEXT_SHA256.
 */
export const DISCLAIMER_VERSION = '2026-12-05';
export const DISCLAIMER_TEXT_SHA256 = 'c6f96f13ccad68bdcbc1a81e3d7cff1e842dc4ff6bdbedf55e8633598252b8b0';
export const DISCLAIMER_TEXT_KEYS = /^gate\.(intro|point\.|checkbox)/;
export const DISCLAIMER_STORAGE_KEY = 'healthwatch.disclaimer';

/** Sections of the full disclaimer (DisclaimerTerms.astro), for the /disclaimer/ page's contents list. */
export const DISCLAIMER_SECTIONS = [
  ['purpose', 'disclaimer.purpose.h'],
  ['medical-advice', 'disclaimer.advice.h'],
  ['limitations', 'disclaimer.accuracy.h'],
  ['official-status', 'disclaimer.official.h'],
  ['liability', 'disclaimer.liability.h'],
  ['responsible-use', 'disclaimer.use.h'],
  ['links', 'disclaimer.links.h'],
  ['privacy', 'disclaimer.privacy.h'],
  ['changes', 'disclaimer.changes.h'],
  ['corrections', 'disclaimer.contact.h'],
] as const;
