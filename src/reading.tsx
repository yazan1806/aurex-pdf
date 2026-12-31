import {S,form,t,info,go,refresh,job,run,target,toast} from "./state"
import {inspect,place} from "./actions"

export function Rulers({size}){
 const step=[1,2,5,10,20,50,100,200,500,1000].find(n=>n*size.vp.scale*72/25.4>=38)||1000
 const spacing=step*size.vp.scale*72/25.4
 return <div aria-hidden>{["x","y"].map(axis=>{
   const horizontal=axis==="x"
   return <div className={"ruler "+axis} key={axis}>{Array.from({length:Math.min(2000,Math.ceil((horizontal?size.w:size.h)/spacing))},(_,i)=>
     <span key={i} style={horizontal?{left:i*spacing}:{top:i*spacing-16}}>{i===0?"mm":i*step}</span>)}</div>
 })}</div>
}
export async function positionTool(){
 const d=S.active,mode=S.mode,page=d.page
 if(!mode||["hand","objects"].includes(mode))return info("Set position","Select a placement tool first.")
 if(["edit","fields","image","fill","eraser"].includes(mode)){
   const data=await inspect(page)
   const objects=mode==="edit"?data.spans:mode==="image"?data.images:mode==="eraser"?data.comments:data.fields
   const labels=objects.map((item,i)=>(i+1)+" · "+(item.text||item.name||item.type||t("Image")).slice(0,65)+" ("+item.rect.slice(0,2).map(Math.round).join(", ")+")")
   if(!labels.length)return info("Set position","No matching objects on this page.")
   const v=await form("Set position",[["object","Object",labels]],t("Page")+" "+(page+1),"Continue")
   if(!v)return
   const r=objects[labels.indexOf(v.object)].rect
   return place(page,r,[[(r[0]+r[2])/2,(r[1]+r[3])/2]],mode)
 }
 const [l,b,r,top]=(await d.pdf.getPage(page+1)).view
 const w=Math.floor(r-l),h=Math.floor(top-b)
 const v=await form("Set position",[
  ["x","Left","number",Math.min(36,Math.floor(w/4)),true],["y","Top","number",Math.min(36,Math.floor(h/4)),true],
  ["width","Width","number",Math.min(200,Math.floor(w/2)),true],["height","Height","number",Math.min(50,Math.floor(h/2)),true]
 ],t("Page")+" "+(page+1)+" · "+w+" × "+h+" pt\nCoordinates use the top left of the unrotated page.","Continue")
 if(!v)return
 const {x,y,width,height}=v,a=x+width,z=y+height
 if(x<0||y<0||a>r-l||z>top-b||width<=0||height<=0)throw Error("Keep the rectangle within the page.")
 const points=mode==="polygon"?[[x,y],[a,y],[a,z],[x,z]]:[[x,y],[a,z]]
 return place(page,[x,y,a,z],points,mode)
}

export async function exportAttachment(name:string){
 const dest=await target("Attachment","zip")
 if(!dest)return
 await job("Export attachment",()=>run({action:"attachment",name},S.active,dest))
 toast("Attachment saved in a ZIP. Only open files you trust.")
}

export function searchPage(items,query){
 const fold=(s:string)=>{let v=s.normalize("NFKC");return S.case?v:v.toLocaleLowerCase()}
 const needle=fold(query).replace(/\s+/g," ").trim()
 if(!needle)return []
 const positions:any[]=[]
 let text="",span=-1
 for(const item of items){
   if(!item.str){if(item.hasEOL&&text&&!text.endsWith(" ")){text+=" ";positions.push(null)}continue}
   if(item.str.trim())span++
   let index=0
   for(const c of item.str){
     if(/\s/u.test(c)){
       if(!text.endsWith(" ")){text+=" ";positions.push(null)}
     }else{
       const normal=fold(c)
       text+=normal
       for(let i=0;i<normal.length;i++)positions.push({span,start:index,end:index+c.length})
     }
     index+=c.length
   }
   if(item.hasEOL&&!text.endsWith(" ")){text+=" ";positions.push(null)}
 }
 const hits=[],letter=/[\p{L}\p{N}_]/u
 for(let from=text.indexOf(needle);from>=0;from=text.indexOf(needle,from+needle.length)){
   if(S.word&&(letter.test(text[from-1]||"")||letter.test(text[from+needle.length]||"")))continue
   const segments=[]
   for(const p of positions.slice(from,from+needle.length)){
     if(!p)continue
     const prev=segments.at(-1)
     if(prev?.span===p.span)prev.end=p.end
     else segments.push({...p})
   }
   hits.push({segments,snippet:text.slice(Math.max(0,from-26),from+needle.length+44)})
 }
 return hits
}
export function language(text:string){
 if(/[\u0600-\u06ff]{3}/.test(text))return "ar"
 const words=text.toLowerCase().match(/\p{L}+/gu)||[]
 const terms={fr:"le la les des du une est dans pour avec et aux sur",en:"the is for this of to an with in and from as",it:"di gli un della nel il una per che con dei da",de:"der die das von für eine mit ein ist den und im",es:"el los las del para con en por una que este y",nl:"de het een van voor op met zijn een en te aan"}
 const scores=Object.entries(terms).map(([k,s])=>({k,n:words.filter(w=>s.split(" ").includes(w)).length})).sort((a,b)=>b.n-a.n)
 if(scores[0].n>=2&&scores[0].n>scores[1].n)return scores[0].k
 return ""
}
