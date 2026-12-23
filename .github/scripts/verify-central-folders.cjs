#!/usr/bin/env node
'use strict';

/** Testes isolados do diretório de links do Bacio Conecta.
 * Sem rede, sem acesso a lojas, usuários ou respostas reais.
 */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const scripts=fs.readFileSync(path.join(root,'Scripts.html'),'utf8');
const index=fs.readFileSync(path.join(root,'Index.html'),'utf8');
const styles=fs.readFileSync(path.join(root,'Styles.html'),'utf8');
const rules=fs.readFileSync(path.join(root,'docs/BANCO_DE_REGRAS_BACIO_CONECTA.md'),'utf8');

const start=scripts.indexOf('var CENTRAL_LINKS_CATALOG=');
const stop=scripts.lastIndexOf('</script>');
assert.ok(start>0&&stop>start,'Catálogo e bloco da Central precisam existir');
const context=vm.createContext({URL,safe(value){
 return String(value==null?'':value).replace(/&/g,'&amp;').replace(/</g,'&lt;')
 .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
}});
new vm.Script(scripts.slice(start,stop),{filename:'CentralOperations.js'}).runInContext(context);
assert.equal(context.CENTRAL_LINKS_CATALOG.length,111,'96 referências preservadas, mais 15 verificadas');
assert.equal(new Set(context.CENTRAL_LINKS_CATALOG.map(x=>x.url)).size,111,'Nenhuma URL duplicada');

for(const id of ['centralSearchForm','centralSearch','centralSearchClear','centralSearchFeedback',
 'centralDepartmentGrid','centralLinksArea','centralLinksList','centralMainSections',
 'centralViewAllBtn','centralFavoritesToggle','centralFavoritesPanel']){
 assert.ok(index.includes('id="'+id+'"'),'Controle da Central ausente: '+id);
}
for(const item of ['Bacio di Latte','Uni Bacio','Corriere','Portal de Operações']){
 assert.ok(index.includes('<strong>'+item+'</strong>'),'Acesso frequente ausente: '+item);
}
for(const id of Object.keys(context.CENTRAL_DEPARTMENT_LABELS)){
 assert.ok(index.includes('data-central-department="'+id+'"'),'Pasta não encontrada: '+id);
}
assert.ok(index.includes('<strong>Corriere</strong><span>Portal oficial ↗</span>')&&index.includes('https://sites.google.com/bdil.com.br/corrieredelgelato/in%C3%ADcio?authuser=0'),'Corriere oficial verificado');
assert.ok(!index.includes('1xiEt-7unlR0Ne322BHZcaUzGzBBMe424'),
 'Não incluir documento corporativo privado no código público');
assert.equal((index.match(/data-central-department="/g)||[]).length,8);
assert.equal((index.match(/data-central-quick="/g)||[]).length,5,'Atalho Delivery deslocado para o módulo próprio');

const base=context.CENTRAL_LINKS_CATALOG.find(x=>x.name==='Base Lojas');
assert.ok(base&&base.department==='operacoes','Base Lojas original ausente');
assert.ok(context.centralMatchesQuery_(base,'base lojas'));
assert.ok(context.centralMatchesQuery_(base,'BÁSE LÓJAS'));
assert.ok(context.centralMatchesQuery_(base,'lojas base'),'Palavras em ordem diferente precisam funcionar');
assert.ok(context.centralMatchesQuery_(base,'planilha operações'),'Busca deve usar tipo e departamento');
assert.ok(!context.centralMatchesQuery_(base,'dedetização'));
assert.ok(!context.centralSafeUrl_('javascript:alert(1)'),'URLs inseguras não podem ser abertas');
assert.ok(context.centralSafeUrl_(base.url).startsWith('https://'));

const classFlags=new Map();
const main={classList:{toggle(key,value){classFlags.set(key,value)}}};
const list={innerHTML:''},input={value:''},results={hidden:true},feedback={textContent:''};
const clear={hidden:true},all={textContent:''},title={textContent:''},subtitle={textContent:''};
const nodes={
 centralLinksList:list,centralSearch:input,centralLinksArea:results,
 centralMainSections:main,centralSearchFeedback:feedback,centralSearchClear:clear,
 centralViewAllBtn:all,centralLinksTitle:title,centralLinksSubtitle:subtitle
};
const folders=Object.keys(context.CENTRAL_DEPARTMENT_LABELS).map(id=>{
 const a={'data-central-department':id,'aria-expanded':'false','aria-pressed':'false'};
 return {
  appended:[],
  getAttribute(name){return a[name]},
  setAttribute(name,value){a[name]=value},
  querySelector(sel){return sel==='.central-department-count'?this.counter:null},
  appendChild(x){this.counter=x;this.appended.push(x)},
  classList:{toggle(){}}
 };
});
context.document={
 getElementById(id){return nodes[id]||null},
 querySelectorAll(sel){return sel==='[data-central-department]'?folders:[]},
 createElement(){return {className:'',textContent:''}}
};

const opsStart=scripts.indexOf('function conectaOpsPanelsAllowed_(');
const opsEnd=scripts.indexOf('function renderConectaHomeCatalog_(',opsStart);
assert.ok(opsStart>0&&opsEnd>opsStart);
new vm.Script(scripts.slice(opsStart,opsEnd)).runInContext(context);
// Inicialmente a biblioteca permanece nas pastas, sem despejar 94 links na tela.
context.renderCentralLinks_();
assert.equal(results.hidden,true);
assert.equal(list.innerHTML,'');
assert.equal(clear.hidden,true);

// Busca mostra resultados imediatamente no painel acima das pastas.
input.value='base lojas';context.renderCentralLinks_();
assert.equal(results.hidden,false);
assert.equal(clear.hidden,false);
assert.equal(classFlags.get('central-is-searching'),true);
assert.ok(list.innerHTML.includes('Base Lojas'),'Resultado Base Lojas deve aparecer imediatamente');
assert.ok(!list.innerHTML.includes('Budget x Tendência'),'A busca não pode exibir links irrelevantes');
assert.ok(feedback.textContent.includes('2 resultados encontrados'));
assert.ok(list.innerHTML.includes('Base Lojas — aplicativo'));
assert.ok(context.CENTRAL_LINKS_CATALOG.some(item=>item.name==='Vendas'&&item.url.endsWith('/exec#hp')&&item.department==='operacoes'));

// Termos com acentos e ordem alternativa.
input.value='lojas base';context.renderCentralLinks_();
assert.ok(list.innerHTML.includes('Base Lojas'));
input.value='CIAO!';context.renderCentralLinks_();
assert.ok(list.innerHTML.includes('CIAO!'),'Busca com pontuação deve encontrar o link');

// Nenhum resultado: estado vazio útil e com feedback.
input.value='xzyqnaonexiste';context.renderCentralLinks_();
assert.equal(results.hidden,false);
assert.ok(list.innerHTML.includes('Nenhum link encontrado'));
assert.ok(feedback.textContent.includes('0 resultados'));

// Pasta selecionada: apenas o departamento, quantidade correta.
input.value='';context.CENTRAL_SELECTED_DEPARTMENT='rh';context.CENTRAL_BROWSE_ALL=false;
context.renderCentralLinks_();
assert.equal(results.hidden,false);
assert.ok(title.textContent.includes('RH & Pessoas'));
assert.ok(list.innerHTML.includes('Folha de Ponto'));
assert.ok(!list.innerHTML.includes('Base Lojas'));

// "Ver todos": catálogo original novamente disponível, mesmo após filtros.
context.CENTRAL_SELECTED_DEPARTMENT='all';context.CENTRAL_BROWSE_ALL=true;
context.renderCentralLinks_();
assert.ok(list.innerHTML.includes('Base Lojas'));
assert.ok(list.innerHTML.includes('Folha de Ponto'));
assert.equal(all.textContent,'Mostrar somente pastas');

// Ponto de volta para as pastas.
context.CENTRAL_BROWSE_ALL=false;context.renderCentralLinks_();
assert.equal(results.hidden,true);
assert.ok(rules.includes('BR-062'),'Banco de Regras deve documentar a pesquisa e as pastas');
assert.ok(styles.includes('.central-search-home')&&styles.includes('.central-main-sections.central-is-searching'));
assert.ok(styles.includes('#page-central .central-link-grid>.central-link-item')&&styles.includes('background:linear-gradient(30deg,#301a13,#6b4736)')&&styles.includes('font:600 clamp(20px,2.05vw,26px)/1.15 Cormorant,Georgia,serif'),'Cards chocolate com tipografia dos painéis');
assert.ok(styles.includes('@media(max-width:1100px){#page-central .central-link-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}')&&styles.includes('@media(max-width:760px){#page-central .central-link-grid{grid-template-columns:minmax(0,1fr);'),'Grades responsivas de 3/2/1');
console.log('OK — Painéis: catálogo de 111 referências, pesquisa visível, acentos, pastas e atalhos preservados.');

// Organização dos oito painéis de Operações (nenhum destino removido).
const expected=context.CENTRAL_LINKS_CATALOG.filter(x=>x.department==='operacoes'&&x.type==='Dashboard');
assert.equal(expected.length,8);
const menuCentral={hidden:false,style:{display:''}},menuSolic={hidden:false,style:{display:''}};
nodes.sidebar={querySelector(sel){return sel.includes('campanhas')?menuSolic:menuCentral;}};
nodes['page-deliveryTools']={};nodes.deliveryToolsCatalog={innerHTML:''};
context.AUTH_MODE='corporate';context.CURRENT_ROLE='admin';
const camp='https://script.google.com/a/macros/bdil.com.br/s/'+'A'.repeat(60)+'/exec';
const promo='https://script.google.com/a/macros/bdil.com.br/s/'+'B'.repeat(60)+'/exec';
context.APP_DATA={baseLojasPortalUrl:'https://sites.google.com/bdil.com.br/base-lojas/base-lojas',campanhasPortalUrl:camp,deliveryPromocoesUrl:promo};
context.CENTRAL_SELECTED_DEPARTMENT='operacoes';context.CENTRAL_BROWSE_ALL=false;input.value='';
context.renderCentralLinks_();
assert.equal(context.centralMovedDelivery_().length,3);
assert.equal(folders[0].counter.textContent,'33 links');
assert.equal((list.innerHTML.match(/class="central-link-item/g)||[]).length,33);
for(const p of expected)assert.ok(list.innerHTML.includes(context.safe(p.url)),p.name+' permanece na pasta Operações');
assert.ok(list.innerHTML.includes('Solicitações e histórico')&&list.innerHTML.includes('Base Lojas — portal')&&list.innerHTML.includes('Base Lojas — aplicativo'));
assert.ok(list.innerHTML.includes('Abrir no Conecta →')&&list.innerHTML.includes('Abrir em nova aba ↗')&&list.innerHTML.includes('target="_blank" rel="noopener noreferrer"'),'Ação interna distinta do destino externo');
context.CENTRAL_SELECTED_DEPARTMENT='all';context.CENTRAL_BROWSE_ALL=true;context.renderCentralLinks_();
assert.equal((list.innerHTML.match(/class="central-link-item/g)||[]).length,111);
for(const p of context.CENTRAL_LINKS_CATALOG.filter(x=>x.department!=='delivery'))assert.ok(list.innerHTML.includes(context.safe(p.url)),p.name+' continua disponível');
for(const p of context.CENTRAL_LINKS_CATALOG.filter(x=>x.department==='delivery'))assert.ok(!list.innerHTML.includes(context.safe(p.url)),p.name+' foi movido, sem duplicação');
assert.ok(folders[6].hidden);
assert.equal(context.conectaDeliveryTools_().length,5);
context.renderConectaDeliveryTools_();
assert.ok(index.includes('id="deliveryToolsSearch"')&&index.includes('id="deliveryToolsCount"')&&index.includes('conecta-panels-hero'),'Busca Delivery e hero Painéis');
assert.ok(styles.includes('var(--conecta-bacio-photo)')&&styles.includes('central-search-home.conecta-panels-hero'),'Foto Bacio existente no hero');
assert.ok(nodes.deliveryToolsCatalog.innerHTML.includes('Indicadores de Gestão de Cardápio')&&nodes.deliveryToolsCatalog.innerHTML.includes('SAC e Suporte Delivery')&&nodes.deliveryToolsCatalog.innerHTML.includes('Delivery — Portal')&&nodes.deliveryToolsCatalog.innerHTML.includes('Campanhas Promocionais')&&nodes.deliveryToolsCatalog.innerHTML.includes('https://app.tryotter.com/'));
nodes.deliveryToolsSearch={value:'otter'};nodes.deliveryToolsCount={textContent:''};context.renderConectaDeliveryTools_();assert.equal(nodes.deliveryToolsCount.textContent,'1 ferramenta encontrada');assert.ok(nodes.deliveryToolsCatalog.innerHTML.includes('https://app.tryotter.com/'));assert.ok(!nodes.deliveryToolsCatalog.innerHTML.includes('Campanhas Promocionais'));
nodes.deliveryToolsSearch.value='gestão cardápio';context.renderConectaDeliveryTools_();assert.equal(nodes.deliveryToolsCount.textContent,'2 ferramentas encontradas');
nodes.deliveryToolsSearch.value='SAC';context.renderConectaDeliveryTools_();assert.equal(nodes.deliveryToolsCount.textContent,'1 ferramenta encontrada');assert.ok(nodes.deliveryToolsCatalog.innerHTML.includes('SAC e Suporte Delivery'));
nodes.deliveryToolsSearch.value='naoexistente';context.renderConectaDeliveryTools_();assert.ok(nodes.deliveryToolsCatalog.innerHTML.includes('Nenhuma ferramenta encontrada.'));
nodes.deliveryToolsSearch.value='';context.renderConectaDeliveryTools_();assert.equal(nodes.deliveryToolsCount.textContent,'5 ferramentas encontradas');
input.value='Perda de Faturamento';context.CENTRAL_BROWSE_ALL=false;context.renderCentralLinks_();
assert.ok(list.innerHTML.includes('Perda de Faturamento'));assert.ok(!list.innerHTML.includes('data-central-delivery'));
input.value='Otter';context.renderCentralLinks_();assert.ok(list.innerHTML.includes('data-central-delivery'));
input.value='gestão de cardápio';context.renderCentralLinks_();
assert.ok(list.innerHTML.includes('data-central-delivery')&&!list.innerHTML.includes(context.safe(context.CENTRAL_LINKS_CATALOG.find(x=>x.name==='Indicadores de Gestão de Cardápio').url)));
const clicks=[];context.document.addEventListener=(event,fn)=>{if(event==='click')clicks.push(fn);};
for(const n of Object.values(nodes))n.addEventListener=()=>{};
let opened='';context.showPage=page=>{opened=page;};
context.bindCentralLinks_();
const clickShortcut=selector=>{
 let prevented=false;const ev={button:0,target:{closest(sel){return sel===selector?{}:null;}},preventDefault(){prevented=true;}};
 for(const fn of clicks)fn(ev);assert.equal(prevented,true);
};
clickShortcut('#centralLinksList [data-central-delivery]');assert.equal(opened,'deliveryTools');
input.value='solicitações';context.renderCentralLinks_();assert.ok(list.innerHTML.includes('data-central-request-history'));
clickShortcut('#centralLinksList [data-central-request-history]');assert.equal(opened,'campanhas');
input.value='tropicale';context.renderCentralLinks_();assert.ok(list.innerHTML.includes('Campanhas — Tropicale')&&list.innerHTML.includes('conecta-campaign-photo'));
for(const setup of [
 ()=>{menuCentral.hidden=true;},
 ()=>{menuCentral.hidden=false;context.AUTH_MODE='store';context.CURRENT_ROLE='marketing';},
 ()=>{context.AUTH_MODE='corporate';context.CURRENT_ROLE='admin';delete nodes['page-deliveryTools'];}
]){
 setup();input.value='gestão de cardápio';context.renderCentralLinks_();
 assert.equal(context.centralMovedDelivery_().length,0);
 assert.ok(list.innerHTML.includes('Indicadores de Gestão de Cardápio'));
 assert.ok(!list.innerHTML.includes('data-central-delivery'));
}
nodes['page-deliveryTools']={};menuCentral.hidden=false;menuSolic.hidden=true;
context.AUTH_MODE='corporate';context.CURRENT_ROLE='admin';
input.value='solicitações';context.renderCentralLinks_();assert.ok(!list.innerHTML.includes('data-central-request-history'));
assert.equal(context.CENTRAL_LINKS_CATALOG.length,111);
assert.ok(scripts.includes("if(page==='paineisOperacoes')page='central'"));
assert.ok(index.includes('id="page-campanhas"'),'Histórico da Central de Solicitações preservado');
console.log('OK — Painéis unificados: 111 recursos com configuração, 5 destinos Delivery, filtros, alias e fallback por perfil.');
