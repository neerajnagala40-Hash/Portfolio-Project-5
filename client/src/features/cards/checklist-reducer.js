// Local UI state of the checklist editor (pure, tested): the new-item draft,
// which item is being edited and its draft text. The items themselves live
// in Redux (from the server); this only tracks what the user is typing.
export const initialChecklistState = { draft: '', editingId: null, editText: '', hideDone: false };

export function checklistReducer(state, action) {
  switch (action.type) {
    case 'draft':
      return { ...state, draft: action.text };
    case 'added':
      return { ...state, draft: '' };
    case 'edit':
      return { ...state, editingId: action.item.id, editText: action.item.text };
    case 'editText':
      return { ...state, editText: action.text };
    case 'stopEditing':
      return { ...state, editingId: null, editText: '' };
    case 'toggleHideDone':
      return { ...state, hideDone: !state.hideDone };
    default:
      return state;
  }
}

export function checklistProgress(items) {
  const done = items.filter(function isDone(item) { return item.done; }).length;
  return { done, total: items.length, percent: items.length ? Math.round((done / items.length) * 100) : 0 };
}
