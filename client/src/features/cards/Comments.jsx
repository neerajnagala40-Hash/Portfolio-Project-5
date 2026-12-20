import { useActionState, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import { TextArea } from '../../components/Field.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import Avatar from '../../components/Avatar.jsx';
import Spinner from '../../components/Spinner.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { LIMITS } from '../../lib/card-fields.js';
import { timeAgo } from '../../lib/dates.js';
import { selectCurrentUser } from '../auth/authSlice.js';
import { fetchComments, postComment, editComment, removeComment, selectCommentsForCard } from './commentsSlice.js';

const List = styled.ol`
  list-style: none;
  padding: 0;
  margin: 12px 0 0;
  li { display: flex; gap: 10px; padding: 10px 0; border-top: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }}; }
  .body { flex: 1; min-width: 0; }
  .meta { font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
  .text { margin: 4px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
`;

function CommentItem({ comment, mine, canModerate }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.text);

  async function save() {
    const value = text.trim();
    if (!value || value === comment.text) { setEditing(false); return; }
    try {
      await dispatch(editComment({ commentId: comment.id, text: value })).unwrap();
      setEditing(false);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function remove() {
    try {
      await dispatch(removeComment({ cardId: comment.card, commentId: comment.id })).unwrap();
      toast.show('Comment deleted', 'info');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  return (
    <li>
      <Avatar name={comment.author.name} size={32} title="" />
      <div className="body">
        <div className="meta">
          <strong style={{ color: 'inherit' }}>{comment.author.name}</strong> · <time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString()}>{timeAgo(comment.createdAt)}</time>
          {comment.editedAt && ' · edited'}
        </div>
        {editing ? (
          <>
            <TextArea aria-label="Edit comment" value={text} rows={3} maxLength={LIMITS.commentText} onChange={function type(event) { setText(event.target.value); }} />
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <Button $size="sm" onClick={save}>Save</Button>
              <Button $size="sm" $variant="ghost" onClick={function cancel() { setText(comment.text); setEditing(false); }}>Cancel</Button>
            </div>
          </>
        ) : (
          <p className="text">{comment.text}</p>
        )}
        {!editing && (mine || canModerate) && (
          <div style={{ display: 'flex', gap: 4 }}>
            {mine && <Button $variant="ghost" $size="sm" onClick={function edit() { setEditing(true); }}>Edit</Button>}
            <Button $variant="ghost" $size="sm" onClick={remove}>Delete</Button>
          </div>
        )}
      </div>
    </li>
  );
}

export default function Comments({ card, canComment, canModerate }) {
  const dispatch = useDispatch();
  const me = useSelector(selectCurrentUser);
  const comments = useSelector(function pick(state) { return selectCommentsForCard(state, card.id); });

  useEffect(function load() {
    dispatch(fetchComments({ cardId: card.id, page: 1 }));
  }, [dispatch, card.id]);

  const [state, action] = useActionState(async function submit(previous, formData) {
    const text = String(formData.get('text') || '').trim();
    if (!text) return { error: 'Write something first', key: previous.key };
    try {
      await dispatch(postComment({ cardId: card.id, text })).unwrap();
      // A new key re-creates the textarea empty.
      return { error: null, key: previous.key + 1 };
    } catch (problem) {
      return { error: problem.message, key: previous.key, text };
    }
  }, { error: null, key: 0 });

  return (
    <section aria-labelledby="comments-heading">
      <h3 id="comments-heading">Comments {comments.total > 0 && `(${comments.total})`}</h3>
      {canComment && (
        <form action={action} key={state.key}>
          <TextArea name="text" aria-label="Write a comment" placeholder="Write a comment…" rows={3} maxLength={LIMITS.commentText} defaultValue={state.text} />
          {state.error && <p role="alert" style={{ color: '#b91c1c', margin: '4px 0 0' }}>{state.error}</p>}
          <div style={{ marginTop: 6 }}><SubmitButton $size="sm" pendingText="Posting…">Post comment</SubmitButton></div>
        </form>
      )}
      {comments.status === 'loading' && comments.items.length === 0 && <Spinner label="Loading comments…" />}
      {comments.status === 'failed' && <p role="alert">Comments could not be loaded.</p>}
      {comments.status === 'succeeded' && comments.items.length === 0 && <p>No comments yet.</p>}
      <List>
        {comments.items.map(function item(comment) {
          return <CommentItem key={comment.id} comment={comment} mine={comment.author.id === me.id} canModerate={canModerate} />;
        })}
      </List>
      {comments.hasMore && (
        <Button $variant="secondary" $size="sm" disabled={comments.status === 'loading'} onClick={function more() { dispatch(fetchComments({ cardId: card.id, page: comments.page + 1 })); }}>
          Show older comments
        </Button>
      )}
    </section>
  );
}
