import { useActionState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import Dialog from '../../components/Dialog.jsx';
import Field from '../../components/Field.jsx';
import Button from '../../components/Button.jsx';
import Alert from '../../components/Alert.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { fieldErrors } from '../../api/http.js';
import { boardColors } from '../../theme/theme.js';
import { updateBoard, deleteBoard } from './boardsSlice.js';

export default function BoardSettings({ board, canDelete, onClose, workspaceId }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmDialog, confirm] = useConfirm();

  const [state, action] = useActionState(async function submitSettings(previous, formData) {
    const changes = { title: String(formData.get('title') || ''), description: String(formData.get('description') || ''), color: String(formData.get('color')) };
    try {
      await dispatch(updateBoard({ boardId: board.id, ...changes })).unwrap();
      toast.show('Board saved');
      onClose();
      return { fields: {}, error: null };
    } catch (problem) {
      return { fields: fieldErrors(problem), error: problem.message };
    }
  }, { fields: {}, error: null });

  async function handleDelete() {
    const ok = await confirm({ title: `Delete "${board.title}"?`, message: 'Every list, card, comment and file on it is deleted for everyone. This can\'t be undone.', confirmLabel: 'Delete board', danger: true });
    if (!ok) return;
    try {
      await dispatch(deleteBoard(board)).unwrap();
      toast.show(`"${board.title}" was deleted`, 'info');
      navigate(`/workspaces/${workspaceId}`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  return (
    <Dialog open title="Board settings" onClose={onClose} labelledBy="board-settings-title">
      {confirmDialog}
      {state.error && !Object.keys(state.fields).length && <Alert tone="error">{state.error}</Alert>}
      <form action={action} noValidate>
        <Field label="Title" name="title" required maxLength={80} defaultValue={board.title} error={state.fields.title} />
        <Field label="Description" name="description" as="textarea" maxLength={500} defaultValue={board.description} error={state.fields.description} />
        <Field label="Colour" name="color" as="select" defaultValue={board.color}>
          {Object.keys(boardColors).map(function option(name) { return <option key={name} value={name}>{name[0].toUpperCase() + name.slice(1)}</option>; })}
        </Field>
        <SubmitButton>Save</SubmitButton>
      </form>
      {canDelete && (
        <>
          <hr style={{ margin: '24px 0', border: 0, borderTop: '1px solid #d2d6dc' }} />
          <Button $variant="danger" onClick={handleDelete}>Delete board</Button>
        </>
      )}
    </Dialog>
  );
}
