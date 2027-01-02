const os = require('node:os');

// Lightweight in-process CPU sampler. Avoids spawning resenha-game-load.exe or
// querying WDDM D3DKMTQueryStatistics across 64 GPU kernel nodes every 2s, which
// caused driver contention and mouse/frame pacing jitter in DX11 games (e.g. LoL).
// WebRTC's own totalEncodeTime + qualityLimitationReason tracks encoder pressure.
function readCpuTotals() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (let i = 0; i < cpus.length; i++) {
    const t = cpus[i].times;
    const sum = t.user + t.nice + t.sys + t.idle + t.irq;
    idle += t.idle;
    total += sum;
  }
  return { idle, total };
}

module.exports = function gameLoad(_executable, onSample) {
  let timer = null;
  let bootTimer = null;
  let prev = null;

  function emitSample() {
    if (!prev) {
      prev = readCpuTotals();
      return;
    }
    const cur = readCpuTotals();
    const totalDelta = cur.total - prev.total;
    const idleDelta = cur.idle - prev.idle;
    prev = cur;
    if (totalDelta <= 0) return;
    const busyPct = Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100)));
    onSample(busyPct, -1);
  }

  function stop() {
    if (bootTimer) {
      clearTimeout(bootTimer);
      bootTimer = null;
    }
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    prev = null;
  }

  function start() {
    if (timer || bootTimer || process.platform !== 'win32') return;
    prev = readCpuTotals();
    bootTimer = setTimeout(() => {
      bootTimer = null;
      emitSample();
    }, 500);
    // CPU only. Two hot samples should trigger relief before the next RTP
    // decision, without polling WDDM or changing any process priorities.
    timer = setInterval(emitSample, 1000);
  }

  return { start, stop };
};
