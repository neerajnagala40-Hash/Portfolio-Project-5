// Workspaces the user belongs to, their members and invites.
import { createSlice, createEntityAdapter, createSelector } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';

export const fetchWorkspaces = apiThunk('workspaces/fetchAll', async function fetchAll() {
  return (await http.get('/workspaces')).data.workspaces;
});
export const fetchWorkspace = apiThunk('workspaces/fetchOne', async function fetchOne(workspaceId) {
  return (await http.get(`/workspaces/${workspaceId}`)).data.workspace;
});
export const createWorkspace = apiThunk('workspaces/create', async function create(fields) {
  return (await http.post('/workspaces', fields)).data.workspace;
});
export const updateWorkspace = apiThunk('workspaces/update', async function update({ workspaceId, ...fields }) {
  return (await http.patch(`/workspaces/${workspaceId}`, fields)).data.workspace;
});
export const deleteWorkspace = apiThunk('workspaces/delete', async function remove(workspaceId) {
  await http.delete(`/workspaces/${workspaceId}`);
  return workspaceId;
});
export const changeMemberRole = apiThunk('workspaces/changeRole', async function changeRole({ workspaceId, userId, role }) {
  return (await http.patch(`/workspaces/${workspaceId}/members/${userId}`, { role })).data.workspace;
});
export const removeMember = apiThunk('workspaces/removeMember', async function removeMember({ workspaceId, userId, leaving }) {
  await http.delete(`/workspaces/${workspaceId}/members/${userId}`);
  return { workspaceId, userId, leaving };
});

export const fetchWorkspaceInvites = apiThunk('invites/fetchForWorkspace', async function fetchInvites(workspaceId) {
  return { workspaceId, invites: (await http.get(`/workspaces/${workspaceId}/invites`)).data.invites };
});
export const createInvite = apiThunk('invites/create', async function createInvite({ workspaceId, email, role }) {
  return { workspaceId, ...(await http.post(`/workspaces/${workspaceId}/invites`, { email, role })).data };
});
export const revokeInvite = apiThunk('invites/revoke', async function revoke({ workspaceId, inviteId }) {
  await http.delete(`/workspaces/${workspaceId}/invites/${inviteId}`);
  return { workspaceId, inviteId };
});
export const fetchMyInvites = apiThunk('invites/fetchMine', async function fetchMine() {
  return (await http.get('/invites/mine')).data.invites;
});
export const acceptInvite = apiThunk('invites/accept', async function accept(inviteId) {
  return { inviteId, workspace: (await http.post(`/invites/${inviteId}/accept`)).data.workspace };
});
export const declineInvite = apiThunk('invites/decline', async function decline(inviteId) {
  await http.post(`/invites/${inviteId}/decline`);
  return inviteId;
});
export const acceptInviteToken = apiThunk('invites/acceptToken', async function acceptToken(token) {
  return (await http.post('/invites/accept', { token })).data.workspace;
});
export const previewInvite = apiThunk('invites/preview', async function preview(token) {
  return (await http.post('/invites/preview', { token })).data;
});

const adapter = createEntityAdapter({
  // Alphabetical, so the home page order is stable.
  sortComparer: function byName(a, b) { return a.name.localeCompare(b.name); }
});

const initialState = adapter.getInitialState({
  status: 'idle',
  error: null,
  myInvites: [],
  invitesByWorkspace: {},
  // Why a workspace page couldn't load (404: not a member), by id.
  loadErrors: {}
});

const workspacesSlice = createSlice({
  name: 'workspaces',
  initialState,
  reducers: {
    // A socket event said this workspace changed (members, name): refetch it.
    workspaceRemoved: function removed(state, action) { adapter.removeOne(state, action.payload); }
  },
  extraReducers: function build(builder) {
    builder
      .addCase(fetchWorkspaces.pending, function loading(state) { state.status = 'loading'; state.error = null; })
      .addCase(fetchWorkspaces.fulfilled, function loaded(state, action) { state.status = 'succeeded'; adapter.setAll(state, action.payload); })
      .addCase(fetchWorkspaces.rejected, function failed(state, action) { state.status = 'failed'; state.error = action.payload; })
      .addCase(fetchWorkspace.fulfilled, function one(state, action) {
        adapter.upsertOne(state, action.payload);
        delete state.loadErrors[action.payload.id];
      })
      .addCase(fetchWorkspace.rejected, function oneFailed(state, action) {
        state.loadErrors[action.meta.arg] = action.payload;
        // A 404 means we are no longer a member: forget any cached copy.
        if (action.payload && action.payload.status === 404) adapter.removeOne(state, action.meta.arg);
      })
      .addCase(createWorkspace.fulfilled, function created(state, action) { adapter.addOne(state, action.payload); })
      .addCase(updateWorkspace.fulfilled, function updated(state, action) { adapter.upsertOne(state, action.payload); })
      .addCase(changeMemberRole.fulfilled, function roleChanged(state, action) { adapter.upsertOne(state, action.payload); })
      .addCase(deleteWorkspace.fulfilled, function deleted(state, action) { adapter.removeOne(state, action.payload); })
      .addCase(removeMember.fulfilled, function memberRemoved(state, action) {
        const { workspaceId, userId, leaving } = action.payload;
        if (leaving) {
          adapter.removeOne(state, workspaceId);
          return;
        }
        const workspace = state.entities[workspaceId];
        if (workspace) {
          workspace.members = workspace.members.filter(function others(m) { return m.user.id !== userId; });
          workspace.memberCount = workspace.members.length;
        }
      })
      .addCase(fetchWorkspaceInvites.fulfilled, function invites(state, action) {
        state.invitesByWorkspace[action.payload.workspaceId] = action.payload.invites;
      })
      .addCase(createInvite.fulfilled, function invited(state, action) {
        const { workspaceId, invite } = action.payload;
        // Re-inviting the same address replaces the old invite (as on the server).
        const others = (state.invitesByWorkspace[workspaceId] || []).filter(function different(i) { return i.email !== invite.email; });
        state.invitesByWorkspace[workspaceId] = [invite, ...others];
      })
      .addCase(revokeInvite.fulfilled, function revoked(state, action) {
        const { workspaceId, inviteId } = action.payload;
        state.invitesByWorkspace[workspaceId] = (state.invitesByWorkspace[workspaceId] || []).filter(function keep(i) { return i.id !== inviteId; });
      })
      .addCase(fetchMyInvites.fulfilled, function mine(state, action) { state.myInvites = action.payload; })
      .addCase(acceptInvite.fulfilled, function accepted(state, action) {
        state.myInvites = state.myInvites.filter(function keep(i) { return i.id !== action.payload.inviteId; });
      })
      .addCase(declineInvite.fulfilled, function declined(state, action) {
        state.myInvites = state.myInvites.filter(function keep(i) { return i.id !== action.payload; });
      });
  }
});

export const { workspaceRemoved } = workspacesSlice.actions;
export default workspacesSlice.reducer;

const selectors = adapter.getSelectors(function root(state) { return state.workspaces; });
export const selectAllWorkspaces = selectors.selectAll;
export const selectWorkspaceById = selectors.selectById;
export function selectWorkspacesStatus(state) { return state.workspaces.status; }
export function selectMyInvites(state) { return state.workspaces.myInvites; }

const EMPTY = [];
export function selectWorkspaceInvites(state, workspaceId) {
  return state.workspaces.invitesByWorkspace[workspaceId] || EMPTY;
}

// Memoised (createSelector): the same array comes back until the workspace
// changes, so components using it don't re-render for unrelated actions.
export const selectOwnerCount = createSelector([selectWorkspaceById], function countOwners(workspace) {
  return workspace ? workspace.members.filter(function isOwner(m) { return m.role === 'owner'; }).length : 0;
});
