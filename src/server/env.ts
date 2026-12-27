import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
export const APP_ROOT =
  path.basename(moduleDir) === 'server' && path.basename(path.dirname(moduleDir)) === 'src'
    ? path.resolve(moduleDir, '..', '..')
    : moduleDir;

// Load .env from app root first (for hosts launching server.js outside project cwd),
// then fall back to cwd .env without overriding host-injected environment variables.
const appEnvPath = path.join(APP_ROOT, '.env');
if (fs.existsSync(appEnvPath)) {
  dotenv.config({ path: appEnvPath, override: false });
}
dotenv.config({ override: false });
