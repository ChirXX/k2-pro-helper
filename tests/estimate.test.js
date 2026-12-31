// Эталон — PrusaSlicer 2.7.2, сопло 0,4, линия 0,45, 200/300/270 мм/с, 12000 мм/с², 18 мм³/с, PLA 1,24.
const test=require('node:test'),A=require('node:assert');
const {parseSTL,parseGcode,placeMesh,estimate}=require('../www/js/estimate.js');
const within=(v,ref,pc)=>A.ok(Math.abs(v/ref-1)<=pc,`${v} против ${ref}`);
const quad=(a,b,c,d)=>[...a,...b,...c,...a,...c,...d];
function box(x,y,z,x0=0,y0=0,z0=0){const p=(i,j,k)=>[x0+i*x,y0+j*y,z0+k*z];
  return [quad(p(0,0,0),p(0,1,0),p(1,1,0),p(1,0,0)),quad(p(0,0,1),p(1,0,1),p(1,1,1),p(0,1,1)),quad(p(0,0,0),p(1,0,0),p(1,0,1),p(0,0,1)),
    quad(p(1,0,0),p(1,1,0),p(1,1,1),p(1,0,1)),quad(p(1,1,0),p(0,1,0),p(0,1,1),p(1,1,1)),quad(p(0,1,0),p(0,0,0),p(0,0,1),p(0,1,1))].flat()}
function bin(t){const n=t.length/9,b=new ArrayBuffer(84+n*50),d=new DataView(b);d.setUint32(80,n,true);
  for(let i=0;i<n;i++)for(let k=0;k<9;k++)d.setFloat32(84+i*50+12+k*4,t[i*9+k],true);return b}
const ascii=t=>{let s='solid x\n';for(let i=0;i<t.length;i+=9)s+='facet normal 0 0 0\nouter loop\n'+[0,3,6].map(k=>`vertex ${t[i+k]} ${t[i+k+1]} ${t[i+k+2]}`).join('\n')+'\nendloop\nendfacet\n';return new TextEncoder().encode(s+'endsolid').buffer};
const O={lh:.2,walls:3,infill:.15,mat:'PLA',dens:1.24,speed:'fast',support:true};
const est=(t,o={},side=0,k=1)=>estimate(placeMesh(parseSTL(bin(t)),side,k),{...O,...o});

test('куб 75 мм: как у слайсера (122,3 г, 114 мин)',()=>{const r=est(box(75,75,75));within(r.g,122.3,.1);within(r.sec/60,114,.15);within(r.vol,421.9,.01);A.equal(r.open,false);A.equal(r.supG,0)});
test('медленный принтер: куб 50 мм (48,7 г, 177 мин)',()=>{const r=est(box(50,50,50),{infill:.2,speed:'slow'});within(r.g,48.7,.1);within(r.sec/60,177,.15)});
test('ASCII и двоичный STL дают одно и то же',()=>{const t=box(20,20,20);A.deepEqual([...parseSTL(ascii(t))],[...parseSTL(bin(t))])});
test('масштаб и вывернутые нормали',()=>{within(est(box(10,10,10),{},0,7.5).g,est(box(75,75,75)).g,.001);
  const t=box(30,30,30),inv=[];for(let i=0;i<t.length;i+=9)inv.push(...t.slice(i,i+3),...t.slice(i+6,i+9),...t.slice(i+3,i+6));within(est(inv).g,est(t).g,.001)});
test('поддержки под полкой, без них легче; на боку не нужны',()=>{const T=[...box(10,40,40),...box(40,40,5,10,0,35)];
  A.ok(est(T).supG>1);A.equal(est(T,{support:false}).supG,0);A.ok(est(T).g>est(T,{support:false}).g)});
test('PETG дольше PLA',()=>A.ok(est(box(75,75,75),{mat:'PETG'}).sec>est(box(75,75,75)).sec));
test('дырявая модель и мусор вместо STL',()=>{A.equal(est(box(20,20,20).slice(18)).open,true);
  A.throws(()=>parseSTL(new TextEncoder().encode('привет').buffer));A.throws(()=>parseSTL(new ArrayBuffer(0)));A.throws(()=>parseSTL(bin(box(9,9,9)).slice(0,200)),/не полностью/)});
test('G-code: Orca/Creality Print, PrusaSlicer, Cura',()=>{
  let r=parseGcode('; model printing time: 1h 2m 3s; total estimated time: 1h 9m 4s\n; total filament length [mm] : 4000.5\n; total filament weight [g] : 12.30\n; filament_type = PETG;PLA\n');
  A.deepEqual([r.sec,r.g,r.mm,r.type],[4144,12.3,4000.5,'PETG']);
  r=parseGcode('; filament used [mm] = 100.0, 50.0\n; filament used [g] = 1.5, 2\n; estimated printing time (normal mode) = 1d 2h 3m 4s\n');A.deepEqual([r.sec,r.g,r.mm],[93784,3.5,150]);
  r=parseGcode(';TIME:3600\n;Filament used: 2.5m\n');A.deepEqual([r.sec,r.mm],[3600,2500]);
});
