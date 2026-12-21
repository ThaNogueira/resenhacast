const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

// Optional telemetry. Losing the helper must never interrupt a call.
module.exports = function gameLoad(executable, onSample) {
  let proc;
  function stop() {
    const child = proc;
    proc = undefined;
    if (child && !child.killed) child.kill();
  }
  function start() {
    if (proc || process.platform !== 'win32') return;
    const child = spawn(executable, [String(process.pid)], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    });
    proc = child;
    const lines = createInterface({ input: child.stdout });
    lines.on('line', line => {
      if (proc !== child || !/^-?\d{1,3} -?\d{1,3}$/.test(line)) return;
      const [cpu, gpu] = line.split(' ').map(Number);
      if (cpu >= -1 && cpu <= 100 && gpu >= -1 && gpu <= 100) onSample(cpu, gpu);
    });
    const done = () => {
      lines.close();
      if (proc === child) proc = undefined;
    };
    child.once('error', done);
    child.once('exit', done);
  }
  return { start, stop };
};
