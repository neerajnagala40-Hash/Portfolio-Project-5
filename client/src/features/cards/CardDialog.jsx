import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Dialog from '../../components/Dialog.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import { useToast, useAnnounce } from '../../app/Announcer.jsx';
import { hasPermission } from '../../lib/navigation.js';
import { selectCardById, selectLists, selectBoardPermissions, deleteCard, updateCard } from '../boards/boardSlice.js';
import CardDetails from './CardDetails.jsx';
import MoveCard from './MoveCard.jsx';
import Checklist from './Checklist.jsx';
import Comments from './Comments.jsx';
import Attachments from './Attachments.jsx';

const Columns = styled.div`
  display: grid;
  gap: 24px;
  grid-template-columns: minmax(0, 1fr);
  @media (min-width: 800px) { grid-template-columns: minmax(0, 1fr) 240px; }
  h3 { font-size: 16px; margin: 0 0 8px; }
  section + section { margin-top: 24px; }
  aside section + section { margin-top: 20px; }
`;

// One card, opened from the board (its id is in the URL: ?card=…, so a
// card can be linked to and the back button closes it). Everything shown
// comes from the Redux store, so changes made by others (Phase 6) appear
// while the dialog is open.
export default function CardDialog({ cardId, onClose, onMove, groups }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const announce = useAnnounce();
  const [confirmDialog, confirm] = useConfirm();
  const card = useSelector(function pick(state) { return selectCardById(state, cardId); });
  const lists = useSelector(selectLists);
  const permissions = useSelector(selectBoardPermissions);
  const status = useSelector(function boardStatus(state) { return state.board.status; });
  const canEdit = hasPermission(permissions, 'card.write');

  // Someone else deleted the card while it was open.
  useEffect(function closeWhenGone() {
    if (!card && status === 'succeeded') toast.show('That card no longer exists.', 'info');
  }, [card, status, toast]);

  if (!card) {
    return (
      <Dialog open title="Card not found" onClose={onClose} labelledBy="card-title">
        <Alert tone="warning">This card was deleted, or the link is wrong.</Alert>
        <Button onClick={onClose}>Back to the board</Button>
      </Dialog>
    );
  }

  const list = lists.find(function byId(l) { return l.id === card.list; });

  async function toggleDone() {
    try {
      await dispatch(updateCard({ cardId: card.id, done: !card.done })).unwrap();
      announce(card.done ? `"${card.title}" marked not done` : `"${card.title}" marked done`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function handleDelete() {
    const ok = await confirm({ title: `Delete "${card.title}"?`, message: 'Its checklist, comments and files are deleted too. This can\'t be undone.', confirmLabel: 'Delete card', danger: true });
    if (!ok) return;
    try {
      await dispatch(deleteCard(card.id)).unwrap();
      toast.show('Card deleted', 'info');
      onClose();
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  return (
    <Dialog open wide title={card.title} onClose={onClose} labelledBy="card-title">
      {confirmDialog}
      <p style={{ marginTop: 0 }}>In list <strong>{list ? list.title : '…'}</strong>{card.done && ' · Done'}</p>
      <Columns>
        <div>
          <CardDetails card={card} canEdit={canEdit} />
          <Checklist card={card} canEdit={canEdit} />
          <Attachments card={card} canEdit={hasPermission(permissions, 'attachment.write')} />
          <Comments card={card} canComment={hasPermission(permissions, 'comment.create')} canModerate={hasPermission(permissions, 'comment.moderate')} />
        </div>
        <aside>
          {canEdit && (
            <>
              <section>
                <h3>Status</h3>
                <Button $variant={card.done ? 'secondary' : 'primary'} onClick={toggleDone} aria-pressed={card.done}>{card.done ? '✓ Done (undo)' : 'Mark as done'}</Button>
              </section>
              <MoveCard card={card} lists={lists} groups={groups} onMove={onMove} />
              <section>
                <h3>Danger zone</h3>
                <Button $variant="danger" onClick={handleDelete}>Delete card</Button>
              </section>
            </>
          )}
          {!canEdit && <p>You can read this card. Only members and owners can change it.</p>}
        </aside>
      </Columns>
    </Dialog>
  );
}
