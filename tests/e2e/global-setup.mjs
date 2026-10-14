import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const execFileAsync = promisify(execFile);

export default async function globalSetup() {
  try {
    await fetch('http://127.0.0.1:3001/');
    throw new Error('Port 3001 is already in use; refusing to reuse or stop an existing server.');
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Port 3001')) throw error;
  }

  const server = spawn(process.execPath, ['./node_modules/next/dist/bin/next', 'dev', '--port', '3001'], {
    cwd: process.cwd(),
    env: { ...process.env, NEXT_DIST_DIR: '.next-e2e', NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3001' },
    detached: process.platform !== 'win32',
    stdio: 'ignore',
  });
  let exited = false;
  let exitCode;
  server.once('exit', (code) => { exited = true; exitCode = code; });

  try {
    for (let elapsed = 0; elapsed < 120_000; elapsed += 500) {
      if (exited) throw new Error(`Playwright web server exited during startup (code ${exitCode}).`);
      try {
        const response = await fetch('http://127.0.0.1:3001/create');
        if (response.ok) break;
      } catch {}
      if (elapsed >= 119_500) throw new Error('Timed out waiting for the Playwright web server on port 3001.');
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
