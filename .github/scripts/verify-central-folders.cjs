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
new vm.Script(scripts.slice(scripts.indexOf('function conectaCardIcon_('),scripts.indexOf('var CONECTA_HOME_MODULES_='))).runInContext(context);
new vm.Script(scripts.slice(start,stop),{filename:'CentralOperations.js'}).runInContext(context);
assert.equal(context.CENTRAL_LINKS_CATALOG.length,109,'111 referências menos os dois acessos Base Lojas obsoletos');
assert.equal(new Set(context.CENTRAL_LINKS_CATALOG.map(x=>x.url)).size,109,'Nenhuma URL duplicada');

for(const id of ['centralSearchForm','centralSearch','centralSearchClear','centralSearchFeedback','centralLinksArea','centralLinksList','centralMainSections','centralFavoritesToggle','centralFavoritesPanel','centralBaseFavorite','centralOperationsExtras'])assert.ok(index.includes('id="'+id+'"'));
assert.ok(!index.includes('id="centralDepartmentGrid"')&&!index.includes('id="centralViewAllBtn"'),'Pastas intermediárias removidas');
for(const item of ['Bacio di Latte','Uni Bacio','Corriere','Portal de Operações'])assert.ok(index.includes('<strong>'+item+'</strong>'));
assert.ok(index.includes('<strong>Corriere</strong><span>Portal oficial ↗</span>')&&index.includes('https://sites.google.com/bdil.com.br/corrieredelgelato/in%C3%ADcio?authuser=0'));
assert.ok(!index.includes('1xiEt-7unlR0Ne322BHZcaUzGzBBMe424'));
assert.equal((index.match(/data-central-quick="/g)||[]).length,3);
assert.ok(!context.CENTRAL_LINKS_CATALOG.some(x=>x.department==='operacoes'&&['Base Lojas','Base Lojas — aplicativo'].includes(x.name)));
assert.ok(!context.centralSafeUrl_('javascript:alert(1)'));
assert.ok(context.CENTRAL_LINKS_CATALOG.some(item=>item.name==='Vendas'&&item.url.endsWith('/exec#hp')&&item.department==='operacoes'));

const classFlags=new Map();
const main={classList:{toggle(key,value){classFlags.set(key,value)}}};
const list={innerHTML:''},input={value:''},results={hidden:true},feedback={textContent:''};
const clear={hidden:true},all={textContent:''},title={textContent:''},subtitle={textContent:''};
const nodes={
 centralLinksList:list,centralSearch:input,centralLinksArea:results,
 centralMainSections:main,centralSearchFeedback:feedback,centralSearchClear:clear,
 centralViewAllBtn:all,centralLinksTitle:title,centralLinksSubtitle:subtitle
};
const widget=()=>({hidden:false,textContent:'',setAttribute(){},addEventListener(){},classList:{toggle(){}}});
for(const key of ['centralPanelsTitle','centralPanelsSubtitle','centralSearchLabel','centralOperationsExtras','centralFavoritesToggle','centralFavoritesPanel','centralBaseFavorite','centralSearchForm'])nodes[key]=widget();
context.document={getElementById(id){return nodes[id]||null},querySelectorAll(){return []}};

const opsStart=scripts.indexOf('function conectaOpsPanelsAllowed_(');
const opsEnd=scripts.indexOf('function renderConectaHomeCatalog_(',opsStart);
assert.ok(opsStart>0&&opsEnd>opsStart);
new vm.Script(scripts.slice(opsStart,opsEnd)).runInContext(context);
assert.ok(rules.includes('BR-091'));
assert.ok(styles.includes('.central-search-home')&&styles.includes('.central-main-sections.central-is-searching'));
assert.ok(styles.includes('#page-central .central-link-grid>.central-link-item')&&styles.includes('background:linear-gradient(30deg,#301a13,#6b4736)')&&styles.includes('font:600 clamp(20px,2.05vw,26px)/1.15 Cormorant,Georgia,serif'));
assert.ok(styles.includes('@media(max-width:1100px){#page-central .central-link-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}')&&styles.includes('@media(max-width:760px){#page-central .central-link-grid{grid-template-columns:minmax(0,1fr);'));
const expected=context.CENTRAL_LINKS_CATALOG.filter(x=>x.department==='operacoes'&&x.type==='Dashboard');
assert.equal(expected.length,8);
const menuCentral={hidden:false,style:{display:''}},menuSolic={hidden:false,style:{display:''}};
nodes.sidebar={querySelector(sel){return sel.includes('campanhas')?menuSolic:menuCentral;}};
nodes['page-deliveryTools']={};nodes.deliveryToolsCatalog={innerHTML:''};
context.AUTH_MODE='corporate';context.CURRENT_ROLE='admin';
const camp='https://script.google.com/a/macros/bdil.com.br/s/'+'A'.repeat(60)+'/exec';
const promo='https://script.google.com/a/macros/bdil.com.br/s/'+'B'.repeat(60)+'/exec';
context.APP_DATA={baseLojasPortalUrl:'https://sites.google.com/bdil.com.br/base-lojas/base-lojas',campanhasPortalUrl:camp,deliveryPromocoesUrl:promo};
const departments=['operacoes','rh','qualidade','manutencao','treinamento','marketing','financeiro'];
const routes=['paineisOperacoes','paineisRH','paineisQualidade','paineisManutencao','paineisTreinamento','paineisMarketing','paineisFinanceiro'];
const counts=[31,31,15,9,6,9,8];
departments.forEach((dept,i)=>{
 assert.equal(context.centralDepartmentForPage_(routes[i]),dept);
 context.prepareCentralDepartment_(dept,'');context.renderCentralLinks_();
 assert.equal(results.hidden,false);
 assert.equal(nodes.centralPanelsTitle.textContent,context.centralDepartmentTitle_(dept));
 assert.equal(nodes.centralOperationsExtras.hidden,dept!=='operacoes');
 assert.equal(nodes.centralFavoritesToggle.hidden,dept!=='operacoes');
 assert.equal((list.innerHTML.match(/class="conecta-department-menu-item/g)||[]).length,counts[i],dept);
 assert.equal((list.innerHTML.match(/data-conecta-icon="/g)||[]).length,counts[i],'Ícones de '+dept);
 assert.ok(list.innerHTML.includes('class="conecta-department-group"'));
 assert.equal(context.CONECTA_DEPARTMENT_MENU_ITEMS.length,counts[i]);
 for(const link of context.conectaCatalogForProfile_(nodes.sidebar,'corporate','admin').filter(x=>x.department===dept&&x.url))assert.ok(context.CONECTA_DEPARTMENT_MENU_ITEMS.some(x=>x.url===link.url&&x.name===link.name),link.name);
 input.value='BÁSE LÓJAS';context.renderCentralLinks_();
 assert.equal(list.innerHTML.includes('Base Lojas — portal'),dept==='operacoes');
 assert.ok(!list.innerHTML.includes('Base Lojas — aplicativo'));
 input.value='';context.renderCentralLinks_();assert.equal((list.innerHTML.match(/class="conecta-department-menu-item/g)||[]).length,counts[i]);
});
context.prepareCentralDepartment_('operacoes','');context.renderCentralLinks_();
for(const p of expected)assert.ok(context.CONECTA_DEPARTMENT_MENU_ITEMS.some(x=>x.url===p.url));
assert.ok(list.innerHTML.includes('Solicitações e histórico')&&list.innerHTML.includes('Base Lojas — portal'));
assert.ok(!list.innerHTML.includes('Base Lojas — aplicativo')&&!list.innerHTML.includes('Folha de Ponto'));
assert.ok(list.innerHTML.includes('data-conecta-department-tool'));
input.value='lojas base';context.renderCentralLinks_();assert.equal((list.innerHTML.match(/class="conecta-department-menu-item/g)||[]).length,1);
assert.ok(list.innerHTML.includes('Base Lojas — portal'));
input.value='CIAO!';context.renderCentralLinks_();assert.ok(list.innerHTML.includes('Nenhum link encontrado'));
context.prepareCentralDepartment_('qualidade','CIAO!');context.renderCentralLinks_();assert.ok(list.innerHTML.includes('CIAO!'));
input.value='xzyqnaonexiste';context.renderCentralLinks_();assert.ok(list.innerHTML.includes('Nenhum link encontrado')&&feedback.textContent.includes('0 resultados'));
assert.equal(context.centralMovedDelivery_().length,3);
assert.equal(context.conectaDeliveryTools_().length,8);
context.renderConectaDeliveryTools_();
assert.ok(index.includes('id="deliveryToolsSearch"')&&index.includes('id="deliveryToolsCount"')&&index.includes('conecta-panels-hero'),'Busca Delivery e hero Painéis');
assert.ok(styles.includes('var(--conecta-bacio-photo)')&&styles.includes('central-search-home.conecta-panels-hero'),'Foto Bacio existente no hero');
assert.ok(nodes.deliveryToolsCatalog.innerHTML.includes('Indicadores de Gestão de Cardápio')&&nodes.deliveryToolsCatalog.innerHTML.includes('SAC e Suporte Delivery')&&nodes.deliveryToolsCatalog.innerHTML.includes('Delivery — Portal')&&nodes.deliveryToolsCatalog.innerHTML.includes('Campanhas Promocionais')&&nodes.deliveryToolsCatalog.innerHTML.includes('data-delivery-tool="cardapio"'));
nodes.deliveryToolsSearch={value:'otter'};nodes.deliveryToolsCount={textContent:''};context.renderConectaDeliveryTools_();assert.equal(nodes.deliveryToolsCount.textContent,'1 ferramenta encontrada');assert.ok(nodes.deliveryToolsCatalog.innerHTML.includes('data-delivery-tool="cardapio"'));assert.ok(!nodes.deliveryToolsCatalog.innerHTML.includes('Campanhas Promocionais'));
nodes.deliveryToolsSearch.value='gestão cardápio';context.renderConectaDeliveryTools_();assert.equal(nodes.deliveryToolsCount.textContent,'3 ferramentas encontradas');
nodes.deliveryToolsSearch.value='SAC';context.renderConectaDeliveryTools_();assert.equal(nodes.deliveryToolsCount.textContent,'1 ferramenta encontrada');assert.ok(nodes.deliveryToolsCatalog.innerHTML.includes('SAC e Suporte Delivery'));
nodes.deliveryToolsSearch.value='naoexistente';context.renderConectaDeliveryTools_();assert.ok(nodes.deliveryToolsCatalog.innerHTML.includes('Nenhuma ferramenta encontrada.'));
nodes.deliveryToolsSearch.value='';context.renderConectaDeliveryTools_();assert.equal(nodes.deliveryToolsCount.textContent,'8 ferramentas encontradas');
context.prepareCentralDepartment_('operacoes','Perda de Faturamento');context.renderCentralLinks_();
assert.ok(list.innerHTML.includes('Perda de Faturamento'));
input.value='Otter';context.renderCentralLinks_();assert.ok(!list.innerHTML.includes('data-central-delivery')&&list.innerHTML.includes('Nenhum link encontrado'));
// Testa clique real do novo menu com DOM mínimo: seleção, origem exata, fallback, ACL e navegação interna.
class Node {constructor(tag='div'){this.tag=tag;this.children=[];this.hidden=false;this.textContent='';this.classList={toggle(){}};} replaceChildren(...items){this.children=items;} append(...items){this.children.push(...items);} querySelectorAll(){return [];} setAttribute(){} removeAttribute(){}}
nodes.centralDepartmentViewer=new Node();nodes.centralOpsEmbed=new Node();nodes.legacyOpsEmbed=new Node();list.querySelectorAll=()=>[];
context.document.createElement=tag=>new Node(tag);context.CURRENT_PAGE='central';
let opened='';context.showPage=page=>{opened=page;};
context.prepareCentralDepartment_('operacoes','solicitações');context.renderCentralLinks_();
assert.ok(list.innerHTML.includes('Solicitações e histórico'));
assert.equal(context.conectaSelectDepartmentTool_('0'),true);
let go=nodes.centralDepartmentViewer.children[0].children.find(x=>x.tag==='button');assert.ok(go);go.onclick();assert.equal(opened,'campanhas');
context.prepareCentralDepartment_('marketing','tropicale');context.renderCentralLinks_();
assert.ok(list.innerHTML.includes('Campanhas — Tropicale'));assert.equal(context.conectaSelectDepartmentTool_('0'),true);
let original=nodes.centralDepartmentViewer.children[0].children.find(x=>x.tag==='a');assert.equal(original.href,camp);assert.equal(original.target,'_blank');assert.equal(original.rel,'noopener noreferrer');
assert.equal(nodes.centralDepartmentViewer.children.find(x=>x.tag==='iframe').src,camp);
context.prepareCentralDepartment_('operacoes','Base Lojas');context.renderCentralLinks_();assert.equal(context.conectaSelectDepartmentTool_('0'),true);
assert.equal(nodes.centralOpsEmbed.children.find(x=>x.tag==='iframe').src,context.conectaApprovedEmbed_('base'));
context.prepareCentralDepartment_('operacoes','Vendas');context.renderCentralLinks_();let sale=context.CONECTA_DEPARTMENT_MENU_ITEMS.findIndex(x=>x.name==='Vendas');assert.ok(sale>=0);assert.equal(context.conectaSelectDepartmentTool_(String(sale)),true);assert.equal(nodes.centralOpsEmbed.children.find(x=>x.tag==='iframe').src,context.conectaApprovedEmbed_('vendas'));
menuCentral.hidden=true;assert.equal(context.conectaSelectDepartmentTool_(String(sale)),false);menuCentral.hidden=false;
menuSolic.hidden=true;context.prepareCentralDepartment_('operacoes','solicitações');context.renderCentralLinks_();assert.ok(!list.innerHTML.includes('Solicitações e histórico'));
assert.equal(context.CENTRAL_LINKS_CATALOG.length,109);
assert.ok(scripts.includes("if(department){prepareCentralDepartment_(department,departmentQuery);page='central';}"));
assert.ok(index.includes('id="page-campanhas"'),'Histórico da Central de Solicitações preservado');
console.log('OK — Painéis unificados: 109 referências estáticas, menus setoriais, clique, fallback, ACL e busca isolada por departamento.');
