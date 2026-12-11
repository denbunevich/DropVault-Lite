import { Navigate, Outlet, type RouteObject } from 'react-router-dom';
import { AuthProvider } from './auth/AuthProvider';
import { RequireAuth } from './components/RequireAuth';
import { CheckoutResultPage } from './pages/CheckoutResultPage';
import { LoginPage } from './pages/LoginPage';
import { OffersPage } from './pages/OffersPage';
import { PurchasesPage } from './pages/PurchasesPage';

function RootLayout() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: '/offers', element: <OffersPage /> },
          { path: '/purchases', element: <PurchasesPage /> },
          { path: '/checkout/result', element: <CheckoutResultPage /> },
        ],
      },
      { path: '*', element: <Navigate to="/offers" replace /> },
    ],
  },
];
