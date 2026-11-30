export function authError(data, registering) {
 const code=data?.code;
 const messages={
  MISSING_ORIGIN:'Account service configuration error. Please contact support.',
  INVALID_ORIGIN:'Account service origin is not authorized. Please contact support.',
  USER_ALREADY_EXISTS:'This email already has an account. Please sign in.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:'This email already has an account. Please sign in.',
  EMAIL_NOT_VERIFIED:'Please verify your email before signing in.',
  INVALID_EMAIL_OR_PASSWORD:'Incorrect email or password.',
  PASSWORD_TOO_SHORT:'Use a password with at least 8 characters.',
  PASSWORD_TOO_LONG:'This password is too long. Please use a shorter password.',
  SIGNUP_DISABLED:'New account registration is currently disabled.',
 };
 if(messages[code])return messages[code];
 if(code==='VALIDATION_ERROR')return 'Check your name, email address and password.';
 return registering?'Could not create your account. Please try again.':'Could not sign in. Please try again.';
}
