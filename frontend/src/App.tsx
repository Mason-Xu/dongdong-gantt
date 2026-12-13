import React from 'react';
import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { MainWorkspacePage } from './pages/MainWorkspacePage';
import { m3Theme } from './theme/m3Theme';

const RootRouter: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <Box sx={{ height: '100vh', display: 'grid', placeItems: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }
  return user ? <MainWorkspacePage /> : <AuthPage />;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider theme={m3Theme}>
      <CssBaseline />
      <AuthProvider>
        <RootRouter />
      </AuthProvider>
    </ThemeProvider>
  );
};
