import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './styles.css';
import './admin-interactions.css';
import './pages/Sellers.css';
import './pages/Buyers.css';
import './admin-typography.css';
import './admin-login.css';
import './pages/BuyerManagement.css';
const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60000,
      retry: 1
    }
  }
});
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={client}><App /></QueryClientProvider></React.StrictMode>);
