/** 유튜브 수익 창출에 쓸 수 있는 라이선스만 허용: Public domain / PDM / CC0 / CC BY / CC BY-SA (NC·ND 제외). */
export function isAllowedLicense(s: string | undefined | null): boolean {
  if (!s) return false;
  const v = s.toLowerCase();
  if (/(^|[-/\s])(nc|nd)([-/\s]|$)/.test(v) || v.includes('noncommercial') || v.includes('noderiv')) return false;
  return (
    v.includes('publicdomain') ||
    v.includes('public domain') ||
    v.includes('/zero/') ||
    /\bcc0\b/.test(v) ||
    /\bpdm\b/.test(v) ||
    /licenses\/by(-sa)?\//.test(v) ||
    /^cc[\s-]by(-sa)?([\s-][\d.]+)?$/.test(v.trim())
  );
}

export function licenseLabel(s: string): string {
  const v = s.toLowerCase();
  if (v.includes('/zero/') || /\bcc0\b/.test(v)) return 'CC0';
  if (v.includes('publicdomain') || v.includes('public domain') || /\bpdm\b/.test(v)) return 'Public Domain';
  const m = /licenses\/(by(?:-sa)?)\/([\d.]+)/.exec(v);
  if (m) return `CC ${m[1].toUpperCase()} ${m[2]}`;
  return s.trim();
}
