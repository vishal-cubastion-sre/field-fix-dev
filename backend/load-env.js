/**
 * Load `backend/.env` regardless of process cwd (fixes missing PG_* when not run from `backend/`).
 */
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from 'dotenv';

const backendRoot = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.join(backendRoot, '.env') });
