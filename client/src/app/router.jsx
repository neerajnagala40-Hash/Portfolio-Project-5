import { lazy } from 'react';
import { createBrowserRouter, useSearchParams } from 'react-router-dom';
import App from './App.jsx';
import RequireAuth, { RedirectIfAuthenticated } from './RequireAuth.jsx';
import { safeNext } from '../lib/navigation.js';

// React.lazy: each page's code is its own file, downloaded when first
// visited. The landing and login pages stay small; the board page (the
// biggest) only loads for people who open a board.
const LandingPage = lazy(function load() { return import('../features/auth/LandingPage.jsx'); });
const LoginPage = lazy(function load() { return import('../features/auth/LoginPage.jsx'); });
const RegisterPage = lazy(function load() { return import('../features/auth/RegisterPage.jsx'); });
const WorkspacesPage = lazy(function load() { return import('../features/workspaces/WorkspacesPage.jsx'); });
const WorkspacePage = lazy(function load() { return import('../features/workspaces/WorkspacePage.jsx'); });
const InvitePage = lazy(function load() { return import('../features/workspaces/InvitePage.jsx'); });
const BoardPage = lazy(function load() { return import('../features/boards/BoardPage.jsx'); });
const UrgentPage = lazy(function load() { return import('../features/urgent/UrgentPage.jsx'); });
const NotFoundPage = lazy(function load() { return import('./NotFoundPage.jsx'); });

function protect(element) {
  return <RequireAuth>{element}</RequireAuth>;
}

function GuestOnly({ children }) {
  const [params] = useSearchParams();
  return <RedirectIfAuthenticated to={safeNext(params.get('next'))}>{children}</RedirectIfAuthenticated>;
}

export const routes = [
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <RedirectIfAuthenticated><LandingPage /></RedirectIfAuthenticated> },
      { path: 'login', element: <GuestOnly><LoginPage /></GuestOnly> },
      { path: 'register', element: <GuestOnly><RegisterPage /></GuestOnly> },
      // Public: shows the invite before the person has an account.
      { path: 'invite', element: <InvitePage /> },
      { path: 'workspaces', element: protect(<WorkspacesPage />) },
      { path: 'workspaces/:workspaceId', element: protect(<WorkspacePage />) },
      { path: 'boards/:boardId', element: protect(<BoardPage />) },
      { path: 'me/urgent', element: protect(<UrgentPage />) },
      { path: '*', element: <NotFoundPage /> }
    ]
  }
];

export function createRouter() {
  return createBrowserRouter(routes);
}
