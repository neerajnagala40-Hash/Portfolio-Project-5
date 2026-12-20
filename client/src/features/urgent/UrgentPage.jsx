import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import { Page, PageHeader, Muted } from '../../components/Layout.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Spinner from '../../components/Spinner.jsx';
import useDocumentTitle from '../../lib/useDocumentTitle.js';
import { dueStatus, formatDue } from '../../lib/dates.js';
import { priorityColors } from '../../theme/theme.js';
import { DUE_PAIRS, DUE_WORDS } from '../boards/CardTile.jsx';
import { fetchUrgent, selectUrgent } from './urgentSlice.js';

const List = styled.ol`
  list-style: none;
  padding: 0;
  margin: 16px 0;
  display: grid;
  gap: 8px;
`;

const Row = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 12px 16px;
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-left: 4px solid ${function accent(p) { return p.$overdue ? p.theme.colors.danger : p.theme.colors.borderSubtle; }};
  border-radius: 8px;
  .rank { font-weight: 700; min-width: 2ch; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
  .title { flex: 1 1 220px; font-weight: 600; overflow-wrap: anywhere; }
  .board { font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

const Chip = styled.span`
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  background: ${function bg(p) { return p.$pair.bg; }};
  color: ${function fg(p) { return p.$pair.fg; }};
`;

export default function UrgentPage() {
  const dispatch = useDispatch();
  const { items, meta, status, error } = useSelector(selectUrgent);
  useDocumentTitle('My urgent tasks');

  // Fetched on every visit: urgency changes with time, so a cached list
  // from an hour ago would be wrong.
  useEffect(function load() { dispatch(fetchUrgent(20)); }, [dispatch]);

  return (
    <Page>
      <PageHeader>
        <div>
          <h1>My urgent tasks</h1>
          <Muted>Your open cards from every board, most urgent first: overdue, then by due date, then by priority.</Muted>
        </div>
        <Button $variant="secondary" onClick={function refresh() { dispatch(fetchUrgent(20)); }} disabled={status === 'loading'}>Refresh</Button>
      </PageHeader>
      {meta && <p role="status">{meta.openAssigned} open card{meta.openAssigned === 1 ? '' : 's'} assigned to you{meta.overdue ? `, ${meta.overdue} overdue` : ''}.</p>}
      {status === 'loading' && items.length === 0 && <Spinner label="Ranking your cards…" />}
      {status === 'failed' && <Alert tone="error">{error ? error.message : 'Could not load your tasks.'}</Alert>}
      {status === 'succeeded' && items.length === 0 && <Alert tone="info">Nothing assigned to you is open. Enjoy the quiet.</Alert>}
      <List>
        {items.map(function row(entry) {
          const { card, board } = entry;
          const due = dueStatus(card);
          return (
            <Row key={card.id} $overdue={entry.overdue}>
              <span className="rank" aria-label={`Rank ${entry.rank}`}>{entry.rank}</span>
              <span className="title">
                <Link to={`/boards/${board.id}?card=${card.id}`}>{card.title}</Link>
                <span className="board"> · {board.title}</span>
              </span>
              <Chip $pair={priorityColors[card.priority]}>{card.priority[0].toUpperCase() + card.priority.slice(1)}</Chip>
              {due ? <Chip $pair={DUE_PAIRS[due]}>{DUE_WORDS[due]} {formatDue(card.dueDate)}</Chip> : <span className="board">No due date</span>}
            </Row>
          );
        })}
      </List>
    </Page>
  );
}
