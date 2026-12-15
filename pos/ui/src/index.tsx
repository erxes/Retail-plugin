import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getDefaultStore } from 'jotai';
import { queryClientAtom } from 'jotai-tanstack-query';
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { Toaster } from 'erxes-ui';
import { BrowserRouter } from 'react-router';
import { AppRoutes } from './app/routes';
import { i18n } from './i18n/i18n';

const queryClient = new QueryClient();

getDefaultStore().set(queryClientAtom, queryClient);

const root = document.getElementById('root');

if (!root) throw new Error('index.html has no #root');

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <LazyMotion features={domAnimation} strict>
          <MotionConfig reducedMotion="user">
            <BrowserRouter>
              <NuqsAdapter>
                <AppRoutes />
              </NuqsAdapter>
            </BrowserRouter>
            <Toaster />
          </MotionConfig>
        </LazyMotion>
      </QueryClientProvider>
    </I18nextProvider>
  </StrictMode>,
);
