import {parse,type DefaultTreeAdapterMap} from "parse5";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
const hidden = new Set(["head","script","style","template","nav","svg","button","input","select","textarea","iframe"]);
const children = (node:Node) => "childNodes" in node ? node.childNodes : [];
const tag = (node:Node) => "tagName" in node ? node.tagName : "";
const attr = (node:Element,name:string) => node.attrs.find(a=>a.name===name)?.value;
const raw = (node:Node):string => "value" in node ? node.value : children(node).map(raw).join("");
const escape = (text:string) => text.replace(/[\\`*_\[\]<>|#~]/g,"\\$&");

function render(node:Node):string {
  if("value" in node)return escape(node.value.replace(/\s+/g," "));
  if(!("tagName" in node))return children(node).map(render).join("");
  const name=node.tagName;
  if(hidden.has(name)||attr(node,"hidden")!==undefined)return "";
  if(/^h[1-6]$/.test(name))return "\n\n"+"#".repeat(Number(name[1]))+" "+children(node).map(render).join("").trim()+"\n\n";
  if(name==="pre"||name==="code"){
    const content=raw(node);
    const fence="`".repeat(Math.max(name==="pre"?3:1,...(content.match(/`+/g)??[]).map(run=>run.length+1)));
    return name==="pre"? "\n\n"+fence+"\n"+content.trimEnd()+"\n"+fence+"\n\n":fence+" "+content+" "+fence;
  }
  const inner=children(node).map(render).join("");
  if(name==="a"){
    const href=attr(node,"href");
    return href && /^(https?:\/\/|mailto:|#)[^\s<>]*$/i.test(href)
      ? "["+inner.trim()+"](<"+href+">)" : inner;
  }
  if(name==="strong" || name==="b")return inner.trim()?"**"+inner.trim()+"**":inner;
  if(name==="em" || name==="i")return inner.trim()?"*"+inner.trim()+"*":inner;
  if(name==="br")return "  \n";
  if(name==="hr")return "\n\n---\n\n";
  if(name==="blockquote")return "\n\n"+inner.trim().split("\n").map(line=>"> "+line).join("\n")+"\n\n";
  if(name==="ul"||name==="ol"){
    const start=Number(attr(node,"start"))||1;
    const items=children(node).filter(child=>tag(child)==="li").map((child,index)=>{
      const marker=name==="ul"?"- ":start+index+". ";
      return marker+render(child).trim().replace(/\n/g,"\n"+" ".repeat(marker.length));
    });
    return "\n\n"+items.join("\n")+"\n\n";
  }
  if(name==="table"){
    const rows=children(node).flatMap(child=>["thead","tbody","tfoot"].includes(tag(child))?children(child):[child])
      .filter(child=>tag(child)==="tr")
      .map(row=>children(row).filter(cell=>["td","th"].includes(tag(cell)))
        .map(cell=>render(cell).trim().replace(/\s*\n\s*/g," ")))
      .filter(row=>row.length);
    const caption=children(node).find(child=>tag(child)==="caption");
    if(!rows.length)return caption?render(caption):"";
    const width=Math.max(...rows.map(row=>row.length));
    const line=(row:string[])=>"| "+Array.from({length:width},(_,i)=>row[i]??"").join(" | ")+" |";
    return "\n\n"+(caption?render(caption).trim()+"\n\n":"")+
      [line(rows[0]),line(Array(width).fill("---")),...rows.slice(1).map(line)].join("\n")+"\n\n";
  }
  return ["p","article","section","main","div"].includes(name)&&inner.trim()
    ? "\n\n"+inner.trim()+"\n\n":inner;
}

export function markdownDocument(html:string) {
  return render(parse(html)).trim()+"\n";
}
