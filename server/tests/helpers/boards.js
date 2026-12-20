// Helpers for board tests.
export async function createBoard(person, workspaceId, body = {}) {
  const response = await person.client.post(`/api/workspaces/${workspaceId}/boards`, { token: person.token, json: { title: 'Sprint 1', ...body } });
  if (response.status !== 201) throw new Error(`Board failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.board;
}

export async function loadBoard(person, boardId) {
  const response = await person.client.get(`/api/boards/${boardId}`, { token: person.token });
  if (response.status !== 200) throw new Error(`Board load failed: ${response.status}`);
  return response.body;
}

export async function createCard(person, listId, body = {}) {
  const response = await person.client.post(`/api/lists/${listId}/cards`, { token: person.token, json: { title: 'A card', ...body } });
  if (response.status !== 201) throw new Error(`Card failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.card;
}

export function titlesInList(boardPayload, listId) {
  return boardPayload.cards.filter(function inList(card) { return card.list === listId; })
    .sort(function byPosition(a, b) { return a.position - b.position; })
    .map(function title(card) { return card.title; });
}
