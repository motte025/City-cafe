/** Namen für die Tafel: höchstens sieben Zeichen (Wunsch vom Betreiber), damit die Schrift groß bleibt. „Maximilian“ → „Maximi.“,
 *  „Sabrina Huber“ → „Sabrina“; gibt es zwei, kommt der Nachname dazu („Sabr. K“). „Spieler 12“ bleibt ganz. */
export const NAME_MAX=7;
const zeichen=(s:string)=>Array.from(s),kappen=(s:string,n:number)=>{const z=zeichen(s);return z.length<=n?s:z.slice(0,n-1).join('')+'.';};
/** Kürzungen von schön bis eindeutig. */
function moeglich(name:string,max:number){
 const n=name.trim();if(zeichen(n).length<=max||/^Spieler \d{1,2}$/.test(n))return [n];
 const teile=n.split(/[\s-]+/).filter(Boolean),vor=teile[0]??'',nach=teile[teile.length-1]??'',l:string[]=[];
 if(teile.length===2&&zeichen(vor).length>3){l.push(kappen(vor,max));for(let k=1;k<=4;k++)l.push(kappen(vor,max-1-k)+' '+zeichen(nach).slice(0,k).join(''));}
 else l.push(kappen(n,max));
 const z=zeichen(n);l.push(z.slice(0,max-2).join('')+'.'+z[z.length-1]);return l;
}
export function kurzNamen(namen:string[],max=NAME_MAX){
 const wahl=namen.map(n=>moeglich(n,max)),stufe=namen.map(()=>0),kurz=()=>wahl.map((w,i)=>w[stufe[i]]);
 for(let runde=0;runde<6;runde++){const k=kurz(),doppelt=k.map((x,i)=>k.some((y,j)=>j!==i&&x===y&&namen[i]!==namen[j]));if(!doppelt.some((d,i)=>d&&stufe[i]<wahl[i].length-1))break;doppelt.forEach((d,i)=>{if(d&&stufe[i]<wahl[i].length-1)stufe[i]++;});}
 return kurz();
}
