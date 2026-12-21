import type { PersistedRoom, RoomStorage } from './room';

/** Keeps documents in memory only (lost on restart): for development and tests. */
export function memoryStorage(): RoomStorage & { rooms: Map<string, PersistedRoom> } {
  const rooms = new Map<string, PersistedRoom>();
  return {
    rooms,
    async load(room) {
      return rooms.get(room) ?? null;
    },
    async store(room, state) {
      rooms.set(room, state);
    }
  };
}
