import { useActionState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import { Page, PageHeader, Card, Muted, Row, Badge } from '../../components/Layout.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Spinner from '../../components/Spinner.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { fieldErrors } from '../../api/http.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';
import {
  fetchWorkspaces, fetchMyInvites, createWorkspace, acceptInvite, declineInvite,
  selectAllWorkspaces, selectWorkspacesStatus, selectMyInvites
} from './workspacesSlice.js';

const Grid = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0 0 24px;
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
`;

const Tile = styled(Link)`
  display: block;
  height: 100%;
  padding: 20px;
  background: #ffffff;
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  color: ${function text(p) { return p.theme.colors.text; }};
  text-decoration: none;
  &:hover { border-color: ${function hover(p) { return p.theme.colors.primary; }}; color: ${function text(p) { return p.theme.colors.text; }}; }
  h2 { font-size: 18px; margin-bottom: 6px; }
  p { margin: 0 0 12px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; font-size: 15px; }
`;

const InviteRow = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  &:first-child { border-top: none; }
`;

export const ROLE_LABELS = { owner: 'Owner', member: 'Member', viewer: 'Viewer' };

export default function WorkspacesPage() {
  useDocumentTitle('Workspaces');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const workspaces = useSelector(selectAllWorkspaces);
  const status = useSelector(selectWorkspacesStatus);
  const error = useSelector(function workspacesError(state) { return state.workspaces.error; });
  const invites = useSelector(selectMyInvites);

  useEffect(function load() {
    dispatch(fetchWorkspaces());
    dispatch(fetchMyInvites());
  }, [dispatch]);

  const [createState, createAction] = useActionState(async function submitCreate(previous, formData) {
    const name = String(formData.get('name') || '');
    try {
      const workspace = await dispatch(createWorkspace({ name })).unwrap();
      navigate(`/workspaces/${workspace.id}`);
      return { fields: {}, error: null };
    } catch (problem) {
      return { fields: fieldErrors(problem), error: problem.message };
    }
  }, { fields: {}, error: null });

  async function handleAccept(invite) {
    try {
      const { workspace } = await dispatch(acceptInvite(invite.id)).unwrap();
      toast.show(`You joined ${workspace.name}`);
      dispatch(fetchWorkspaces());
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function handleDecline(invite) {
    try {
      await dispatch(declineInvite(invite.id)).unwrap();
      toast.show('Invite declined', 'info');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  return (
    <Page>
      <PageHeader>
        <div>
          <h1>Your workspaces</h1>
          <p>A workspace holds your team's boards. Everyone in it has a role: owner, member or viewer.</p>
        </div>
      </PageHeader>

      {invites.length > 0 && (
        <Card aria-labelledby="invites-heading">
          <h2 id="invites-heading">Invitations for you</h2>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {invites.map(function inviteRow(invite) {
              return (
                <InviteRow key={invite.id}>
                  <span><strong>{invite.invitedBy ? invite.invitedBy.name : 'Someone'}</strong> invited you to <strong>{invite.workspace ? invite.workspace.name : 'a workspace'}</strong> as {ROLE_LABELS[invite.role].toLowerCase()}.</span>
                  <Row>
                    <Button $size="sm" onClick={function accept() { handleAccept(invite); }}>Accept</Button>
                    <Button $size="sm" $variant="secondary" onClick={function decline() { handleDecline(invite); }}>Decline</Button>
                  </Row>
                </InviteRow>
              );
            })}
          </ul>
        </Card>
      )}

      {status === 'loading' && workspaces.length === 0 && <Spinner label="Loading workspaces…" />}
      {status === 'failed' && <Alert tone="error">{error ? error.message : 'Could not load your workspaces.'}</Alert>}
      {status === 'succeeded' && workspaces.length === 0 && <Muted>You're not in any workspace yet. Create one below, or ask a teammate to invite you.</Muted>}

      {workspaces.length > 0 && (
        <Grid>
          {workspaces.map(function tile(workspace) {
            return (
              <li key={workspace.id}>
                <Tile to={`/workspaces/${workspace.id}`}>
                  <h2>{workspace.name}</h2>
                  {workspace.description && <p>{workspace.description}</p>}
                  <Row>
                    <Badge>{ROLE_LABELS[workspace.myRole]}</Badge>
                    <Muted as="span" style={{ margin: 0 }}>{workspace.memberCount} {workspace.memberCount === 1 ? 'member' : 'members'}</Muted>
                  </Row>
                </Tile>
              </li>
            );
          })}
        </Grid>
      )}

      <Card aria-labelledby="new-workspace-heading" style={{ maxWidth: 520 }}>
        <h2 id="new-workspace-heading">New workspace</h2>
        {createState.error && !Object.keys(createState.fields).length && <Alert tone="error">{createState.error}</Alert>}
        <form action={createAction} noValidate>
          <Field label="Workspace name" name="name" required minLength={2} maxLength={60} placeholder="e.g. Product team" error={createState.fields.name} />
          <SubmitButton pendingText="Creating…">Create workspace</SubmitButton>
        </form>
      </Card>
    </Page>
  );
}
