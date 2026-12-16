const AUTH_ERROR_MESSAGES = {
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/user-disabled': 'This account has been disabled. Please contact support.',
  'auth/user-not-found': 'No account found with that email address.',
  'auth/wrong-password': 'Incorrect email or password. Please try again.',
  'auth/invalid-credential': 'Invalid email or password. Please check your credentials and try again.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
  'auth/weak-password': 'Password is too weak. Use at least 6 characters with a mix of letters and numbers.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled in Firebase Authentication.',
  'auth/popup-closed-by-user': 'Google sign-in was cancelled before completing.',
  'auth/cancelled-popup-request': 'Sign-in popup was superseded by another request. Please try again.',
  'auth/popup-blocked': 'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.',
  'auth/network-request-failed': 'Network error. Please check your internet connection and try again.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment before trying again.',
  'auth/requires-recent-login': 'Please sign in again to complete this action.',
  'auth/unauthorized-domain': 'This domain is not authorized in Firebase Authentication. Add it under Firebase Console > Authentication > Settings > Authorized domains.',
  'auth/account-exists-with-different-credential': 'An account already exists with the same email using a different sign-in method.'
};

export function getFirebaseAuthErrorMessage(error, fallback = 'Authentication failed. Please try again.') {
  if (!error) return fallback;
  const code = typeof error === 'object' ? error.code : null;
  if (code && AUTH_ERROR_MESSAGES[code]) {
    return AUTH_ERROR_MESSAGES[code];
  }
  return fallback;
}
