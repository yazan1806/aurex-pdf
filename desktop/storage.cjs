// Optional private history, protected with the signed-in Windows user's DPAPI.
const {app, safeStorage}=require("electron")
const path=require("node:path")
const fs=require("node:fs/promises")
const {createHash,randomUUID}=require("node:crypto")
const hash=v=>createHash("sha256").update(v).digest("hex")
const root=()=>path.join(app.getPath("userData"),"Private")
const prefix=file=>hash(path.resolve(file).toLowerCase())+"-"
const signature=()=>path.join(root(),"mark.bin")
const check=()=>{if(!safeStorage.isEncryptionAvailable())throw Error("Windows protected storage unavailable.")}
async function seal(file,value){
  check()
  const bytes=safeStorage.encryptString(value)
  await fs.mkdir(root(),{recursive:true})
  const tmp=file+"."+randomUUID()+".tmp"
  try{await fs.writeFile(tmp,bytes,{flag:"wx"});await fs.rename(tmp,file)}
  finally{await fs.rm(tmp,{force:true})}
}
async function names(){
  return (await fs.readdir(root()).catch(e=>{if(e.code==="ENOENT")return [];throw e}))
   .filter(x=>/^[a-f0-9]{64}-\d{13}-[a-f0-9-]{36}\.bin$/.test(x)).sort((a,b)=>b.slice(65,78).localeCompare(a.slice(65,78)))
}
async function versions(file){
  const key=prefix(file)
  return (await names()).filter(n=>n.startsWith(key)).map(n=>({id:n,date:+n.slice(65,78)}))
}
async function backup(file){
  const st=await fs.stat(file).catch(e=>{if(e.code==="ENOENT")return null; throw e})
  if(!st)return
  if(st.size>32*1024*1024)throw Error("Previous saves are limited to 32 MB. Save as a new file or turn off previous saves.")
  await seal(path.join(root(),prefix(file)+Date.now()+"-"+randomUUID()+".bin"),(await fs.readFile(file)).toString("base64"))
  const counters=new Map()
  for(const [i,n] of (await names()).entries()){
    const k=n.slice(0,64)
    counters.set(k,(counters.get(k)||0)+1)
    if(i>=30||counters.get(k)>5)await fs.rm(path.join(root(),n),{force:true})
  }
}
async function restore(file,id,dest){
  check()
  if(!(await versions(file)).some(x=>x.id===id))throw Error("Version unavailable.")
  const data=safeStorage.decryptString(await fs.readFile(path.join(root(),id)))
  await fs.writeFile(dest,Buffer.from(data,"base64"),{flag:"wx"})
}
async function clear(){for(const n of await names())await fs.rm(path.join(root(),n),{force:true})}
async function mark(op,v){
  if(op==="exists")return fs.stat(signature()).then(()=>true,()=>false)
  if(op==="remove")return fs.rm(signature(),{force:true})
  check()
  if(op==="load")return JSON.parse(safeStorage.decryptString(await fs.readFile(signature())))
  if(op==="save"){
    const data=v.text?{text:v.text,font:v.font}:{data:v.data,removeBackground:v.removeBackground}
    const text=JSON.stringify(data)
    if(text.length>5000000||(!data.text&&!/^data:image\/(jpeg|png|bmp|webp);base64,/.test(data.data)))throw Error("Choose a smaller signature image (up to 3 MB).")
    return seal(signature(),text)
  }
  throw Error("Invalid signature command.")
}
module.exports={hash,backup,versions,restore,clear,mark}
