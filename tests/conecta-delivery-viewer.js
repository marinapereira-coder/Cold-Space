const assert=require('node:assert/strict');
const fs=require('node:fs');
const script=fs.readFileSync('Scripts.html','utf8');
const index=fs.readFileSync('Index.html','utf8');
const css=fs.readFileSync('Styles.html','utf8');
assert.match(index,/<img id="conectaDeliveryPhoto" class="conecta-delivery-photo"/);
assert.match(index,/conecta-delivery-workspace/);
assert.match(css,/#page-deliveryTools .conecta-delivery-workspace/);
assert.match(script,/if\(page==='deliveryTools'\)\{renderConectaDeliveryTools_\(\);if\(!CONECTA_DELIVERY_SELECTED\)conectaSelectDeliveryTool_\('promocoes'\)/);
assert.match(script,/function clearStoreSession\(\)\{[^\n]*conectaResetDeliveryViewer_\(\)/);
const moduleText=script.slice(script.indexOf('var CONECTA_DELIVERY_SELECTED'),script.indexOf('function conectaOpsPanelsItems_'));
class Element{constructor(tag){this.tag=tag;this.children=[];this.innerHTML='';this.textContent='';}replaceChildren(...items){this.children=items;}append(...items){this.children.push(...items);}}
const ops=new Element('section'),legacy=new Element('section'),main=new Element('section'),nav=new Element('nav'),search={value:''},count=new Element('p');
const doc={getElementById(id){return {centralOpsEmbed:ops,legacyOpsEmbed:legacy,deliveryToolsViewer:main,deliveryToolsCatalog:nav,deliveryToolsSearch:search,deliveryToolsCount:count,sidebar:new Element('aside')}[id]},createElement(tag){return new Element(tag)}};
const official='https://script.google.com/a/macros/bdil.com.br/s/'+ 'A'.repeat(40)+'/exec';
const items=[{id:'promocoes',title:'Campanhas Promocionais',url:official,description:'Calendário'},{id:'cardapio',title:'Gestão de Cardápio',url:'https://example.invalid/menu',description:'Cardápio'}];
const f=new Function('document','items','official','assert',`var CURRENT_PAGE='deliveryTools',AUTH_MODE='corporate',CURRENT_ROLE='admin',allowed=true;
function conectaOpsPanelsAllowed_(){return allowed;}
function conectaDeliveryTools_(){return items}
function conectaBaseLojasPortalUrl_(){return 'https://sites.google.com/bdil.com.br/base-lojas/base-lojas'}
var CENTRAL_LINKS_CATALOG=[{name:'Vendas',department:'operacoes',url:"https://script.google.com/a/macros/bdil.com.br/s/AKfycbx5QQY_P3wvgw4xlOvA4xqTAt6g-PfnDHrGpAAkj4t1_SnGwwVI3XhC8H0muG2JtEi2/exec#hp"}];
function centralSafeUrl_(url){return /^https:\\/\\//.test(url||'')?url:''}
function conectaDeliveryToolsMatches_(item,query){return item.title.toLowerCase().includes(query.toLowerCase())}
function safe(x){return String(x)}
function conectaCardIcon_(item){return item.id==='promocoes'?'megaphone':'menu'}
`+moduleText+`
assert.equal(conectaDeliveryEmbedUrl_(items[0]),official);
assert.equal(conectaDeliveryEmbedUrl_({id:'promocoes',url:official+'?unknown=1'}),'');
assert.equal(conectaDeliveryEmbedUrl_({id:'cardapio',url:official}),'');
for(const id of ['performance','cancelamentos','gerador']){const url=conectaApprovedEmbed_(id);assert.equal(conectaDeliveryEmbedUrl_({id,url}),url);assert.equal(conectaDeliveryEmbedUrl_({id,url:url+'?tamper=1'}),'');assert.equal(conectaDeliveryEmbedUrl_({id:'cardapio',url}),'');}
assert.equal(conectaDeliveryEmbedUrl_({id:'vendas',url:conectaApprovedEmbed_('vendas')}),'');
assert.equal(conectaSelectDeliveryTool_('promocoes'),true);
assert.match(document.getElementById('deliveryToolsCatalog').innerHTML,/data-conecta-icon="megaphone"/);
assert.equal(document.getElementById('deliveryToolsCatalog').innerHTML.includes('<span>Calendário</span>'),false);
const viewer=document.getElementById('deliveryToolsViewer');
assert.equal(viewer.children.filter(x=>x.tag==='iframe').length,1);
assert.equal(viewer.children.find(x=>x.tag==='iframe').src,official);
const frame=viewer.children.find(x=>x.tag==='iframe');
assert.equal(conectaSelectDeliveryTool_('promocoes'),true);
assert.equal(viewer.children.find(x=>x.tag==='iframe'),frame);
assert.equal(conectaSelectDeliveryTool_('cardapio'),true);
assert.equal(viewer.children.filter(x=>x.tag==='iframe').length,0);
assert.equal(viewer.children[0].children[1].target,'_blank');
assert.equal(viewer.children[0].children[1].rel,'noopener noreferrer');
document.getElementById('deliveryToolsSearch').value='Campanhas';renderConectaDeliveryTools_();
assert.match(document.getElementById('deliveryToolsCatalog').innerHTML,/Campanhas Promocionais/);
assert.doesNotMatch(document.getElementById('deliveryToolsCatalog').innerHTML,/Gestão de Cardápio/);
conectaResetDeliveryViewer_();assert.equal(viewer.children.length,0);
items.push({id:'gerador',title:'Gerador de mensagens para gestão de cardápio',description:'Copiar sem enviar',url:conectaApprovedEmbed_('gerador')});
assert.equal(conectaSelectDeliveryTool_('gerador'),true);const gf=viewer.children.find(x=>x.tag==='iframe');assert.equal(gf.src,conectaApprovedEmbed_('gerador'));assert.equal(gf.allow,'clipboard-write');assert.equal(viewer.children[0].children[1].href,gf.src);assert.equal(viewer.children[0].children[1].rel,'noopener noreferrer');
conectaResetDeliveryViewer_();assert.equal(viewer.children.length,0);
allowed=false;assert.equal(conectaSelectDeliveryTool_('promocoes'),false);
allowed=true;CURRENT_PAGE='home';assert.equal(conectaSelectDeliveryTool_('promocoes'),false);
assert.equal(conectaSelectOpsEmbed_('base'),false);
CURRENT_PAGE='central';assert.equal(conectaSelectOpsEmbed_('base'),true);
const op=document.getElementById('centralOpsEmbed');assert.equal(op.hidden,false);assert.equal(op.children.find(x=>x.tag==='iframe').src,conectaApprovedEmbed_('base'));
assert.equal(op.children[0].children[1].href,conectaApprovedEmbed_('base'));assert.equal(op.children[0].children[1].rel,'noopener noreferrer');
assert.equal(conectaSelectOpsEmbed_('vendas'),true);assert.equal(op.children.find(x=>x.tag==='iframe').src,conectaApprovedEmbed_('vendas'));
assert.equal(conectaSelectOpsEmbed_('performance'),false);conectaResetDeliveryViewer_();assert.equal(op.hidden,true);assert.equal(op.children.length,0);
allowed=false;assert.equal(conectaSelectOpsEmbed_('base'),false);
`);
f(doc,items,official,assert);
console.log('Delivery: embed de Growth, fallback, busca, limpeza da sessão e ACL OK');
