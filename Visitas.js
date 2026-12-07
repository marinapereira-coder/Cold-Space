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
function visitasPayload_(form) {
  if (!form || typeof form!=='object' || Array.isArray(form)) throw new Error('Dados de visita inválidos.');
  var code=visitasText_(form.storeCode,4,true);
  if (!/^\d{4}$/.test(code)) throw new Error('Informe os quatro dígitos do código da loja.');
  var status=visitasEnum_(form.status,['sugerida','confirmada','realizada','cancelada']);
  var date=visitasDate_(form.date,status==='confirmada'||status==='realizada');
  var year=date?date.slice(0,4):visitasText_(form.year,4,true);
  if (!/^20\d{2}$/.test(year)) throw new Error('Selecione o ano da visita.');
  var marks={};
  VISITAS_CHECKLIST_.forEach(function(row){
    marks[row[0]]=visitasEnum_((form.checklist||{})[row[0]]||'nao_verificado',['nao_verificado','ok','ajuste','nao_se_aplica']);
  });
  var actions=form.actions||[];
  if (!Array.isArray(actions) || actions.length>20) throw new Error('Registre até 20 ações por visita.');
  actions=actions.map(function(a){
    if (!a || typeof a!=='object') throw new Error('Ação inválida.');
    return { issue:visitasText_(a.issue,300,true), task:visitasText_(a.task,500,true),
      owner:visitasText_(a.owner,100,true), due:visitasDate_(a.due,true),
      status:visitasEnum_(a.status,['aberta','em_andamento','concluida']), evidence:visitasText_(a.evidence,500,false) };
  });
  if (status==='realizada' && Object.keys(marks).some(function(k){return marks[k]==='nao_verificado';})) throw new Error('Complete o checklist antes de marcar a visita como realizada.');
  if (status==='realizada' && Object.keys(marks).some(function(k){return marks[k]==='ajuste';}) && !actions.length) throw new Error('Registre ações com responsável e prazo para os ajustes encontrados.');
  return { storeCode:code, storeName:visitasText_(form.storeName,140,true), date:date,year:year,
    owner:visitasText_(form.owner,100,true), priority:visitasEnum_(form.priority,['critica','alta','moderada','baixa','estrategica','a_definir']),
    status:status, focus:visitasText_(form.focus,500,false), checklist:marks,
    diagnosis:visitasText_(form.diagnosis,1200,false), training:visitasText_(form.training,1200,false),
    followup:visitasDate_(form.followup,false), metrics:visitasText_(form.metrics,800,false), actions:actions };
}
function saveConectaVisita(id,revision,form) {
  var actor=visitasRequire_();
  var data=visitasPayload_(form);
  var row={payload:data,visit_date:data.date||null,visit_year:Number(data.year),updated_by:actor.email,updated_at:new Date().toISOString()};
  var result;
  if (id==null && revision==null) {
    row.created_by=actor.email;
    result=visitasDb_('','post',row);
  } else {
    if (typeof id!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id) ||
        !Number.isSafeInteger(revision) || revision<1) throw new Error('Selecione uma visita válida.');
    row.revision=revision+1;
    result=visitasDb_('?id=eq.'+id+'&revision=eq.'+revision,'patch',row);
  }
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

