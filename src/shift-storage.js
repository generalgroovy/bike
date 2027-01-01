// Device-only presentation state stays outside the deterministic replay schema.
// Merely viewing a desk or switching tabs can generate pause actions at tick 0.
const commitments = new Set(['radio', 'prefer', 'bonus', 'client-call', 'pass']);

export function hasProgress(record, cityId) {
  return record?.city === cityId && !record.review?.outcome &&
    (record.ticks > 0 || (record.ticks === 0 && Array.isArray(record.actions) &&
      record.actions.some(action => commitments.has(action?.type) && action.accepted !== false)));
}

export function restoreSelection(game, record) {
  const active = game.activeDeliveries();
  // Older saves have no selectedJob field. Replay still remembers the last call.
  const preferred = record.selectedJob ?? game.selectedDeliveryId;
  return active.find(job => job.id === preferred)?.id ?? active[0]?.id ?? null;
}

export class ShiftStorage {
  constructor(cityId, storage = () => window.localStorage) {
    this.cityId = cityId;
    this.key = 'send-it:shift:' + cityId;
    this.storage = storage;
    this.lastAttempt = -Infinity;
    this.expected = undefined;
    this.record = null;
  }

  load() {
    this.record = null;
    try {
      this.expected = this.storage().getItem(this.key);
      const record = JSON.parse(this.expected);
      if (hasProgress(record, this.cityId)) this.record = record;
      return this.record ? 'ready' : 'empty';
    } catch {
      return this.expected === undefined ? 'unavailable' : 'invalid';
    }
  }

  // Check before overwriting or deleting. An older tab must not clobber a
  // newer saved shift on pagehide. This is a stale-write guard, not a lock.
  save(game, now, periodic = false) {
    if (periodic && now - this.lastAttempt < 5000) return null;
    this.lastAttempt = now;
    try {
      const storage = this.storage();
      if (storage.getItem(this.key) !== (this.expected ?? null)) return 'conflict';
      if (game.gameOver) {
        if (this.expected != null) storage.removeItem(this.key);
        this.record = this.expected = null;
        return 'finished';
      }
      const record = { ...game.exportRun(), selectedJob: game.selectedDeliveryId };
      if (!hasProgress(record, this.cityId)) return this.record ? 'preserved' : 'empty';
      const serialized = JSON.stringify(record);
      if (serialized !== this.expected) storage.setItem(this.key, serialized);
      this.expected = serialized;
      this.record = record;
      return 'saved';
    } catch {
      return 'unavailable';
    }
  }
}
