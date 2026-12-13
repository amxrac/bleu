import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import './styles/tokens.css';
import './styles/base.css';
import { Layout } from './components/Layout';
import { Screener } from './pages/Screener';
import { HowItWorks } from './pages/HowItWorks';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Screener />} />
          <Route path="how-it-works" element={<HowItWorks />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
