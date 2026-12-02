// Repetição espaçada simples (caixas de Leitner).
// Caixa 0 = nova ou errada recentemente (volta já); acertar sobe uma caixa; errar volta para 0.

export const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];
export const MAX_BOX = INTERVAL_DAYS.length - 1;
const DAY_MS = 24 * 60 * 60 * 1000;

export function nextSchedule(box, correct, now = new Date()) {
  const nextBox = correct ? Math.min(box + 1, MAX_BOX) : 0;
  const due = new Date(now.getTime() + INTERVAL_DAYS[nextBox] * DAY_MS);
  return { box: nextBox, dueAt: due.toISOString() };
}
