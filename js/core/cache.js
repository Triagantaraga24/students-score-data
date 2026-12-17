const memory = new Map();
export const cache = {
  get(key) { return memory.get(key); },
  set(key, value) { memory.set(key, value); },
  has(key) { return memory.has(key); },
  del(key) { memory.delete(key); },
  clear() { memory.clear(); }
};
