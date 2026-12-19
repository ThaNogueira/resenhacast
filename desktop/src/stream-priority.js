const os = require('node:os');

// A short boost for the two processes involved in capture. Leave the GPU,
// the game and any manually configured priorities alone.
module.exports = function streamPriority(system = os) {
  const changed = new Set();
  const { PRIORITY_NORMAL, PRIORITY_ABOVE_NORMAL } = system.constants.priority;
  return {
    begin(rendererPid) {
      for (const pid of [process.pid, rendererPid]) {
        if (!pid || changed.has(pid)) continue;
        try {
          if (system.getPriority(pid) !== PRIORITY_NORMAL) continue;
          system.setPriority(pid, PRIORITY_ABOVE_NORMAL);
          changed.add(pid);
        } catch { /* Capture also works on restricted Windows installations. */ }
      }
    },
    end(liveRendererPid) {
      for (const pid of changed) {
        if (pid !== process.pid && pid !== liveRendererPid) continue;
        try {
          if (system.getPriority(pid) === PRIORITY_ABOVE_NORMAL) system.setPriority(pid, PRIORITY_NORMAL);
        } catch { /* Renderer may have exited. */ }
      }
      changed.clear();
    },
  };
};
