'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('Index.html'),css=read('Styles.html'),scripts=read('Scripts.html');
assert.ok(html.includes('id="homeImportantDatesDialog"')&&html.includes('aria-haspopup="dialog"'));
assert.ok(html.includes('Dezembro 2026')&&!html.includes('data:image/png;base64,'),'Não transportar PNG no HTML inicial.');
assert.ok(css.includes('grid-template-columns:minmax(0,1fr) auto')&&css.includes('.conecta-dates-dialog-scroll img{display:block;width:100%;min-width:760px;height:auto'));
const sources=['HomeCalendar.js',...Array.from({length:4},(_,i)=>'HomeCalendarDec2026Part'+(i+1)+'.js')];
let authed=false,checks=0;
function auth(){checks++;if(!authed)throw Error('Acesso negado');}
const server=vm.createContext({getCurrentAuthContext_:auth,getStoreAuthContext_:auth});
for(const f of sources){const code=read(f);assert.ok(code.length<360000);vm.runInContext(code,server);}
assert.throws(()=>server.getConectaHomeImportantCalendar(),/Acesso negado/);
assert.throws(()=>server.getStoreConectaHomeImportantCalendar('invalid'),/Acesso negado/);
authed=true;const result=server.getConectaHomeImportantCalendar();
assert.equal(result.month,'2026-12');assert.equal(server.getStoreConectaHomeImportantCalendar('authorized').dataUri,result.dataUri);
const bytes=Buffer.from(result.dataUri.replace(/^data:image\/png;base64,/,''),'base64');
assert.equal(bytes.length,1035767);assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
assert.equal(bytes.readUInt32BE(16),1402);assert.equal(bytes.readUInt32BE(20),765);
assert.equal(checks,4);
let calls=0,kind,success,fail,observer;
const el={homeImportantDatesImage:{src:''},homeImportantDatesPlaceholder:{},homeImportantDatesOpen:{disabled:true},homeImportantDatesRetry:{},homeImportantDatesFull:{src:''},homeImportantDatesDialog:{open:false,showModal(){this.open=true},close(){this.open=false}}};
const run={withSuccessHandler(fn){success=fn;return this},withFailureHandler(fn){fail=fn;return this},getConectaHomeImportantCalendar(){calls++;kind='corp'},getStoreConectaHomeImportantCalendar(token){calls++;kind=token}};
const start=scripts.indexOf('var homeCalendarStatus_'),stop=scripts.indexOf('function renderHome(){',start);
assert.ok(start>0&&stop>start);
const context=vm.createContext({document:{getElementById:id=>el[id],querySelector:()=>({})},google:{script:{run}},AUTH_MODE:'corporate',STORE_ACCESS_TOKEN:'',IntersectionObserver:class{constructor(cb){observer=cb}observe(){}disconnect(){}},setTimeout(){}});
vm.runInContext(scripts.slice(start,stop),context);
context.scheduleHomeImportantCalendar_();assert.equal(calls,0,'Bootstrap não deve solicitar PNG');
observer([{isIntersecting:true}]);assert.equal(calls,1);assert.equal(kind,'corp');
success(result);el.homeImportantDatesImage.onload();assert.equal(el.homeImportantDatesOpen.disabled,false);assert.equal(el.homeImportantDatesImage.hidden,false);
context.openHomeImportantCalendar_();assert.equal(el.homeImportantDatesDialog.open,true);assert.equal(el.homeImportantDatesFull.src,result.dataUri);
context.closeHomeImportantCalendar_();assert.equal(el.homeImportantDatesDialog.open,false);
context.scheduleHomeImportantCalendar_();assert.equal(calls,1,'Não repetir carga na mesma sessão');
context.homeCalendarStatus_='idle';context.AUTH_MODE='store';context.STORE_ACCESS_TOKEN='own-session';
context.loadHomeImportantCalendar_();assert.equal(kind,'own-session');
fail();assert.equal(el.homeImportantDatesRetry.hidden,false);
context.loadHomeImportantCalendar_();success({month:'2027-01',dataUri:result.dataUri});assert.equal(context.homeCalendarStatus_,'error','Não confundir dezembro com janeiro');
console.log('OK — calendário original de dezembro, autenticação, carga tardia, imagem íntegra, abrir/fechar, prioridade legível.');

// Fotos opcionais: dois WebP reduzidos, rotas/autorizações preservadas, nenhuma foto no HTML inicial.
const visualServer=vm.createContext({getCurrentAuthContext_:auth,getStoreAuthContext_:auth});
vm.runInContext(read('HomeDecorativeVisuals.js'),visualServer);
authed=false;
assert.throws(()=>visualServer.getConectaDecorativeVisual('delivery'),/Acesso negado/);
assert.throws(()=>visualServer.getStoreConectaDecorativeVisual('invalid','campanhas'),/Acesso negado/);
authed=true;
assert.throws(()=>visualServer.getConectaDecorativeVisual('other'),/Imagem não disponível/);
for(const [kind,expected] of [['delivery',80712],['campanhas',54912]]){
 const result=visualServer.getConectaDecorativeVisual(kind);
 const img=Buffer.from(result.dataUri.replace(/^data:image\/webp;base64,/,''),'base64');
 assert.equal(img.length,expected);assert.equal(img.toString('ascii',0,4),'RIFF');assert.equal(img.toString('ascii',8,12),'WEBP');
 assert.equal(visualServer.getStoreConectaDecorativeVisual('authorized',kind).dataUri,result.dataUri);
}
assert.ok(!html.includes('data:image/webp;base64,'));assert.ok(html.includes('id="conectaDeliveryPhoto"'));
assert.ok(css.includes('grid-template-columns:minmax(260px,1.15fr) minmax(0,1fr)')&&css.includes('.conecta-delivery-hero.conecta-visual-ready{grid-template-columns:minmax(0,1fr);gap:0}'));
let vcalls=0,vkind,vsuccess,vobserver;
const parent={classList:{add(k){assert.equal(k,'conecta-visual-ready');}}};
const vimg={dataset:{},parentElement:parent,hidden:true};
const visualRun={withSuccessHandler(fn){vsuccess=fn;return this;},withFailureHandler(){return this;},getConectaDecorativeVisual(kind){vcalls++;vkind=kind;}};
const vctx=vm.createContext({document:{getElementById:()=>vimg,querySelector:()=>vimg},google:{script:{run:visualRun}},AUTH_MODE:'corporate',STORE_ACCESS_TOKEN:'',IntersectionObserver:class{constructor(cb){vobserver=cb}observe(){}disconnect(){}},setTimeout(){}});
const vs=scripts.indexOf('var conectaVisualCache_'),ve=scripts.indexOf('function renderConectaHomeCatalog_(){',vs);
vm.runInContext(scripts.slice(vs,ve),vctx);
vctx.scheduleConectaDecorativeVisual_('delivery');assert.equal(vcalls,0);
vobserver([{isIntersecting:true}]);assert.equal(vcalls,1);assert.equal(vkind,'delivery');
vsuccess(visualServer.getConectaDecorativeVisual('delivery'));vimg.onload();assert.equal(vimg.hidden,false);
vctx.scheduleConectaDecorativeVisual_('delivery');assert.equal(vcalls,1);
console.log('OK — fotos WebP Bacio 135624 bytes totais, acesso autenticado, carga tardia, texto em fundo sólido e rotas preservadas.');
