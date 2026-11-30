export async function neonOtp(path, body, fetcher = fetch) {
 const response = await fetcher(process.env.NEON_AUTH_URL.replace(/\/$/,'') + path, {
  method:'POST', headers:{'Content-Type':'application/json',Origin:process.env.NEON_AUTH_ORIGIN || 'http://localhost:3001'},
  body:JSON.stringify(body),signal:AbortSignal.timeout(20000)
 });
 const data=await response.json();
 if(!response.ok) {
  const error=Object.assign(new Error(path.includes('send-verification')?'Could not send your code. Please wait and try again.':'The code is incorrect or expired. Please try again or request a new code.'),{status:response.status===429?429:400});
  throw error;
 }
 return data;
}
