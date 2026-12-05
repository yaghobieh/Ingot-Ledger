import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SignInScreen } from '@ingot-ledger/ui';
import '@ingot-ledger/ui/styles.css';
import { Screens } from './Screens';
import { parseRoute } from './route';
import { useAuth } from './useAuth';
import { useTheme } from './useTheme';

const useRoute = () => {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parseRoute(hash);
};

function App() {
  // useTheme runs for the signed-out window too, so the sign-in screen follows the OS setting.
  const auth = useAuth(window.ledger);
  const route = useRoute();
  const { theme, setTheme } = useTheme();
  if (!auth.state) return null;
  if (!auth.state.signedIn) return <SignInScreen busy={auth.busy} error={auth.error} onSignIn={auth.signIn} />;
  return <Screens route={route} account={auth.state.account} onSignOut={auth.signOut} theme={theme} onTheme={setTheme} />;
}

createRoot(document.getElementById('root')!).render(<App />);
