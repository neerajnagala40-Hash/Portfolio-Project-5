import { useActionState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import { Page, PageHeader, Card, Muted, Badge } from '../../components/Layout.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Spinner from '../../components/Spinner.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import { useToast } from '../../app/Announcer.jsx';
import NotFoundPage from '../../app/NotFoundPage.jsx';
import { fieldErrors } from '../../api/http.js';
import { hasPermission } from '../../lib/navigation.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';
import { boardColors } from '../../theme/theme.js';
import { fetchWorkspace, updateWorkspace, deleteWorkspace, selectWorkspaceById } from './workspacesSlice.js';
import { fetchBoards, createBoard, makeSelectBoardsForWorkspace, selectBoardsStatus } from '../boards/boardsSlice.js';
import MembersPanel from './MembersPanel.jsx';
import { ROLE_LABELS } from './WorkspacesPage.jsx';

const Layout = styled.div`
  display: grid;
  gap: 24px;
  @media (min-width: 1024px) { grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr); }
`;

const BoardGrid = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0 0 24px;
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
`;

const BoardTile = styled(Link)`
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 110px;
  padding: 16px;
  border-radius: 12px;
  color: #ffffff;
  background: ${function bg(p) { return boardColors[p.$color] || boardColors.blue; }};
  text-decoration: none;
  font-weight: 700;
  font-size: 18px;
  &:hover { color: #ffffff; filter: brightness(0.92); }
  span { font-weight: 500; font-size: 14px; }
`;

const COLOR_NAMES = Object.keys(boardColors);

export default function WorkspacePage() {
  const { workspaceId } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmDialog, confirm] = useConfirm();
  const workspace = useSelector(function current(state) { return selectWorkspaceById(state, workspaceId); });
  // useMemo: one memoised selector for this page (see makeSelectBoardsForWorkspace).
  const selectBoards = useMemo(makeSelectBoardsForWorkspace, []);
  const boards = useSelector(function boardsHere(state) { return selectBoards(state, workspaceId); });
  const boardsStatus = useSelector(function status(state) { return selectBoardsStatus(state, workspaceId); });
  const loadError = useSelector(function notFound(state) { return state.workspaces.loadErrors && state.workspaces.loadErrors[workspaceId]; });
  useDocumentTitle(workspace ? workspace.name : 'Workspace');

  useEffect(function load() {
    dispatch(fetchWorkspace(workspaceId));
    dispatch(fetchBoards(workspaceId));
  }, [dispatch, workspaceId]);

  const [boardState, boardAction] = useActionState(async function submitBoard(previous, formData) {
    const title = String(formData.get('title') || '');
    const color = String(formData.get('color') || 'blue');
    try {
      const board = await dispatch(createBoard({ workspaceId, title, color })).unwrap();
      navigate(`/boards/${board.id}`);
      return { fields: {}, error: null };
    } catch (problem) {
      return { fields: fieldErrors(problem), error: problem.message };
    }
  }, { fields: {}, error: null });

  const [settingsState, settingsAction] = useActionState(async function submitSettings(previous, formData) {
    const name = String(formData.get('name') || '');
    const description = String(formData.get('description') || '');
    try {
      await dispatch(updateWorkspace({ workspaceId, name, description })).unwrap();
      toast.show('Workspace saved');
      return { fields: {}, error: null };
    } catch (problem) {
      return { fields: fieldErrors(problem), error: problem.message };
    }
  }, { fields: {}, error: null });

  async function handleDelete() {
    const ok = await confirm({ title: `Delete ${workspace.name}?`, message: 'Every board, card, comment and file in it is deleted for everyone. This can\'t be undone.', confirmLabel: 'Delete workspace', danger: true });
    if (!ok) return;
    try {
      await dispatch(deleteWorkspace(workspaceId)).unwrap();
      toast.show(`${workspace.name} was deleted`, 'info');
      navigate('/workspaces');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  if (loadError && loadError.status === 404) return <NotFoundPage message="This workspace doesn't exist, or you're not a member of it." />;
  if (!workspace) return loadError ? <Page><Alert tone="error">{loadError.message}</Alert></Page> : <Spinner label="Loading workspace…" />;

  const canCreateBoard = hasPermission(workspace.permissions, 'board.create');
  const isOwner = hasPermission(workspace.permissions, 'workspace.update');

  return (
    <Page>
      {confirmDialog}
      <PageHeader>
        <div>
          <Link to="/workspaces">← All workspaces</Link>
          <h1 style={{ marginTop: 8 }}>{workspace.name}</h1>
          <p>{workspace.description || `${workspace.memberCount} ${workspace.memberCount === 1 ? 'member' : 'members'}`}</p>
        </div>
        <Badge>You are {ROLE_LABELS[workspace.myRole].toLowerCase()}</Badge>
      </PageHeader>

      <Layout>
        <div>
          <h2>Boards</h2>
          {boardsStatus === 'loading' && boards.length === 0 && <Spinner label="Loading boards…" />}
          {boardsStatus === 'succeeded' && boards.length === 0 && <Muted>No boards yet.{canCreateBoard ? ' Create the first one below.' : ''}</Muted>}
          {boards.length > 0 && (
            <BoardGrid>
              {boards.map(function tile(board) {
                return (
                  <li key={board.id}>
                    <BoardTile to={`/boards/${board.id}`} $color={board.color}>
                      {board.title}
                      <span>{board.openCardCount} open of {board.cardCount} {board.cardCount === 1 ? 'card' : 'cards'}</span>
                    </BoardTile>
                  </li>
                );
              })}
            </BoardGrid>
          )}
          {canCreateBoard && (
            <Card aria-labelledby="new-board-heading">
              <h2 id="new-board-heading">New board</h2>
              <Muted>Starts with three lists: To do, Doing and Done.</Muted>
              {boardState.error && !Object.keys(boardState.fields).length && <Alert tone="error">{boardState.error}</Alert>}
              <form action={boardAction} noValidate>
                <Field label="Board title" name="title" required maxLength={80} placeholder="e.g. Website launch" error={boardState.fields.title} />
                <Field label="Colour" name="color" as="select" defaultValue="blue">
                  {COLOR_NAMES.map(function option(name) { return <option key={name} value={name}>{name[0].toUpperCase() + name.slice(1)}</option>; })}
                </Field>
                <SubmitButton pendingText="Creating…">Create board</SubmitButton>
              </form>
            </Card>
          )}
          {isOwner && (
            <Card aria-labelledby="settings-heading">
              <h2 id="settings-heading">Workspace settings</h2>
              {settingsState.error && !Object.keys(settingsState.fields).length && <Alert tone="error">{settingsState.error}</Alert>}
              <form action={settingsAction} noValidate>
                <Field label="Name" name="name" required defaultValue={workspace.name} error={settingsState.fields.name} />
                <Field label="Description" name="description" as="textarea" maxLength={300} defaultValue={workspace.description} error={settingsState.fields.description} />
                <SubmitButton>Save</SubmitButton>
              </form>
              <hr style={{ margin: '24px 0', border: 0, borderTop: '1px solid #d2d6dc' }} />
              <Button $variant="danger" onClick={handleDelete}>Delete workspace</Button>
            </Card>
          )}
        </div>
        <div>
          <MembersPanel workspace={workspace} />
        </div>
      </Layout>
    </Page>
  );
}
