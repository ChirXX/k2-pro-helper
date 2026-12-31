// node --test tests/*.test.js
const test=require('node:test'),A=require('node:assert');
const {priceCfg,costOf,samePrint,guessMat}=require('../www/js/core.js');
const near=(a,b,e=1e-6)=>A.ok(Math.abs(a-b)<=e,`${a} ≠ ${b}`);
const H=3600e3;

test('стоимость: пластик, свет с разогревом, работа, наценка',()=>{
  const p=priceCfg({kg:20,watt:150,kwh:.2,hour:1,mark:50}),c=costOf({g:100,sec:10*3600,mat:'PLA'},p);
  near(c.plastic,2);near(c.kwh,1.55);near(c.power,.31);near(c.work,10);near(c.self,12.31);near(c.price,18.465);
});
test('ABS тратит больше света, своя мощность важнее таблицы, цена пластика своя',()=>{
  const p=priceCfg({kg:20,watt:150,kwh:1,kgm:{ABS:30}});
  near(costOf({g:100,sec:3600,mat:'ABS'},p).kwh,.455);near(costOf({g:100,sec:3600,mat:'ABS'},p).plastic,3);
  near(costOf({sec:3600,mat:'ABS',w:200},p).kwh,.2);near(costOf({g:50,sec:0,mat:'PLA'},p).kwh,0);
});
test('старые настройки без новых полей работают',()=>{const p=priceCfg({kg:'25',watt:0});A.equal(p.kg,25);A.equal(p.mark,0);A.equal(costOf({sec:3600,mat:'PLA'},p).kwh,0)});
test('«Готово» висит 10 часов — это та же печать',()=>A.ok(samePrint({at:0,dur:7200,mm:5000},{at:10*H,dur:7200,mm:5000})));
test('тот же файл второй раз за 4 часа — новая печать',()=>A.ok(!samePrint({at:0,dur:3600,mm:5000},{at:1.2*H,dur:3625,mm:5001})));
test('секунда в секунду, но видели идущей — новая печать',()=>A.ok(!samePrint({at:0,dur:3600,mm:5000},{at:1.2*H,dur:3600,mm:5000,act:1.1*H})));
test('остановку увидели и приложение, и виджет с разным временем',()=>A.ok(samePrint({at:0,dur:3600},{at:.2*H,dur:3500,act:-60e3})));
test('материал по столу',()=>A.deepEqual([undefined,55,70,100].map(guessMat),['PLA','PLA','PETG','ABS']));
