import { create } from "zustand";
import { buildPlaylist, isTapSet } from "./catalog";

export const PREP_SEC = 15;

function creditWork(step) {
  return Boolean(step && step.kind === "work" && !step.warmup && !step.finisher);
}

function autoRun(step, session) {
  return Boolean(step) && !isTapSet(step, session);
}

function started(running) {
  return running ? Date.now() : 0;
}

export const useSession = create((set, get) => ({
  session: null,
  steps: [],
  index: 0,
  remaining: 0,
  elapsed: 0,
  workDone: 0,
  prep: 0,
  running: false,
  finished: false,
  lastAt: 0,

  open(session) {
    const steps = buildPlaylist(session);
    const prep = steps.length > 0 ? PREP_SEC : 0;
    set({
      session,
      steps,
      index: 0,
      remaining: steps[0] ? steps[0].sec : 0,
      elapsed: 0,
      workDone: 0,
      prep,
      running: false,
      finished: false,
      lastAt: prep > 0 ? Date.now() : 0,
    });
  },

  close() {
    set({
      session: null,
      steps: [],
      index: 0,
      remaining: 0,
      elapsed: 0,
      workDone: 0,
      prep: 0,
      running: false,
      finished: false,
      lastAt: 0,
    });
  },

  // Сдвигает точку отсчёта без списания времени: пауза на время справки или сворачивания.
  touch() {
    const state = get();
    if (state.finished) {
      return;
    }
    if (state.prep > 0 || state.running) {
      set({ lastAt: Date.now() });
    }
  },

  play() {
    const state = get();
    if (!state.steps.length || state.finished || state.running) {
      return;
    }
    set({ running: true, lastAt: Date.now() });
  },

  pause() {
    if (!get().running) {
      return;
    }
    set({ running: false, lastAt: 0 });
  },

  skipPrep() {
    const { prep, steps, index, session, finished } = get();
    if (prep <= 0 || finished) {
      return;
    }
    const running = autoRun(steps[index], session);
    set({ prep: 0, running, lastAt: started(running) });
  },

  skip() {
    const { steps, index, finished, prep, session } = get();
    if (!steps.length || finished) {
      return;
    }
    if (prep > 0) {
      const running = autoRun(steps[index], session);
      set({ prep: 0, running, lastAt: started(running) });
      return;
    }
    const next = index + 1;
    if (next >= steps.length) {
      set({ running: false, finished: true, remaining: 0, index: steps.length - 1, lastAt: 0 });
      return;
    }
    const running = autoRun(steps[next], session);
    set({ index: next, remaining: steps[next].sec, running, lastAt: started(running) });
  },

  completeWork() {
    const { steps, index, finished, prep, session } = get();
    if (!steps.length || finished || prep > 0) {
      return;
    }
    const step = steps[index];
    const workDone = (Number(get().workDone) || 0) + (creditWork(step) ? 1 : 0);
    const elapsed = (Number(get().elapsed) || 0) + (step && step.kind !== "rest" ? Math.max(0, Number(step.sec) || 0) : 0);
    const next = index + 1;
    if (next >= steps.length) {
      set({ running: false, finished: true, remaining: 0, workDone, elapsed, lastAt: 0 });
      return;
    }
    const running = autoRun(steps[next], session);
    set({
      index: next,
      remaining: steps[next].sec,
      workDone,
      elapsed,
      running,
      lastAt: started(running),
    });
  },

  // Таймер идёт по реальным часам: в фоне и с погашенным экраном не отстаёт.
  tick() {
    const state = get();
    if (state.finished) {
      return;
    }
    const now = Date.now();
    const active = state.prep > 0 || state.running;
    if (!active) {
      if (state.lastAt) {
        set({ lastAt: 0 });
      }
      return;
    }
    if (!state.lastAt) {
      set({ lastAt: now });
      return;
    }
    const delta = Math.floor((now - state.lastAt) / 1000);
    if (delta <= 0) {
      return;
    }

    const steps = state.steps;
    const session = state.session;
    let prep = state.prep;
    let index = state.index;
    let remaining = state.remaining;
    let elapsed = Number(state.elapsed) || 0;
    let workDone = Number(state.workDone) || 0;
    let running = state.running;
    let finished = false;
    let left = delta;

    while (left > 0 && !finished) {
      if (prep > 0) {
        const use = Math.min(prep, left);
        prep -= use;
        left -= use;
        if (prep === 0) {
          running = autoRun(steps[index], session);
        }
        continue;
      }
      if (!running) {
        break;
      }
      const step = steps[index];
      if (!step) {
        running = false;
        break;
      }
      const work = step.kind !== "rest";
      if (remaining > left) {
        remaining -= left;
        if (work) {
          elapsed += left;
        }
        left = 0;
        break;
      }
      const used = Math.max(1, remaining);
      left -= used;
      if (work) {
        elapsed += used;
      }
      workDone += creditWork(step) ? 1 : 0;
      const next = index + 1;
      if (next >= steps.length) {
        running = false;
        finished = true;
        remaining = 0;
        break;
      }
      index = next;
      remaining = steps[next].sec;
      running = autoRun(steps[next], session);
    }

    const stillActive = prep > 0 || running;
    set({
      prep,
      index,
      remaining,
      elapsed,
      workDone,
      running,
      finished,
      lastAt: stillActive && !finished ? now : 0,
    });
  },
}));
