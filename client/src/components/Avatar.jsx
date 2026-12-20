import { memo } from 'react';
import styled from 'styled-components';
import { initials, colorFor } from '../lib/people.js';

const Circle = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${function size(p) { return p.$size; }}px;
  height: ${function size(p) { return p.$size; }}px;
  border-radius: 50%;
  font-size: ${function font(p) { return Math.round(p.$size * 0.42); }}px;
  font-weight: 700;
  color: #ffffff;
  background: ${function bg(p) { return p.$color; }};
  border: 2px solid #ffffff;
  flex-shrink: 0;
`;

// React.memo: avatars appear on every card; they only re-render when the
// person changes, not whenever the board does.
function Avatar({ name = '?', size = 28, title }) {
  return (
    <Circle $size={size} $color={colorFor(name)} title={title || name} aria-hidden={title === '' ? true : undefined}>
      {initials(name)}
    </Circle>
  );
}

export default memo(Avatar);
