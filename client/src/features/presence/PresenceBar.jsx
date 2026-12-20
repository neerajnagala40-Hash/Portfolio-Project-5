import { useSelector } from 'react-redux';
import styled from 'styled-components';
import Avatar from '../../components/Avatar.jsx';
import { selectConnection, selectPresentUsers } from './presenceSlice.js';

const Bar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  .people { display: flex; }
  .people > * { border: 2px solid #ffffff; border-radius: 50%; }
  .people > * + * { margin-left: -8px; }
  .status { padding: 2px 8px; border-radius: 999px; background: #fef3c7; color: #854d0e; font-weight: 700; }
`;

const SHOWN = 5;

// Who else has this board open (from Socket.io presence), and a clear
// notice when the live connection drops, so nobody thinks they're seeing
// live data when they aren't.
export default function PresenceBar({ boardId }) {
  const connection = useSelector(selectConnection);
  const users = useSelector(function pick(state) { return selectPresentUsers(state, boardId); });
  const names = users.map(function name(u) { return u.name; }).join(', ');

  return (
    <Bar>
      {connection === 'reconnecting' && <span className="status" role="status">Reconnecting… changes by others will appear when back online</span>}
      {users.length > 0 && (
        <>
          <span className="visually-hidden" role="status">{`Viewing now: ${names}`}</span>
          <span className="people" title={`Viewing now: ${names}`} aria-hidden="true">
            {users.slice(0, SHOWN).map(function avatar(user) { return <Avatar key={user.id} name={user.name} size={28} title="" />; })}
          </span>
          {users.length > SHOWN && <span aria-hidden="true">+{users.length - SHOWN}</span>}
        </>
      )}
    </Bar>
  );
}
