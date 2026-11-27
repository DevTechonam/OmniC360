import { X } from 'lucide-react';
import type { ConversationTranscript } from '../../../api/database/schema';

const labels={customer:'Customer',bot:'Chatbot',agent:'Agent'};
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const date=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
export function TranscriptPanel({transcript,ticketId,besideDrawer,close}:{transcript:ConversationTranscript;ticketId:number;besideDrawer:boolean;close:()=>void}){
 const messages=[...transcript.messages].sort((a,b)=>Date.parse(a.sentAt)-Date.parse(b.sentAt));
 return <dialog className={`drawer transcript-panel${besideDrawer?' transcript-beside-drawer':''}`} aria-labelledby="transcript-title" ref={el=>{if(el&&!el.open)el.showModal();}} onCancel={e=>e.stopPropagation()} onClose={close}>
  <header><div className="drawer-heading"><span className="eyebrow">{ticketId} / CHAT</span><h2 id="transcript-title">Conversation transcript</h2><p className="transcript-meta">{transcript.conversationId} · {messages.length} messages · UTC</p></div><button className="secondary icon" aria-label="Close transcript" autoFocus onClick={e=>e.currentTarget.closest('dialog')?.close()}><X size={18}/></button></header>
  <div className="drawer-body"><ol className="transcript-messages">{messages.map((message,i)=>{
   const sent=new Date(message.sentAt);const previous=i?new Date(messages[i-1].sentAt):null;
   return <li className={`transcript-message ${message.sender}`} key={i}><div className="transcript-speaker"><b>{labels[message.sender]}</b><time dateTime={message.sentAt} title={`${date.format(sent)} ${time.format(sent)} UTC`}>{!previous||date.format(previous)!==date.format(sent)?`${date.format(sent)} · `:''}{time.format(sent)}</time></div><p className="transcript-bubble">{message.text}</p></li>;
  })}</ol></div>
 </dialog>;
}
