'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useSocketTelemetry, type LiveTelemetryState } from '@/hooks/useSocketTelemetry';

const TelemetryContext = createContext<LiveTelemetryState | null>(null);

function TelemetryBridge({ children }: { children: ReactNode }) {
  const telemetry = useSocketTelemetry();
  return (
    <TelemetryContext.Provider value={telemetry}>{children}</TelemetryContext.Provider>
  );
}

export function useLiveTelemetry(): LiveTelemetryState {
  const ctx = useContext(TelemetryContext);
  if (!ctx) {
    throw new Error('useLiveTelemetry must be used within Providers');
  }
  return ctx;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 3_000,
            retry: 1,
          },
        },
      }),
  );

  useEffect(() => {
    const saved = window.localStorage.getItem('cg-theme');
    if (saved === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
        <TelemetryBridge>{children}</TelemetryBridge>
        <Toaster position="bottom-right" richColors closeButton />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
