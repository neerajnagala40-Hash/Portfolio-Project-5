// Who is looking at which board: a Map of Maps,
//   boardId → (userId → { id, name, sockets: Set<socketId> })
// Pure (no Socket.io), so node:test can test it directly. One person with
// two tabs open counts once, and stays "present" until their last tab leaves.
export class Presence {
  constructor() {
    this.boards = new Map();
  }

  // Returns true when this is the user's first socket on the board (the
  // others need to hear about it).
  join(boardId, user, socketId) {
    if (!this.boards.has(boardId)) this.boards.set(boardId, new Map());
    const people = this.boards.get(boardId);
    const entry = people.get(user.id);
    if (entry) {
      entry.sockets.add(socketId);
      return false;
    }
    people.set(user.id, { id: user.id, name: user.name, sockets: new Set([socketId]) });
    return true;
  }

  // Returns true when the user's last socket left (they're gone).
  leave(boardId, userId, socketId) {
    const people = this.boards.get(boardId);
    const entry = people && people.get(userId);
    if (!entry) return false;
    entry.sockets.delete(socketId);
    if (entry.sockets.size > 0) return false;
    people.delete(userId);
    if (people.size === 0) this.boards.delete(boardId);
    return true;
  }

  // Everyone on a board, sorted by name (stable order for the avatars).
  list(boardId) {
    const people = this.boards.get(boardId);
    if (!people) return [];
    return [...people.values()]
      .map(function publicFields(entry) { return { id: entry.id, name: entry.name }; })
      .sort(function byName(a, b) { return a.name.localeCompare(b.name); });
  }

  boardCount() {
    return this.boards.size;
  }

  connectionCount() {
    let count = 0;
    for (const people of this.boards.values()) {
      for (const entry of people.values()) count += entry.sockets.size;
    }
    return count;
  }
}
