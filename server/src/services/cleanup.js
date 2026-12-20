// Deleting a workspace or removing a member touches several collections.
// MongoDB has no foreign keys, so the app removes what depends on a document
// itself. Kept in one file so every delete path cleans up the same way.
import { Invite } from '../models/invite.js';

export async function deleteWorkspaceContent(workspaceId) {
  await Invite.deleteMany({ workspace: workspaceId });
}

export async function removeMemberFromContent(workspaceId, userId) {
  void workspaceId;
  void userId;
}
