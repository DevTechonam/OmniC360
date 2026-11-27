import { useState,type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound,ShieldCheck } from 'lucide-react';
import { Brand,ErrorBanner } from '../components/omni/common';
import { omni } from '../queries/omni';

export default function VerifyAccount(){
 const [token]=useState(()=>window.location.hash.slice(1));
 const [mismatch,setMismatch]=useState(false);
 const verify=useMutation(omni.verifyInvitation);
 const valid=/^[a-zA-Z0-9_-]{43}$/.test(token);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const f=new FormData(e.currentTarget),password=String(f.get('password'));
  if(password!==f.get('confirm')){setMismatch(true);return;}
  setMismatch(false);
  try{await verify.mutateAsync({token,password});window.history.replaceState(null,'',window.location.pathname);}catch{/* shown inline */}
 }
 return <main className="login"><aside><Brand/><div className="pitch"><span className="eyebrow">STAFF INVITATION</span><h1>Set up your workspace account.</h1><p>Verify your invitation and choose a password to activate your staff access.</p></div><div className="login-foot"><ShieldCheck size={17}/> Role-based access · Dev, QA, and Prod</div></aside>
  <div className="login-body"><form onSubmit={submit}><div className="login-icon"><KeyRound size={25}/></div>
   <h2>{verify.isSuccess?'Account verified':'Verify your account'}</h2>
   {verify.isSuccess?<><p>Your account is now active. Sign in with your invited email and new password.</p><a className="primary" href="/">Go to sign in</a></>:!valid?<><p>This verification link is missing or invalid. Ask your administrator for a new one.</p><a className="secondary" href="/">Back to sign in</a></>:<>
    <p>Choose a password of at least 12 characters.</p><ErrorBanner error={verify.error}/>{mismatch&&<p role="alert">Passwords don’t match.</p>}
    <label>New password<input name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required/></label>
    <label>Confirm password<input name="confirm" type="password" minLength={12} maxLength={128} autoComplete="new-password" required/></label>
    <button className="primary" disabled={verify.isPending}>{verify.isPending?'Verifying…':'Verify and activate'}</button>
   </>}
  </form></div></main>;
}
