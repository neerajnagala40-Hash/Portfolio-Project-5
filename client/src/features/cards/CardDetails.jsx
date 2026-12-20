import { useActionState, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Field, { Input, Select } from '../../components/Field.jsx';
import Button from '../../components/Button.jsx';
import Alert from '../../components/Alert.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import Avatar from '../../components/Avatar.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { fieldErrors } from '../../api/http.js';
import { LABEL_COLORS, LIMITS, PRIORITIES } from '../../lib/card-fields.js';
import { dueStatus, formatDue, toLocalInput } from '../../lib/dates.js';
import { labelColors, priorityColors } from '../../theme/theme.js';
import { DUE_PAIRS, DUE_WORDS } from '../boards/CardTile.jsx';
import { selectAssignableMembers, selectMemberMap, updateCard } from '../boards/boardSlice.js';
import { cardChanges } from './card-changes.js';

const Chip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 700;
  background: ${function bg(p) { return p.$pair.bg; }};
  color: ${function fg(p) { return p.$pair.fg; }};
  button { border: 0; background: transparent; color: inherit; cursor: pointer; font-size: 14px; padding: 0 2px; }
`;

const Wrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
`;

const People = styled.fieldset`
  border: 0;
  padding: 0;
  margin: 0 0 16px;
  legend { font-weight: 600; margin-bottom: 6px; }
  label { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
`;

function ReadOnly({ card, memberMap }) {
  const status = dueStatus(card);
  const assignees = card.assignees.map(function lookup(id) { return memberMap.get(id); }).filter(Boolean);
  return (
    <section>
      <Wrap style={{ marginBottom: 12 }}>
        <Chip $pair={priorityColors[card.priority]}>Priority: {card.priority}</Chip>
        {status && <Chip $pair={DUE_PAIRS[status]}>{DUE_WORDS[status]} {formatDue(card.dueDate)}</Chip>}
        {card.labels.map(function label(item, i) { return <Chip key={i} $pair={labelColors[item.color]}>{item.name || item.color}</Chip>; })}
      </Wrap>
      {assignees.length > 0 && <p>Assigned to {assignees.map(function name(u) { return u.name; }).join(', ')}</p>}
      <h3>Description</h3>
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{card.description || 'No description.'}</p>
    </section>
  );
}

export default function CardDetails({ card, canEdit }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const members = useSelector(selectAssignableMembers);
  const memberMap = useSelector(selectMemberMap);
  // Labels are edited as a list before saving, so they live in state; the
  // other fields are plain form inputs read from FormData on submit.
  const [labels, setLabels] = useState(card.labels);
  const [labelName, setLabelName] = useState('');
  const [labelColor, setLabelColor] = useState('blue');

  const [state, action] = useActionState(async function save(previous, formData) {
    const values = {
      title: String(formData.get('title') || ''),
      description: String(formData.get('description') || ''),
      priority: String(formData.get('priority')),
      dueDate: String(formData.get('dueDate') || ''),
      assignees: formData.getAll('assignees').map(String),
      labels
    };
    if (!values.title.trim()) return { fields: { title: 'Give the card a title' }, error: null, formKey: previous.formKey };
    const changes = cardChanges(card, values);
    if (!Object.keys(changes).length) return { fields: {}, error: null, saved: 'Nothing to save', formKey: previous.formKey };
    try {
      const result = await dispatch(updateCard({ cardId: card.id, ...changes })).unwrap();
      toast.show('Card saved');
      // React 19 resets a form after its action; a new key re-creates it
      // from the saved card, so selects and checkboxes show the saved values.
      return { fields: {}, error: null, saved: 'Saved', formKey: result.card.version };
    } catch (problem) {
      return { fields: fieldErrors(problem), error: problem.message, formKey: previous.formKey };
    }
  }, { fields: {}, error: null });

  if (!canEdit) return <ReadOnly card={card} memberMap={memberMap} />;

  function addLabel() {
    if (labels.length >= LIMITS.labels) return;
    setLabels(labels.concat({ name: labelName.trim().slice(0, LIMITS.labelName), color: labelColor }));
    setLabelName('');
  }

  return (
    <section>
      {state.error && !Object.keys(state.fields).length && <Alert tone="error">{state.error}</Alert>}
      <form action={action} noValidate key={state.formKey}>
        <Field label="Title" name="title" required maxLength={LIMITS.titleMax} defaultValue={card.title} error={state.fields.title} />
        <Field label="Description" name="description" as="textarea" rows={5} maxLength={LIMITS.descriptionMax} defaultValue={card.description} error={state.fields.description} />
        <Wrap style={{ gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 160px' }}>
            <Field label="Priority" name="priority" as="select" defaultValue={card.priority}>
              {PRIORITIES.map(function option(p) { return <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>; })}
            </Field>
          </div>
          <div style={{ flex: '1 1 200px' }}>
            <Field label="Due date" name="dueDate" type="datetime-local" defaultValue={toLocalInput(card.dueDate)} hint="Leave empty for no due date" error={state.fields.dueDate} />
          </div>
        </Wrap>
        <People>
          <legend>Assignees</legend>
          {members.length === 0 && <p>No one can be assigned yet.</p>}
          {members.map(function person(member) {
            return (
              <label key={member.user.id}>
                <input type="checkbox" name="assignees" value={member.user.id} defaultChecked={card.assignees.includes(member.user.id)} />
                <Avatar name={member.user.name} size={24} title="" />
                {member.user.name}
              </label>
            );
          })}
          {state.fields.assignees && <p role="alert" style={{ color: '#b91c1c' }}>{state.fields.assignees}</p>}
        </People>
        <People as="div" role="group" aria-labelledby="labels-heading">
          <p id="labels-heading" style={{ fontWeight: 600, margin: '0 0 6px' }}>Labels</p>
          <Wrap style={{ marginBottom: 8 }}>
            {labels.length === 0 && <span>No labels.</span>}
            {labels.map(function label(item, i) {
              return (
                <Chip key={i} $pair={labelColors[item.color]}>
                  {item.name || item.color}
                  <button type="button" aria-label={`Remove label ${item.name || item.color}`} onClick={function remove() { setLabels(labels.filter(function keep(_, j) { return j !== i; })); }}>✕</button>
                </Chip>
              );
            })}
          </Wrap>
          {labels.length < LIMITS.labels && (
            <Wrap>
              <Input aria-label="New label name" placeholder="Label name (optional)" value={labelName} maxLength={LIMITS.labelName}
                onChange={function type(event) { setLabelName(event.target.value); }}
                onKeyDown={function enter(event) { if (event.key === 'Enter') { event.preventDefault(); addLabel(); } }}
                style={{ flex: '1 1 140px', width: 'auto' }} />
              <Select aria-label="New label colour" value={labelColor} onChange={function choose(event) { setLabelColor(event.target.value); }} style={{ width: 'auto' }}>
                {LABEL_COLORS.map(function option(c) { return <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>; })}
              </Select>
              <Button type="button" $variant="secondary" $size="sm" onClick={addLabel}>Add label</Button>
            </Wrap>
          )}
          {state.fields.labels && <p role="alert" style={{ color: '#b91c1c' }}>{state.fields.labels}</p>}
        </People>
        <Wrap>
          <SubmitButton pendingText="Saving…">Save changes</SubmitButton>
          {state.saved && <span role="status">{state.saved}</span>}
        </Wrap>
      </form>
    </section>
  );
}
