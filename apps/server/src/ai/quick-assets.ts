import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 저장된 편집표에 딸린 미리 녹음한 음성 폴더 */
export const QUICK_ASSETS = join(dirname(fileURLToPath(import.meta.url)), '../../assets/quick');
