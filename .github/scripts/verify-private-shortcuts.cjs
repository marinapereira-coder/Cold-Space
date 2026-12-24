'use strict';
const fs=require('fs'),vm=require('vm'),crypto=require('crypto'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');const server=read('PrivateShortcuts.js'),script=read('Scripts.html'),index=read('Index.html');
const props=new Map(),cache=new Map(),db=new Map();let failPart=false,conflict=false,spoof=false,dbCalls=0;const key='CONECTA_PRIVATE_SHORTCUTS_OWNERS';let acting='owner@example.test',effectiveOverride='deployer@example.test',role='admin',active=true,seq=0,locks=0;
function serverDb(path,method,payload,prefer){
 dbCalls++;
 assert.match(path,/^\/rest\/v1\/bacio_conecta_private_shortcuts\?/);
 const params=new URLSearchParams(path.split('?')[1]),owner=params.get('owner_key')?.replace(/^eq\./,'');
 const copy=x=>JSON.parse(JSON.stringify(x));
 if(method==='get'){assert.match(owner,/^[a-f0-9]{64}$/);return db.has(owner)?[copy(db.get(owner))]:[];}
 if(failPart){failPart=false;throw Error('Database failure: must not echo private payload');}
 assert.equal(prefer,'return=representation');
 if(method==='post'){assert.match(payload.owner_key,/^[a-f0-9]{64}$/);assert(!db.has(payload.owner_key));db.set(payload.owner_key,copy(payload));return [{owner_key:payload.owner_key,revision:payload.revision}];}
 assert.equal(method,'patch');assert.match(owner,/^[a-f0-9]{64}$/);assert.equal('owner_key' in payload,false);const old=db.get(owner);assert.match(params.get('revision'),/^eq\.\d+$/);if(conflict){conflict=false;return [];}if(!old||old.revision!==Number(params.get('revision').slice(3)))return [];db.set(owner,{owner_key:owner,...copy(payload)});return [{owner_key:owner,revision:payload.revision}];
}
const c=vm.createContext({getCurrentAuthContext_:()=>{if(!acting||!active)throw Error('Acesso negado');return {email:acting,user:{id:acting.split('@')[0]+'-id',email:spoof?'forged@example.test':acting,ativo:active,role}};},roleOf_:u=>u.role,Session:{getEffectiveUser:()=>({getEmail:()=>effectiveOverride})},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null})},supabaseRequest_:serverDb,CacheService:{getScriptCache:()=>({get:k=>cache.get(k)||null,put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},LockService:{getScriptLock:()=>({waitLock:()=>locks++,releaseLock:()=>locks--})},Utilities:{DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},computeDigest:(_a,v)=>Array.from(crypto.createHash('sha256').update(v).digest()),newBlob:v=>({getBytes:()=>Buffer.from(v)}),getUuid:()=>String(++seq).padStart(36,'0')}});
vm.runInContext(server,c);
const add=(title,url)=>c.saveConectaPrivateShortcut({title,url});
assert.equal(c.getConectaPrivateShortcuts().allowed,false);assert.throws(()=>add('Sem rollout','https://example.test/no'));
props.set('CONECTA_PRIVATE_SHORTCUTS_ENABLED','false');assert.equal(c.getConectaPrivateShortcuts().allowed,false);assert.throws(()=>add('Test','https://example.test/a'));props.set('CONECTA_PRIVATE_SHORTCUTS_ENABLED','true');
const initial=c.getConectaPrivateShortcuts();assert.equal(initial.allowed,true);assert.equal(initial.items.length,0);
const sample='https://example.test:4010/app?x=1#test';
const a=add('Exemplo',sample);const id=a.items[0].id;
assert.equal(a.items[0].title,'Exemplo');assert.equal('url' in a.items[0],false);assert.equal(c.resolveConectaPrivateShortcut(id).url,sample);
assert.equal(locks,0);assert.throws(()=>add('Repetido',sample));
for(const url of ['javascript:alert(1)','http://example.test/','https://a.test@evil.test/','https://example.test\\@evil.test/','https://example.test/%0a','https://127.0.0.1/','https://localhost/','https://example.test:99999','https://example.test/a b','https://example.test/'+ 'x'.repeat(700)])assert.throws(()=>add('Inválido',url),url);
assert.throws(()=>add('<script>','https://example.test/b'));
acting='other@example.test';assert.equal(c.getConectaPrivateShortcuts().allowed,true);assert.throws(()=>c.resolveConectaPrivateShortcut(id));assert.throws(()=>c.deleteConectaPrivateShortcut(id));assert.throws(()=>c.getConectaPrivateShortcutForEdit(id));
props.set(key,JSON.stringify(['owner@example.test','other@example.test']));
assert.equal(c.getConectaPrivateShortcuts().items.length,0);assert.throws(()=>c.resolveConectaPrivateShortcut(id));assert.throws(()=>c.deleteConectaPrivateShortcut(id));
const b=add('Outro','https://example.test/b');assert.equal(b.items.length,1);
acting='owner@example.test';assert.equal(c.getConectaPrivateShortcuts().items.length,1);assert.throws(()=>c.resolveConectaPrivateShortcut(b.items[0].id));
let edit=c.getConectaPrivateShortcutForEdit(id);assert.equal(edit.url,sample);assert.throws(()=>c.updateConectaPrivateShortcut({...edit,revision:'forged'}));let edited=c.updateConectaPrivateShortcut({...edit,title:'Favorito atualizado',category:'Pessoal'});assert.equal(edited.items[0].category,'Pessoal');assert.equal(edited.items[0].title,'Favorito atualizado');assert.throws(()=>c.updateConectaPrivateShortcut({...edit,title:'Antigo'}));
effectiveOverride='other@example.test';assert.equal(c.getConectaPrivateShortcuts().allowed,true);assert.equal(c.resolveConectaPrivateShortcut(id).url,sample);effectiveOverride='deployer@example.test';spoof=true;assert.equal(c.getConectaPrivateShortcuts().allowed,false);assert.throws(()=>c.resolveConectaPrivateShortcut(id));spoof=false;
role='consultor';assert.equal(c.getConectaPrivateShortcuts().allowed,true);
role='loja';assert.equal(c.getConectaPrivateShortcuts().allowed,false);assert.throws(()=>add('Loja','https://example.test/c'));role='admin';
active=false;assert.equal(c.getConectaPrivateShortcuts().allowed,false);assert.throws(()=>c.resolveConectaPrivateShortcut(id));active=true;
props.set('CONECTA_PRIVATE_SHORTCUTS_DENIED',JSON.stringify(['owner@example.test']));assert.equal(c.getConectaPrivateShortcuts().allowed,false);assert.throws(()=>c.resolveConectaPrivateShortcut(id));assert.throws(()=>c.deleteConectaPrivateShortcut(id));
props.delete('CONECTA_PRIVATE_SHORTCUTS_DENIED');props.delete(key);for(let i=0;i<199;i++)add('Exemplo '+i,'https://example.test/'+i);assert.throws(()=>add('Limite','https://example.test/limit'));assert.equal(c.getConectaPrivateShortcuts().items.length,200);assert.equal(c.deleteConectaPrivateShortcut(id).items.length,199);assert.equal(locks,0);
// Lote em segundo proprietário, com rejeição de tokens, duplicatas e confirmação vinculada.
acting='other@example.test';props.set(key,JSON.stringify(['owner@example.test','other@example.test']));
const lines=['Painel exemplo\thttps://example.test/painel\tPainéis','Outra planilha\thttps://example.test/dados\tPlanilhas','Duplicado\thttps://example.test/painel\tPainéis','Já existe\thttps://example.test/b\tFerramentas','https://example.test/auth?state=secreto','https://example.test/path?%74oken=secreto','file:///C:/favorites','https://www.google.com/search?q=consulta','https://partners.rappi.com/home?from=2025-01-01&storeIds=1','https://partners.rappi.com/home?from=2025-01-01&token=secreto'].join('\n');
let preview=c.previewConectaPrivateShortcutsImport(lines);assert.equal(preview.accepted,3);assert.equal(preview.report.filter(r=>r.status==='rejeitado').length,5);assert.equal(preview.report.filter(r=>r.status==='duplicado').length,2);assert(!JSON.stringify(preview).includes('secreto'));assert.equal(c.getConectaPrivateShortcuts().items.length,1);
assert.throws(()=>c.importConectaPrivateShortcuts(lines+'\nhttps://example.test/novo',preview.nonce));
acting='owner@example.test';assert.throws(()=>c.importConectaPrivateShortcuts(lines,preview.nonce));acting='other@example.test';
let imported=c.importConectaPrivateShortcuts(lines,preview.nonce);assert.equal(imported.items.length,4);assert(imported.items.some(x=>x.category==='Painéis'));assert(imported.items.some(x=>x.category==='Planilhas'));assert.throws(()=>c.importConectaPrivateShortcuts(lines,preview.nonce));
const before=c.getConectaPrivateShortcuts().items.length;
const editedRow=c.getConectaPrivateShortcutForEdit(b.items[0].id);
assert.throws(()=>c.updateConectaPrivateShortcut({...editedRow,id:id,owner_key:'forged',revision:editedRow.revision}));
conflict=true;assert.throws(()=>add('Conflito','https://example.test/conflict'),/lista mudou/);assert.equal(c.getConectaPrivateShortcuts().items.length,before);

let v=c.previewConectaPrivateShortcutsImport('https://example.test/falha');failPart=true;assert.throws(()=>c.importConectaPrivateShortcuts('https://example.test/falha',v.nonce));assert.equal(c.getConectaPrivateShortcuts().items.length,before);
const large=Array.from({length:150},(_,i)=>'Favorito '+i+'\thttps://example.test/dados/'+i+'/'+ 'x'.repeat(180)+'\tDocumentos').join('\n');
const vlarge=c.previewConectaPrivateShortcutsImport(large);assert.equal(vlarge.accepted,150);const many=c.importConectaPrivateShortcuts(large,vlarge.nonce);assert.equal(many.items.length,154);assert.equal(db.size,2);assert(Array.from(db.values()).every(row=>row.shortcuts.length<=200&&Buffer.byteLength(JSON.stringify(row.shortcuts))<200000));assert.equal(locks,0);
acting='';assert.equal(c.getConectaPrivateShortcuts().allowed,false);assert.throws(()=>c.resolveConectaPrivateShortcut(id));
// Bootstrap stays untouched; UI is hidden and never stores URLs persistently.
assert.match(index,/id="conectaPrivateShortcuts"[^>]* hidden/);assert.ok(!server.includes('milanocomercio')&&!script.includes('milanocomercio'));
const uiCode=script.slice(script.indexOf('var conectaPrivateSeq_='),script.indexOf('function renderHome(){'));
assert.ok(!/localStorage|sessionStorage|APP_DATA\s*=|innerHTML/.test(uiCode));
assert.ok(uiCode.includes('getConectaPrivateShortcuts()')&&uiCode.includes('resolveConectaPrivateShortcut(shortcutId)'));assert.ok(uiCode.includes('previewConectaPrivateShortcutsImport(text)')&&uiCode.includes('importConectaPrivateShortcuts(text,nonce)'));assert.ok(uiCode.includes('conectaPrivateRenderList_')&&index.includes('conectaPrivateFilter'));
let resetCount=0,renderCount=0,hidden=false;
const pane={hidden:false},list={replaceChildren(){renderCount++}},form={reset(){resetCount++}},status={textContent:''},addBtn={disabled:false};
const nodes={conectaPrivateShortcuts:pane,conectaPrivateShortcutList:list,conectaPrivateShortcutForm:form,conectaPrivateStatus:status,conectaPrivateAdd:addBtn};
const u=vm.createContext({APP_DATA:{user:{email:'owner@example.test'}},AUTH_MODE:'corporate',CURRENT_ROLE:'admin',CURRENT_PAGE:'privateFavorites',document:{get hidden(){return hidden;},getElementById:id=>nodes[id]},URL,Date});
vm.runInContext(uiCode,u);assert.equal(u.conectaPrivateIdentity_(),'owner@example.test');
const old=u.conectaPrivateSeq_;u.conectaPrivateReset_();assert.equal(pane.hidden,true);assert.equal(resetCount,1);assert.equal(u.conectaPrivateValid_('owner@example.test',old),false);
u.AUTH_MODE='store';assert.equal(u.conectaPrivateIdentity_(),'');u.AUTH_MODE='corporate';u.APP_DATA.user.email='other@example.test';assert.equal(u.conectaPrivateValid_('owner@example.test',u.conectaPrivateSeq_),false);
u.APP_DATA.user.email='owner@example.test';hidden=true;const epoch=u.conectaPrivateOpenEpoch_;u.conectaPrivateReset_(true);assert.equal(u.conectaPrivateIdentity_(),'');assert.equal(u.conectaPrivateAuthIdentity_(),'owner@example.test');assert.equal(u.conectaPrivateOpenEpoch_,epoch);u.conectaPrivateReset_();assert.notEqual(u.conectaPrivateOpenEpoch_,epoch);
assert.ok(script.includes("function clearStoreSession(){stopStoreLiveSync_();if(typeof conectaPrivateReset_"));
// BR-094: o modo de consulta não monta controles de alteração; organização é deliberada.
assert.match(index,/id="conectaPrivateOrganization" hidden/);
const privateHeading=index.slice(index.indexOf('<section id="conectaPrivateShortcuts"'),index.indexOf('<div id="conectaPrivateOrganization"'));assert.ok(!privateHeading.includes('<p>')&&!privateHeading.includes('class="eyebrow"'));
assert.match(index,/id="conectaPrivateOrganize"[^>]+aria-expanded="false"/);
function el(tag='div'){return {tag,hidden:false,textContent:'',value:'',open:false,children:[],attrs:{},disabled:false,appendChild(x){this.children.push(x);},replaceChildren(){this.children=[];},setAttribute(k,v){this.attrs[k]=v;},reset(){this.value='';}};}
const dom={};for(const m of index.matchAll(/id="(conectaPrivate[^"]+)"/g))dom[m[1]]=el();
dom.conectaPrivateOrganization.hidden=true;dom.conectaPrivateShortcuts.hidden=true;
const vdom=vm.createContext({APP_DATA:{user:{email:'owner@example.test'}},AUTH_MODE:'corporate',CURRENT_ROLE:'admin',CURRENT_PAGE:'privateFavorites',document:{hidden:false,getElementById:id=>dom[id],createElement:tag=>el(tag)},Date,URL,confirm:()=>true});
vm.runInContext(uiCode,vdom);
const renderSeq=vdom.conectaPrivateSeq_;
vdom.conectaPrivateRender_({allowed:true,items:[{id:'a',title:'Exemplo A',category:'Ferramentas'},{id:'b',title:'Exemplo B',category:'Planilhas'}]},'owner@example.test',renderSeq);
const shown=()=>dom.conectaPrivateShortcutList.children.filter(x=>x.tag==='div').map(x=>x.children.map(b=>b.textContent));
assert.deepEqual(shown(),[['Exemplo A ↗'],['Exemplo B ↗']]);assert.equal(dom.conectaPrivateOrganization.hidden,true);
vdom.conectaPrivateMutate_('delete','a');vdom.conectaPrivateEdit_('a');vdom.conectaPrivateImportPreview_(); // no google.script RPC exists in default view
vdom.conectaPrivateToggleOrganization_();assert.equal(dom.conectaPrivateOrganization.hidden,false);assert.equal(dom.conectaPrivateOrganize.textContent,'Concluir');assert.deepEqual(shown(),[['Exemplo A ↗','Editar','Remover'],['Exemplo B ↗','Editar','Remover']]);
dom.conectaPrivateSearch.value='Exemplo B';vdom.conectaPrivateRenderList_();assert.equal(shown().length,1);
vdom.conectaPrivateImportNonce_='fake';dom.conectaPrivateImportText.value='private input';dom.conectaPrivateImport.open=true;vdom.conectaPrivateEditing_={id:'a'};vdom.conectaPrivateToggleOrganization_();
assert.equal(vdom.conectaPrivateEditing_,null);assert.equal(vdom.conectaPrivateImportNonce_,'');assert.equal(dom.conectaPrivateImportText.value,'');assert.equal(dom.conectaPrivateImport.open,false);assert.deepEqual(shown(),[['Exemplo B ↗']]);
vdom.conectaPrivateToggleOrganization_();assert.equal(dom.conectaPrivateOrganization.hidden,false);vdom.conectaPrivateReset_();assert.equal(dom.conectaPrivateOrganization.hidden,true);assert.equal(dom.conectaPrivateShortcuts.hidden,true);assert.equal(dom.conectaPrivateShortcutList.children.length,0);assert.equal(vdom.conectaPrivateItems_.length,0);
// Cada categoria recebe um SVG local específico, decorativo; o título continua textual.
const labels=['Ferramentas','Planilhas','Documentos','Formulários','Painéis','Projetos/IA','Pessoal'];
const icons=['wrench','table','document','clipboard','chart','app','people'];
vdom.conectaPrivateRender_({allowed:true,items:labels.map((category,i)=>({id:String(i),title:'Exemplo '+i,category}))},'owner@example.test',vdom.conectaPrivateSeq_);
const heads=dom.conectaPrivateShortcutList.children.filter(x=>x.tag==='h4');
assert.equal(heads.length,7);heads.forEach((h,i)=>{assert.equal(h.children[0].attrs['aria-hidden'],'true');assert.equal(h.children[0].attrs['data-conecta-icon'],icons[i]);assert.equal(h.children[1].textContent,labels[i]+' · 1');});
const styles=read('Styles.html');icons.forEach(name=>assert.ok(styles.includes('[data-conecta-icon="'+name+'"]{--conecta-icon-bright:url("data:image/svg+xml,')));
assert.ok(styles.includes('.conecta-private-category-icon{display:block;width:25px;height:25px;'));
assert.ok(styles.includes('body.dark-mode #conectaPrivateShortcutList .conecta-private-category-icon'));
assert.deepEqual(shown(),labels.map((_,i)=>['Exemplo '+i+' ↗']));
const brandMarks=index.match(/<svg class="conecta-heart-mark"[^>]*>[\s\S]*?<\/svg>/g)||[];
assert.equal(brandMarks.length,4);assert.ok(brandMarks.every(mark=>mark===brandMarks[0]));assert.ok(brandMarks[0].includes('aria-hidden="true"')&&brandMarks[0].includes('focusable="false"'));
assert.match(index,/<h2 class="page-title" id="conectaPrivateShortcutsTitle"><span class="conecta-brand-lockup"><svg class="conecta-heart-mark"/);
assert.match(index,/<div class="login-brand">[\s\S]*?<h1><span class="conecta-brand-lockup"><svg class="conecta-heart-mark"/);
assert.match(index,/<div class="brand">\s*<h1><span class="conecta-brand-lockup"><svg class="conecta-heart-mark"/);


const migration=read('docs/conecta-private-shortcuts-draft.sql');
assert.match(migration,/enable row level security/i);assert.match(migration,/force row level security/i);
assert.match(migration,/revoke all on table public\.bacio_conecta_private_shortcuts from public, anon, authenticated, service_role/i);
assert.match(migration,/grant select, insert, update on table public\.bacio_conecta_private_shortcuts to service_role/i);
assert.ok(!/create policy|security definer|alter table (?!public\.bacio_conecta_private_shortcuts)/i.test(migration));
assert.ok(!/getEffectiveUser|getUserProperties|getUserCache/.test(server));
// BR-095: capability somente booleano, sem acesso à coleção.
acting='owner@example.test';const callsBefore=dbCalls;assert.deepEqual(JSON.parse(JSON.stringify(c.getConectaPrivateShortcutCapability())),{allowed:true});assert.equal(dbCalls,callsBefore);
role='loja';assert.equal(c.getConectaPrivateShortcutCapability().allowed,false);role='admin';
props.set('CONECTA_PRIVATE_SHORTCUTS_ENABLED','false');assert.equal(c.getConectaPrivateShortcutCapability().allowed,false);props.set('CONECTA_PRIVATE_SHORTCUTS_ENABLED','true');
assert.match(index,/<section id="page-privateFavorites" class="page"/);
assert.ok(index.indexOf('<section id="conectaPrivateShortcuts"')>index.indexOf('<section id="page-privateFavorites"'));
assert.ok(index.indexOf('<section id="conectaPrivateShortcuts"')>index.indexOf('<section id="page-home"'));
assert.match(script,/if\(page==='privateFavorites'&&!conectaPrivateCanEnter_\(\)\)/);
assert.match(script,/if\(page==='privateFavorites'\)conectaPrivateLoad_\(\)/);
assert.match(script,/getConectaPrivateShortcutCapability\(\)/);
assert.match(styles,/\.conecta-private-hero[^}]+var\(--conecta-bacio-photo\)/);
u.CURRENT_PAGE='home';hidden=false;u.conectaPrivateReset_();assert.equal(u.conectaPrivateIdentity_(),'');assert.equal(u.conectaPrivateCanEnter_(),false);
u.conectaPrivateAccessEmail_='owner@example.test';assert.equal(u.conectaPrivateCanEnter_(),true);u.CURRENT_ROLE='loja';assert.equal(u.conectaPrivateCanEnter_(),false);
u.CURRENT_ROLE='admin';u.CURRENT_PAGE='privateFavorites';assert.equal(u.conectaPrivateIdentity_(),'owner@example.test');u.CURRENT_PAGE='home';assert.equal(u.conectaPrivateIdentity_(),'');
// Mock do entrypoint real: Home faz apenas RPC de capacidade e entrada faz a lista.
const calls=[],pending=[];const fakeRun=()=>({withSuccessHandler(fn){this.success=fn;return this;},withFailureHandler(fn){this.fail=fn;return this;},getConectaPrivateShortcutCapability(){calls.push('capability');pending.push(this.success);},getConectaPrivateShortcuts(){calls.push('list');pending.push(this.success);}});
const dom2={};for(const m of index.matchAll(/id="(conectaPrivate[^"]+)"/g)){dom2[m[1]]=el();dom2[m[1]].addEventListener=()=>{};}
const navctx=vm.createContext({APP_DATA:{user:{email:'owner@example.test'}},AUTH_MODE:'corporate',CURRENT_ROLE:'admin',CURRENT_PAGE:'home',document:{hidden:false,getElementById:id=>dom2[id],createElement:tag=>el(tag),addEventListener(){}},window:{addEventListener(){},setInterval(){}},renderConectaHomeCatalog_(){},google:{script:{get run(){return fakeRun();}}},Date,URL});
vm.runInContext(uiCode,navctx);navctx.conectaPrivateCheckAccess_();assert.deepEqual(calls,['capability']);assert.equal(navctx.conectaPrivateCanEnter_(),false);pending.shift()({allowed:true});assert.equal(navctx.conectaPrivateCanEnter_(),true);assert.equal(navctx.conectaPrivateItems_.length,0);
navctx.CURRENT_PAGE='privateFavorites';navctx.conectaPrivateReset_(false,true);navctx.conectaPrivateLoad_();assert.deepEqual(calls,['capability','list']);const oldList=pending.shift();navctx.CURRENT_PAGE='home';navctx.conectaPrivateReset_();oldList({allowed:true,items:[{id:'s',title:'Segredo fictício',category:'Pessoal'}]});assert.equal(navctx.conectaPrivateItems_.length,0);assert.equal(dom2.conectaPrivateShortcutList.children.length,0);
navctx.conectaPrivateCheckAccess_();const oldCap=pending.shift();navctx.APP_DATA.user.email='other@example.test';navctx.conectaPrivateReset_();oldCap({allowed:true});assert.equal(navctx.conectaPrivateCanEnter_(),false);


console.log('OK — privado: autenticação ativa, corporativo ativo e flags de rollout/revogação, proprietário, outro administrador, loja, revogação, URL segura, limites, sem URL na lista e limpeza por sessão.');
// BR-096: capture only by an explicit browser shortcut; safe navigation fragments; no write on open.
const draft=u.conectaPrivateCaptureDraft_;
const d1=draft('https://docs.google.com/spreadsheets/d/example123/edit?gid=123#gid=123','Tabela fictícia');
assert.equal(d1.url,'https://docs.google.com/spreadsheets/d/example123/edit?gid=123#gid=123');assert.equal(d1.removed,false);
assert.equal(draft('https://docs.google.com/presentation/d/example123/edit#slide=id.g123','Slides').url,'https://docs.google.com/presentation/d/example123/edit#slide=id.g123');
assert.equal(draft('https://script.google.com/macros/s/example123/exec?page=monitor','Monitor').url,'https://script.google.com/macros/s/example123/exec?page=monitor');
assert.equal(draft('https://example.test/app?gid=123#gid=123','Test').url,'https://example.test/app');
assert.equal(draft('https://example.test/app?x=1#sample','Test').removed,true);
for(const x of ['http://example.test','javascript:alert(1)','https://u:p@example.test/a','https://example.test/oauth/callback','https://example.test/a?access_token=secret','https://example.test/a#refresh%5Ftoken=secret','https://accounts.google.com/a','https://example.test/%61uth/abc','https://example.test/a?api_key=x'])assert.equal(draft(x,'Test'),null,x);
assert.equal(draft('https://example.test/a','<script>foo</script>').title,'script foo /script');assert(draft('https://example.test/a','😀'.repeat(80)).title.length<=80);
assert.equal(draft('https://example.test/'+'x'.repeat(700),'Test'),null);
const dest='https://script.google.com/a/macros/bdil.com.br/s/'+'x'.repeat(35)+'/exec';
let opened=[],alerts=[];u.window={CONECTA_WEB_APP_URL:dest,open(...a){opened.push(a);}};u.location={href:'https://example.test/a?x=1#section'};u.document.title='Página fictícia';u.alert=x=>alerts.push(x);
const bookmark=u.conectaPrivateBookmarklet_();assert(bookmark.startsWith('javascript:'));vm.runInContext(decodeURIComponent(bookmark.slice(11)),u);assert.equal(opened.length,1);assert(opened[0][0].startsWith(dest+'#salvar-conecta='));assert.equal(opened[0][2],'noopener,noreferrer');assert(!opened[0][0].includes('?x=1'));
u.location.href='https://example.test/auth';vm.runInContext(decodeURIComponent(bookmark.slice(11)),u);assert.equal(opened.length,1);assert.equal(alerts.length,1);
// Mock the real capability → getLocation → page → list → form path, and deny stale account.
const requests=[],callbacks=[],saveFailures=[];let captureLocation,clears=0,submit;
const cd={};for(const m of index.matchAll(/id="(conectaPrivate[^"]+)"/g)){cd[m[1]]=el();cd[m[1]].addEventListener=(event,fn)=>{if(m[1]==='conectaPrivateShortcutForm'&&event==='submit')submit=fn;};}
const cr=()=>({withSuccessHandler(fn){this.success=fn;return this;},withFailureHandler(fn){this.fail=fn;return this;},getConectaPrivateShortcutCapability(){requests.push('capability');callbacks.push(this.success);},getConectaPrivateShortcuts(){requests.push('list');callbacks.push(this.success);},saveConectaPrivateShortcut(payload){requests.push(['save',payload]);saveFailures.push(this.fail);}});
const cap=vm.createContext({APP_DATA:{user:{email:'owner@example.test'}},AUTH_MODE:'corporate',CURRENT_ROLE:'admin',CURRENT_PAGE:'home',document:{hidden:false,getElementById:id=>cd[id],createElement:tag=>el(tag),addEventListener(){}},window:{CONECTA_WEB_APP_URL:dest,addEventListener(){},setInterval(){}},renderConectaHomeCatalog_(){},showToast(){},google:{script:{get run(){return cr();},url:{getLocation(fn){captureLocation=fn;}},history:{replace(a,b,h){assert.equal(h,'');clears++;}}}},Date,URL});
vm.runInContext(uiCode,cap);cap.showPage=page=>{cap.CURRENT_PAGE=page;cap.conectaPrivateReset_(false,true);cap.conectaPrivateLoad_();};cap.conectaPrivateCheckAccess_();assert.deepEqual(requests,['capability']);callbacks.shift()({allowed:true});captureLocation({hash:'salvar-conecta='+encodeURIComponent(JSON.stringify({title:'Teste fictício',url:'https://example.test/a'}))});assert.equal(clears,1);assert.deepEqual(requests,['capability','list']);callbacks.shift()({allowed:true,items:[]});assert.equal(cd.conectaPrivateTitle.value,'Teste fictício');assert.equal(cd.conectaPrivateUrl.value,'https://example.test/a');assert.equal(cd.conectaPrivateOrganization.hidden,false);assert.equal(cd.conectaPrivateAdd.textContent,'Confirmar e salvar');assert.deepEqual(requests,['capability','list']);
assert.equal(cd.conectaPrivateCategory.value,'Ferramentas');submit({preventDefault(){}});assert.equal(requests[2][0],'save');assert.equal(requests[2][1].category,'Ferramentas');saveFailures.shift()({message:'Este endereço já está cadastrado.'});assert.equal(cd.conectaPrivateStatus.textContent,'Este link já está nos seus favoritos.');assert.equal(cd.conectaPrivateTitle.value,'Teste fictício');assert.equal(cd.conectaPrivateUrl.value,'https://example.test/a');assert.equal(cd.conectaPrivateAdd.disabled,false);cd.conectaPrivateCategory.value='Pessoal';submit({preventDefault(){}});assert.equal(requests[3][0],'save');assert.equal(requests[3][1].category,'Pessoal');
cap.CURRENT_PAGE='home';cap.conectaPrivateReset_();cap.conectaPrivateCaptureRead_=false;cap.conectaPrivateCheckAccess_();callbacks.shift()({allowed:true});cap.APP_DATA.user.email='another@example.test';captureLocation({hash:'salvar-conecta='+encodeURIComponent(JSON.stringify({title:'Teste',url:'https://example.test/a'}))});assert.equal(cap.CURRENT_PAGE,'home');assert.equal(cap.conectaPrivateCapture_,null);
for(const url of ['https://example.test/a','https://docs.google.com/spreadsheets/d/example/edit','https://docs.google.com/forms/d/example/edit','https://docs.google.com/document/d/example/edit','https://lookerstudio.google.com/reporting/example','https://github.com/example'])assert.equal(u.conectaPrivateCaptureCategory_(url),c.conectaPrivateShortcutCategory_('',url));
assert(index.indexOf('id="conectaPrivateStatus"')<index.indexOf('id="conectaPrivateShortcutForm"'));
assert(index.indexOf('id="conectaPrivateShortcutForm"')<index.indexOf('id="conectaPrivateShortcutList"'));assert(index.indexOf('id="conectaPrivateBookmarkletInstall"')<index.indexOf('id="conectaPrivateShortcutList"'));
console.log('OK — Salvar no Conecta: fragmento limpo, URL segura, navegação restrita, acesso antes de editor, novo clique/conta, confirmação explícita.');
