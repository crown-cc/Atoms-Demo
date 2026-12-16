"use client";

import {useEffect,useId,useRef,useState,type ReactNode} from "react";

export function ActionDialog({title,children,action,danger=false,disabled=false,onClose,onSubmit}:{
  title:string;
  children:ReactNode;
  action:string;
  danger?:boolean;
  disabled?:boolean;
  onClose:()=>void;
  onSubmit:()=>Promise<void>;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const bodyId=useId();
  const submitting=useRef(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    const element=dialog.current;
    element?.showModal();
    return ()=>{ if(element?.open)element.close(); };
  },[]);
  return <dialog ref={dialog} className="actionDialog" aria-labelledby={titleId} aria-describedby={bodyId}
    onCancel={event=>{event.preventDefault();if(!submitting.current)onClose();}}
    onClick={event=>{if(event.target===event.currentTarget&&!submitting.current)onClose();}}>
    <form onSubmit={async event=>{
      event.preventDefault();
      if(disabled||submitting.current)return;
      submitting.current=true;
      setBusy(true);
      setError("");
      try{await onSubmit();onClose();}
      catch(error){setError(error instanceof Error?error.message:"操作失败，请重试");}
      finally{submitting.current=false;setBusy(false);}
    }}>
      <h2 id={titleId}>{title}</h2>
      <div id={bodyId} className="actionDialogBody">{children}</div>
      {error&&<p className="actionDialogError" role="alert">{error}</p>}
      <footer>
        <button type="button" autoFocus={danger} disabled={busy} onClick={onClose}>取消</button>
        <button type="submit" className={danger?"dangerAction":"primaryAction"} disabled={disabled||busy}>
          {busy?"处理中…":action}
        </button>
      </footer>
    </form>
  </dialog>;
}
