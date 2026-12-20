// Helpers for API tests: sign people up, create workspaces, add members.
import { createClient } from './http-client.js';

export const CLIENT_HEADERS = { 'x-tasksync-client': '1' };

let counter = 0;

// A new user with their own client (own cookie jar, like a separate browser).
export async function signUp(baseUrl, overrides = {}) {
  counter += 1;
  const client = createClient(baseUrl);
  const data = { name: `User ${counter}`, email: `user${counter}@example.com`, password: 'password123', ...overrides };
  const response = await client.post('/api/auth/register', { json: data });
  if (response.status !== 201) throw new Error(`Sign-up failed: ${response.status} ${JSON.stringify(response.body)}`);
  return { client, token: response.body.accessToken, user: response.body.user, password: data.password };
}

export async function createWorkspace(person, name = 'Team Space') {
  const response = await person.client.post('/api/workspaces', { token: person.token, json: { name } });
  if (response.status !== 201) throw new Error(`Workspace failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.workspace;
}

// Invites and accepts in one go (the way tests most often need a member).
export async function addMember(owner, workspaceId, person, role = 'member') {
  const invited = await owner.client.post(`/api/workspaces/${workspaceId}/invites`, { token: owner.token, json: { email: person.user.email, role } });
  if (invited.status !== 201) throw new Error(`Invite failed: ${invited.status} ${JSON.stringify(invited.body)}`);
  const token = new URL(invited.body.inviteUrl).hash.replace('#token=', '');
  const accepted = await person.client.post('/api/invites/accept', { token: person.token, json: { token } });
  if (accepted.status !== 200) throw new Error(`Accept failed: ${accepted.status} ${JSON.stringify(accepted.body)}`);
}

// A workspace with an owner, a member and a viewer: the usual cast.
export async function team(baseUrl) {
  const owner = await signUp(baseUrl, { name: 'Olivia Owner' });
  const member = await signUp(baseUrl, { name: 'Max Member' });
  const viewer = await signUp(baseUrl, { name: 'Vera Viewer' });
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'member');
  await addMember(owner, workspace.id, viewer, 'viewer');
  return { owner, member, viewer, workspace };
}
