import { buildApp } from './app';
import { loadConfig } from './config';
import { recoverInterrupted } from './store';
import { recoverLibrary } from './library';
import { ensureSfx } from './sfx';
import { forEachUser } from './users';
import { cleanupStaleUploads } from './uploads';

const cfg = loadConfig();
if (!cfg.openaiKey) console.warn('⚠️  OPENAI_API_KEY가 없어요. 프로젝트 루트의 .env에 넣어 주세요.');
await forEachUser(async () => {
  await recoverInterrupted();
  await recoverLibrary();
}, (u, e) => console.warn(`${u.id}의 작업 복구에 실패했어요: ${(e as Error).message}`));
void ensureSfx().catch((e) => console.warn('효과음 생성 실패:', e.message));
const app = buildApp();
app.listen({ port: cfg.port, host: '127.0.0.1' }).then(() => {
  console.log(`CutLab 서버: http://127.0.0.1:${cfg.port}  (작업 폴더: ${cfg.home})`);
});

// 끝내지 못한 조각 업로드는 시작할 때와 1시간마다 정리한다.
const sweep = () => void cleanupStaleUploads().catch((e) => console.warn('오래된 업로드 정리 실패:', e.message));
sweep();
setInterval(sweep, 3600_000).unref();
