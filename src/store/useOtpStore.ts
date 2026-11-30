import { create } from 'zustand';
type OtpResult = { token: string; profile: {name: string; email: string; businessName: string; profilePhoto: string} };
let resolveOtp: ((result: OtpResult) => void) | undefined;
let rejectOtp: ((error: Error) => void) | undefined;
export const useOtpStore = create<{challengeId: string; email: string; complete:(result: OtpResult)=>void; cancel:()=>void}>(set=>({
 challengeId:'',email:'',
 complete: result=>{const resolve=resolveOtp;resolveOtp=undefined;rejectOtp=undefined;set({challengeId:'',email:''});resolve?.(result);},
 cancel: ()=>{const reject=rejectOtp;resolveOtp=undefined;rejectOtp=undefined;set({challengeId:'',email:''});reject?.(new Error('Email verification cancelled. Sign in to request a new code.'));}
}));
export function requestEmailOtp(challengeId:string,email:string):Promise<OtpResult> {
 if(resolveOtp)useOtpStore.getState().cancel();
 return new Promise((resolve,reject)=>{resolveOtp=resolve;rejectOtp=reject;useOtpStore.setState({challengeId,email});});
}
