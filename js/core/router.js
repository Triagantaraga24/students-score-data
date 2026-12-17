import { store } from './state.js';
import { bus } from './eventBus.js';

const routes = ['dashboard','students','grades','statistics','settings'];

export function initRouter(onRoute) {
  window.addEventListener('hashchange', () => {
    const route = getRouteFromHash();
    store.patch('route', route);
    onRoute(route);
  });
}

export function getRouteFromHash() {
  const h = (location.hash || '').replace(/^#\/?/, '').trim().toLowerCase();
  return routes.includes(h) ? h : 'dashboard';
}

export function navigate(route) {
  const r = routes.includes(route) ? route : 'dashboard';
  if (getRouteFromHash() === r) {
    // still emit
    store.patch('route', r);
    bus.emit('route', r);
  } else {
    location.hash = `#/${r}`;
  }
}
