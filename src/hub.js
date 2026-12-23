import {createHash} from 'node:crypto';
const GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function frame(data,opcode=1){
 const payload=Buffer.isBuffer(data)?data:Buffer.from(data);
 let header;
 if(payload.length<126){header=Buffer.from([0x80|opcode,payload.length]);}
 else if(payload.length<65536){header=Buffer.alloc(4);header[0]=0x80|opcode;header[1]=126;header.writeUInt16BE(payload.length,2);}
 else{header=Buffer.alloc(10);header[0]=0x80|opcode;header[1]=127;header.writeBigUInt64BE(BigInt(payload.length),2);}
 return Buffer.concat([header,payload]);
}
export class Hub{
 constructor(){this.clients=new Set();}
 // Replay and registration happen in one synchronous turn; the simulator cannot interleave.
 upgrade(req,socket,head,replay){
  const key=req.headers['sec-websocket-key'];
  if(!key||req.headers.upgrade?.toLowerCase()!=='websocket'||req.headers['sec-websocket-version']!=='13'){socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');return;}
  const accept=createHash('sha1').update(key+GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  socket.setNoDelay(true);
  this.clients.add(socket);
  socket.on('error',()=>{this.clients.delete(socket);socket.destroy();});
  socket.on('close',()=>this.clients.delete(socket));
  // Clients only subscribe; their control frames (ping/close) are still handled.
  let buffer=Buffer.alloc(0);
  const receive=chunk=>{
   buffer=Buffer.concat([buffer,chunk]);
   if(buffer.length>65536){socket.destroy();return;}
   while(buffer.length>=2){
    const opcode=buffer[0]&15,masked=Boolean(buffer[1]&128);
    let length=buffer[1]&127,offset=2;
    if(!masked){socket.destroy();return;}
    if(length===126){if(buffer.length<4)return;length=buffer.readUInt16BE(2);offset=4;}
    if(length===127){socket.destroy();return;}
    if(buffer.length<offset+4+length)return;
    const mask=buffer.subarray(offset,offset+4);offset+=4;
    const payload=Buffer.from(buffer.subarray(offset,offset+length));
    for(let i=0;i<payload.length;i++)payload[i]^=mask[i%4];
    buffer=buffer.subarray(offset+length);
    if(opcode===8){socket.end(frame(payload,8));return;}
    if(opcode===9)socket.write(frame(payload,10));
   }
  };
  socket.on('data',receive);
  if(head.length)receive(head);
  for(const event of replay)this.send(socket,event);
 }
 send(socket,event){if(socket.destroyed)return;if(socket.writableLength>4*1024*1024){socket.destroy();return;}socket.write(frame(JSON.stringify(event)));}
 broadcast(event){const encoded=frame(JSON.stringify(event));for(const socket of this.clients){if(socket.destroyed||socket.writableLength>4*1024*1024){socket.destroy();continue;}socket.write(encoded);}}
 close(){for(const s of this.clients)s.destroy();this.clients.clear();}
}
