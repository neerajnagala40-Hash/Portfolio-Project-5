// Email bodies (pure: data in, { subject, text, html } out, so tests can
// check them without sending anything). Every value is HTML-escaped: names
// and card titles are typed by users and land inside an HTML email.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, function escapeChar(char) { return ESCAPES[char]; });
}

function layout(title, bodyHtml) {
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1f2933;line-height:1.5">
<h1 style="font-size:20px">${escapeHtml(title)}</h1>${bodyHtml}
<p style="color:#52606d;font-size:12px">Sent by TaskSync.</p></body></html>`;
}

export function inviteEmail({ inviterName, workspaceName, role, link, expiresAt }) {
  const subject = `${inviterName} invited you to "${workspaceName}" on TaskSync`;
  const days = Math.max(1, Math.round((new Date(expiresAt) - Date.now()) / 86_400_000));
  const text = `${inviterName} invited you to join the workspace "${workspaceName}" as a ${role}.\n\n`
    + `Accept the invitation: ${link}\n\nThe link works for ${days} days. If you don't have an account yet, `
    + 'you can create one with this email address from the link.';
  const html = layout(subject, `<p>${escapeHtml(inviterName)} invited you to join <strong>${escapeHtml(workspaceName)}</strong> as a <strong>${escapeHtml(role)}</strong>.</p>
<p><a href="${escapeHtml(link)}" style="background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Accept the invitation</a></p>
<p>The link works for ${days} days. No account yet? You can create one with this email address from the link.</p>`);
  return { subject, text, html };
}

export function overdueEmail({ userName, cards, appUrl }) {
  const count = cards.length;
  const subject = count === 1 ? `Overdue on TaskSync: ${cards[0].title}` : `${count} overdue cards on TaskSync`;
  const lines = cards.map(function line(card) {
    return `- ${card.title} (${card.boardTitle}), due ${new Date(card.dueDate).toUTCString().slice(0, 16)}: ${appUrl}/boards/${card.boardId}?card=${card.id}`;
  });
  const text = `Hi ${userName},\n\nThese cards assigned to you are past their due date:\n\n${lines.join('\n')}\n\nYou get one email per card and due date.`;
  const items = cards.map(function item(card) {
    return `<li><a href="${escapeHtml(`${appUrl}/boards/${card.boardId}?card=${card.id}`)}">${escapeHtml(card.title)}</a> on ${escapeHtml(card.boardTitle)}, due ${escapeHtml(new Date(card.dueDate).toUTCString().slice(0, 16))}</li>`;
  }).join('');
  const html = layout(subject, `<p>Hi ${escapeHtml(userName)},</p><p>These cards assigned to you are past their due date:</p><ul>${items}</ul><p style="color:#52606d">You get one email per card and due date.</p>`);
  return { subject, text, html };
}
