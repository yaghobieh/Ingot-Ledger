import { describe, expect, it } from 'vitest';
import { signInMessage } from '../src/renderer/useAuth';

describe('signInMessage', () => {
  it.each([
    [new Error("Error invoking remote method 'auth:sign-in': access_denied"), 'Sign-in was cancelled.'],
    [new Error('Sign-in timed out'), 'Sign-in took too long. Try again.'],
    [new Error('token_500'), 'Sign-in did not finish. Try again.'],
    ['boom', 'Sign-in did not finish. Try again.'],
  ])('%s', (error, text) => expect(signInMessage(error)).toBe(text));
});
