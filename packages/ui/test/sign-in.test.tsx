import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SignInScreen } from '@ingot-ledger/ui';

describe('SignInScreen', () => {
  it('offers sign-in with the Ingot account, with the logo, and no password field', () => {
    const html = renderToStaticMarkup(<SignInScreen onSignIn={() => undefined} />);
    expect(html).toContain('Sign in with Ingot');
    expect(html).toContain('aria-label="Ingot Ledger"');
    expect(html).not.toMatch(/type="password"|<input/);
    expect(html).not.toContain('disabled');
  });
  it('waits for the browser while busy', () => {
    const html = renderToStaticMarkup(<SignInScreen busy onSignIn={() => undefined} />);
    expect(html).toContain('Waiting for your browser');
    expect(html).toContain('disabled');
  });
  it('shows a failed attempt as an alert', () => {
    expect(renderToStaticMarkup(<SignInScreen error="Sign-in was cancelled." onSignIn={() => undefined} />)).toContain('role="alert"');
  });
});
