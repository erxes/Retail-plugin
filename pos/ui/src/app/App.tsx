import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'erxes-ui';
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router';
import { i18n } from '@/i18n/i18n';
import { queryClient } from '@/lib/queryClient';
import { AppRoutes } from './routes';

/** The till: its pages and what they all stand on. */
export const App = () => (
  <I18nextProvider i18n={i18n}>
    <QueryClientProvider client={queryClient}>
      <LazyMotion features={domAnimation} strict>
        <MotionConfig reducedMotion="user">
          {/* Before the pages: a toast they raise as they open is lost unless this one listens. */}
          <Toaster />
          <BrowserRouter>
            <NuqsAdapter>
              <AppRoutes />
            </NuqsAdapter>
          </BrowserRouter>
        </MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  </I18nextProvider>
);
