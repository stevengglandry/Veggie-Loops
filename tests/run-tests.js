const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const port = process.env.PORT || '4399';
const host = '127.0.0.1';
const url = `http://${host}:${port}/VeggieLoops.html`;

let server = null;

function pingServer(timeout = 1000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(!!res.statusCode && res.statusCode < 500);
    });

    req.on('error', () => resolve(false));
    req.setTimeout(timeout, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function waitForServer(deadline = Date.now() + 10000) {
  return new Promise((resolve, reject) => {
    const check = async () => {
      if (await pingServer()) {
        resolve();
      } else if (Date.now() > deadline) {
        reject(new Error(`Timed out waiting for ${url}`));
      } else {
        setTimeout(check, 150);
      }
    };

    check();
  });
}

async function startServerIfNeeded() {
  if (await pingServer()) {
    console.log(`Using existing server at ${url}`);
    return;
  }

  server = spawn(process.execPath, [path.join(__dirname, 'static-server.js')], {
    cwd: __dirname,
    env: { ...process.env, HOST: host, PORT: port },
    stdio: ['ignore', 'inherit', 'inherit'],
  });

  server.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`Static server exited with code ${code}`);
    }
  });

  await waitForServer();
}

function stopServer() {
  if (server && !server.killed) server.kill();
}

(async () => {
  try {
    await startServerIfNeeded();

    const playwright = spawn(
      process.execPath,
      [path.join(__dirname, 'node_modules', '@playwright', 'test', 'cli.js'), 'test'],
      {
        cwd: __dirname,
        env: { ...process.env, VEGGIE_EXTERNAL_SERVER: '1' },
        stdio: 'inherit',
      }
    );

    playwright.on('exit', (code, signal) => {
      stopServer();
      process.exit(code || (signal ? 1 : 0));
    });
  } catch (err) {
    stopServer();
    console.error(err);
    process.exit(1);
  }
})();
