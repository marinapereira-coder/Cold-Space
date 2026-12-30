const assert=require('assert/strict'),fs=require('fs'),vm=require('vm');
const src=fs.readFileSync('Scripts.html','utf8'),html=fs.readFileSync('Index.html','utf8'),css=fs.readFileSync('Styles.html','utf8');
const ids=['campanhas','comunicados','central','calendario','agenda','cronograma','avaliacoes','chat','respostas','visitas','lojas','relatorios','acessos'];
const map=new Map(ids.map(id=>[id,{style:{display:''},hidden:false}]));
const sidebar={querySelector(s){let m=s.match(/data-page="([^"]+)"/);return m&&map.get(m[1]);}};
const host={innerHTML:'',key:'',getAttribute(){return this.key;},setAttribute(_,v){this.key=v},querySelectorAll(){return[]},querySelector(){return null;}};
const search={value:''},count={textContent:''},activity={dataset:{}},fakeTitle={querySelector(){return {outerHTML:'<svg></svg>'}}};
const nodes={sidebar,conectaHomeCatalog:{},conectaHomeModules:host,conectaHomeSearch:search,conectaHomeCount:count,conectaPrivateShortcutsTitle:fakeTitle,conectaHomeActivityDetails:activity};
const ctx={URL,window:{addEventListener(){}},document:{querySelector(){return null},getElementById(id){return nodes[id]||null}}};vm.createContext(ctx);
vm.runInContext(src.replace(/^\s*<script>\s*/,'').replace(/<\/script>\s*$/,''),ctx);
ctx.AUTH_MODE='corporate';ctx.CURRENT_ROLE='admin';ctx.APP_DATA={user:{email:'teste@bdil.com.br'},baseLojasPortalUrl:'https://sites.google.com/bdil.com.br/base-lojas/base-lojas'};ctx.conectaPrivateCanEnter_=()=>true;ctx.scheduleConectaDecorativeVisual_=()=>{};
ctx.renderConectaHomeCatalog_();
assert.match(host.innerHTML,/data-page="googleAgenda"[^>]*><strong>Minha Agenda<\/strong>/);
assert.doesNotMatch(host.innerHTML,/calendar\.google\.com/);
class AgendaElement{constructor(tag){this.tag=tag;this.children=[];this.style={};}replaceChildren(...items){this.children=items;}append(...items){this.children.push(...items);}}
const agendaHost=new AgendaElement('section');nodes.conectaGoogleAgendaHost=agendaHost;
ctx.document.createElement=tag=>new AgendaElement(tag);
assert.equal(ctx.conectaGoogleAgendaIdentity_(),'teste@bdil.com.br');
assert.equal(ctx.conectaRenderGoogleAgenda_(),true);
assert.equal(agendaHost.children.find(x=>x.tag==='iframe').src,'https://calendar.google.com/calendar/embed?src=teste%40bdil.com.br&ctz=America%2FSao_Paulo');
assert.equal(agendaHost.children.find(x=>x.tag==='a').href,'https://calendar.google.com/calendar/u/0/r?authuser=teste%40bdil.com.br');
assert.equal(agendaHost.children.find(x=>x.tag==='a').rel,'noopener noreferrer');
ctx.APP_DATA={user:{email:'outra@bdil.com.br'}};
assert.equal(ctx.conectaRenderGoogleAgenda_(),true);
assert.equal(agendaHost.children.filter(x=>x.tag==='iframe').length,1);
assert.match(agendaHost.children.find(x=>x.tag==='iframe').src,/outra%40bdil.com.br/);
ctx.conectaGoogleAgendaReset_();assert.equal(agendaHost.children.length,0);
ctx.APP_DATA={user:{email:'fora@example.invalid'}};assert.equal(ctx.conectaGoogleAgendaIdentity_(),'');assert.equal(ctx.conectaRenderGoogleAgenda_(),false);assert.equal(agendaHost.children.length,0);
ctx.APP_DATA={user:{email:'teste@bdil.com.br'},baseLojasPortalUrl:'https://sites.google.com/bdil.com.br/base-lojas/base-lojas'};
assert.doesNotMatch(host.innerHTML,/data-page="(?:avaliacoes|cronograma|chat)"/);
assert.match(host.innerHTML,/data-page="privateFavorites"/);
const order=['paineisOperacoes','paineisRH','paineisQualidade','paineisManutencao','paineisTreinamento','paineisMarketing','deliveryTools','paineisFinanceiro'];
let previous=-1;for(const id of order){const i=host.innerHTML.indexOf('data-page="'+id+'"');assert(i>previous,id);previous=i;}
ctx.AUTH_MODE='store';ctx.CURRENT_ROLE='loja';ctx.APP_DATA={user:{email:'lj0000@bdil.com.br'},baseLojasPortalUrl:'https://sites.google.com/bdil.com.br/base-lojas/base-lojas'};ctx.conectaPrivateCanEnter_=()=>false;host.key='';ctx.renderConectaHomeCatalog_();
assert.doesNotMatch(host.innerHTML,/calendar\.google\.com/);assert.doesNotMatch(host.innerHTML,/data-page="googleAgenda"/);assert.equal(ctx.conectaGoogleAgendaIdentity_(),'');assert.equal(ctx.conectaRenderGoogleAgenda_(),false);assert.match(host.innerHTML,/data-page="agenda"/);assert.doesNotMatch(host.innerHTML,/privateFavorites/);assert.equal(activity.open,true);
for(const id of ['page-googleAgenda','page-avaliacoes','page-cronograma','page-chat','topChatBtn','homeSummary','homePriorities','homeAnnouncements','homeStoreActivity','homeStoreRating','homeImportantDatesOpen','notificationButton','switchProfileLoginBtn','conectaPrivateShortcuts'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
assert.ok(css.includes('max-width:1500px')&&css.includes('height:150px')&&css.includes('height:132px')&&css.includes('repeat(4,minmax(0,1fr))')&&css.includes('Georgia,serif')&&css.includes('#3a1c13,#704b37')&&css.includes('#fcf7f2'));
assert.ok(!src.includes('marina.pereira@bdil.com.br%'));
console.log('v276 Minha Área: fontes e layout, 8 cards ordenados, Minha Agenda embutida por identidade corporate, fallback e troca de conta, ACL de loja/favoritos, rotas não removidas, chat existente.');

const embedBlock=src.slice(src.indexOf('// Only provider-generated, canonical, independently verified embed; exact source card.'),src.indexOf(" var h=document.createElement('header');",src.indexOf('// Only provider-generated, canonical, independently verified embed; exact source card.')));
assert.match(embedBlock,/item.name==='Experiência do Cliente'&&item.department==='operacoes'&&item.url==='https:\/\/datastudio.google.com\/u\/0\/reporting\/7f07f42e-ecf5-4555-8b58-382be15e700b\/page\/b8yiC'/);
assert.match(embedBlock,/item.name==='Meio de Pagamento'&&item.department==='financeiro'&&item.url==='https:\/\/lookerstudio.google.com\/s\/lzIcXi-iRds'/);
assert.equal((embedBlock.match(/officialEmbed='https:/g)||[]).length,2);
assert.match(embedBlock,/frame.src=officialEmbed/);assert.match(embedBlock,/original.href=item.url/);assert.match(embedBlock,/no-referrer/);
console.log('v279: Agenda por conta autenticada, dois embeds exatos e fallback preservado.');

ctx.CURRENT_PAGE='central';ctx.CONECTA_DEPARTMENT_SELECTED='financeiro|Meio de Pagamento||https://lookerstudio.google.com/s/lzIcXi-iRds';assert.equal(ctx.conectaVerifiedReportOpen_(),true);ctx.CONECTA_DEPARTMENT_SELECTED='financeiro|Outro||https://example.invalid';assert.equal(ctx.conectaVerifiedReportOpen_(),false);
