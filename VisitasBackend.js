// Private Conecta workspace. No records or account lists belong in source control.
var VISITAS_CHECKLIST_ = [
 ['embalagens','Embalagens de delivery','Conferir estoque, tamanhos, vedação, lacres e montagem para transporte.'],
 ['acessos','Acesso às plataformas','Confirmar acesso e recuperação com a pessoa responsável em cada canal ativo. Nunca registrar senhas ou códigos.'],
 ['otter','Tablet e Otter','Conferir conexão, sincronização das lojas, toque e recebimento de pedidos.'],
 ['pdv','PDVs e integração','Conferir integração, impressão e fluxo de pedido até a expedição.'],
 ['cardapio','Gestão de cardápio','Conferir disponibilidade, motivos e previsões de retorno. Validar sabores e milkshakes nos dois cardápios quando aplicável.'],
 ['projecao','Planilha de projeção','Conferir projeções por dia, pico e campanha em relação à demanda real.'],
 ['pedidos','Pedidos e estoque','Conferir saldos, insumos críticos, pedidos da loja e previsão de recebimento.'],
 ['equipe','Escala e folgas','Conferir cobertura do delivery nos horários de pico, abertura e fechamento.'],
 ['plano','Plano operacional','Revisar papéis, preparo, conferência, expedição e contingência.'],
 ['cancelamentos','Cancelamentos e fechamentos','Revisar ocorrências e separar causas da loja, plataforma, logística e CD/TI.'],
 ['treinamento','Treinamento no local','Simular a rotina de conferência com a equipe e combinar como evitar reincidência.']
];

function visitasRequire_() {
  var email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  var allow = String(prop_('CONECTA_VISITAS_EMAILS','')).toLowerCase().split(/[,;\s]+/);
  if (prop_('CONECTA_VISITAS_ENABLED','false') !== 'true' || !email || allow.indexOf(email)<0) {
    throw new Error('Área restrita às pessoas autorizadas.');
  }
  var auth = getCurrentAuthContext_();
  if (!auth.user || auth.email !== email || !roleOf_(auth.user) || roleOf_(auth.user)==='loja' || auth.user.ativo===false) {
    throw new Error('Área restrita às pessoas autorizadas.');
  }
  return auth;
}
function getConectaVisitasAccess() {
  try { visitasRequire_(); return true; } catch (_) { return false; }
}

function visitasDb_(suffix, method, data) {
  try { return supabaseRequest_('/rest/v1/conecta_delivery_visits'+suffix, method, data, method==='get'?'':'return=representation'); }
  catch (_) { throw new Error('Não foi possível acessar os registros de visitas. Tente novamente ou avise a administração.'); }
}
function getConectaVisitas(year) {
  visitasRequire_();
  year=String(year||'');
  if (!/^20\d{2}$/.test(year)) throw new Error('Selecione um ano válido.');
  return { checklist:VISITAS_CHECKLIST_, visits:visitasDb_('?select=id,payload,revision,updated_at&visit_year=eq.'+year+'&order=visit_date.asc.nullslast,id.asc&limit=501','get').map(function(r){return {id:r.id,data:r.payload,revision:r.revision,updatedAt:r.updated_at};}) };
}
function visitasText_(value,max,required) {
  if (value!=null && typeof value!=='string') throw new Error('Dados de visita inválidos.');
  var t=(value||'').trim();
  if (t.length>max || (required && !t)) throw new Error('Preencha os campos obrigatórios e confira os limites de texto.');
  return t;
}
function visitasEnum_(value,list) {
  if (list.indexOf(value)<0) throw new Error('Seleção inválida.');
  return value;
}
function visitasDate_(value,required) {
  var date=visitasText_(value,10,required);
  if (!date) return '';
  var parsed=new Date(date+'T00:00:00Z');
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0,10)!==date) throw new Error('Informe uma data válida.');
  return date;
}
// JSON-based question settings; the original three-field rows remain valid.
function visitasQuestionConfig_(raw) {
  if (!raw || typeof raw!=='object' || Array.isArray(raw) || typeof raw.required!=='boolean') throw new Error('Configuração da pergunta inválida.');
  var type=visitasEnum_(raw.type,['single','multiple','dropdown','check','short','long','date','time','link','file']);
  var choices=[];
  if(['single','multiple','dropdown'].indexOf(type)>=0){
    if(!Array.isArray(raw.choices)||raw.choices.length<2||raw.choices.length>20)throw new Error('Informe de 2 a 20 opções por pergunta.');
    var labels=Object.create(null);
    choices=raw.choices.map(function(choice){
      if(!choice||typeof choice!=='object'||Array.isArray(choice)||typeof choice.action!=='boolean')throw new Error('Opção inválida.');
      var label=visitasText_(choice.label,100,true), k=label.toLocaleLowerCase('pt-BR');
      if(labels[k])throw new Error('Use opções diferentes na mesma pergunta.');
      labels[k]=true;
      return {label:label,action:choice.action};
    });
  }
  var result={type:type,required:raw.required,choices:choices};
  if(['single','multiple','dropdown'].indexOf(type)>=0&&raw.other===true){
    result.other=true;result.otherAction=raw.otherAction===true;
  }
  if(type==='check')result.checkAction=raw.checkAction===true;
  return result;
}
var VISITAS_BUCKET_='conecta-visitas-evidencias';
var VISITAS_FILE_TYPES_={'image/png':'png','image/jpeg':'jpg','application/pdf':'pdf'};
var VISITAS_MAX_FILE_BYTES_=5*1024*1024;
function visitasSameFile_(value,previous) {
  return !!(value && previous && typeof value==='object' && value.key===previous.key && value.name===previous.name);
}
function visitasValidateFile_(file) {
  if(!file||typeof file!=='object'||Array.isArray(file))throw new Error('Anexo inválido.');
  var name=visitasText_(file.name,120,true);
  var mime=typeof file.mime==='string'&&Object.prototype.hasOwnProperty.call(VISITAS_FILE_TYPES_,file.mime)?file.mime:'';
  var data=file.data;
  if(!mime||typeof data!=='string'||data.length>Math.ceil(VISITAS_MAX_FILE_BYTES_/3)*4||! /^[A-Za-z0-9+/]+={0,2}$/.test(data)||data.length%4!==0)throw new Error('Use JPEG, PNG ou PDF de até 5 MB.');
  var bytes=Utilities.base64Decode(data);
  var signature=mime==='image/png'?[137,80,78,71,13,10,26,10]:mime==='image/jpeg'?[255,216,255]:[37,80,68,70,45];
  if(bytes.length>VISITAS_MAX_FILE_BYTES_||!signature.every(function(byte,i){return (bytes[i]&255)===byte;}))throw new Error('O arquivo não corresponde ao formato informado.');
  return {name:name,mime:mime,bytes:bytes};
}
function visitasStageFile_(value,previous,uploads){
  if(value==null)return null;
  if(visitasSameFile_(value,previous))return previous;
  if(!uploads||uploads.length>=3)throw new Error('Adicione até três novos anexos por salvamento.');
  var file=visitasValidateFile_(value);
  var key=Utilities.getUuid()+'.'+VISITAS_FILE_TYPES_[file.mime];
  uploads.push({key:key,bytes:file.bytes,mime:file.mime});
  return {key:key,name:file.name,mime:file.mime};
}
function visitasUpload_(attachment){
  var base=prop_('SUPABASE_URL','').replace(/\/$/,'');
  var secret=prop_('SUPABASE_SECRET_KEY','')||prop_('SUPABASE_SERVICE_ROLE_KEY','');
  if(!base||!secret)throw new Error('O armazenamento privado de anexos ainda não está configurado.');
  var response=UrlFetchApp.fetch(base+'/storage/v1/object/'+VISITAS_BUCKET_+'/'+attachment.key,{
    method:'post',headers:{apikey:secret,Authorization:'Bearer '+secret,'x-upsert':'false'},
    contentType:attachment.mime,payload:attachment.bytes,muteHttpExceptions:true,followRedirects:false
  });
  if(response.getResponseCode()<200||response.getResponseCode()>=300)throw new Error('Não foi possível salvar o anexo no armazenamento privado.');
}
function getConectaVisitaAttachment(id,questionKey){
  visitasRequire_();
  if(!visitasUuid_(id)||typeof questionKey!=='string'||! /^[a-z][a-z0-9_]{0,39}$/.test(questionKey))throw new Error('Anexo inválido.');
  var rows=visitasDb_('?id=eq.'+id+'&select=payload&limit=1','get');
  var visit=rows&&rows[0]&&rows[0].payload;
  var item=visit&&visit.checklistModel&&visit.checklistModel.items.find(function(row){return row[0]===questionKey&&row[3]&&row[3].type==='file';});
  var record=item&&visit.checklist&&visit.checklist[questionKey];
  if(!record||typeof record.key!=='string'||! /^[a-f0-9-]{36}\.(png|jpg|pdf)$/i.test(record.key))throw new Error('Anexo não encontrado.');
  var data=supabaseRequest_('/storage/v1/object/sign/'+VISITAS_BUCKET_+'/'+record.key,'post',{expiresIn:90});
  var url=data&&(data.signedURL||data.signedUrl);
  if(typeof url!=='string'||url.indexOf('/object/sign/'+VISITAS_BUCKET_+'/'+record.key+'?token=')!==0)throw new Error('Não foi possível abrir o anexo.');
  return prop_('SUPABASE_URL','').replace(/\/$/,'')+'/storage/v1'+url;
}
function visitasAnswer_(value,config,previous,uploads) {
  if(!config)return visitasEnum_(value||'nao_verificado',['nao_verificado','ok','ajuste','nao_se_aplica']);
  if(config.type==='short'||config.type==='long')return visitasText_(value,config.type==='short'?250:1000,false);
  if(config.type==='date')return visitasDate_(value,false);
  if(config.type==='time'){
    var time=visitasText_(value,5,false);
    if(time&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('Informe um horário válido.');
    return time;
  }
  if(config.type==='link'){
    var link=visitasText_(value,2000,false);
    if(link&&!/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s]*)?$/i.test(link))throw new Error('Informe um link que comece com http:// ou https://.');
    return link;
  }
  if(config.type==='file')return visitasStageFile_(value,previous,uploads);
  if(config.type==='check'){
    if(value!=null&&typeof value!=='boolean')throw new Error('Marcação inválida.');
    return value===true;
  }
  function index(v){
    if(!Number.isSafeInteger(v)||v<0||v>=config.choices.length)throw new Error('Resposta fora das opções do modelo.');
    return v;
  }
  function choices(raw){
    if(config.type!=='multiple')return raw==null||raw===''?null:index(raw);
    if(raw==null)return [];
    if(!Array.isArray(raw)||raw.length>config.choices.length)throw new Error('Respostas de múltipla escolha inválidas.');
    var indexes=raw.map(index);
    if(new Set(indexes).size!==indexes.length)throw new Error('Opções repetidas na resposta.');
    return indexes.sort(function(a,b){return a-b;});
  }
  if(value&&typeof value==='object'&&!Array.isArray(value)){
    if(!config.other)throw new Error('A opção Outro não está habilitada.');
    var standard=choices(value.selected), other=visitasText_(value.other,250,false);
    if(other&&config.type!=='multiple'&&standard!==null)throw new Error('Escolha uma única resposta.');
    return other?{selected:standard,other:other}:standard;
  }
  return choices(value);
}
function visitasHasAnswer_(value){
  if(Array.isArray(value))return value.length>0;
  return value!==false&&value!=null&&value!==''&&value!=='nao_verificado';
}
function visitasAnswered_(answer,cfg) {
  return cfg&&['short','long','link','date','time'].indexOf(cfg.type)>=0?typeof answer==='string'&&answer.trim()!=='':visitasHasAnswer_(answer);
}
function visitasPayload_(form,template,previous,uploads) {
  if (!form || typeof form!=='object' || Array.isArray(form)) throw new Error('Dados de visita inválidos.');
  var code=visitasText_(form.storeCode,4,true);
  if (!/^\d{4}$/.test(code)) throw new Error('Informe os quatro dígitos do código da loja.');
  var status=visitasEnum_(form.status,['sugerida','confirmada','realizada','cancelada']);
  var date=visitasDate_(form.date,status==='confirmada'||status==='realizada');
  var year=date?date.slice(0,4):visitasText_(form.year,4,true);
  if (!/^20\d{2}$/.test(year)) throw new Error('Selecione o ano da visita.');
  var marks={}, incomplete=false, needsAction=false;
  var submitted=form.checklist||{};
  (template?template.items:VISITAS_CHECKLIST_).forEach(function(row){
    var key=row[0], config=row[3];
    var value=Object.prototype.hasOwnProperty.call(submitted,key)?submitted[key]:(previous||{})[key];
    var answer=visitasAnswer_(value,config,(previous||{})[key],uploads);
    marks[key]=answer;
    var answered=visitasAnswered_(answer,config);
    if((!config||config.required)&&!answered)incomplete=true;
    if(!config){if(answer==='ajuste')needsAction=true;}
    else if(answered&&config.type==='check'&&config.checkAction)needsAction=true;
    else if(answered&&['single','multiple','dropdown'].indexOf(config.type)>=0){
      var other=answer&&typeof answer==='object'&&!Array.isArray(answer)&&answer.other;
      var selected=other?answer.selected:answer;
      var indexes=Array.isArray(selected)?selected:selected==null?[]:[selected];
      if((other&&config.otherAction)||indexes.some(function(i){return config.choices[i].action;}))needsAction=true;
    }
  });
  var actions=form.actions||[];
  if (!Array.isArray(actions) || actions.length>20) throw new Error('Registre até 20 ações por visita.');
  actions=actions.map(function(a){
    if (!a || typeof a!=='object') throw new Error('Ação inválida.');
    return { issue:visitasText_(a.issue,300,true), task:visitasText_(a.task,500,true),
      owner:visitasText_(a.owner,100,true), due:visitasDate_(a.due,true),
      status:visitasEnum_(a.status,['aberta','em_andamento','concluida']), evidence:visitasText_(a.evidence,500,false) };
  });
  if (status==='realizada' && incomplete) throw new Error('Complete o checklist antes de marcar a visita como realizada.');
  if (status==='realizada' && needsAction && !actions.length) throw new Error('Registre ações com responsável e prazo para os ajustes encontrados.');
  return { storeCode:code, storeName:visitasText_(form.storeName,140,true), date:date,year:year,
    owner:visitasText_(form.owner,100,true), priority:visitasEnum_(form.priority,['critica','alta','moderada','baixa','estrategica','a_definir']),
    status:status, focus:visitasText_(form.focus,500,false), checklist:marks,
    diagnosis:visitasText_(form.diagnosis,1200,false), training:visitasText_(form.training,1200,false),
    followup:visitasDate_(form.followup,false), metrics:visitasText_(form.metrics,800,false), actions:actions };
}
function saveConectaVisita(id,revision,form) {
  var actor=visitasRequire_();
  if(!form||typeof form!=='object'||Array.isArray(form))throw new Error('Dados de visita inválidos.');
  var current={}, suffix='', existing=id!=null||revision!=null;
  if(existing){
    if(!visitasUuid_(id)||!Number.isSafeInteger(revision)||revision<1)throw new Error('Selecione uma visita válida.');
    suffix='?id=eq.'+id+'&revision=eq.'+revision;
    var records=visitasDb_(suffix+'&select=payload&limit=1','get');
    if(!Array.isArray(records)||records.length!==1)throw new Error('A visita foi alterada em outra sessão. Recarregue antes de salvar novamente.');
    current=records[0].payload||{};
  }
  var template=visitasChecklistSnapshot_(form.checklistAssociation,current);
  var uploads=[];
  var data=visitasPayload_(form,template,current.checklist||{},uploads);
  if(template)data.checklistModel=template;
  var row={payload:data,visit_date:data.date||null,visit_year:Number(data.year),updated_by:actor.email,updated_at:new Date().toISOString()};
  if(existing)row.revision=revision+1;else row.created_by=actor.email;
  uploads.forEach(visitasUpload_);
  var result=visitasDb_(suffix,existing?'patch':'post',row);
  if (!Array.isArray(result) || result.length!==1) throw new Error('A visita foi alterada em outra sessão. Recarregue antes de salvar novamente.');
  return {id:result[0].id,revision:result[0].revision};
}
function importConectaVisitas(forms) {
  var actor=visitasRequire_();
  if (!Array.isArray(forms) || !forms.length || forms.length>100) throw new Error('Importe de 1 a 100 sugestões por vez.');
  var seen={}, rows=[];
  forms.forEach(function(raw){
    if (!raw || typeof raw!=='object') throw new Error('Linha de escala inválida.');
    var data=visitasPayload_({storeCode:raw.storeCode,storeName:raw.storeName,date:raw.date,year:raw.year,owner:raw.owner,
      priority:raw.priority,status:'sugerida',focus:raw.focus});
    var key=(data.date||data.year+':sem-data')+':'+data.storeCode;
    if(seen[key])throw new Error('Há lojas repetidas na mesma data ou no mesmo ano sem data. Revise a planilha.');
    seen[key]=true;
    rows.push({payload:data,visit_date:data.date||null,visit_year:Number(data.year),import_key:key,created_by:actor.email,updated_by:actor.email});
  });
  var result;
  try{
    result=supabaseRequest_('/rest/v1/conecta_delivery_visits?on_conflict=import_key&select=id','post',rows,'resolution=ignore-duplicates,return=representation');
  }catch(_){throw new Error('Não foi possível importar a escala. Nenhuma sugestão foi confirmada.');}
  if(!Array.isArray(result))throw new Error('Não foi possível verificar a importação. Confira a escala antes de repetir.');
  return {created:result.length,skipped:rows.length-result.length};
}


// BR-075: reusable templates live separately; a visit stores the selected revision.
function visitasUuid_(id) {
  return typeof id==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
}
function visitasModelDb_(suffix,method,data) {
  try { return supabaseRequest_('/rest/v1/conecta_checklist_models'+suffix,method,data,method==='get'?'':'return=representation'); }
  catch (_) { throw new Error('Não foi possível acessar os modelos. Confira se o nome já está em uso ou tente novamente.'); }
}
function visitasModelView_(row) {
  return {id:row.id,revision:row.revision,name:row.name,items:row.items};
}
function getConectaChecklistModels() {
  visitasRequire_();
  return visitasModelDb_('?select=id,revision,name,items&application=eq.visitas&order=name.asc,id.asc&limit=500','get').map(visitasModelView_);
}
function saveConectaChecklistModel(id,revision,form) {
  var actor=visitasRequire_();
  if(!form || !Array.isArray(form.items) || !form.items.length || form.items.length>30)throw new Error('Tenha de 1 a 30 perguntas no modelo.');
  var seen=Object.create(null);
  var items=form.items.map(function(item){
    if(!Array.isArray(item)||(item.length!==3&&item.length!==4))throw new Error('Pergunta inválida.');
    var key=item[0] || 'q_'+Utilities.getUuid().replace(/-/g,'');
    if(typeof key!=='string'||! /^[a-z][a-z0-9_]{0,39}$/.test(key)||key==='constructor'||seen[key])throw new Error('Perguntas duplicadas ou inválidas.');
    seen[key]=true;
    var row=[key,visitasText_(item[1],160,true),visitasText_(item[2],500,false)];
    if(item.length===4)row.push(visitasQuestionConfig_(item[3]));
    return row;
  });
  var row={name:visitasText_(form.name,100,true),items:items,updated_by:actor.email,updated_at:new Date().toISOString()};
  var result;
  if(id==null&&revision==null){
    row.created_by=actor.email;
    row.application='visitas';
    result=visitasModelDb_('','post',row);
  }else{
    if(!visitasUuid_(id)||!Number.isSafeInteger(revision)||revision<1)throw new Error('Selecione um modelo válido.');
    row.revision=revision+1;
    result=visitasModelDb_('?id=eq.'+id+'&revision=eq.'+revision+'&application=eq.visitas','patch',row);
  }
  if(!Array.isArray(result)||result.length!==1)throw new Error('O modelo foi alterado. Reabra antes de salvar novamente.');
  return visitasModelView_(result[0]);
}
function visitasChecklistSnapshot_(requested,previous) {
  var prior=previous.checklistModel||null;
  if(requested==null)return prior;
  if(!visitasUuid_(requested.id)||!Number.isSafeInteger(requested.revision)||requested.revision<1)throw new Error('Selecione um modelo válido.');
  if(prior&&prior.id===requested.id&&prior.revision===requested.revision)return prior;
  var priorRows=prior?prior.items:VISITAS_CHECKLIST_;
  if(previous.status==='realizada'||priorRows.some(function(row){
    var answer=(previous.checklist||{})[row[0]], cfg=row[3];
    return visitasAnswered_(answer,cfg);
  }))throw new Error('Esta visita já tem respostas. O modelo não pode ser trocado.');
  var rows=visitasModelDb_('?id=eq.'+requested.id+'&revision=eq.'+requested.revision+'&application=eq.visitas&select=id,revision,name,items&limit=1','get');
  if(!Array.isArray(rows)||rows.length!==1)throw new Error('O modelo mudou. Abra novamente a lista e escolha a versão atual.');
  return visitasModelView_(rows[0]);
}
