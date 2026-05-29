import React, { createContext, useContext, useState, ReactNode } from 'react';
import Snackbar from '../components/common/Snackbar';

interface SnackbarContextType {
  success: (message: string, duration?: number) => void;
  error: (message: string, duration?: number) => void;
  info: (message: string, duration?: number) => void;
}

const SnackbarContext = createContext<SnackbarContextType | undefined>(undefined);

export const useSnackbar = () => {
  const context = useContext(SnackbarContext);
  if (!context) {
    throw new Error('useSnackbar must be used within SnackbarProvider');
  }
  return context;
};

interface SnackbarProviderProps {
  children: ReactNode;
}

export const SnackbarProvider: React.FC<SnackbarProviderProps> = ({ children }) => {
  const [snackbars, setSnackbars] = useState<Array<{ id: number; message: string; type: string; duration: number }>>([]);

  const showSnackbar = (message: string, type: string = 'info', duration: number = 4000) => {
    const id = Date.now() + Math.random();
    setSnackbars(prev => [...prev, { id, message, type, duration }]);
  };

  const removeSnackbar = (id: number) => {
    setSnackbars(prev => prev.filter(snackbar => snackbar.id !== id));
  };

  const success = (message: string, duration?: number) => showSnackbar(message, 'success', duration);
  const error = (message: string, duration?: number) => showSnackbar(message, 'error', duration);
  const info = (message: string, duration?: number) => showSnackbar(message, 'info', duration);

  return (
    <SnackbarContext.Provider value={{ success, error, info }}>
      {children}
      <div className="fixed top-4 right-4 z-[3000] flex flex-col gap-3 pointer-events-none">
        {snackbars.map((snackbar) => (
          <div
            key={snackbar.id}
            className="pointer-events-auto"
          >
            <Snackbar
              message={snackbar.message}
              type={snackbar.type}
              duration={snackbar.duration}
              onClose={() => removeSnackbar(snackbar.id)}
            />
          </div>
        ))}
      </div>
    </SnackbarContext.Provider>
  );
};

