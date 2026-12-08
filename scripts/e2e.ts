/**
 * 실제 OpenAI 키로 처음부터 끝까지 확인하는 스크립트. 서버(npm run dev)가 켜져 있어야 한다.
 *   npm run e2e -- <클립 경로> "<작품명>" "<프롬프트>"
 * 차단 항목은 자동으로 "무시하고 진행" 처리하므로, 결과 영상은 반드시 눈으로 확인할 것.
 */
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

const [clip, title = '테스트 작품', prompt = '장면을 긴장감 있게 해설해 줘'] = process.argv.slice(2);
if (!clip) {
  console.error('사용법: npm run e2e -- <클립 경로> "<작품명>" "<프롬프트>"');
  process.exit(1);
}
const BASE = process.env.CUTLAB_URL ?? 'http://127.0.0.1:5178';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(path: string, init?: RequestInit) {
  const res = await fetch(BASE + path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(body)}`);
  return body as any;
}
const post = (path: string, body?: unknown) =>
  call(path, { method: 'POST', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });

async function waitFor(id: string, done: string[]) {
  for (;;) {
    const d = await call(`/api/projects/${id}`);
    process.stdout.write(`\r상태: ${d.project.status} ${d.project.renderProgress ?? ''}      `);
    if (d.project.status === 'error') throw new Error(d.project.error);
    if (done.includes(d.project.status)) return (console.log(), d);
    await sleep(2000);
  }
}

const form = new FormData();
form.append('file', new Blob([await readFile(clip)]), basename(clip));
let item = await call('/api/library', { method: 'POST', body: form });
while (item.status === 'processing') {
  await sleep(1000);
  item = await call(`/api/library/${item.id}`);
}
if (item.status !== 'ready') throw new Error(item.error ?? '라이브러리 처리 실패');
const project = await call('/api/projects', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ clips: [{ libraryId: item.id, start: 0, end: Math.min(item.duration, 600) }], work: { title }, prompt, targetSec: 60 }),
});
console.log('프로젝트:', project.id);

let d = await waitFor(project.id, ['draft']);
console.log('포맷:', d.timeline.format, '| 제목:', d.timeline.title.join(' / '));
console.log('길이:', d.stats.total.toFixed(1), '초 | 내레이션 비중:', Math.round(d.stats.coverage * 100), '%');
for (const i of d.issues) console.log(` - [${i.severity}] ${i.message}`);
for (const i of d.issues.filter((x: any) => x.severity === 'block')) await post(`/api/projects/${project.id}/override`, { rule: i.rule });
await post(`/api/projects/${project.id}/confirm`);
await post(`/api/projects/${project.id}/render`);
d = await waitFor(project.id, ['done']);
console.log('완료:', `${BASE}/api/projects/${project.id}/files/output.mp4`);
console.log('비용: 약', Math.round(d.project.costUsd * 1450), '원');
