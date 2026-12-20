import { memo, useActionState, useState } from 'react';
import { useDispatch } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import { Input } from '../../components/Field.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import { useToast } from '../../app/Announcer.jsx';
import CardTile from './CardTile.jsx';
import { createCard, renameList } from './boardSlice.js';

const Column = styled.section`
  flex: 0 0 288px;
  display: flex;
  flex-direction: column;
  max-height: 100%;
  background: ${function column(p) { return p.theme.colors.column; }};
  border-radius: 12px;
  padding: 8px;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 4px 8px;
  h2 { flex: 1; margin: 0; font-size: 16px; overflow-wrap: anywhere; }
  .count { font-size: 13px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

const Cards = styled.ol`
  list-style: none;
  margin: 0;
  padding: 2px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  min-height: 8px;
`;

const Menu = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 0 4px 8px;
`;

function ListColumn({ list, index, listCount, cards, totalCards, memberMap, canEdit, pendingCardId, onOpenCard, onCardKeyDown, onMoveList, onDeleteList }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const headingId = `list-${list.id}`;

  const [addState, addAction] = useActionState(async function submitCard(previous, formData) {
    const title = String(formData.get('title') || '').trim();
    if (!title) return { error: 'Give the card a title' };
    try {
      await dispatch(createCard({ listId: list.id, title })).unwrap();
      return { error: null };
    } catch (problem) {
      return { error: problem.message, title };
    }
  }, { error: null });

  const [renameState, renameAction] = useActionState(async function submitRename(previous, formData) {
    const title = String(formData.get('title') || '').trim();
    if (!title || title === list.title) {
      setRenaming(false);
      return { error: null };
    }
    try {
      await dispatch(renameList({ listId: list.id, title })).unwrap();
      setRenaming(false);
      return { error: null };
    } catch (problem) {
      toast.show(problem.message, 'error');
      return { error: problem.message };
    }
  }, { error: null });

  return (
    <Column aria-labelledby={headingId}>
      <Header>
        {renaming ? (
          <form action={renameAction} style={{ flex: 1 }}>
            <Input name="title" defaultValue={list.title} aria-label="List title" maxLength={80} autoFocus onKeyDown={function escape(event) { if (event.key === 'Escape') setRenaming(false); }} />
            {renameState.error && <span className="visually-hidden">{renameState.error}</span>}
          </form>
        ) : (
          <h2 id={headingId}>{list.title} <span className="count">({totalCards})</span></h2>
        )}
        {canEdit && !renaming && (
          <Button $variant="ghost" $size="sm" aria-expanded={menuOpen} aria-label={`Actions for list ${list.title}`} onClick={function toggle() { setMenuOpen(!menuOpen); }}>⋯</Button>
        )}
      </Header>
      {canEdit && menuOpen && (
        <Menu>
          <Button $variant="secondary" $size="sm" onClick={function rename() { setMenuOpen(false); setRenaming(true); }}>Rename</Button>
          <Button $variant="secondary" $size="sm" disabled={index === 0} onClick={function left() { onMoveList(list, index - 1); }}>← Move left</Button>
          <Button $variant="secondary" $size="sm" disabled={index === listCount - 1} onClick={function right() { onMoveList(list, index + 1); }}>Move right →</Button>
          <Button $variant="secondary" $size="sm" onClick={function remove() { setMenuOpen(false); onDeleteList(list, totalCards); }}>Delete list</Button>
        </Menu>
      )}
      <Cards aria-labelledby={headingId}>
        {cards.map(function tile(card) {
          return (
            <li key={card.id}>
              <CardTile card={card} memberMap={memberMap} pending={pendingCardId === card.id} onOpen={onOpenCard} onKeyDown={onCardKeyDown} />
            </li>
          );
        })}
      </Cards>
      {cards.length < totalCards && <p style={{ fontSize: 13, margin: '8px 4px 0' }}>{totalCards - cards.length} hidden by the filter</p>}
      {canEdit && (adding ? (
        <form action={addAction} style={{ marginTop: 8 }}>
          <Input name="title" aria-label={`New card title in ${list.title}`} placeholder="Card title" maxLength={200} autoFocus defaultValue={addState.title}
            onKeyDown={function escape(event) { if (event.key === 'Escape') setAdding(false); }} />
          {addState.error && <p role="alert" style={{ color: '#b91c1c', margin: '4px 0 0', fontSize: 14 }}>{addState.error}</p>}
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <SubmitButton $size="sm" pendingText="Adding…">Add card</SubmitButton>
            <Button $variant="ghost" $size="sm" onClick={function cancel() { setAdding(false); }}>Cancel</Button>
          </div>
        </form>
      ) : (
        <Button $variant="ghost" $size="sm" style={{ marginTop: 8, justifyContent: 'flex-start' }} onClick={function open() { setAdding(true); }}>+ Add a card</Button>
      ))}
    </Column>
  );
}

export default memo(ListColumn);
