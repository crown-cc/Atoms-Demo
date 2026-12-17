import type {Project,Version,ArtifactFormat} from "@atoms/contracts";
export function artifactFormat(v:Version,p:Project):ArtifactFormat{
 return v.format??(p.task?.id==="slides"?"pptx":p.task?.id==="document"?"docx":"html");
}
export function artifactName(v:Version,p:Project,format:ArtifactFormat|"zip"=v.files?.length?"zip":artifactFormat(v,p)){
 return (v.filename||p.title.replace(/[<>:"/\\|?*]/g,"-")).replace(/\.(html?|pptx|docx)$/i,"")+"."+format;
}
export function artifactDownload(format:ArtifactFormat){
 return format==="pptx"?"/slides.pptx":format==="docx"?"/document.docx":"/index.html";
}
