import { useReducer } from 'react';
import { useDispatch } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import { Input } from '../../components/Field.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { LIMITS } from '../../lib/card-fields.js';
import { addChecklistItem, updateChecklistItem, removeChecklistItem } from '../boards/boardSlice.js';
import { checklistReducer, initialChecklistState, checklistProgress } from './checklist-reducer.js';

const Bar = styled.div`
  height: 8px;
  border-radius: 4px;
  background: ${function track(p) { return p.theme.colors.column; }};
  border: 1px solid ${function border(p) { return p.theme.colors.border; }};
  margin-bottom: 8px;
  span { display: block; height: 100%; border-radius: 4px; background: ${function fill(p) { return p.theme.colors.success; }}; }
`;

const Items = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0 0 8px;
  li { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
  li label { flex: 1; display: flex; gap: 8px; align-items: flex-start; overflow-wrap: anywhere; }
  li.done label span { text-decoration: line-through; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

export default function Checklist({ card, canEdit }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [state, send] = useReducer(checklistReducer, initialChecklistState);
  const progress = checklistProgress(card.checklist);
  const shown = state.hideDone ? card.checklist.filter(function open(item) { return !item.done; }) : card.checklist;

  async function run(thunk, failure) {
    try {
      await dispatch(thunk).unwrap();
      return true;
    } catch (problem) {
      toast.show(`${failure}: ${problem.message}`, 'error');
      return false;
    }
  }

  async function add(event) {
    event.preventDefault();
    const text = state.draft.trim();
    if (!text) return;
    if (await run(addChecklistItem({ cardId: card.id, text }), 'Couldn\'t add the item')) send({ type: 'added' });
  }

  async function saveEdit(item) {
    const text = state.editText.trim();
    if (text && text !== item.text) await run(updateChecklistItem({ cardId: card.id, itemId: item.id, text }), 'Couldn\'t rename the item');
    send({ type: 'stopEditing' });
  }

  if (!canEdit && card.checklist.length === 0) return null;

  return (
    <section aria-labelledby="checklist-heading">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h3 id="checklist-heading" style={{ flex: 1 }}>Checklist {progress.total > 0 && `(${progress.done}/${progress.total})`}</h3>
        {progress.done > 0 && <Button $variant="ghost" $size="sm" aria-pressed={state.hideDone} onClick={function toggle() { send({ type: 'toggleHideDone' }); }}>{state.hideDone ? 'Show done items' : 'Hide done items'}</Button>}
      </div>
      {progress.total > 0 && (
        <Bar role="progressbar" aria-label="Checklist progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
          <span style={{ width: `${progress.percent}%` }} />
        </Bar>
      )}
      <Items>
        {shown.map(function item(entry) {
          if (state.editingId === entry.id) {
            return (
              <li key={entry.id}>
                <Input aria-label="Item text" value={state.editText} maxLength={LIMITS.checklistText} autoFocus
                  onChange={function type(event) { send({ type: 'editText', text: event.target.value }); }}
                  onKeyDown={function keys(event) {
                    if (event.key === 'Enter') { event.preventDefault(); saveEdit(entry); }
                    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); send({ type: 'stopEditing' }); }
                  }} />
                <Button $size="sm" onClick={function save() { saveEdit(entry); }}>Save</Button>
              </li>
            );
          }
          return (
            <li key={entry.id} className={entry.done ? 'done' : undefined}>
              <label>
                <input type="checkbox" checked={entry.done} disabled={!canEdit}
                  onChange={function toggle() { run(updateChecklistItem({ cardId: card.id, itemId: entry.id, done: !entry.done }), 'Couldn\'t update the item'); }} />
                <span>{entry.text}</span>
              </label>
              {canEdit && (
                <>
                  <Button $variant="ghost" $size="sm" aria-label={`Edit "${entry.text}"`} onClick={function edit() { send({ type: 'edit', item: entry }); }}>Edit</Button>
                  <Button $variant="ghost" $size="sm" aria-label={`Delete "${entry.text}"`} onClick={function remove() { run(removeChecklistItem({ cardId: card.id, itemId: entry.id }), 'Couldn\'t delete the item'); }}>✕</Button>
                </>
              )}
            </li>
          );
        })}
      </Items>
      {canEdit && card.checklist.length < LIMITS.checklistItems && (
        <form onSubmit={add} style={{ display: 'flex', gap: 8 }}>
          <Input aria-label="New checklist item" placeholder="Add an item" value={state.draft} maxLength={LIMITS.checklistText}
            onChange={function type(event) { send({ type: 'draft', text: event.target.value }); }} />
          <Button type="submit" $variant="secondary">Add</Button>
        </form>
      )}
    </section>
  );
}
