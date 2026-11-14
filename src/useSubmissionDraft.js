import {useEffect,useRef,useState} from 'react';
import {api} from './api.js';
export function useSubmissionDraft(prefix,onSaved=()=>{}) {
  const [active,setActive]=useState(null),[answers,setAnswers]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const current=useRef(),values=useRef(),saved=useRef(''),chain=useRef(Promise.resolve());
  current.current=active;values.current=answers;
  function open(draft){current.current=draft;values.current=draft.answers||{};saved.current=JSON.stringify(values.current);setActive(draft);setAnswers(values.current);setError('');setNotice('');}
  function save(final=false) {
    const operation=chain.current.catch(()=>{}).then(async()=>{
      const draft=current.current;if(!draft||draft.state!=='DRAFT')return;
      const input=values.current,serialized=JSON.stringify(input);
      if(!final&&saved.current===serialized)return;
      setBusy(true);setError('');
      try{
        const result=await api(prefix+'/'+draft.id+'/'+(final?'submit':'save'),{method:'POST',body:{revision:draft.revision,answers:input}});
        const updated={...draft,revision:result.revision,state:final?'SUBMITTED':'DRAFT'};
        current.current=updated;saved.current=serialized;setActive(updated);setNotice(final?'Respostas enviadas.':'Rascunho salvo.');await onSaved(updated);
      }catch(e){setError(e.message);throw e;}finally{setBusy(false);}
    });chain.current=operation;return operation;
  }
  useEffect(()=>{
    if(!active||active.state!=='DRAFT'||saved.current===JSON.stringify(answers))return;
    const timeout=setTimeout(()=>save().catch(()=>{}),700);return()=>clearTimeout(timeout);
  },[answers,active?.id,active?.state]);
  useEffect(()=>{const warn=e=>{if(current.current?.state==='DRAFT'&&saved.current!==JSON.stringify(values.current)){e.preventDefault();e.returnValue='';}};addEventListener('beforeunload',warn);return()=>removeEventListener('beforeunload',warn);},[]);
  return {active,answers,setAnswers,open,save,busy,error,notice};
}
