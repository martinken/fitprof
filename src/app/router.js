import { readable } from 'svelte/store';
import { isDateKey, isMonthKey } from '../domain/calendar.js';

const patterns = [
  { name: 'schedule-day', pattern: /^\/schedule\/(\d{4}-\d{2}-\d{2})\/?$/, keys: ['dateKey'] },
  { name: 'schedule-month', pattern: /^\/schedule\/(\d{4}-\d{2})\/?$/, keys: ['monthKey'] },
  { name: 'schedule', pattern: /^\/schedule\/?$/ },
  { name: 'routine-list', pattern: /^\/routines\/?$/ },
  { name: 'routine-print', pattern: /^\/routines\/([^/]+)\/print\/(summary|detailed)\/?$/, keys: ['routineId', 'mode'] },
  { name: 'routine-editor', pattern: /^\/routines\/([^/]+)\/?$/, keys: ['routineId'] },
  { name: 'exercise-list', pattern: /^\/exercises\/?$/ },
  { name: 'exercise-new', pattern: /^\/exercises\/new\/?$/ },
  { name: 'exercise-editor', pattern: /^\/exercises\/([^/]+)\/?$/, keys: ['exerciseId'] },
  { name: 'playback', pattern: /^\/playback\/?$/ }
];

export function matchRoute(pathname) {
  if (pathname === '/' || !pathname) return { name: 'routine-list', params: {}, pathname: '/routines' };
  for (const route of patterns) {
    const match = pathname.match(route.pattern);
    if (!match) continue;
    const params = Object.fromEntries((route.keys ?? []).map((key, index) => [key, decodeURIComponent(match[index + 1])]));
    if (route.name === 'schedule-month' && !isMonthKey(params.monthKey)) return { name: 'not-found', params: {}, pathname };
    if (route.name === 'schedule-day' && !isDateKey(params.dateKey)) return { name: 'not-found', params: {}, pathname };
    return { name: route.name, params, pathname };
  }
  return { name: 'not-found', params: {}, pathname };
}

export function createRouter() {
  let publish;
  const store = readable(matchRoute(window.location.pathname), (set) => {
    publish = () => set(matchRoute(window.location.pathname));
    const onPopState = () => publish();
    window.addEventListener('popstate', onPopState);
    if (window.location.pathname === '/') {
      history.replaceState({}, '', '/routines');
      publish();
    }
    return () => window.removeEventListener('popstate', onPopState);
  });

  function navigate(path, { replace = false } = {}) {
    if (replace) history.replaceState({}, '', path);
    else history.pushState({}, '', path);
    publish?.();
    window.scrollTo(0, 0);
  }

  function link(node) {
    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const url = new URL(node.href);
      if (url.origin !== window.location.origin) return;
      event.preventDefault();
      navigate(`${url.pathname}${url.search}${url.hash}`);
    };
    node.addEventListener('click', onClick);
    return { destroy: () => node.removeEventListener('click', onClick) };
  }

  return { subscribe: store.subscribe, navigate, link };
}
