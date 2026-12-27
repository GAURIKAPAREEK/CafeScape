import { BrowserRouter } from 'react-router-dom';
import { ErrorBoundary, ToastProvider } from '@/components/ui';
import { AuthProvider } from '@/context/AuthContext';
import { CompareProvider } from '@/context/CompareContext';
import { FavouritesProvider } from '@/context/FavouritesContext';
import { AppRoutes } from '@/routes/AppRoutes';

export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <FavouritesProvider>
            <CompareProvider>
              <ToastProvider>
                <AppRoutes />
              </ToastProvider>
            </CompareProvider>
          </FavouritesProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
