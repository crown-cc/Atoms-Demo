import { useState } from "react";
import { Check, Copy } from "lucide-react";

type Block = { kind: "text"; text: string } | { kind: "code"; text: string; language: string };

function blocksFor(text: string): Block[] {
  const blocks: Block[] = [];
  let lines: string[] = [];
  let fence: { marker: string; language: string } | undefined;
  function flushText() {
    for (const paragraph of lines.join("\n").split(/\n[ \t]*\n/)) {
      if (paragraph.trim()) blocks.push({ kind: "text", text: paragraph.trim() });
    }
    lines = [];
  }
  for (const line of text.split(/\r?\n/)) {
    if (fence) {
      const closing = line.trim();
      if (closing.startsWith(fence.marker) && [...closing].every(char => char === fence?.marker[0])) {
        blocks.push({ kind: "code", language: fence.language, text: lines.join("\n") });
        fence = undefined;
        lines = [];
      } else {
        lines.push(line);
      }
      continue;
    }
    const opening = line.match(/^\s*(`{3,}|~{3,})([\w+.#-]*)\s*$/);
    if (opening) {
      flushText();
      fence = { marker: opening[1], language: opening[2] || "代码" };
    } else {
      lines.push(line);
    }
  }
  if (fence) blocks.push({ kind: "code", language: fence.language, text: lines.join("\n") });
  else flushText();
  return blocks;
}

function ReasoningCode({ block }: { block: Extract<Block, {kind:"code"}> }) {
  const [copiedText, setCopiedText] = useState<string>();
  const [copyFailed, setCopyFailed] = useState(false);
  const copied = copiedText === block.text;
  return <div className="reasoningCode">
    <div className="reasoningCodeHeader">
      <span>{block.language}</span>
      <button type="button" aria-label="复制代码" onClick={async ()=>{
        try {
          await navigator.clipboard.writeText(block.text);
          setCopiedText(block.text);
          setCopyFailed(false);
        } catch {
          setCopyFailed(true);
        }
      }}>{copied?<Check size={14}/>:<Copy size={14}/>} {copied?"已复制":copyFailed?"复制失败":"复制"}</button>
    </div>
    <pre tabIndex={0}><code>{block.text}</code></pre>
  </div>;
}

function inline(text: string) {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*)/g).map((part,index)=>{
    if(index%2===0)return part;
    if(part.startsWith("`"))return <code key={index}>{part.slice(1,-1)}</code>;
    if(part.startsWith("**")||part.startsWith("__"))return <strong key={index}>{part.slice(2,-2)}</strong>;
    return <em key={index}>{part.slice(1,-1)}</em>;
  });
}

function ReasoningProse({text}:{text:string}) {
  const lines=text.split("\n");
  const output=[];
  const heading=/^ {0,3}(#{1,6})\s+(.+)$/;
  const list=/^\s*(?:([-+*])|(\d+)[.)])\s+(.+)$/;
  const quote=/^ {0,3}> ?(.*)$/;
  for(let index=0;index<lines.length;){
    const key=index;
    const line=lines[index];
    if(!line.trim()){index++;continue;}
    const title=line.match(heading);
    if(title){
      const Heading=title[1].length===1?"h3":title[1].length===2?"h4":"h5";
      output.push(<Heading key={key}>{inline(title[2].replace(/\s+#+$/,""))}</Heading>);
      index++;
      continue;
    }
    const first=line.match(list);
    if(first){
      const ordered=Boolean(first[2]);
      const List=ordered?"ol":"ul";
      const items=[];
      while(index<lines.length){
        const item=lines[index].match(list);
        if(!item||Boolean(item[2])!==ordered)break;
        items.push(<li key={index}>{inline(item[3])}</li>);
        index++;
      }
      output.push(<List key={key} start={ordered?Number(first[2]):undefined}>{items}</List>);
      continue;
    }
    if(quote.test(line)){
      const paragraph=[];
      while(index<lines.length){
        const item=lines[index].match(quote);
        if(!item)break;
        paragraph.push(item[1]);
        index++;
      }
      output.push(<blockquote key={key}>{inline(paragraph.join("\n"))}</blockquote>);
      continue;
    }
    const paragraph=[line];
    index++;
    while(index<lines.length && lines[index].trim() && !heading.test(lines[index]) &&
      !list.test(lines[index]) && !quote.test(lines[index])){
      paragraph.push(lines[index]);
      index++;
    }
    output.push(<p key={key}>{inline(paragraph.join("\n"))}</p>);
  }
  return output;
}

export function ReasoningText({ text }: { text: string }) {
  return <div className="reasoningText">{blocksFor(text).map((block,index)=>
    block.kind==="code" ? <ReasoningCode key={index} block={block}/> :
      <ReasoningProse key={index} text={block.text}/>
  )}</div>;
}
