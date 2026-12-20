import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import Avatar from '../../components/Avatar.jsx';
import Spinner from '../../components/Spinner.jsx';
import { timeAgo } from '../../lib/dates.js';
import { fetchActivity, selectActivity } from './activitySlice.js';

// A side panel (not a modal): people keep working on the board while it's
// open and watch changes arrive.
const Panel = styled.aside`
  position: fixed;
  top: 57px;
  right: 0;
  bottom: 0;
  width: min(360px, 100vw);
  overflow-y: auto;
  padding: 16px;
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border-left: 1px solid ${function border(p) { return p.theme.colors.border; }};
  box-shadow: ${function shadow(p) { return p.theme.shadow.raised; }};
  z-index: 5;
  h2 { margin: 0; font-size: 18px; flex: 1; }
  ol { list-style: none; padding: 0; margin: 12px 0; }
  li { display: flex; gap: 10px; padding: 8px 0; border-top: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }}; }
  .summary { margin: 0; overflow-wrap: anywhere; }
  .when { font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
  .link { border: 0; background: none; padding: 0; text-align: left; cursor: pointer; color: inherit; font: inherit; }
  .link:hover .summary { text-decoration: underline; }
`;

export default function ActivityPanel({ boardId, onClose, onOpenCard }) {
  const dispatch = useDispatch();
  const activity = useSelector(selectActivity);

  useEffect(function load() {
    dispatch(fetchActivity({ boardId, page: 1 }));
  }, [dispatch, boardId]);

  useEffect(function escapeCloses() {
    function handle(event) { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose(); }
    document.addEventListener('keydown', handle);
    return function stop() { document.removeEventListener('keydown', handle); };
  }, [onClose]);

  return (
    <Panel aria-labelledby="activity-heading">
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <h2 id="activity-heading">Activity</h2>
        <Button $variant="ghost" $size="sm" onClick={onClose} aria-label="Close activity">✕</Button>
      </div>
      {activity.status === 'loading' && activity.items.length === 0 && <Spinner label="Loading activity…" />}
      {activity.status === 'failed' && <p role="alert">Activity could not be loaded.</p>}
      {activity.status === 'succeeded' && activity.items.length === 0 && <p>Nothing has happened on this board yet.</p>}
      <ol>
        {activity.items.map(function row(item) {
          const content = (
            <>
              <p className="summary">{item.summary}</p>
              <time className="when" dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>{timeAgo(item.createdAt)}</time>
            </>
          );
          return (
            <li key={item.id}>
              <Avatar name={item.actorName} size={28} title="" />
              <div>
                {item.card && !item.type.endsWith('deleted')
                  ? <button type="button" className="link" onClick={function open() { onOpenCard(item.card); }}>{content}</button>
                  : content}
              </div>
            </li>
          );
        })}
      </ol>
      {activity.hasMore && (
        <Button $variant="secondary" $size="sm" disabled={activity.status === 'loading'} onClick={function more() { dispatch(fetchActivity({ boardId, page: activity.page + 1 })); }}>
          Show older activity
        </Button>
      )}
    </Panel>
  );
}
