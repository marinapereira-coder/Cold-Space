'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'../..',p),'utf8');
const src=read('Scripts.html'),html=read('Index.html'),css=read('Styles.html');
const widget=()=>({style:{},hidden:false,children:[],appendChild(child){this.children.push(child);},replaceChildren(...children){this.children=children;},setAttribute(){}});
const nav=new Map(['campanhas','comunicados','central','calendario','agenda','cronograma','avaliacoes','chat','respostas','visitas','lojas','relatorios','acessos'].map(id=>[id,widget()]));
const sidebar={querySelector(s){const m=s.match(/data-page="([^"]+)"/);return m?nav.get(m[1]):null;}};
const opened=[];
const timers=[];
const nextWindow=()=>({closed:false,opener:{},document:{createElement:widget,documentElement:{},head:widget(),body:widget()},location:{replace(u){opened.push(u);}}});
let pop=nextWindow();
const ctx={URL,window:{addEventListener(){},open(){return pop;},setTimeout(fn){timers.push(fn);}},document:{querySelector(){return null;}}};
vm.createContext(ctx);vm.runInContext(src.replace(/^\s*<script>\s*/i,'').replace(/\s*<\/script>\s*$/i,''),ctx);
const ids=(query,mode,role,v)=>Array.from(ctx.conectaHomeCatalogItems_(sidebar,query,mode,role,v),e=>e[0]);
assert.deepEqual(ids('  RELATORIO ','corporate','admin',false),['paineisOperacoes','relatorios']);
assert.deepEqual(ids('PERMISSÕES','corporate','admin',false),['acessos']);
assert.deepEqual(ids('','store','marketing',true),['campanhas','respostas']);
assert.equal(ids('','store','loja',true).includes('lojas'),false);
assert.equal(ids('','store','loja',true).includes('respostas'),false);
assert.equal(ids('','corporate','consultor',true).includes('relatorios'),false);
assert.equal(ids('','corporate','consultor',true).includes('acessos'),false);
assert.equal(ids('','corporate','admin',false).includes('visitas'),false);
assert.equal(ids('','corporate','admin',true).includes('visitas'),true);
assert.deepEqual(ids('','corporate','',true),[]);
for(const hidden of ['cronograma','avaliacoes','chat'])assert.equal(ids('','corporate','admin',true).includes(hidden),false);
assert.equal(ids('','corporate','admin',true).includes('agenda'),true);
const privateIds=(q,mode,role,allowed)=>Array.from(ctx.conectaHomeCatalogItems_(sidebar,q,mode,role,false,allowed),e=>e[0]);
assert.deepEqual(privateIds('meus favoritos','corporate','admin',true),['privateFavorites']);
assert.deepEqual(privateIds('meus favoritos','corporate','admin',false),[]);
assert.deepEqual(privateIds('meus favoritos','corporate','loja',true),[]);
assert.deepEqual(privateIds('meus favoritos','store','loja',true),[]);
assert.equal(privateIds('inexistente','corporate','admin',true).includes('privateFavorites'),false);

nav.get('relatorios').style.display='none';
assert.deepEqual(ids('relatórios','corporate','admin',true),['paineisOperacoes']);
const valid=ctx.CENTRAL_LINKS_CATALOG[0].url;
assert.equal(ctx.conectaOpenCatalogDestination_('https://example.com/catalogo-impostor'),false);
assert.equal(ctx.conectaOpenCatalogDestination_('javascript:alert(1)'),false);
assert.equal(ctx.conectaOpenCatalogDestination_(valid),true);
assert.equal(pop.opener,null);
assert.equal(pop.document.head.children[0].content,'no-referrer');
assert.equal(pop.document.body.children[0].children[0].textContent,'Conecta');
assert.equal(opened.length,0);
timers.shift()();
assert.deepEqual(opened,[valid]);
pop=null;
assert.equal(ctx.conectaOpenCatalogDestination_(valid),false);
assert.ok(html.includes('onclick="backToCorporateSession()"')&&src.includes('.getBootstrapData();'));
assert.ok(html.includes('id="storeLoginPassword"')&&html.includes('id="storeRememberMe"')&&html.includes('id="passwordChangeBox"'));
assert.ok(html.includes('id="conectaHomeSearch"')&&html.includes('id="homeSummary"')&&html.includes('id="homeStoreActivity"'));
assert.ok(css.includes('.conecta-entry-brand')&&css.includes('data:image/webp;base64,')&&css.includes('prefers-reduced-motion'));
assert.ok(read('docs/BANCO_DE_REGRAS_BACIO_CONECTA.md').includes('BR-077'));
console.log('OK — BR-077: entrada visual, login preservado, catálogo por perfil e links externos limitados à Central.');
const portal=html.slice(html.indexOf('id="page-home"'),html.indexOf('             AGENDA'));
assert.ok(portal.indexOf('id="conectaHomeSearch"')<portal.indexOf('id="homeSummary"'));
assert.ok(portal.indexOf('class="conecta-portal-columns"')<portal.indexOf('id="homeSummary"'));
assert.ok(portal.indexOf('id="conectaHomeModules"')<portal.indexOf('id="conectaHomeActivityDetails"'));
assert.ok(portal.includes('id="homeSummary"')&&portal.includes('id="conectaHomeActivityDetails"'));
assert.ok(portal.includes('conecta-portal-agenda')&&portal.includes('id="homeAnnouncements"')&&portal.includes('id="homeStoreRating"'));
assert.ok(src.includes("['Operação','Minha rotina','Gestão','Acesso direto'].map")&&src.includes('conecta-portal-group-grid'));
console.log('OK — BR-078: novo cabeçalho, áreas, conteúdo e escopo dos perfis preservados.');

const campaignFake='https://script.google.com/a/macros/bdil.com.br/s/'+('A'.repeat(60))+'/exec';
const codeCtx={};vm.createContext(codeCtx);vm.runInContext(read('Code.js'),codeCtx);
assert.equal(codeCtx.validaUrlCampanhasConecta_(campaignFake),campaignFake);
assert.equal(codeCtx.validaUrlCampanhasConecta_(campaignFake.replace('/a/macros/bdil.com.br/','/a/bdil.com.br/macros/')),campaignFake);
for(const bad of [campaignFake+'?campo=x',campaignFake+'#campo',campaignFake.replace('bdil.com.br','outside.example'),campaignFake.replace('/exec','/dev'),'javascript:void(0)','']) {
 ctx.APP_DATA={campanhasPortalUrl:bad};
 assert.equal(ctx.conectaCampaignPanelUrl_(),'');
 assert.equal(codeCtx.validaUrlCampanhasConecta_(bad),'');
 assert.deepEqual(ids('tropicale','corporate','admin',true),[]);
}
ctx.APP_DATA={campanhasPortalUrl:campaignFake};
assert.deepEqual(ids('tropicale','corporate','admin',true),['paineisMarketing']);
assert.deepEqual(ids('tropicale','store','loja',false),['paineisMarketing']);
assert.deepEqual(ids('tropicale','corporate','',true),[]);
pop=nextWindow();assert.equal(ctx.conectaOpenCampaignPanel_(),true);
assert.equal(pop.opener,null);timers.shift()();assert.equal(opened.at(-1),campaignFake);
pop=null;assert.equal(ctx.conectaOpenCampaignPanel_(),false);
assert.ok(html.includes('id="conectaReturnHome"')&&css.includes('.app-shell #sidebar,.app-shell .topbar #mobileMenuBtn'));
console.log('OK — BR-079: Minha Área, destino validado, abertura em outra aba e fallback.');

assert.ok(!html.includes('CONECTA_CAMPANHAS_URL')&&read('Code.js').includes('comPainelCampanhasConecta_(getRealBootstrap_(email))'));
ctx.safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const compact=ctx.conectaHomeAnnouncementsHtml_([
 {isComunicado:true,id:'avis"1',title:'Comunicado <interno>',dateLabel:'21/12',excerpt:'CONTEÚDO INTEGRAL'},
 {requiresCorrection:true,demandId:'cor-2',title:'Ajuste'},
 {id:'info-3',title:'Informativo'},
 {id:'oculto-4',title:'Não é um dos três recentes'}
]);
assert.ok(compact.includes('data-home-notice="avis&quot;1"')&&compact.includes('&lt;interno&gt;')&&compact.includes('21/12'));
assert.ok(compact.includes('data-home-notice="cor-2"')&&compact.includes('Aguardando correção')&&compact.includes('data-page="comunicados"'));
assert.equal((compact.match(/<li>/g)||[]).length,3);
assert.ok(!compact.includes('CONTEÚDO INTEGRAL')&&!compact.includes('Editar')&&!compact.includes('Excluir'));
assert.ok(ctx.conectaHomeAnnouncementsHtml_([]).includes('Nenhum comunicado recente'));
assert.ok(src.includes('list.map(announcementHtml)')&&html.includes('aria-label="Ver todos os comunicados"'));
console.log('OK — BR-080: resumo de três comunicados, detalhe e página completa preservados.');
const baseLojasPortal=['https://sites.google.com','bdil.com.br','base-lojas','base-lojas'].join('/');
ctx.APP_DATA={baseLojasPortalUrl:baseLojasPortal};
assert.equal(codeCtx.validaBaseLojasConecta_(baseLojasPortal),baseLojasPortal);
assert.deepEqual(ids('base lojas','corporate','admin',true),['paineisOperacoes']);
assert.deepEqual(ids('base lojas','store','marketing',true),[]);
nav.get('central').style.display='none';
assert.deepEqual(ids('base lojas','corporate','admin',true),[]);
nav.get('central').style.display='';
for(const bad of [baseLojasPortal+'?url=x',baseLojasPortal+'#pagina',baseLojasPortal.replace('sites.google.com','outside.example'),baseLojasPortal.replace('/bdil.com.br/','/example.com/'),'']){
 ctx.APP_DATA={baseLojasPortalUrl:bad};
 assert.equal(codeCtx.validaBaseLojasConecta_(bad),'');
 assert.deepEqual(ids('base lojas','corporate','admin',true),[],'Links antigos não podem reaparecer se o portal não estiver configurado');
}
ctx.APP_DATA={baseLojasPortalUrl:baseLojasPortal};
pop=nextWindow();assert.equal(ctx.conectaOpenBaseLojas_(),true);assert.equal(pop.opener,null);
timers.shift()();assert.equal(opened.at(-1),baseLojasPortal);
pop=null;assert.equal(ctx.conectaOpenBaseLojas_(),false);
console.log('OK — BR-081: Base Lojas em Operação; pesquisa, acesso e destino verificados.');
const ops=Array.from(ctx.conectaOpsPanelsItems_(''));
assert.equal(ops.length,8);
assert.ok(ops.every(x=>x.department==='operacoes'&&x.type==='Dashboard'));
assert.deepEqual(Array.from(ctx.conectaOpsPanelsItems_('perda'),x=>x.name),['Perda de Faturamento']);
assert.deepEqual(Array.from(ctx.conectaOpsPanelsItems_('estoque logistica'),x=>x.name),['Diferença de Quilos de Gelato']);
assert.deepEqual(ids('painéis operações','corporate','admin',true),['paineisOperacoes']);
assert.deepEqual(ids('painéis operações','store','marketing',true),[]);
nav.get('central').style.display='none';
assert.deepEqual(ids('painéis operações','corporate','admin',true),[]);
nav.get('central').style.display='';
pop=nextWindow();
const other=ctx.CENTRAL_LINKS_CATALOG.find(x=>x.department==='operacoes'&&x.type==='Planilha');
assert.equal(ctx.conectaOpenOpsPanel_(other.url),false);
assert.equal(ctx.conectaOpenOpsPanel_(ops[0].url),true);
assert.equal(pop.opener,null);timers.shift()();assert.equal(opened.at(-1),ops[0].url);
pop=null;assert.equal(ctx.conectaOpenOpsPanel_(ops[0].url),false);
assert.ok(html.includes('id="page-paineisOperacoes"')&&html.includes('id="page-relatorios"'));
console.log('OK — BR-082: oito painéis de Operações, busca, escopo e abertura individual.');
ctx.APP_DATA={deliveryPromocoesUrl:campaignFake};
assert.deepEqual(ids('delivery','corporate','admin',true),['deliveryTools']);
assert.deepEqual(ids('delivery','store','loja',false),['deliveryTools']);
assert.deepEqual(ids('delivery','store','marketing',false),[]);
assert.deepEqual(Array.from(ctx.conectaDeliveryTools_(),x=>x.url),[campaignFake,'https://app.tryotter.com/',ctx.conectaApprovedEmbed_('gerador'),...Array.from(ctx.CENTRAL_LINKS_CATALOG.filter(x=>x.department==='delivery'),x=>x.url),ctx.conectaApprovedEmbed_('performance'),ctx.conectaApprovedEmbed_('cancelamentos')]);
assert.deepEqual(ids('GESTÃO DE CARDÁPIO','corporate','admin',true),['deliveryTools']);
assert.deepEqual(ids('CONFERÊNCIA DE CARDÁPIO','store','loja',false),['deliveryTools']);
assert.deepEqual(ids('gestão de cardápio','store','marketing',false),[]);
assert.deepEqual(Array.from(ctx.conectaDeliveryTools_(),x=>x.title),['Campanhas Promocionais','Gestão de Cardápio','Gerador de mensagens para gestão de cardápio','Indicadores de Gestão de Cardápio','SAC e Suporte Delivery','Delivery — Portal','Perdas Financeiras e Desativações','Cancelamentos e Super Restaurante']);
assert.ok(ctx.conectaDeliveryTools_()[1].description.includes('conta da sua loja')&&ctx.conectaDeliveryTools_()[1].description.includes('Menu'));
const deliveryHost={innerHTML:''};
const deliveryOldGet=ctx.document.getElementById;
ctx.document.getElementById=id=>id==='deliveryToolsCatalog'?deliveryHost:null;
ctx.renderConectaDeliveryTools_();
assert.ok(deliveryHost.innerHTML.includes('Gestão de Cardápio')&&deliveryHost.innerHTML.includes('data-delivery-tool="cardapio"')&&deliveryHost.innerHTML.includes('Campanhas Promocionais'));
assert.ok(!deliveryHost.innerHTML.includes('target="_blank"'),'Menu lateral não deve abrir nova aba automaticamente');
assert.equal(ctx.conectaDeliveryEmbedUrl_(ctx.conectaDeliveryTools_()[0]),campaignFake);
assert.equal(ctx.conectaDeliveryEmbedUrl_(ctx.conectaDeliveryTools_()[1]),'');
ctx.document.getElementById=deliveryOldGet;
const cardapioIndicador=ctx.CENTRAL_LINKS_CATALOG.find(x=>x.name==='Indicadores de Gestão de Cardápio'&&x.department==='delivery'&&x.type==='Dashboard');
assert.ok(cardapioIndicador&&cardapioIndicador.url!=='https://app.tryotter.com/');

ctx.APP_DATA={deliveryPromocoesUrl:'https://example.com'};
assert.equal(ctx.conectaDeliveryTools_()[0].url,'');
assert.equal(ctx.conectaOpenDeliveryTool_('promocoes'),false);
pop=nextWindow();assert.equal(ctx.conectaOpenDeliveryTool_('cardapio'),true);
assert.equal(pop.opener,null);timers.shift()();assert.equal(opened.at(-1),'https://app.tryotter.com/');
assert.ok(html.includes('id="page-deliveryTools"')&&html.includes('id="deliveryToolsCatalog"'));
console.log('OK — BR-084: Delivery, links validados e sem carregar cardápio de outra loja.');
require('../../tests/conecta-delivery-viewer.js');

ctx.APP_DATA={baseLojasPortalUrl:baseLojasPortal};
assert.equal(ctx.conectaOpsBaseLojasMatches_('base lojas'),true);
assert.equal(ctx.conectaOpsBaseLojasMatches_(''),true);
assert.equal(ctx.conectaOpsBaseLojasMatches_('hora pico'),false);
assert.equal(ids('','corporate','admin',true).includes('baseLojas'),false);
ctx.APP_DATA={};
assert.equal(ctx.conectaOpsBaseLojasMatches_(''),false);
assert.ok(src.includes('#opsPanelsCatalog [data-conecta-base-lojas]')&&src.includes('Consulta de lojas'));
console.log('OK — BR-083: Base Lojas dentro do catálogo, com busca e sem duplicação.');

// Composição: Minha Área tem ambos os cards e Base Lojas só no catálogo de Operações.
ctx.APP_DATA={baseLojasPortalUrl:baseLojasPortal,deliveryPromocoesUrl:campaignFake};
assert.deepEqual(ids('base lojas','corporate','admin',true),['paineisOperacoes']);
assert.deepEqual(ids('gestão de cardápio','corporate','admin',true),['deliveryTools']);
assert.equal(ids('','store','loja',false).includes('baseLojas'),false);
const opsHost={innerHTML:''},opsCount={textContent:''},opsSearch={value:''};
ctx.document.getElementById=id=>({opsPanelsCatalog:opsHost,opsPanelsCount:opsCount,opsPanelsSearch:opsSearch}[id]||null);
ctx.renderConectaOpsPanels_();assert.equal((opsHost.innerHTML.match(/data-ops-panel/g)||[]).length,8);
assert.ok(opsHost.innerHTML.includes('Consulta de lojas')&&opsHost.innerHTML.includes(baseLojasPortal));
assert.equal(opsCount.textContent,'8 painéis e 1 consulta');
opsSearch.value='base lojas';ctx.renderConectaOpsPanels_();assert.equal((opsHost.innerHTML.match(/data-ops-panel/g)||[]).length,0);
assert.ok(opsHost.innerHTML.includes(baseLojasPortal));
console.log('OK — composição PR60/61/62: Base Lojas dentro de Painéis de Operações, Delivery/Otter e acessos separados.');

// Sete departamentos diretos, Delivery separado, permissões e busca por setor.
const allDepartments=['paineisOperacoes','paineisRH','paineisQualidade','paineisManutencao','paineisTreinamento','paineisMarketing','paineisFinanceiro'];
for(const p of allDepartments){assert.ok(ids('','corporate','admin',true).includes(p));assert.ok(ids('','store','loja',false).includes(p));assert.ok(!ids('','store','marketing',false).includes(p));}
assert.deepEqual(ids('folha de ponto','corporate','admin',true),['paineisRH']);
assert.deepEqual(ids('tropicale','corporate','admin',true),[]); // painel não configurado neste cenário
assert.deepEqual(ids('otter','corporate','admin',true),['deliveryTools']);
assert.ok(!ids('qualidade','corporate','admin',true).includes('paineisOperacoes'));
console.log('OK — BR-091: cartões departamentais diretamente na Minha Área, sem ampliar acessos.');
