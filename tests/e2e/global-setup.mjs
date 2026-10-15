import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { randomBytes } from 'node:crypto';

const execFileAsync = promisify(execFile);

export default async function globalSetup() {
  const origin = 'http://127.0.0.1:3101';
  // Ephemeral per-run credential used only by the local E2E server and its browser context.
  const e2eSessionSecret = randomBytes(32).toString('hex');
  process.env.DEVISFLASH_E2E_MODE = '1';
  process.env.DEVISFLASH_E2E_SESSION_SECRET = e2eSessionSecret;
  try {
    await fetch(`${origin}/`);
    throw new Error('Port 3101 is already in use; refusing to reuse or stop an existing server.');
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Port 3101')) throw error;
  }

  const server = spawn(process.execPath, ['./node_modules/next/dist/bin/next', 'start', '--port', '3101'], {
    cwd: process.cwd(),
    env: { ...process.env, NEXT_PUBLIC_SITE_URL: origin, DEVISFLASH_E2E_MODE: '1', DEVISFLASH_E2E_SESSION_SECRET: e2eSessionSecret },
    detached: process.platform !== 'win32',
    // Keep the child attached to the test process so it is stopped with the suite.
    stdio: 'inherit',
  });
  let exited = false;
  let exitCode;
  server.once('exit', (code) => { exited = true; exitCode = code; });

  try {
    for (let elapsed = 0; elapsed < 120_000; elapsed += 500) {
      if (exited) throw new Error(`Playwright web server exited during startup (code ${exitCode}).`);
      try {
        // Probe the built public page: /create performs a real session/database lookup.
        const response = await fetch(`${origin}/`);
        if (response.ok) break;
      } catch {}
      if (elapsed >= 119_500) throw new Error('Timed out waiting for the Playwright web server on port 3101.');
      await delay(500);
    }
  } catch (error) {
    await stopServer(server);
    throw error;
  }

  return async () => stopServer(server);
}

async function stopServer(server) {
  if (!server.pid) return;
  if (process.platform === 'win32') {
    try { await execFileAsync('taskkill.exe', ['/PID', String(server.pid), '/T', '/F']); } catch {}
    return;
  }
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
  if (server.exitCode === null) {
    await Promise.race([
      new Promise((resolve) => server.once('exit', resolve)),
      delay(5_000),
    ]);
  }
  if (server.exitCode === null) {
    try { process.kill(-server.pid, 'SIGKILL'); } catch {}
  }
}
