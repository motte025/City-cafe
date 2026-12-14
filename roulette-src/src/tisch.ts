// Bilder: am W1 vierfach hochgerechnet (Real-ESRGAN) und dann verkleinert.
// Der Spieltisch unter dem Kessel: zwei Tischbilder von Motte (quer und hoch), genau von oben. Ecken und Randbreite bleiben, nur die geraden Stücke werden auf den Bildschirm gezogen.
export const TISCHE=['Café-Filz','Nachtblau','Smaragd','Bordeaux','Schwarz'];
const DATEI=['','blau','smaragd','bordeaux','schwarz'],bilder:Record<string,HTMLImageElement>={};
let dran='';
export function maleTisch(canvas:HTMLCanvasElement,nr:number){
 const foto=nr>0,hoch=innerHeight>innerWidth,name=`${DATEI[nr]}-${hoch?'hoch':'quer'}`;dran=foto?name:'';document.body.classList.toggle('tisch-foto',foto);if(!foto)return;
 const bild=bilder[name]??=Object.assign(new Image(),{src:`bilder/${name}.webp`});
 const los=()=>{if(dran!==name)return;const dpr=Math.min(2,devicePixelRatio||1),w=Math.round(innerWidth*dpr),h=Math.round(innerHeight*dpr),key=[name,w,h].join('/');if(canvas.dataset.key===key)return;canvas.dataset.key=key;canvas.width=w;canvas.height=h;
  const x=canvas.getContext('2d')!,W=bild.naturalWidth,H=bild.naturalHeight,e=Math.round(hoch?W*80/1024:W*170/1536),k=hoch?w/W:h/H,d=Math.round(e*k);x.imageSmoothingQuality='high';
  const sx=[0,e,W-e,W],sy=[0,e,H-e,H],zx=[0,d,w-d,w],zy=[0,d,h-d,h];
  for(let j=0;j<3;j++)for(let i=0;i<3;i++)x.drawImage(bild,sx[i],sy[j],sx[i+1]-sx[i],sy[j+1]-sy[j],zx[i],zy[j],zx[i+1]-zx[i],zy[j+1]-zy[j]);};
 if(bild.complete&&bild.naturalWidth)los();else bild.onload=los;
}
