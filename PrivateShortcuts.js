/** Bacio Conecta: atalhos privados por identidade ativa, armazenados no Supabase server-side.
 * Flag global opcional, lista de bloqueio e rollout opcional em ScriptProperties.
 */
function conectaPrivateShortcutContext_(){
  var auth=getCurrentAuthContext_(); // identidade ativa, não efetiva, e cadastro corporativo ativo.
  var email=String(auth&&auth.email||'').trim().toLowerCase();
  if(!email||!auth.user||!roleOf_(auth.user)||roleOf_(auth.user)==='loja'||auth.user.ativo!==true||
     String(auth.user.email||'').trim().toLowerCase()!==email)throw new Error('Atalhos privados não disponíveis.');

  // O Conecta executa como USER_DEPLOYING. A identidade ativa corporativa
  // validada no cadastro é o único proprietário; jamais use o usuário efetivo.
  var userId=String(auth.user.id||'').trim();
  if(!/^[a-z0-9_-]{1,100}$/i.test(userId))throw new Error('Atalhos privados não disponíveis.');
  var config=PropertiesService.getScriptProperties(),flag=config.getProperty('CONECTA_PRIVATE_SHORTCUTS_ENABLED');
  // Fail closed até migration, autorização e validação operacional.
  if(!/^(true|on|1)$/i.test(flag||''))throw new Error('Atalhos privados não disponíveis.');
  var denied,rollout;
  try{
   denied=JSON.parse(config.getProperty('CONECTA_PRIVATE_SHORTCUTS_DENIED')||'[]');
   var raw=config.getProperty('CONECTA_PRIVATE_SHORTCUTS_OWNERS');rollout=raw?JSON.parse(raw):null;
  }catch(e){throw new Error('Atalhos privados não disponíveis.');}
  var has=function(a){return a.some(function(x){return typeof x==='string'&&x.trim().toLowerCase()===email;});};
  if(!Array.isArray(denied)||has(denied)||(rollout!==null&&(!Array.isArray(rollout)||!has(rollout))))throw new Error('Atalhos privados não disponíveis.');
  var digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,'conecta-private-v1:'+userId+'|'+email,Utilities.Charset.UTF_8);
  var key=digest.map(function(v){return ('0'+(v&255).toString(16)).slice(-2);}).join('');
  return {key:key,revision:null};

}
function conectaPrivateShortcutUrl_(raw){
  var v=String(raw||'').trim();
  // A URL não é acessada pelo servidor. HTTPS, host DNS e sem credenciais/construções ambíguas.
  if(!v||v.length>600||/[\\\s\u0000-\u001f\u007f]/.test(v)||/%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(v))throw new Error('Informe um endereço HTTPS válido.');
  var m=/^https:\/\/([a-z0-9.-]+)(?::(\d{1,5}))?(?:[/?#].*)?$/i.exec(v);
  if(!m||m[1].length>253||m[1].indexOf('.')<0||m[1].split('.').some(function(p){return !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p);})||
    /^\d+(?:\.\d+){3}$/.test(m[1])||/\.(?:localhost|local|internal)$/i.test(m[1])||(m[2]&&(+m[2]<1||+m[2]>65535)))throw new Error('Informe um endereço HTTPS válido.');
  var host=m[1].toLowerCase(),rest=v.slice(m[0].indexOf('://')+3+m[1].length);
  var keyPattern=/(?:[?&#])(?:token|access[_-]?token|refresh[_-]?token|id[_-]?token|session(?:[_-]?(?:id|token))?|sid|_csid|code|state|nonce|request|signature|sig|secret|invite(?:[_-]?token)?|invitation|redirect(?:[_-]?uri)?|next[_-]?url|credential|auth[_-]?token|cid)=/i;
  var decoded;try{decoded=decodeURIComponent(rest);}catch(e){throw new Error('Endereço HTTPS inválido.');}
  if(/^(?:auth[.-]|authn-)/i.test(host)||/\/(?:oauth2?|authorize|callback|auth|invite|invitation|accept-invite|reset-password)(?:[/?#]|$)/i.test(rest)||keyPattern.test(decoded)||/\/(?:oauth2?|authorize|callback|auth|invite|invitation|accept-invite|reset-password)(?:[/?#]|$)/i.test(decoded)||
    /(?:[?&#])(?:breeze_init_req_id|sm_flow_id)=/i.test(rest)||
    ((host==='www.google.com'||host==='google.com')&&/^\/search(?:[/?#]|$)/i.test(rest)))throw new Error('Link temporário, convite, autenticação ou pesquisa não permitido.');
  return v;
}

var CONECTA_PRIVATE_CATEGORIES_=['Ferramentas','Planilhas','Documentos','Formulários','Painéis','Projetos/IA','Pessoal'];
var CONECTA_PRIVATE_LIMIT_=200;
// Uma linha JSONB por proprietário, com compare-and-swap de revisão.
// Não usa UserProperties/Cache para armazenar links e não expõe owner/revisão de coleção ao cliente.
function conectaPrivateShortcutRoute_(ctx){
 if(!ctx||!/^([a-f0-9]{64})$/.test(ctx.key))throw new Error('Acesso privado indisponível.');
 return '/rest/v1/bacio_conecta_private_shortcuts?owner_key=eq.'+ctx.key;
}
function conectaPrivateShortcutDb_(path,method,payload,prefer){
 try{return supabaseRequest_(path,method,payload,prefer);}
 catch(e){throw new Error('Armazenamento particular indisponível. Atualize a lista antes de tentar novamente.');}
}
function conectaPrivateShortcutRead_(ctx){
 var rows=conectaPrivateShortcutDb_(conectaPrivateShortcutRoute_(ctx)+'&select=owner_key,revision,shortcuts&limit=1','get');
 if(!Array.isArray(rows)||rows.length>1)throw new Error('Cadastro privado inválido.');
 if(!rows.length){ctx.revision=0;return [];}
 var row=rows[0];
 if(row.owner_key!==ctx.key||!Number.isSafeInteger(row.revision)||row.revision<1||!Array.isArray(row.shortcuts)||row.shortcuts.length>CONECTA_PRIVATE_LIMIT_)throw new Error('Cadastro privado inválido.');
 ctx.revision=row.revision;return row.shortcuts;
}
function conectaPrivateShortcutWrite_(ctx,items){
 if(!Array.isArray(items)||items.length>CONECTA_PRIVATE_LIMIT_||Utilities.newBlob(JSON.stringify(items)).getBytes().length>200000)throw new Error('Limite de armazenamento dos atalhos atingido.');
 if(!Number.isSafeInteger(ctx.revision)||ctx.revision<0)throw new Error('Atualize a lista antes de salvar.');
 // Revalida acesso e identidade inclusive após gerar/importar uma lista.
 var current=conectaPrivateShortcutContext_();if(current.key!==ctx.key)throw new Error('Acesso privado indisponível.');
 var revision=ctx.revision+1,rows;
 if(ctx.revision===0){
   // PK única impede sobrescrever uma coleção criada em paralelo. Nunca fazer upsert.
   rows=conectaPrivateShortcutDb_('/rest/v1/bacio_conecta_private_shortcuts?select=owner_key,revision','post',{owner_key:ctx.key,revision:revision,shortcuts:items},'return=representation');
 }else{
   rows=conectaPrivateShortcutDb_(conectaPrivateShortcutRoute_(ctx)+'&revision=eq.'+ctx.revision+'&select=owner_key,revision','patch',{revision:revision,shortcuts:items},'return=representation');
 }
 if(!Array.isArray(rows)||rows.length!==1||rows[0].owner_key!==ctx.key||rows[0].revision!==revision)throw new Error('A lista mudou. Atualize os favoritos antes de tentar novamente.');
 ctx.revision=revision;
}
function conectaPrivateShortcutCategory_(value,url){
 var cat=String(value||'').trim();if(cat){if(CONECTA_PRIVATE_CATEGORIES_.indexOf(cat)<0)throw new Error('Categoria inválida.');return cat;}
 var u=String(url||'').toLowerCase();
 if(/docs\.google\.com\/forms|forms\.gle/.test(u))return 'Formulários';
 if(/docs\.google\.com\/spreadsheets/.test(u))return 'Planilhas';
 if(/docs\.google\.com|docs\.googleusercontent\.com|drive\.google\.com/.test(u))return 'Documentos';
 if(/lookerstudio\.google\.com|datastudio\.google\.com|grafana|metabase/.test(u))return 'Painéis';
 if(/script\.google\.com|github\.com|supabase\.com|aistudio\.google\.com|chatgpt\.com|taskade|canva\.com/.test(u))return 'Projetos/IA';
 return 'Ferramentas';
}
function conectaPrivateShortcutList_(items){
 return {allowed:true,items:items.map(function(i){return {id:i.id,title:i.title,category:conectaPrivateShortcutCategory_(i.category,i.url)};})};
}
// Capacidade do card: somente booleano, sem acessar tabela nem carregar favoritos.
function getConectaPrivateShortcutCapability(){
 try{conectaPrivateShortcutContext_();return {allowed:true};}
 catch(e){return {allowed:false};}
}
function getConectaPrivateShortcuts(){
  // Perfis não autorizados recebem apenas ausência de recurso, sem dados ou identidade.
  var ctx;
  try{ctx=conectaPrivateShortcutContext_();}catch(e){return {allowed:false,items:[]};}
  return conectaPrivateShortcutList_(conectaPrivateShortcutRead_(ctx));
}
function saveConectaPrivateShortcut(input){
  input=input||{};
  var ctx=conectaPrivateShortcutContext_();
  var title=String(input.title||'').trim();
  if(!title||title.length>80||/[<>\u0000-\u001f\u007f]/.test(title))throw new Error('Informe um nome de até 80 caracteres, sem marcação.');
  var url=conectaPrivateShortcutUrl_(input.url);
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    ctx=conectaPrivateShortcutContext_(); // revalida revogação/identidade após aguardar.
    var items=conectaPrivateShortcutRead_(ctx);
    if(items.length>=CONECTA_PRIVATE_LIMIT_)throw new Error('Limite de 200 atalhos particulares.');
    if(items.some(function(i){return i.url===url;}))throw new Error('Este endereço já está cadastrado.');
    items.push({id:Utilities.getUuid(),title:title,url:url,category:conectaPrivateShortcutCategory_(input.category,url)});
    conectaPrivateShortcutWrite_(ctx,items);
    return conectaPrivateShortcutList_(items);
  }finally{lock.releaseLock();}
}
function deleteConectaPrivateShortcut(id){
  var ctx=conectaPrivateShortcutContext_();
  if(!/^[a-z0-9-]{20,64}$/i.test(String(id||'')))throw new Error('Atalho indisponível.');
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    ctx=conectaPrivateShortcutContext_();
    var items=conectaPrivateShortcutRead_(ctx),novos=items.filter(function(i){return i.id!==id;});
    if(novos.length===items.length)throw new Error('Atalho indisponível.');
    conectaPrivateShortcutWrite_(ctx,novos);
    return conectaPrivateShortcutList_(novos);
  }finally{lock.releaseLock();}
}
function resolveConectaPrivateShortcut(id){
  var ctx=conectaPrivateShortcutContext_();
  if(!/^[a-z0-9-]{20,64}$/i.test(String(id||'')))throw new Error('Atalho indisponível.');
  var item=conectaPrivateShortcutRead_(ctx).find(function(i){return i.id===id;});
  if(!item)throw new Error('Atalho indisponível.');
  return {url:conectaPrivateShortcutUrl_(item.url)};
}

function conectaPrivateShortcutFriendlyTitle_(url){
 var host=/^https:\/\/([^/:?#]+)/i.exec(url);host=host?host[1].replace(/^www\./,''):'Link';
 if(/docs\.google\.com\/spreadsheets/i.test(url))return 'Planilha Google';
 if(/docs\.google\.com\/document/i.test(url))return 'Documento Google';
 if(/docs\.google\.com\/presentation/i.test(url))return 'Apresentação Google';
 if(/lookerstudio|datastudio/i.test(host))return 'Painel Looker Studio';
 if(/script\.google\.com/i.test(host))return 'Aplicativo Apps Script';
 var first=host.split('.')[0];return first.charAt(0).toUpperCase()+first.slice(1);
}
function conectaPrivateShortcutImportPlan_(texto,items){
 texto=String(texto||'');
 if(!texto.trim()||texto.length>140000)throw new Error('Informe uma lista de até 200 links.');
 var linhas=texto.split(/\r?\n/).filter(function(s){return !!s.trim();});
 if(linhas.length>200)throw new Error('Limite de 200 linhas por importação.');
 var seen=new Set(items.map(function(i){return i.url;})),accepted=[],report=[];
 linhas.forEach(function(line,i){
  var campos=line.trim().split('\t'),raw,title='',category='',url,nota='';
  if(campos.length===1)raw=campos[0];else if(campos.length===2||campos.length===3){title=campos[0].trim();raw=campos[1].trim();category=campos[2]||'';}
  else {report.push({line:i+1,status:'rejeitado',motivo:'Use URL ou título [TAB] URL [TAB] categoria.'});return;}
  try{
   conectaPrivateShortcutUrl_(raw); // rejeita temporários antes de qualquer normalização.
   // Normaliza apenas filtros conhecidos do Rappi e seletor de conta Google; nunca tenta abrir o destino.
   if(/^https:\/\/partners\.rappi\.com\/home(?:[?#]|$)/i.test(raw)&&/[?&](?:from|to|storeIds|brandId)=/i.test(raw)){
    if(/(?:[?&#])(?:token|access_token|refresh_token|id_token|session|state|code|request|signature|sig|secret|invite|redirect|nonce|auth_token)=/i.test(raw))throw Error('Link temporário.');
    raw='https://partners.rappi.com/home';nota='Filtro de período/lojas removido.';
   }
   if(/^https:\/\/sites\.google\.com\//i.test(raw)&&/\?authuser=\d+$/.test(raw)){raw=raw.replace(/\?authuser=\d+$/,'');nota='Seletor de conta removido.';}
   url=conectaPrivateShortcutUrl_(raw);category=conectaPrivateShortcutCategory_(category,url);
   if(title&& (title.length>80||/[<>\u0000-\u001f\u007f]/.test(title)))throw Error('Título inválido.');
   title=title||conectaPrivateShortcutFriendlyTitle_(url);
  }catch(e){report.push({line:i+1,status:'rejeitado',motivo:'Endereço temporário/inseguro, categoria ou título inválido.'});return;}
  var host=/^https:\/\/([^/:?#]+)/i.exec(url)[1];
  if(seen.has(url)){report.push({line:i+1,status:'duplicado',title:title,host:host});return;}
  seen.add(url);
  accepted.push({title:title,url:url,category:category});
  report.push({line:i+1,status:'aceito',title:title,host:host,category:category,nota:nota});
 });
 if(items.length+accepted.length>CONECTA_PRIVATE_LIMIT_)throw new Error('A importação ultrapassaria o limite de 200 atalhos. Remova duplicados ou divida a lista.');
 return {accepted:accepted,report:report};
}
function conectaPrivateShortcutDigest_(items,texto){
 return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([items,String(texto||'')]),Utilities.Charset.UTF_8).map(function(v){return ('0'+(v&255).toString(16)).slice(-2);}).join('');
}
function previewConectaPrivateShortcutsImport(texto){
 var ctx=conectaPrivateShortcutContext_(),items=conectaPrivateShortcutRead_(ctx),plan=conectaPrivateShortcutImportPlan_(texto,items),nonce=Utilities.getUuid();
 // Cache contém somente hash e nonce, nunca URLs. A chave é por proprietário.
 CacheService.getScriptCache().put('private_preview_'+ctx.key+'_'+nonce,conectaPrivateShortcutDigest_([ctx.revision,items],texto),600);
 return {nonce:nonce,accepted:plan.accepted.length,report:plan.report};
}
function importConectaPrivateShortcuts(texto,nonce){
 var ctx=conectaPrivateShortcutContext_();
 if(!/^[-a-z0-9]{20,64}$/i.test(String(nonce||'')))throw Error('Prévia inválida.');
 var lock=LockService.getScriptLock();lock.waitLock(10000);
 try{
  ctx=conectaPrivateShortcutContext_();
  var cache=CacheService.getScriptCache(),key='private_preview_'+ctx.key+'_'+nonce,expected=cache.get(key),items=conectaPrivateShortcutRead_(ctx);
  if(!expected||expected!==conectaPrivateShortcutDigest_([ctx.revision,items],texto))throw Error('A lista ou cadastro mudou. Confira uma nova prévia.');
  var plan=conectaPrivateShortcutImportPlan_(texto,items);
  if(!plan.accepted.length)throw Error('Nenhum novo atalho válido.');
  var novos=items.concat(plan.accepted.map(function(x){return {id:Utilities.getUuid(),title:x.title,url:x.url,category:x.category};}));
  conectaPrivateShortcutWrite_(ctx,novos);cache.remove(key);
  return conectaPrivateShortcutList_(novos);
 }finally{lock.releaseLock();}
}

function getConectaPrivateShortcutForEdit(id){
 var ctx=conectaPrivateShortcutContext_();
 if(!/^[-a-z0-9]{20,64}$/i.test(String(id||'')))throw Error('Atalho indisponível.');
 var item=conectaPrivateShortcutRead_(ctx).find(function(i){return i.id===id;});
 if(!item)throw Error('Atalho indisponível.');
 return {id:item.id,title:item.title,url:conectaPrivateShortcutUrl_(item.url),category:conectaPrivateShortcutCategory_(item.category,item.url),revision:conectaPrivateShortcutDigest_([item],'')};
}
function updateConectaPrivateShortcut(input){
 var ctx=conectaPrivateShortcutContext_();input=input||{};
 var title=String(input.title||'').trim(),url=conectaPrivateShortcutUrl_(input.url),cat=conectaPrivateShortcutCategory_(input.category,url);
 if(!title||title.length>80||/[<>\u0000-\u001f\u007f]/.test(title)||!/^[-a-z0-9]{20,64}$/i.test(String(input.id||'')))throw Error('Informe um nome válido.');
 var lock=LockService.getScriptLock();lock.waitLock(10000);
 try{
  ctx=conectaPrivateShortcutContext_();
  var items=conectaPrivateShortcutRead_(ctx),i=items.findIndex(function(x){return x.id===input.id;});
  if(i<0||conectaPrivateShortcutDigest_([items[i]],'')!==input.revision)throw Error('Atalho alterado. Abra a edição novamente.');
  if(items.some(function(x){return x.id!==input.id&&x.url===url;}))throw Error('Este endereço já está cadastrado.');
  items[i]={id:items[i].id,title:title,url:url,category:cat};conectaPrivateShortcutWrite_(ctx,items);
  return conectaPrivateShortcutList_(items);
 }finally{lock.releaseLock();}
}
