import { createRoot } from 'react-dom/client';
import { PRODUCT } from '@ingot-ledger/core';

createRoot(document.getElementById('root')!).render(
  <main style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif', padding: 48, color: '#1D1D1F' }}>
    <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600, letterSpacing: '-0.025em' }}>{PRODUCT.name}</h1>
    <p style={{ color: '#6E6E73' }}>{PRODUCT.tagline}</p>
  </main>,
);
