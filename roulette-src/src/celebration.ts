/**
 * Siegerfeier (Standard 3 Minuten) direkt am Spieltisch: Kessel und Tafeln blenden aus, der Sieger steht
 * auf dem Filz, sein Pokal auf einem Podest aus Mahagoni, rechts die Endtabelle aus Leder und Messing.
 * Dazu fällt ruhig Blattgold. Danach meldet onDone das Ende – die Anzeige kehrt in den normalen Zyklus zurück.
 * Der Pokal ist ein fertig gerechnetes Bild (bilder/pokal.webp). Aussehen: feier.css
 */
export interface CelebrationInfo {title:string;name:string;detail:string;/** kein Sieger, sondern ein Verlierer: ohne Pokal */lose?:boolean;podium:{place:number;name:string;score:string;farbe:string}[];
 /** Endtabelle aller Spieler, letzte Zahl und Spieldauer */
 table?:{place:number;name:string;score:number;extra:string;winner:boolean;farbe:string}[];last?:{number:number;color:string;by:string}|null;time?:string}
type Bit={x:number;y:number;vx:number;vy:number;r:number;w:number;h:number;spin:number;sway:number;kipp:number;life:number;spark:boolean};
export class Celebration {
 private root:HTMLElement;private canvas:HTMLCanvasElement;private raf=0;private timer=0;private bits:Bit[]=[];private last=0;private nextBurst=0;private economy=false;
 constructor(host:HTMLElement,private seconds=180,private onDone:()=>void=()=>{},knoepfe=false){
  this.root=document.createElement('div');this.root.className='feier';this.root.style.setProperty('--holz',`url("${new URL('bilder/holz.webp',location.href).href}")`);this.root.hidden=true;
  this.root.innerHTML=`<div class="feier-licht"></div><canvas class="feier-gold"></canvas><div class="feier-buehne"><section class="feier-haupt"><div class="feier-titel"><i></i><span></span><i></i></div><h2 class="feier-name"><span></span></h2><p class="feier-detail"></p><ol class="feier-podest"></ol></section><aside class="feier-tafel"><header><b>Endstand</b><em></em></header><table><tbody></tbody></table><footer><span>Letzte Zahl</span><b></b><em></em></footer>${knoepfe?'<div class="feier-los"><button id="feier-nochmal">Nochmal spielen</button><button id="feier-neu">Neues Spiel</button></div>':''}</aside></div>`;
  host.append(this.root);addEventListener('resize',()=>{if(this.active){this.resize();this.fit();}});this.canvas=this.root.querySelector('canvas')!;new Image().src='bilder/pokal.webp';
 }
 get active(){return !this.root.hidden;}
 show(info:CelebrationInfo,economy=false){
  const q=(s:string)=>this.root.querySelector<HTMLElement>(s)!;this.economy=economy;
  q('.feier-titel span').textContent=info.title;q('.feier-name span').textContent=info.name;q('.feier-detail').textContent=info.detail;
  // Podest: Zweiter links, Sieger in der Mitte, Dritter rechts. Bei Gleichstand stehen alle Sieger gleich hoch, jeder mit Pokal.
  const podest=q('.feier-podest');podest.innerHTML='';podest.classList.toggle('gleich',info.podium[1]?.place===1);
  info.podium.forEach((p,rang)=>{const li=document.createElement('li'),stufe=Math.min(3,Math.max(1,p.place));li.className=`rang-${rang+1} stufe-${stufe}`;li.style.setProperty('--jeton',p.farbe);
   li.innerHTML=`${stufe===1&&!info.lose?'<img src="bilder/pokal.webp" alt="Pokal">':`<i class="feier-jeton">${p.place}</i>`}<div><b></b><em></em></div>`;li.querySelector('b')!.textContent=p.name;li.querySelector('em')!.textContent=p.score;podest.append(li);});
  const rows=info.table??[],tafel=q('.feier-tafel'),body=q('.feier-tafel tbody');tafel.classList.toggle('viele',rows.length>8);body.innerHTML='';
  for(const r of rows){const tr=document.createElement('tr');if(r.winner)tr.className=info.lose?'verlierer':'sieger';tr.style.setProperty('--jeton',r.farbe);tr.innerHTML='<td></td><th><i class="feier-jeton"></i><span></span></th><td></td><td></td>';const c=tr.children;c[0].textContent=`${r.place}.`;c[1].lastElementChild!.textContent=r.name;c[2].textContent=String(r.score);c[3].textContent=r.extra;body.append(tr);}
  q('.feier-tafel header em').textContent=info.time?`Spielzeit ${info.time}`:'';
  const fuss=q('.feier-tafel footer');fuss.hidden=!info.last;if(info.last){const z=fuss.querySelector('b')!;z.textContent=String(info.last.number);z.className=info.last.color;fuss.querySelector('em')!.textContent=info.last.by;}
  this.root.hidden=false;document.body.classList.add('feier-an');this.fit();this.root.classList.remove('play');void this.root.offsetWidth;this.root.classList.add('play');
  this.resize();const {width:w,height:h}=this.canvas;
  this.bits=Array.from({length:economy?60:130},()=>this.blatt(w,(Math.random()*1.4-.9)*h));
  this.nextBurst=.8;cancelAnimationFrame(this.raf);this.last=0;if(!matchMedia('(prefers-reduced-motion:reduce)').matches)this.raf=requestAnimationFrame(t=>this.frame(t));
  clearTimeout(this.timer);this.timer=window.setTimeout(()=>{this.hide();this.onDone();},this.seconds*1000);
 }
 /** Lange Namen kleiner setzen, dann die Bühne als Ganzes verkleinern, falls sie nicht ins Bild passt. */
 private fit(){
  const name=this.root.querySelector<HTMLElement>('.feier-name')!,text=name.firstElementChild as HTMLElement,b=this.root.querySelector<HTMLElement>('.feier-buehne')!;b.style.zoom='1';name.classList.remove('umbruch');let g=6.6;
  for(;g>3.2;g-=.2){name.style.fontSize=`${g}em`;if(text.offsetWidth<=name.clientWidth)break;}
  if(text.offsetWidth>name.clientWidth)name.classList.add('umbruch');
  const frei=this.root.clientHeight-parseFloat(getComputedStyle(this.root).paddingTop)-parseFloat(getComputedStyle(this.root).paddingBottom),z=Math.min(1,frei/b.scrollHeight,innerWidth*.97/b.scrollWidth);b.style.zoom=z<.995?z.toFixed(3):'1';
  // Lichtstrahlen genau hinter das Podest legen (Lage ohne die Auftritts-Bewegung)
  let x=0,y=0,e=this.root.querySelector<HTMLElement>('.feier-podest')!;x=e.offsetWidth/2;y=e.offsetHeight*.42;for(let n:HTMLElement|null=e;n&&n!==this.root;n=n.offsetParent as HTMLElement|null){x+=n.offsetLeft;y+=n.offsetTop;}const k=z<.995?z:1;this.root.style.setProperty('--lx',`${Math.round(x*k)}px`);this.root.style.setProperty('--ly',`${Math.round(y*k)}px`);
 }
 /** Feier sofort beenden (ohne onDone), z. B. bei neuem Spiel oder „Spiel beenden“. */
 hide(){this.root.hidden=true;document.body.classList.remove('feier-an');cancelAnimationFrame(this.raf);clearTimeout(this.timer);this.bits=[];}
 private resize(){const s=Math.min(1,devicePixelRatio||1);this.canvas.width=Math.round(innerWidth*s);this.canvas.height=Math.round(innerHeight*s);}
 private blatt(w:number,y:number):Bit{const u=this.canvas.height/1080,g=.5+Math.random()*.9;return {x:Math.random()*w,y,vx:(Math.random()-.5)*34*u,vy:(50+Math.random()*75)*u*g,r:Math.random()*Math.PI,w:13*g*u,h:8*g*u,spin:(Math.random()-.5)*3,sway:Math.random()*Math.PI*2,kipp:1.2+Math.random()*2,life:Infinity,spark:false};}
 /** Leiser Goldregen: ein Ring feiner Funken, der unter der Schwerkraft verglüht. */
 private burst(){
  const {width:w,height:h}=this.canvas,u=h/1080,x=w*(.1+Math.random()*.8),y=h*(.12+Math.random()*.28),n=this.economy?30:64,speed=(190+Math.random()*130)*u;
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2+Math.random()*.1,v=speed*(.35+Math.random()*.65);this.bits.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,r:0,w:(1.2+Math.random()*1.6)*u,h:0,spin:0,sway:0,kipp:0,life:1.5+Math.random()*.9,spark:true});}
 }
 private frame(time:number){
  if(this.root.hidden)return;const dt=this.last?Math.min(.05,(time-this.last)/1000):0;this.last=time;
  const ctx=this.canvas.getContext('2d');if(!ctx)return;const {width:w,height:h}=this.canvas,u=h/1080;ctx.clearRect(0,0,w,h);
  this.nextBurst-=dt;if(this.nextBurst<=0){this.burst();this.nextBurst=1.8+Math.random()*2.4;}
  // Blattgold: je nach Neigung vom dunklen Altgold bis zum hellen Glanz
  for(const p of this.bits){if(p.spark)continue;p.sway+=dt*p.kipp;p.x+=(p.vx+Math.sin(p.sway)*26*u)*dt;p.y+=p.vy*dt;p.r+=p.spin*dt;if(p.y>h+20)Object.assign(p,this.blatt(w,-20));
   const k=Math.cos(p.sway*1.3),glanz=Math.pow(Math.abs(Math.sin(p.sway*1.3+p.r)),3);ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.r);ctx.scale(1,Math.max(.12,Math.abs(k)));ctx.fillStyle=`rgb(${150+glanz*105|0},${98+glanz*140|0},${28+glanz*165|0})`;ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h);ctx.restore();}
  ctx.globalCompositeOperation='lighter';
  this.bits=this.bits.filter(p=>{if(!p.spark)return true;p.life-=dt;if(p.life<=0)return false;p.vx*=1-1.7*dt;p.vy=p.vy*(1-1.7*dt)+85*u*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;ctx.globalAlpha=Math.min(1,p.life*.9);ctx.fillStyle=p.life>1.2?'#fff0c0':'#eab24a';ctx.beginPath();ctx.arc(p.x,p.y,p.w,0,Math.PI*2);ctx.fill();return true;});
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  this.raf=requestAnimationFrame(t=>this.frame(t));
 }
}
