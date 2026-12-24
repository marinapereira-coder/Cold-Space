/** Bacio Conecta: atalhos privados. Nenhum URL real ou identidade codificados.
 * Ativar apenas por propriedade privada CONECTA_PRIVATE_SHORTCUTS_OWNERS
 * (array JSON de e-mails corporativos exatos, administrado pelo responsável do projeto).
 */
function conectaPrivateShortcutContext_(){
  var auth=getCurrentAuthContext_(); // identidade ativa, não efetiva, e cadastro corporativo ativo.
  var email=String(auth&&auth.email||'').trim().toLowerCase();
  if(!email||!auth.user||roleOf_(auth.user)==='loja'||auth.user.ativo===false||
     String(auth.user.email||'').trim().toLowerCase()!==email)throw new Error('Atalhos privados não disponíveis.');
  var props=PropertiesService.getScriptProperties(),allow;
  try{allow=JSON.parse(props.getProperty('CONECTA_PRIVATE_SHORTCUTS_OWNERS')||'[]');}catch(e){allow=[];}
  if(!Array.isArray(allow)||!allow.some(function(x){return typeof x==='string'&&x.trim().toLowerCase()===email;}))throw new Error('Atalhos privados não disponíveis.');
  var digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,email,Utilities.Charset.UTF_8);
  var key='CONECTA_PRIVATE_SHORTCUTS_'+digest.map(function(v){return ('0'+(v&255).toString(16)).slice(-2);}).join('');
  return {props:props,key:key,email:email};
}
function conectaPrivateShortcutUrl_(raw){
  var v=String(raw||'').trim();
  // A URL não é acessada pelo servidor. HTTPS, host DNS e sem credenciais/construções ambíguas.
  if(!v||v.length>600||/[\\\s\u0000-\u001f\u007f]/.test(v)||/%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(v))throw new Error('Informe um endereço HTTPS válido.');
  var m=/^https:\/\/([a-z0-9.-]+)(?::(\d{1,5}))?(?:[/?#].*)?$/i.exec(v);
  if(!m||m[1].length>253||m[1].indexOf('.')<0||m[1].split('.').some(function(p){return !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p);})||
    /^\d+(?:\.\d+){3}$/.test(m[1])||/\.(?:localhost|local|internal)$/i.test(m[1])||(m[2]&&(+m[2]<1||+m[2]>65535)))throw new Error('Informe um endereço HTTPS válido.');
  return v;
}
function conectaPrivateShortcutRead_(ctx){
  var bruto=ctx.props.getProperty(ctx.key),items=bruto?JSON.parse(bruto):[];
  if(!Array.isArray(items)||items.length>20)throw new Error('Cadastro privado inválido.');
  return items;
}
function conectaPrivateShortcutList_(items){
  // Nunca enviar URLs no bootstrap, listagem ou catálogo. Link resolve apenas na abertura autorizada.
  return {allowed:true,items:items.map(function(i){return {id:i.id,title:i.title};})};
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
    if(items.length>=20)throw new Error('Limite de 20 atalhos particulares.');
    if(items.some(function(i){return i.url===url;}))throw new Error('Este endereço já está cadastrado.');
    items.push({id:Utilities.getUuid(),title:title,url:url});
    var txt=JSON.stringify(items);
    if(Utilities.newBlob(txt).getBytes().length>7500)throw new Error('Limite de armazenamento atingido; remova algum atalho.');
    ctx.props.setProperty(ctx.key,txt);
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
    ctx.props.setProperty(ctx.key,JSON.stringify(novos));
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
