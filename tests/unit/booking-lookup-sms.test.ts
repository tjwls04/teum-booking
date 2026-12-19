import {it,expect} from "vitest";
import {message,sendable} from "../../lib/booking-lookup/sms";
import {newCode} from "../../lib/booking-lookup/crypto";

it("FIND-38 서울 자정과 3분 정각에 보내지 않는다",()=>{
 const t=Date.parse("2027-01-01T00:00:00+09:00");
 expect(sendable(t-1,t)).toBe(false);
 expect(sendable(t,t+179999)).toBe(true);
 expect(sendable(t,t+180000)).toBe(false);
});
it("FIND-39 고정 한글 문구의 EUC-KR 전체 왕복과 80바이트",()=>{
 const text=message(newCode());
 const decoder=new TextDecoder("euc-kr",{fatal:true});
 const map=new Map<string,Buffer>();
 for(let a=0xb0;a<=0xc8;a++)for(let b=0xa1;b<=0xfe;b++){
 const bytes=Buffer.from([a,b]);map.set(decoder.decode(bytes),bytes);
 }
 const bytes=Buffer.concat([...text].map(ch=>ch.charCodeAt(0)<128?Buffer.from(ch):map.get(ch)??Buffer.alloc(0)));
 expect(bytes.length<=80 && decoder.decode(bytes)===text).toBe(true);
 expect(()=>message("1234567")).toThrow();
});
