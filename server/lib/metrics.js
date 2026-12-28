/* Simple counters + timers for monitoring */
const counters = new Map();
const timers = new Map();
const startTimes = new Map();

export const increment = (name, amount = 1) => {
  counters.set(name, (counters.get(name) || 0) + amount);
};

export const decrement = (name, amount = 1) => {
  counters.set(name, Math.max(0, (counters.get(name) || 0) - amount));
};

export const setGauge = (name, value) => {
  counters.set(name, value);
};

export const startTimer = (name) => {
  startTimes.set(name, Date.now());
};

export const endTimer = (name) => {
  const start = startTimes.get(name);
  if (!start) return 0;
  const duration = Date.now() - start;
  startTimes.delete(name);
  if (!timers.has(name)) timers.set(name, []);
  timers.get(name).push(duration);
  if (timers.get(name).length > 100) timers.get(name).shift();
  return duration;
};

export const getMetrics = () => {
  const timerStats = {};
  for (const [name, arr] of timers.entries()) {
    if (!arr.length) continue;
    const sorted = [...arr].sort((a, b) => a - b);
    timerStats[name] = {
      count: arr.length,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      avg: Math.round(arr.reduce((a, b) => a + b, 0) / arr.length),
      p95: sorted[Math.floor(sorted.length * 0.95)],
    };
  }

  return {
    counters: Object.fromEntries(counters),
    timers: timerStats,
    uptime: process.uptime(),
    memory: process.memoryUsage(),
  };
};

export const resetMetrics = () => {
  counters.clear();
  timers.clear();
  startTimes.clear();
};