import { buildApp } from './app';
import { loadConfig } from './config';
import { recoverInterrupted } from './store';
import { recoverLibrary } from './library';

const cfg = loadConfig();
if (!cfg.openaiKey) console.warn('⚠️  OPENAI_API_KEY가 없어요. 프로젝트 루트의 .env에 넣어 주세요.');
await recoverInterrupted();
await recoverLibrary();
const app = buildApp();
app.listen({ port: cfg.port, host: '127.0.0.1' }).then(() => {
  console.log(`CutLab 서버: http://127.0.0.1:${cfg.port}  (작업 폴더: ${cfg.home})`);
});
