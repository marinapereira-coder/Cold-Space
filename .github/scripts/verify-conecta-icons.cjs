'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const src=read('Scripts.html'),index=read('Index.html'),css=read('Styles.html');
const ctx=vm.createContext({URL});
vm.runInContext(src.slice(src.indexOf('function conectaCardIcon_('),src.indexOf('var CONECTA_HOME_MODULES_=')),ctx);
const examples=[[{page:'comunicados'},'megaphone'],[{page:'chat'},'chat'],[{page:'paineisRH'},'people'],[{page:'paineisTreinamento'},'cap'],[{page:'paineisOperacoes'},'chart'],[{page:'deliveryTools'},'headset'],[{kind:'base'},'store'],[{name:'Tomticket'},'wrench'],[{name:'Protheus — TOTVS'},'app'],[{title:'Indicadores de Gestão de Cardápio'},'chart'],[{type:'Planilha'},'table'],[{type:'Pasta no Drive'},'folder'],[{type:'Documento'},'document'],[{id:'__proto__'},'link']];
for(const [item,wanted] of examples)assert.equal(ctx.conectaCardIcon_(item),wanted);
const start=src.indexOf('var CENTRAL_LINKS_CATALOG='),end=src.indexOf(';',start); // catalog string may contain semicolon in URL; parse exact close.
const close=src.indexOf('];',start);
const catalog=JSON.parse(src.slice(start+'var CENTRAL_LINKS_CATALOG='.length,close+1));
assert.equal(catalog.length,109);
for(const item of catalog){const k=ctx.conectaCardIcon_(item);assert.ok(css.includes('[data-conecta-icon="'+k+'"]'),item.name);}
for(const m of css.split('/* BR-093')[1].matchAll(/url\("data:image\/svg\+xml,([^"]+)"\)/g)){
 const svg=decodeURIComponent(m[1]);assert.ok(svg.startsWith('<svg '));assert.ok(svg.includes('viewBox="0 0 40 40"'));assert.ok(!/<script|href=|<image|<foreignObject/i.test(svg));
}
assert.match(src,/data-page="[^\n]*conectaCardIcon_\(\{page:item\[0\]\}\)/);
assert.match(src,/data-delivery-tool="[^\n]*conectaCardIcon_\(item\)/);
assert.match(src,/data-conecta-base-lojas data-conecta-icon="store"/);
assert.match(index,/id="page-chat"\s+class="page" data-conecta-icon="chat"/);
assert.match(index,/id="page-comunicados"\s+class="page" data-conecta-icon="megaphone"/);
assert.equal((index.match(/class="central-favorite-link" data-conecta-icon=/g)||[]).length,8);
assert.ok(css.includes('@media(forced-colors:active)'));assert.ok(css.includes('body.dark-mode #page-chat[data-conecta-icon]'));
assert.ok(read('docs/BANCO_DE_REGRAS_BACIO_CONECTA.md').includes('BR-093'));
console.log('OK — ícones contextuais: catálogo intacto, categorias fechadas, SVG local sem rede, acessibilidade, temas e navegação.');
