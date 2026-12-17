import { CONFIG } from './config.js';

const initial = {
  session: null,        // { subjectKey, username, loginAt }
  lang: 'id',
  theme: 'light',
  route: 'dashboard',
  data: {
    subjectKey: null,
    classes: [],        // [{subject, academicYear, grade, className, students:[]}]
    status: 'idle',     // idle|loading|ready|error
    error: null,
    meta: { file: null, worksheets: [], classCount: 0, studentCount: 0, loadedAt: null }
  },
  ui: {
    selectedGrade: 'X',
    selectedClass: 'X-1',
    sidebarCollapsed: false
  }
};

function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

class Store {
  constructor() {
    this.state = clone(initial);
    this.listeners = new Set();
  }
  get() { return this.state; }
  set(patch) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach(fn => fn(this.state));
  }
  patch(path, value) {
    // simple top-level or one-level nested
    const parts = path.split('.');
    if (parts.length === 1) { this.set({ [parts[0]]: value }); return; }
    const [a, b] = parts;
    this.set({ [a]: { ...this.state[a], [b]: value } });
  }
  update(fn) { this.set(fn(this.state) || this.state); }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  resetData() { this.patch('data', clone(initial.data)); }
}
export const store = new Store();
