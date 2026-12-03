// Punto de entrada de React.

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App as AntdApp, ConfigProvider, theme } from 'antd';
import 'antd/dist/reset.css';
import './index.css';
import './utils/monacoSetup';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: '#4c8dff',
          colorBgBase: '#0b0c0f',
          colorBgContainer: '#16171b',
          colorBgElevated: '#1b1d22',
          colorTextBase: '#e8eaed',
          colorBorder: '#2a2d35',
          colorError: '#ef4444',
          colorSuccess: '#22c55e',
          colorWarning: '#eab308',
          borderRadius: 8,
          fontFamily:
            "Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        },
      }}
    >
      <AntdApp>
        <App />
      </AntdApp>
    </ConfigProvider>
  </StrictMode>
);
