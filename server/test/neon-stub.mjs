// Used only by the isolated integration test child process, never by the live API.
const originalFetch=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
 if(String(input).startsWith(process.env.NEON_AUTH_URL)) {
  const body=JSON.parse(options.body);
  if(String(input).endsWith('/email-otp/send-verification-otp'))return new Response(JSON.stringify({success:true}),{status:200});
  if(String(input).endsWith('/sign-in/email-otp')&&body.otp==='123456')return new Response(JSON.stringify({token:'test-upstream-session',user:{id:process.env.OTP_TEST_USER_ID,email:process.env.OTP_TEST_EMAIL}}),{status:200});
  return new Response(JSON.stringify({code:'INVALID_OTP'}),{status:400});
 }
 return originalFetch(input,options);
};
