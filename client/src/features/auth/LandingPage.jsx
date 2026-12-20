import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { Page } from '../../components/Layout.jsx';
import useDocumentTitle from '../../lib/useDocumentTitle.js';

const Hero = styled.section`
  max-width: 760px;
  margin: 24px auto 40px;
  text-align: center;
  h1 { font-size: clamp(32px, 6vw, 48px); margin-bottom: 16px; }
  p { font-size: 18px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 24px;
  a {
    display: inline-flex; align-items: center; min-height: 44px; padding: 10px 20px;
    border-radius: 8px; font-weight: 700; text-decoration: none;
  }
  .primary { background: ${function bg(p) { return p.theme.colors.primary; }}; color: #ffffff; }
  .primary:hover { background: ${function hover(p) { return p.theme.colors.primaryHover; }}; color: #ffffff; }
  .secondary { border: 1px solid ${function border(p) { return p.theme.colors.border; }}; color: ${function text(p) { return p.theme.colors.text; }}; background: #ffffff; }
`;

const Features = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0 auto;
  max-width: 1000px;
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  li {
    background: #ffffff;
    border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
    border-radius: 12px;
    padding: 20px;
  }
  h2 { font-size: 18px; }
  p { margin: 0; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

const FEATURES = [
  ['Live for everyone', 'Cards created, moved or commented on appear instantly for everyone viewing the board, with who else is there.'],
  ['Roles that hold', 'Owners, members and viewers. Permissions are checked by the server, not just hidden in the page.'],
  ['Everything on a card', 'Assignees, labels, due dates, priority, checklists, comments and file attachments.'],
  ['Nothing slips', 'Your most urgent cards across every board in one list, and an email when a card you own is overdue.']
];

export default function LandingPage() {
  useDocumentTitle('');
  return (
    <Page>
      <Hero>
        <h1>Your team's tasks, in sync.</h1>
        <p>TaskSync is a real-time task board: workspaces for your team, boards of lists and cards, and changes that show up for everyone the moment they happen.</p>
        <Actions>
          <Link className="primary" to="/register">Create a free account</Link>
          <Link className="secondary" to="/login">Log in</Link>
        </Actions>
      </Hero>
      <Features>
        {FEATURES.map(function feature([title, text]) {
          return <li key={title}><h2>{title}</h2><p>{text}</p></li>;
        })}
      </Features>
    </Page>
  );
}
