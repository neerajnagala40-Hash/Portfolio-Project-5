import { useState } from 'react';
import Button from '../../components/Button.jsx';
import { Select } from '../../components/Field.jsx';

// "Move to…" for people who don't use the Alt + arrow shortcuts: pick a
// list and a position. Same move function as the keyboard, so the same
// optimistic update and rollback.
export default function MoveCard({ card, lists, groups, onMove }) {
  const [listId, setListId] = useState(card.list);
  const siblings = (groups.get(listId) || []).filter(function others(c) { return c.id !== card.id; });
  const currentIndex = (groups.get(card.list) || []).findIndex(function same(c) { return c.id === card.id; });
  const [index, setIndex] = useState(listId === card.list ? currentIndex : siblings.length);
  const positions = siblings.length + 1;
  const safeIndex = Math.min(index, positions - 1);
  const unchanged = listId === card.list && safeIndex === currentIndex;

  function chooseList(event) {
    const next = event.target.value;
    setListId(next);
    const nextSiblings = (groups.get(next) || []).filter(function others(c) { return c.id !== card.id; });
    setIndex(next === card.list ? currentIndex : nextSiblings.length);
  }

  return (
    <section>
      <h3>Move</h3>
      <label htmlFor="move-list" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>List</label>
      <Select id="move-list" value={listId} onChange={chooseList}>
        {lists.map(function option(list) { return <option key={list.id} value={list.id}>{list.title}</option>; })}
      </Select>
      <label htmlFor="move-position" style={{ display: 'block', fontWeight: 600, margin: '8px 0 4px' }}>Position</label>
      <Select id="move-position" value={safeIndex} onChange={function choose(event) { setIndex(Number(event.target.value)); }}>
        {Array.from({ length: positions }, function option(_, i) {
          return <option key={i} value={i}>{i + 1}{i === 0 ? ' (top)' : i === positions - 1 ? ' (bottom)' : ''}</option>;
        })}
      </Select>
      <Button style={{ marginTop: 8 }} disabled={unchanged} onClick={function move() { onMove(card, listId, safeIndex); }}>Move card</Button>
    </section>
  );
}
