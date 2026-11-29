// Decode after joining byte chunks so Korean characters and split frames survive.
export async function* readLines(body:ReadableStream<Uint8Array>){
  const reader=body.getReader();
  const decoder=new TextDecoder();
  let buffer='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      buffer+=decoder.decode(value,{stream:true});
      let index;
      while((index=buffer.indexOf('\n'))>=0){
        yield buffer.slice(0,index).trimEnd();
        buffer=buffer.slice(index+1);
      }
    }
    buffer+=decoder.decode();
    if(buffer.trim())yield buffer.trimEnd();
  }finally{reader.releaseLock();}
}
