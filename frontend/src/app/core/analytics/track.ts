/** What the forms report to the audience measurement; the clicks are seen by analytics.ts. */
export type TrackedEvent = 'sign_up_start' | 'sign_up_sent' | 'sign_up' | 'generate_lead';

export const TRACK_EVENT = 'pq-track';

/** No personal data: a name of event and nothing else. Without consent nobody is listening. */
export function track(name: TrackedEvent): void {
  document.dispatchEvent(new CustomEvent(TRACK_EVENT, { detail: name }));
}
