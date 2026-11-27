import { writable } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../domain/constants.js';

function createAsyncStore(loader, fallback) {
  const { subscribe, set, update } = writable({ status: 'loading', value: fallback, error: null });
  return {
    subscribe,
    set,
    update,
    async load() {
      set({ status: 'loading', value: fallback, error: null });
      try {
        const value = await loader();
        set({ status: 'ready', value, error: null });
        return value;
      } catch (error) {
        set({ status: 'error', value: fallback, error });
        throw error;
      }
    }
  };
}

export function createAppStores(repositories) {
  const settings = createAsyncStore(() => repositories.settings.get(), { ...DEFAULT_SETTINGS });
  settings.save = async (value) => {
    const saved = await repositories.settings.save(value);
    settings.set({ status: 'ready', value: saved, error: null });
    applySettings(saved);
    return saved;
  };

  const session = createAsyncStore(() => repositories.sessions.get(), null);
  session.save = async (value) => {
    await repositories.sessions.save(value);
    session.set({ status: 'ready', value, error: null });
  };
  session.clear = async () => {
    await repositories.sessions.clear();
    session.set({ status: 'ready', value: null, error: null });
  };
  session.complete = async (value, completedAt = Date.now()) => {
    const result = await repositories.schedule.recordCompletion(value, completedAt);
    session.set({ status: 'ready', value: result.session, error: null });
    return result;
  };

  const toast = writable(null);
  const routineTypeFilter = writable('all');
  let toastTimer;
  function notify(message, tone = 'info') {
    clearTimeout(toastTimer);
    toast.set({ message, tone });
    toastTimer = setTimeout(() => toast.set(null), 4500);
  }

  return { settings, session, routineTypeFilter, toast, notify };
}

export function applySettings(settings) {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.size = settings.uiSize;
  root.dataset.font = settings.font;
}
