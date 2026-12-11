/** tz 기준으로 date의 UTC 오프셋(분). */
function offsetMinutes(date: Date, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);
}

const LEAD_MS = 15 * 60 * 1000;

/** 정해 둔 업로드 시간 중 지금부터 15분 이후의, 아직 예약되지 않은 가장 빠른 시각(ISO, UTC). 14일 안에 없으면 null. */
export function nextSlot(slots: string[], taken: string[], now: Date, tz = 'Asia/Seoul'): string | null {
  const used = new Set(taken.map((t) => Math.floor(new Date(t).getTime() / 60000)));
  const sorted = [...slots].sort();
  const localNow = new Date(now.getTime() + offsetMinutes(now, tz) * 60000);
  for (let day = 0; day < 15; day++) {
    const d = new Date(Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate() + day));
    for (const s of sorted) {
      const [hh, mm] = s.split(':').map(Number);
      const guess = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hh, mm);
      const at = guess - offsetMinutes(new Date(guess), tz) * 60000;
      if (at < now.getTime() + LEAD_MS || used.has(Math.floor(at / 60000))) continue;
      return new Date(at).toISOString();
    }
  }
  return null;
}
