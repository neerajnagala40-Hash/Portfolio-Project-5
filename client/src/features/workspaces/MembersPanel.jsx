import { useActionState, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { Card, Muted, Row } from '../../components/Layout.jsx';
import Avatar from '../../components/Avatar.jsx';
import Button from '../../components/Button.jsx';
import Field, { Select } from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { fieldErrors } from '../../api/http.js';
import { hasPermission } from '../../lib/navigation.js';
import { selectCurrentUser } from '../auth/authSlice.js';
import {
  changeMemberRole, removeMember, fetchWorkspaceInvites, createInvite, revokeInvite,
  selectWorkspaceInvites, selectOwnerCount
} from './workspacesSlice.js';
import { ROLE_LABELS } from './WorkspacesPage.jsx';

const List = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0 0 8px;
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding: 10px 0;
    border-top: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  }
  li:first-child { border-top: none; }
  .who { flex: 1; min-width: 160px; }
  .who span { display: block; font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; word-break: break-all; }
  select { width: auto; min-width: 120px; }
`;

const LinkBox = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 8px;
  input { flex: 1; min-width: 0; font-family: ${function mono(p) { return p.theme.font.mono; }}; font-size: 13px; padding: 8px; border: 1px solid ${function border(p) { return p.theme.colors.border; }}; border-radius: 8px; }
`;

const ROLE_HELP = 'Owners manage members and settings; members create and edit; viewers can only look.';

export default function MembersPanel({ workspace }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const me = useSelector(selectCurrentUser);
  const invites = useSelector(function invitesFor(state) { return selectWorkspaceInvites(state, workspace.id); });
  const ownerCount = useSelector(function owners(state) { return selectOwnerCount(state, workspace.id); });
  const canManage = hasPermission(workspace.permissions, 'members.manage');
  const [lastLink, setLastLink] = useState(null);
  const [confirmDialog, confirm] = useConfirm();

  useEffect(function loadInvites() {
    if (canManage) dispatch(fetchWorkspaceInvites(workspace.id));
  }, [dispatch, workspace.id, canManage]);

  async function handleRole(member, role) {
    try {
      await dispatch(changeMemberRole({ workspaceId: workspace.id, userId: member.user.id, role })).unwrap();
      toast.show(`${member.user.name} is now ${ROLE_LABELS[role].toLowerCase()}`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function handleRemove(member) {
    const leaving = member.user.id === me.id;
    const ok = await confirm(leaving
      ? { title: `Leave ${workspace.name}?`, message: 'You\'ll lose access to its boards until someone invites you again.', confirmLabel: 'Leave', danger: true }
      : { title: `Remove ${member.user.name}?`, message: `They'll lose access to ${workspace.name} and be unassigned from its cards.`, confirmLabel: 'Remove', danger: true });
    if (!ok) return;
    try {
      await dispatch(removeMember({ workspaceId: workspace.id, userId: member.user.id, leaving })).unwrap();
      if (leaving) {
        toast.show(`You left ${workspace.name}`, 'info');
        navigate('/workspaces');
      } else {
        toast.show(`${member.user.name} was removed`, 'info');
      }
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  const [inviteState, inviteAction] = useActionState(async function submitInvite(previous, formData) {
    const email = String(formData.get('email') || '');
    const role = String(formData.get('role') || 'member');
    try {
      const result = await dispatch(createInvite({ workspaceId: workspace.id, email, role })).unwrap();
      setLastLink({ url: result.inviteUrl, email: result.invite.email, emailed: result.emailed });
      toast.show(result.emailed ? `Invite emailed to ${result.invite.email}` : 'Invite created: share the link');
      return { fields: {}, error: null };
    } catch (problem) {
      return { fields: fieldErrors(problem), error: problem.message, email, role };
    }
  }, { fields: {}, error: null });

  async function handleRevoke(invite) {
    try {
      await dispatch(revokeInvite({ workspaceId: workspace.id, inviteId: invite.id })).unwrap();
      toast.show(`Invite for ${invite.email} revoked`, 'info');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(lastLink.url);
      toast.show('Link copied');
    } catch {
      toast.show('Select the link and copy it', 'info');
    }
  }

  return (
    <>
      {confirmDialog}
      <Card aria-labelledby="members-heading">
        <h2 id="members-heading">Members</h2>
        <Muted>{ROLE_HELP}</Muted>
        <List>
          {workspace.members.map(function memberRow(member) {
            const isMe = member.user.id === me.id;
            const lastOwner = member.role === 'owner' && ownerCount === 1;
            return (
              <li key={member.user.id}>
                <Avatar name={member.user.name} size={32} title="" />
                <div className="who">
                  {member.user.name}{isMe ? ' (you)' : ''}
                  <span>{member.user.email}</span>
                </div>
                {canManage ? (
                  <Select
                    aria-label={`Role of ${member.user.name}`}
                    value={member.role}
                    disabled={lastOwner}
                    title={lastOwner ? 'The last owner can\'t be changed. Make someone else an owner first.' : undefined}
                    onChange={function change(event) { handleRole(member, event.target.value); }}
                  >
                    <option value="owner">Owner</option>
                    <option value="member">Member</option>
                    <option value="viewer">Viewer</option>
                  </Select>
                ) : (
                  <span>{ROLE_LABELS[member.role]}</span>
                )}
                {(canManage || isMe) && !lastOwner && (
                  <Button $size="sm" $variant="secondary" onClick={function remove() { handleRemove(member); }}>
                    {isMe ? 'Leave' : 'Remove'}
                  </Button>
                )}
              </li>
            );
          })}
        </List>
      </Card>

      {canManage && (
        <Card aria-labelledby="invite-heading">
          <h2 id="invite-heading">Invite someone</h2>
          <Muted>They get an email with a link (valid 7 days). It works even if they don't have an account yet.</Muted>
          {inviteState.error && !Object.keys(inviteState.fields).length && <Alert tone="error">{inviteState.error}</Alert>}
          <form action={inviteAction} noValidate>
            <Field label="Email address" name="email" type="email" required defaultValue={inviteState.email} error={inviteState.fields.email} />
            <Field label="Role" name="role" as="select" defaultValue={inviteState.role || 'member'} error={inviteState.fields.role}>
              <option value="member">Member: can create and edit</option>
              <option value="viewer">Viewer: can only look</option>
              <option value="owner">Owner: can also manage members</option>
            </Field>
            <SubmitButton pendingText="Inviting…">Send invite</SubmitButton>
          </form>
          {lastLink && (
            <div style={{ marginTop: 16 }}>
              <Alert tone={lastLink.emailed ? 'success' : 'info'}>
                {lastLink.emailed ? `Emailed to ${lastLink.email}. You can also share the link yourself:` : `Demo addresses aren't emailed. Share this link with ${lastLink.email}:`}
                <LinkBox>
                  <input readOnly value={lastLink.url} aria-label="Invite link" onFocus={function select(event) { event.target.select(); }} />
                  <Button $size="sm" $variant="secondary" onClick={copyLink}>Copy</Button>
                </LinkBox>
              </Alert>
            </div>
          )}
          {invites.length > 0 && (
            <>
              <h3 style={{ fontSize: 16, marginTop: 20 }}>Pending invites</h3>
              <List>
                {invites.map(function inviteRow(invite) {
                  return (
                    <li key={invite.id}>
                      <div className="who">{invite.email}<span>{ROLE_LABELS[invite.role]} · expires {new Date(invite.expiresAt).toLocaleDateString()}</span></div>
                      <Button $size="sm" $variant="secondary" onClick={function revoke() { handleRevoke(invite); }}>Revoke</Button>
                    </li>
                  );
                })}
              </List>
            </>
          )}
        </Card>
      )}
      {!canManage && <Row><Muted>Only owners can invite people or change roles.</Muted></Row>}
    </>
  );
}
