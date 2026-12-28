const LABELS: Record<string, string> = {
  direction: 'direction',
  service: 'service',
  team: 'équipe',
};

/** « service », « direction » or « équipe », as written in a sentence. */
export function unitLabel(kind: string | null | undefined): string {
  return LABELS[kind ?? ''] ?? 'service';
}
