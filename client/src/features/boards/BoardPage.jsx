import { lazy, Suspense, useActionState, useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import { Input } from '../../components/Field.jsx';
import Spinner from '../../components/Spinner.jsx';
import Alert from '../../components/Alert.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import NotFoundPage from '../../app/NotFoundPage.jsx';
import { useAnnounce, useToast } from '../../app/Announcer.jsx';
import useDocumentTitle from '../../lib/useDocumentTitle.js';
import { hasPermission } from '../../lib/navigation.js';
import { positionAt } from '../../lib/positions.js';
import { boardColors } from '../../theme/theme.js';
import { selectCurrentUser } from '../auth/authSlice.js';
import ListColumn from './ListColumn.jsx';
import BoardSettings from './BoardSettings.jsx';
import PresenceBar from '../presence/PresenceBar.jsx';
import {
  loadBoard, boardClosed, createList, moveList, deleteList, moveCard,
  selectBoardState, selectLists, selectCards, selectMemberMap, groupCardsByList
} from './boardSlice.js';

// The card dialog and activity panel are their own chunks: the board shows
// first, they load when opened.
const CardDialog = lazy(function load() { return import('../cards/CardDialog.jsx'); });
const ActivityPanel = lazy(function load() { return import('../activity/ActivityPanel.jsx'); });

const Shell = styled.div`
  display: flex;
  flex-direction: column;
  height: calc(100vh - 57px);
`;

const Header = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding: 12px 16px;
  color: #ffffff;
  background: ${function bg(p) { return boardColors[p.$color] || boardColors.blue; }};
  a { color: #ffffff; }
  h1 { margin: 0; font-size: 22px; }
  .spacer { flex: 1; }
`;

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding: 8px 16px;
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border-bottom: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  input[type='search'] { width: 220px; min-height: 36px; }
  label { display: inline-flex; align-items: center; gap: 6px; font-size: 15px; }
  .hint { font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

const Columns = styled.div`
  flex: 1;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  overflow-x: auto;
  min-height: 0;
  & > section { max-height: 100%; }
`;

const AddList = styled.div`
  flex: 0 0 288px;
  background: rgba(230, 233, 238, 0.7);
  border-radius: 12px;
  padding: 8px;
`;

export default function BoardPage() {
  const { boardId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const announce = useAnnounce();
  const toast = useToast();
  const [confirmDialog, confirm] = useConfirm();
  const me = useSelector(selectCurrentUser);
  const boardState = useSelector(selectBoardState);
  const lists = useSelector(selectLists);
  const cards = useSelector(selectCards);
  const memberMap = useSelector(selectMemberMap);
  const [search, setSearch] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [pendingCardId, setPendingCardId] = useState(null);
  const [, startTransition] = useTransition();
  const focusAfterMove = useRef(null);
  const openCardId = params.get('card');
  const { board, status, error, permissions } = boardState;
  useDocumentTitle(board ? board.title : 'Board');

  useEffect(function load() {
    dispatch(loadBoard(boardId));
    return function close() { dispatch(boardClosed()); };
  }, [dispatch, boardId]);

  // React 19's useOptimistic: while a move is in flight the board shows the
  // card in its new place; when the request settles, React falls back to the
  // Redux state, which now holds the server's answer (success) or still the
  // old position (failure = automatic rollback). The client never keeps its
  // own guess over the server's.
  const [shownCards, showMove] = useOptimistic(cards, function applyMove(current, move) {
    return current.map(function moved(card) {
      return card.id === move.cardId ? { ...card, list: move.listId, position: move.position } : card;
    });
  });

  // useMemo: filtering and grouping hundreds of cards only when the cards
  // or the filters change, not on every render (e.g. a dialog opening).
  const visibleCards = useMemo(function filterCards() {
    const text = search.trim().toLowerCase();
    return shownCards.filter(function matches(card) {
      if (mineOnly && !card.assignees.includes(me.id)) return false;
      if (!text) return true;
      return card.title.toLowerCase().includes(text) || card.labels.some(function label(l) { return l.name.toLowerCase().includes(text); });
    });
  }, [shownCards, search, mineOnly, me.id]);
  const groups = useMemo(function group() { return groupCardsByList(visibleCards, lists); }, [visibleCards, lists]);
  const allGroups = useMemo(function groupAll() { return groupCardsByList(shownCards, lists); }, [shownCards, lists]);

  // After a keyboard move the tile is re-created in its new list; put the
  // focus back on it so the keyboard user can keep moving it.
  useEffect(function refocus() {
    if (!focusAfterMove.current) return;
    const tile = document.querySelector(`[data-card-id="${focusAfterMove.current}"]`);
    if (tile && document.activeElement !== tile) tile.focus();
    // Kept until the move settles: a failed move re-creates the tile in its
    // old list (rollback), which needs focusing again.
    if (!pendingCardId) focusAfterMove.current = null;
  });

  const handleMoveCard = useCallback(function handleMoveCard(card, listId, index) {
    const siblings = (allGroups.get(listId) || []).filter(function others(c) { return c.id !== card.id; });
    const target = Math.max(0, Math.min(index, siblings.length));
    const { position } = positionAt(siblings, target);
    const list = lists.find(function byId(l) { return l.id === listId; });
    focusAfterMove.current = card.id;
    setPendingCardId(card.id);
    startTransition(async function runMove() {
      showMove({ cardId: card.id, listId, position });
      try {
        await dispatch(moveCard({ cardId: card.id, listId, index: target })).unwrap();
        announce(`Moved "${card.title}" to ${list ? list.title : 'the list'}, position ${target + 1} of ${siblings.length + 1}`);
      } catch (problem) {
        toast.show(`Couldn't move the card: ${problem.message}`, 'error');
        announce(`The move failed. "${card.title}" is back where it was.`);
      } finally {
        setPendingCardId(null);
      }
    });
  }, [allGroups, lists, dispatch, announce, toast, showMove]);

  const canEditCards = hasPermission(permissions, 'card.write');

  // Alt + arrows move the focused card: up/down within the list, left/right
  // to the neighbouring list. (Drag-and-drop libraries aren't course tools,
  // and this works for keyboard and screen-reader users too.)
  const handleCardKeyDown = useCallback(function handleCardKeyDown(event, card) {
    if (!event.altKey || !canEditCards) return;
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const siblings = allGroups.get(card.list) || [];
    const index = siblings.findIndex(function same(c) { return c.id === card.id; });
    const listIndex = lists.findIndex(function same(l) { return l.id === card.list; });
    if (event.key === 'ArrowUp' && index > 0) handleMoveCard(card, card.list, index - 1);
    if (event.key === 'ArrowDown' && index < siblings.length - 1) handleMoveCard(card, card.list, index + 1);
    if (event.key === 'ArrowLeft' && listIndex > 0) handleMoveCard(card, lists[listIndex - 1].id, Math.min(index, (allGroups.get(lists[listIndex - 1].id) || []).length));
    if (event.key === 'ArrowRight' && listIndex < lists.length - 1) handleMoveCard(card, lists[listIndex + 1].id, Math.min(index, (allGroups.get(lists[listIndex + 1].id) || []).length));
  }, [allGroups, lists, canEditCards, handleMoveCard]);

  const openCard = useCallback(function openCard(cardId) {
    setParams(function withCard(current) {
      const next = new URLSearchParams(current);
      next.set('card', cardId);
      return next;
    });
  }, [setParams]);

  const closeCard = useCallback(function closeCard() {
    const id = params.get('card');
    setParams(function withoutCard(current) {
      const next = new URLSearchParams(current);
      next.delete('card');
      return next;
    });
    // Back to the tile the dialog came from (if it still exists).
    if (id) setTimeout(function focusTile() { const tile = document.querySelector(`[data-card-id="${id}"]`); if (tile) tile.focus(); }, 0);
  }, [params, setParams]);

  const handleMoveList = useCallback(async function handleMoveList(list, index) {
    try {
      await dispatch(moveList({ listId: list.id, index })).unwrap();
      announce(`Moved the list "${list.title}" to position ${index + 1}`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }, [dispatch, announce, toast]);

  const handleDeleteList = useCallback(async function handleDeleteList(list, count) {
    const ok = await confirm({
      title: `Delete the list "${list.title}"?`,
      message: count ? `Its ${count} card${count === 1 ? '' : 's'}, with their comments and files, are deleted too. This can't be undone.` : 'The list is empty.',
      confirmLabel: 'Delete list',
      danger: true
    });
    if (!ok) return;
    try {
      await dispatch(deleteList(list.id)).unwrap();
      toast.show(`List "${list.title}" deleted`, 'info');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }, [confirm, dispatch, toast]);

  const [listState, listAction] = useActionState(async function submitList(previous, formData) {
    const title = String(formData.get('title') || '').trim();
    if (!title) return { error: 'Give the list a title' };
    try {
      await dispatch(createList({ boardId, title })).unwrap();
      return { error: null, key: Date.now() };
    } catch (problem) {
      return { error: problem.message };
    }
  }, { error: null, key: 0 });

  if (status === 'failed' && error && error.status === 404) return <NotFoundPage message="This board doesn't exist, or you're not a member of its workspace." />;
  if (status === 'failed') return <div style={{ padding: 24 }}><Alert tone="error">{error ? error.message : 'The board could not be loaded.'}</Alert></div>;
  if (status === 'deleted' || status === 'removed') {
    return (
      <div style={{ padding: 24, maxWidth: 640, margin: '0 auto' }}>
        <Alert tone="warning">{status === 'deleted' ? 'This board (or its workspace) was deleted.' : 'You were removed from this workspace, so this board is no longer available.'}</Alert>
        <Button onClick={function back() { navigate(status === 'removed' || !boardState.workspace ? '/workspaces' : `/workspaces/${boardState.workspace.id}`); }}>{status === 'removed' ? 'Back to your workspaces' : 'Back to the workspace'}</Button>
      </div>
    );
  }
  if (!board || status === 'loading' && board.id !== boardId) return <Spinner label="Loading board…" />;

  const canEditLists = hasPermission(permissions, 'list.write');
  const canEditBoard = hasPermission(permissions, 'board.update');

  return (
    <Shell>
      {confirmDialog}
      <Header $color={board.color}>
        <div>
          <Link to={`/workspaces/${boardState.workspace.id}`}>← {boardState.workspace.name}</Link>
          <h1>{board.title}</h1>
        </div>
        <span className="spacer" />
        <PresenceBar boardId={board.id} />
        <Button $variant="secondary" $size="sm" aria-pressed={showActivity} onClick={function toggle() { setShowActivity(!showActivity); }}>Activity</Button>
        {canEditBoard && <Button $variant="secondary" $size="sm" onClick={function open() { setShowSettings(true); }}>Board settings</Button>}
      </Header>
      <Toolbar>
        <Input type="search" placeholder="Filter cards" aria-label="Filter cards by title or label" value={search} onChange={function type(event) { setSearch(event.target.value); }} />
        <label><input type="checkbox" checked={mineOnly} onChange={function toggle(event) { setMineOnly(event.target.checked); }} /> Only my cards</label>
        {boardState.myRole === 'viewer' && <span className="hint">You're a viewer: you can look, but not change anything.</span>}
        <span className="hint" id="card-hint">{canEditCards ? 'Tip: focus a card and press Alt + arrow keys to move it.' : ''}</span>
      </Toolbar>
      <Columns>
        {lists.map(function column(list, index) {
          return (
            <ListColumn
              key={list.id}
              list={list}
              index={index}
              listCount={lists.length}
              cards={groups.get(list.id) || []}
              totalCards={(allGroups.get(list.id) || []).length}
              memberMap={memberMap}
              canEdit={canEditCards}
              pendingCardId={pendingCardId}
              onOpenCard={openCard}
              onCardKeyDown={handleCardKeyDown}
              onMoveList={handleMoveList}
              onDeleteList={handleDeleteList}
            />
          );
        })}
        {canEditLists && (
          <AddList>
            <form action={listAction} key={listState.key}>
              <Input name="title" aria-label="New list title" placeholder="+ Add a list" maxLength={80} />
              {listState.error && <p role="alert" style={{ color: '#b91c1c', margin: '4px 0 0', fontSize: 14 }}>{listState.error}</p>}
              <div style={{ marginTop: 6 }}><SubmitButton $size="sm" pendingText="Adding…">Add list</SubmitButton></div>
            </form>
          </AddList>
        )}
        {lists.length === 0 && !canEditLists && <p>This board has no lists yet.</p>}
      </Columns>
      <Suspense fallback={null}>
        {openCardId && <CardDialog cardId={openCardId} onClose={closeCard} onMove={handleMoveCard} groups={allGroups} />}
        {showActivity && <ActivityPanel boardId={board.id} onClose={function close() { setShowActivity(false); }} onOpenCard={openCard} />}
      </Suspense>
      {showSettings && <BoardSettings board={board} canDelete={hasPermission(permissions, 'board.delete')} onClose={function close() { setShowSettings(false); }} workspaceId={boardState.workspace.id} />}
    </Shell>
  );
}
