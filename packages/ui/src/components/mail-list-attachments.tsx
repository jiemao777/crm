import { FileText } from "lucide-react";

export function MailListAttachments({attachments}:{attachments:{id:string;filename:string;size?:number|null}[]}){
	if(!attachments.length)return null;
	return <span data-slot="mail-list-attachments">{attachments.map(file=><span key={file.id} data-slot="mail-list-attachment" title={file.filename}><FileText aria-hidden="true"/><span><span>{file.filename}</span><span>{file.size==null?"":file.size<1024?`${file.size} B`:file.size<1048576?`${(file.size/1024).toFixed(1)} KB`:`${(file.size/1048576).toFixed(1)} MB`}</span></span></span>)}</span>;
}
