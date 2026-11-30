const response=await fetch('http://127.0.0.1:3001/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'invalid',password:'Diagnostic-only-123',name:'Diagnostic',role:'customer'}),signal:AbortSignal.timeout(20000)});
const data=await response.json();
if(response.status!==400||data.error!=='Check your name, email address and password.')throw new Error('Registration validation check failed');
console.log('Registration reaches Neon validation successfully; invalid account was not created.');
