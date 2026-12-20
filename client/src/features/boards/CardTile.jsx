import { memo } from 'react';
import styled from 'styled-components';
import classNames from 'classnames';
import Avatar from '../../components/Avatar.jsx';
import { dueStatus, formatDue } from '../../lib/dates.js';
import { labelColors, priorityColors } from '../../theme/theme.js';

const Tile = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 8px;
  box-shadow: ${function shadow(p) { return p.theme.shadow.card; }};
  cursor: pointer;
  &:hover { border-color: ${function hover(p) { return p.theme.colors.border; }}; }
  &.is-done .title { text-decoration: line-through; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
  &.is-pending { opacity: 0.7; }
  .title { display: block; font-weight: 600; margin: 4px 0 8px; overflow-wrap: anywhere; }
`;

const Labels = styled.span`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
`;

const Chip = styled.span`
  display: inline-block;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  background: ${function bg(p) { return p.$pair.bg; }};
  color: ${function fg(p) { return p.$pair.fg; }};
`;

const Meta = styled.span`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  font-size: 13px;
  color: ${function muted(p) { return p.theme.colors.textMuted; }};
`;

const People = styled.span`
  display: flex;
  margin-left: auto;
  & > * + * { margin-left: -6px; }
`;

// Reuses colour pairs already checked by the contrast test.
export const DUE_PAIRS = {
  overdue: labelColors.red,
  today: labelColors.yellow,
  soon: labelColors.yellow,
  later: priorityColors.low,
  done: labelColors.green
};
export const DUE_WORDS = { overdue: 'Overdue', today: 'Due today', soon: 'Due', later: 'Due', done: 'Done' };

// Everything a card shows on the board, with words next to every colour
// (overdue, priority) so colour is never the only signal.
// React.memo: a board can show hundreds of tiles; a tile re-renders only
// when its own card (or the member lookup) changes.
function CardTile({ card, memberMap, pending, onOpen, onKeyDown }) {
  const status = dueStatus(card);
  const checklistDone = card.checklist.filter(function isDone(item) { return item.done; }).length;
  const assignees = card.assignees.map(function lookup(id) { return memberMap.get(id); }).filter(Boolean);
  const description = [
    card.priority !== 'medium' ? `${card.priority} priority` : null,
    status ? `${DUE_WORDS[status]} ${formatDue(card.dueDate)}` : null,
    assignees.length ? `assigned to ${assignees.map(function name(u) { return u.name; }).join(', ')}` : null
  ].filter(Boolean).join(', ');

  return (
    <Tile
      className={classNames({ 'is-done': card.done, 'is-pending': pending })}
      data-card-id={card.id}
      onClick={function open() { onOpen(card.id); }}
      onKeyDown={function keys(event) { onKeyDown(event, card); }}
      aria-describedby={`card-hint`}
      aria-label={`${card.title}${card.done ? ' (done)' : ''}${description ? `. ${description}` : ''}`}
    >
      {card.labels.length > 0 && (
        <Labels>
          {card.labels.map(function label(item, i) {
            return <Chip key={i} $pair={labelColors[item.color]}>{item.name || '\u00a0\u00a0\u00a0'}</Chip>;
          })}
        </Labels>
      )}
      <span className="title">{card.title}</span>
      <Meta>
        {card.priority !== 'medium' && <Chip $pair={priorityColors[card.priority]}>{card.priority[0].toUpperCase() + card.priority.slice(1)}</Chip>}
        {status && <Chip $pair={DUE_PAIRS[status]}>{DUE_WORDS[status]} {formatDue(card.dueDate)}</Chip>}
        {card.checklist.length > 0 && <span>☑ {checklistDone}/{card.checklist.length}</span>}
        {card.commentCount > 0 && <span>💬 {card.commentCount}</span>}
        {card.attachments.length > 0 && <span>📎 {card.attachments.length}</span>}
        {assignees.length > 0 && (
          <People>
            {assignees.slice(0, 3).map(function avatar(user) { return <Avatar key={user.id} name={user.name} size={24} />; })}
          </People>
        )}
      </Meta>
    </Tile>
  );
}

export default memo(CardTile);
