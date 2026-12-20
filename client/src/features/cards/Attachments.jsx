import { useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { http, describeError } from '../../api/http.js';
import { LIMITS } from '../../lib/card-fields.js';
import { uploadAttachment, deleteAttachment } from '../boards/boardSlice.js';

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.txt,application/pdf,image/png,image/jpeg,text/plain';

const Files = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0 0 8px;
  li { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-top: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }}; }
  .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .size { font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Attachments({ card, canEdit }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [confirmDialog, confirm] = useConfirm();
  const [uploading, setUploading] = useState(false);
  const input = useRef(null);

  async function upload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    // Checked here for a quick answer; the server checks again (size and
    // the file's real type from its first bytes), which is what counts.
    if (file.size > LIMITS.attachmentBytes) {
      toast.show(`"${file.name}" is larger than ${formatBytes(LIMITS.attachmentBytes)}.`, 'error');
      return;
    }
    setUploading(true);
    try {
      await dispatch(uploadAttachment({ cardId: card.id, file })).unwrap();
      toast.show(`Uploaded "${file.name}"`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    } finally {
      setUploading(false);
    }
  }

  // Downloaded through Axios (so the access token is sent) into a Blob,
  // then saved with a temporary link. A plain <a href> couldn't carry the
  // token, which is kept in memory, not in a cookie.
  async function download(file) {
    try {
      const response = await http.get(`/cards/${card.id}/attachments/${file.id}`, { responseType: 'blob', timeout: 60_000 });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function release() { URL.revokeObjectURL(url); }, 10_000);
    } catch (problem) {
      toast.show(`Download failed: ${describeError(problem)}`, 'error');
    }
  }

  async function remove(file) {
    const ok = await confirm({ title: `Delete "${file.filename}"?`, message: 'The file is removed for everyone.', confirmLabel: 'Delete file', danger: true });
    if (!ok) return;
    try {
      await dispatch(deleteAttachment({ cardId: card.id, attachmentId: file.id })).unwrap();
      toast.show('File deleted', 'info');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  if (!canEdit && card.attachments.length === 0) return null;

  return (
    <section aria-labelledby="files-heading">
      {confirmDialog}
      <h3 id="files-heading">Files {card.attachments.length > 0 && `(${card.attachments.length}/${LIMITS.attachments})`}</h3>
      <Files>
        {card.attachments.map(function file(entry) {
          return (
            <li key={entry.id}>
              <span className="name">{entry.filename} <span className="size">· {formatBytes(entry.size)}</span></span>
              <Button $variant="secondary" $size="sm" aria-label={`Download ${entry.filename}`} onClick={function get() { download(entry); }}>Download</Button>
              {canEdit && <Button $variant="ghost" $size="sm" aria-label={`Delete ${entry.filename}`} onClick={function del() { remove(entry); }}>✕</Button>}
            </li>
          );
        })}
      </Files>
      {canEdit && card.attachments.length < LIMITS.attachments && (
        <>
          <input ref={input} type="file" accept={ACCEPT} onChange={upload} hidden aria-hidden="true" tabIndex={-1} />
          <Button $variant="secondary" disabled={uploading} onClick={function pick() { input.current.click(); }}>{uploading ? 'Uploading…' : 'Attach a file'}</Button>
          <p style={{ fontSize: 14, margin: '6px 0 0' }}>PDF, PNG, JPEG or plain text, up to {formatBytes(LIMITS.attachmentBytes)}.</p>
        </>
      )}
    </section>
  );
}
