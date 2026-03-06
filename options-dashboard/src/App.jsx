import React, { useEffect, useState } from 'react';
import Dashboard from './Dashboard';
import StockStrategyPage from './pages/StockStrategyPage';
import LearningAnalyticsPage from './pages/LearningAnalyticsPage';
import NwePatternPage from './pages/NwePatternPage';
import ExpiryManagerPage from './pages/ExpiryManagerPage';
import IntelligencePage from './pages/IntelligencePage';
import AdminApiPanelPage from './pages/AdminApiPanelPage';

const getPageFromUrl = () => {
  const params = new URLSearchParams(window.location.search);
  const view = (params.get('view') || '').toLowerCase();
  if (view === 'learning') return 'learning';
  if (view === 'nwe') return 'nwe';
  if (view === 'expiry') return 'expiry';
  if (view === 'intelligence') return 'intelligence';
  if (view === 'adminapi') return 'adminapi';
  return 'index';
};

const App = () => {
  const [page, setPage] = useState(getPageFromUrl()); // 'index' | 'stock' | 'learning'

  useEffect(() => {
    const onPopState = () => setPage(getPageFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <>
      {page === 'index' && (
        <Dashboard onOpenStockStrategy={() => setPage('stock')} />
      )}
      {page === 'stock' && (
        <StockStrategyPage onBack={() => setPage('index')} />
      )}
      {page === 'learning' && (
        <LearningAnalyticsPage />
      )}
      {page === 'nwe' && (
        <NwePatternPage />
      )}
      {page === 'expiry' && (
        <ExpiryManagerPage />
      )}
      {page === 'intelligence' && (
        <IntelligencePage />
      )}
      {page === 'adminapi' && (
        <AdminApiPanelPage />
      )}
    </>
  );
};

export default App;
