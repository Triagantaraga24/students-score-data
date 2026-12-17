export class EventBus {
  constructor() { this.listeners = {}; }
  on(event, fn) {
    (this.listeners[event] ||= new Set()).add(fn);
    return () => this.off(event, fn);
  }
  off(event, fn) { this.listeners[event]?.delete(fn); }
  emit(event, payload) {
    (this.listeners[event] || []).forEach(fn => {
      try { fn(payload); } catch (e) { console.error('[EventBus]', event, e); }
    });
  }
}
export const bus = new EventBus();
