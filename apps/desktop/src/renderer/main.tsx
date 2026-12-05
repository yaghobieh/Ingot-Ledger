import { createRoot } from 'react-dom/client';
import { SignInScreen } from '@ingot-ledger/ui';
import '@ingot-ledger/ui/styles.css';
import { PRODUCT } from '@ingot-ledger/core';
import { useAuth } from './useAuth';

function App() {
  const auth = useAuth(window.ledger);
  if (!auth.state) return null;
  if (!auth.state.signedIn) return <SignInScreen busy={auth.busy} error={auth.error} onSignIn={auth.signIn} />;
  // The screens arrive in IDEA-1423; until then a signed-in window shows who is signed in.
  return (
    <main style={{ padding: 48 }}>
      <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600, letterSpacing: '-0.025em' }}>{PRODUCT.name}</h1>
      <p style={{ color: 'var(--muted)' }}>Signed in as {auth.state.account ?? 'your Ingot account'}.</p>
      <button type="button" className="lg-button" onClick={auth.signOut}>Sign out</button>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
