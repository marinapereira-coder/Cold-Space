const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const root=path.join(__dirname,'../..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');
let email='teste@exemplo.invalid',role='admin',active=true,enabled='true',allow='teste@exemplo.invalid';
let requests=[],updated=true;
const ctx=vm.createContext({
 Session:{getActiveUser:()=>({getEmail:()=>email})},
 prop_:(name)=>name==='CONECTA_VISITAS_ENABLED'?enabled:allow,
 getCurrentAuthContext_:()=>({email,user:{role,ativo:active}}),
 roleOf_:(u)=>u.role,
 supabaseRequest_:(path,method,data,prefer)=>{
  requests.push({path,method,data,prefer});
  if(method==='get')return [{id:'record',payload:{status:'sugerida'},revision:1,updated_at:'2026-12-07'}];
  if(Array.isArray(data))return [{id:'imported'}];
  return updated?[{id:'12345678-1234-1234-1234-123456789abc',revision:data.revision||1}]:[];
 }
});
new vm.Script(read('VisitasBackend.js')).runInContext(ctx);
new vm.Script(read('Visitas.html').split('<script>')[1].split('</script>')[0]);
const payload={date:'2026-12-09',storeCode:'9999',storeName:'LOJA FICTÍCIA',owner:'Teste',priority:'critica',status:'sugerida'};
for(const scenario of [
 ()=>{email='';}, ()=>{email='outra@exemplo.invalid';}, ()=>{role='loja';}, ()=>{active=false;}, ()=>{enabled='false';}, ()=>{allow='';}
]){
 email='teste@exemplo.invalid';role='admin';active=true;enabled='true';allow=email;requests=[];
 scenario();
 assert.equal(ctx.getConectaVisitasAccess(),false);
 assert.throws(()=>ctx.getConectaVisitas('2026'),/restrita/);
 assert.throws(()=>ctx.saveConectaVisita(null,null,payload),/restrita/);
 assert.throws(()=>ctx.importConectaVisitas([payload]),/restrita/);
 assert.equal(requests.length,0,'Os perfis não autorizados não consultam o banco de visitas');
}
email='teste@exemplo.invalid';role='consultor';active=true;enabled='true';allow=email;
assert.equal(ctx.getConectaVisitasAccess(),true,'Autorização explícita independe de ser admin');
assert.equal(ctx.getConectaVisitas('2026').checklist.length,11);
assert.match(requests.at(-1).path,/visit_year=eq\.2026/);
assert.throws(()=>ctx.getConectaVisitas('2026&select=*'),/ano/);
assert.throws(()=>ctx.saveConectaVisita(null,null,{...payload,date:'2026-11-31'}),/data/);
const id=ctx.saveConectaVisita(null,null,{...payload,password:'not persisted',actor:'forged'}).id;
assert.equal(requests.at(-1).data.created_by,email);
assert.equal(Object.hasOwn(requests.at(-1).data.payload,'password'),false);
assert.equal(Object.hasOwn(requests.at(-1).data.payload,'actor'),false);
assert.equal(ctx.saveConectaVisita(id,1,{...payload,status:'confirmada'}).revision,2);
assert.match(requests.at(-1).path,/revision=eq\.1/);
updated=false;
assert.throws(()=>ctx.saveConectaVisita(id,1,payload),/outra sessão/);
assert.throws(()=>ctx.saveConectaVisita(null,null,{...payload,status:'realizada'}),/checklist/);
const marks=Object.fromEntries(ctx.VISITAS_CHECKLIST_.map(([k])=>[k,'ajuste']));
assert.throws(()=>ctx.saveConectaVisita(null,null,{...payload,status:'realizada',checklist:marks}),/ações/);
updated=true;
const action={issue:'Fluxo de expedição',task:'Revisar conferência',owner:'Teste',due:'2026-12-10',status:'aberta'};
ctx.saveConectaVisita(null,null,{...payload,status:'realizada',checklist:marks,actions:[action]});
assert.equal(requests.at(-1).data.payload.actions[0].due,'2026-12-10');
assert.throws(()=>ctx.importConectaVisitas([payload,payload]),/repetidas/);
const result=ctx.importConectaVisitas([{...payload,status:'realizada',actions:[action]},{...payload,storeCode:'9998'}]);
assert.equal(result.created,1);assert.equal(result.skipped,1);
assert.equal(requests.at(-1).data[0].payload.status,'sugerida');
assert.equal(requests.at(-1).data[0].payload.actions.length,0);
assert.match(requests.at(-1).prefer,/ignore-duplicates/);
assert.match(read('docs/conecta-delivery-visits.sql'),/enable row level security/);
assert.match(read('docs/conecta-delivery-visits.sql'),/from public, anon, authenticated/);
assert.match(read('Index.html'),/id="visitasNav"[^>]+display:none/);
assert.match(read('Scripts.html'),/page==='visitas'&&\(!visitasAllowed_/);
console.log('OK — Visitas: acesso verificado no servidor, escala, checklist, ações, importação sem sobrescrita e conflito de edição.');

// Exercise the rendered workflow without invoking a real app, sending notifications or writing records.
class El {
  constructor(tag){this.tagName=tag;this.children=[];this.style={};this.value='';this.textContent='';this.attrs={};this.isConnected=true;}
  appendChild(n){n.parent=this;n.parentNode=this;this.children.push(n);return n;}
  replaceChildren(){this.children.forEach(el=>el.isConnected=false);this.children=[];}
  remove(){this.parent.children=this.parent.children.filter(n=>n!==this);}
  setAttribute(k,v){this.attrs[k]=v;}
  scrollIntoView(){} focus(){}
}
const nodes=Object.fromEntries(['visitasNav','visitasEditor','visitasList','visitasMessage','visitasYear','visitasImport','visitasNew','visitasSearch','visitasFilter'].map(id=>[id,new El('div')]));
const browserCalls=[];
let pendingAccess;
const uiRpc={
 withSuccessHandler(ok){this.ok=ok;return this;},
 withFailureHandler(err){this.err=err;return this;},
 getConectaVisitasAccess(){pendingAccess=this.ok;},
 getConectaVisitas(year){browserCalls.push({year});this.ok({visits:[{id:'aaa',data:payload,revision:1}],checklist:ctx.VISITAS_CHECKLIST_});},
 importConectaVisitas(rows){browserCalls.push({rows});this.ok({created:1,skipped:0});}
};
const uiCtx=vm.createContext({
 document:{getElementById:id=>nodes[id],createElement:tag=>new El(tag)},
 google:{script:{run:uiRpc}},AUTH_MODE:'corporate',CURRENT_ROLE:'consultor',window:{BACIO_PORTAL_MODE:'escritorio'},
 syncNavigationFoldVisibility_(){},showToast(){}
});
new vm.Script(read('Visitas.html').split('<script>')[1].split('</script>')[0]).runInContext(uiCtx);
uiCtx.visitasReset_();
uiCtx.visitasCheckAccess_();
const stale=pendingAccess;
uiCtx.visitasReset_();stale(true);
assert.equal(uiCtx.visitasAllowed_,false,'Resposta atrasada não concede acesso após troca de perfil');
uiCtx.visitasCheckAccess_();pendingAccess(true);
assert.equal(nodes.visitasNav.style.display,'');
nodes.visitasYear.value='2026';
uiCtx.visitasLoad_();
assert.equal(nodes.visitasList.children[0].children[0].children[0].textContent,'LJ 9999 · LOJA FICTÍCIA');
uiCtx.visitasImport_();
const importForm=nodes.visitasEditor.children[0];
const input=importForm.children.find(el=>el.tagName==='label'&&el.children[0].tagName==='textarea').children[0];
const findButton=(label)=>importForm.children.find(el=>el.tagName==='button'&&el.textContent===label);
input.value=['2026-12-09','0099','LOJA TESTE','Teste','Crítica','Checar embalagem'].join('\t');
findButton('Conferir linhas').onclick();
assert.equal(browserCalls.length,1,'Prévia não grava');
findButton('Importar como sugeridas').onclick();
assert.equal(browserCalls[1].rows[0].storeCode,'0099');
assert.equal(browserCalls[1].rows[0].priority,'critica');
console.log('OK — Tela de Visitas: conta trocada, escala renderizada, prévia sem gravação e zeros preservados.');

const undated={...payload,date:'',year:'2026'};
assert.equal(ctx.visitasPayload_(undated).date,'');
assert.equal(ctx.visitasPayload_(undated).year,'2026');
assert.throws(()=>ctx.visitasPayload_({...undated,status:'confirmada'}),/campos obrigatórios/);
ctx.saveConectaVisita(null,null,undated);
assert.equal(requests.at(-1).data.visit_date,null);
assert.equal(requests.at(-1).data.visit_year,2026);
ctx.importConectaVisitas([{...undated,storeCode:'0099'}]);
assert.equal(requests.at(-1).data[0].import_key,'2026:sem-data:0099');
assert.equal(requests.at(-1).data[0].visit_date,null);
assert.equal(uiCtx.visitasDateLabel_(''),'Data a definir');
uiCtx.visitasImport_();
const draft=nodes.visitasEditor.children[0], tsv=draft.children.find(el=>el.tagName==='label'&&el.children[0].tagName==='textarea').children[0];
tsv.value=['2026','0099','LOJA TESTE','Teste','Crítica','Checar embalagem'].join('\t');
draft.children.find(el=>el.textContent==='Conferir linhas').onclick();
draft.children.find(el=>el.textContent==='Importar como sugeridas').onclick();
assert.equal(browserCalls.findLast(x=>x.rows).rows[0].date,'');
assert.equal(browserCalls.findLast(x=>x.rows).rows[0].year,'2026');
console.log('OK — Escala sem data: ano preservado, prévia sem data fictícia e confirmação exige data.');


const csv='\uFEFFSemana;Data sugerida;Responsável;Código;Loja;Criticidade;Foco da visita\r\nA;;Teste;6;Teste Centro;Crítica;"Ajustar; operação"\r\nA;09/12/2026;Segundo;0009;Teste Sul;Alta;Acompanhar';
const csvRows=uiCtx.visitasParseImport_(csv,'2026');
assert.equal(csvRows[0].date,'');assert.equal(csvRows[0].year,'2026');assert.equal(csvRows[0].storeCode,'0006');
assert.equal(csvRows[0].focus,'Ajustar; operação');assert.equal(csvRows[1].date,'2026-12-09');
assert.throws(()=>uiCtx.visitasParseImport_('2026-02-31\t1\tA\tTeste\tAlta','2026'),/Confira/);
assert.throws(()=>uiCtx.visitasParseImport_('2026\t1\tA\tTeste\tAlta\n2026\t0001\tA\tTeste\tAlta','2026'),/mais de uma/);
uiCtx.visitasRows_=[{data:{...undated,storeName:'SEM DATA'}},{data:{...payload,storeName:'TESTE COM DATA',actions:[action]}}];
uiCtx.visitasMonth_=11; uiCtx.visitasTab_('calendario');
const texts=node=>[node.textContent,...node.children.flatMap(texts)];
const calendarText=texts(nodes.visitasList);
assert.ok(calendarText.includes('Visitas sem data (1)'));
assert.ok(calendarText.some(t=>t.includes('TESTE COM DATA')&&t.includes('Teste')));
assert.ok(calendarText.some(t=>t.includes('SEM DATA')));
uiCtx.visitasTab_('plano');
const planText=texts(nodes.visitasList);
assert.ok(planText.includes('Ações da equipe (1)'));
assert.ok(planText.includes('Visitas sem plano registrado (1)'));
assert.ok(planText.includes('Montar plano'));
assert.ok(planText.some(t=>t.includes('Prazo: 10/12/2026')));
console.log('OK — CSV/TSV, datas reais, calendário separado de sugestões sem data e lista de ações.');

const template={id:'a11a1111-1111-1111-1111-a11a1111a111',revision:2,name:'Teste de loja',items:[['tablet','Tablet ligado?','Conferir o toque.']]};
uiRpc.getConectaChecklistModels=function(){this.ok([template]);};
uiRpc.saveConectaVisita=function(id,revision,data){browserCalls.push({id,revision,data});};
const find=(el,pred)=>pred(el)?el:el.children.map(x=>find(x,pred)).find(Boolean);
const btn=(root,text)=>find(root,e=>e.tagName==='button'&&e.textContent===text);
uiCtx.visitasTab_('modelos');
assert.ok(texts(nodes.visitasList).includes('Teste de loja'));
btn(nodes.visitasList,'Editar modelo').onclick();
assert.ok(texts(nodes.visitasList).includes('Orientação (opcional)'));
assert.ok(find(nodes.visitasList,e=>e.tagName==='input'&&e.value==='Tablet ligado?'));
uiCtx.visitasEdit_({id:'test',revision:1,data:payload});
let editRoot=nodes.visitasEditor;
btn(editRoot,'Associar checklist').onclick();
const selector=find(editRoot,e=>e.tagName==='select'&&e.children.some(x=>x.value===template.id));
selector.value=template.id;
btn(editRoot,'Usar este modelo').onclick();
assert.ok(texts(editRoot).includes('Tablet ligado?'));
assert.ok(!texts(editRoot).includes('Embalagens de delivery'));
editRoot.children[0].onsubmit({preventDefault(){}});
assert.equal(browserCalls.at(-1).data.checklistAssociation.revision,2);
assert.equal(browserCalls.at(-1).data.checklist.tablet,'nao_verificado');
uiCtx.visitasEdit_({id:'test',revision:1,data:{...payload,checklist:{embalagens:'ok'}}});
assert.equal(btn(editRoot,'Associar checklist').disabled,true);
console.log('OK — tela de modelos e associação reproduzidas sem alterar uma visita real.');

const config=(type,choices=[],required=true)=>({type,choices:choices.map(label=>({label,action:label==='Não'})),required});
const flexible={...template,revision:3,items:[
  ['confirmou','Loja realizou a gestão do cardápio?','',config('single',['Sim','Não','Não se aplica'])],
  ['canais','Quais canais?','',config('multiple',['iFood','Rappi'],false)],
  ['nota','Comente','',config('long',[],false)]
]};
uiRpc.getConectaChecklistModels=function(){this.ok([flexible]);};
uiRpc.saveConectaChecklistModel=function(id,revision,data){browserCalls.push({id,revision,model:data});};
uiCtx.visitasTab_('modelos');
btn(nodes.visitasList,'Editar modelo').onclick();
const optionsRoot=nodes.visitasList;
const optional=find(optionsRoot,e=>e.tagName==='input'&&e.attrs['aria-label']==='Resposta obrigatória para concluir a visita');
optional.checked=false;optional.onchange();
const changed=find(optionsRoot,e=>e.tagName==='input'&&e.value==='Não se aplica');
changed.value='Sem delivery';changed.oninput();
find(optionsRoot,e=>e.tagName==='form').onsubmit({preventDefault(){}});
assert.equal(browserCalls.at(-1).model.items[0][3].required,false);
assert.equal(browserCalls.at(-1).model.items[0][3].choices[2].label,'Sem delivery');
uiCtx.visitasEdit_({id:'test',revision:1,data:{...payload,checklist:{confirmou:0,canais:[1],nota:'Texto guardado'},checklistModel:flexible}});
assert.equal(btn(editRoot,'Associar checklist').disabled,true,'Escolha de índice zero conta como resposta');
const radio=find(editRoot,e=>e.type==='radio'&&e.checked===true);
assert.ok(radio);
const checkbox=find(editRoot,e=>e.type==='checkbox'&&e.checked===true);
assert.ok(checkbox);
btn(editRoot,'Limpar resposta').onclick();
assert.equal(radio.checked,false);
editRoot.children[0].onsubmit({preventDefault(){}});
assert.equal(browserCalls.at(-1).data.checklist.confirmou,null);
assert.equal(JSON.stringify(browserCalls.at(-1).data.checklist.canais),'[1]');
assert.equal(browserCalls.at(-1).data.checklist.nota,'Texto guardado');
console.log('OK — Editor e visita preservam opções personalizadas e respostas por tipo.');

const complete={...flexible,items:[
 ['date','Dia','',config('date')],['hora','Horário','',config('time',[],false)],
 ['website','Material','',config('link',[],false)],
 ['task','Conferir estoque','',config('check')],
 ['other','Categoria','',{...config('multiple',['A','B']),other:true}],
 ['ev','Evidência','',config('file',[],false)]
]};
uiRpc.getConectaChecklistModels=function(){this.ok([complete]);};
uiCtx.visitasTab_('modelos');
btn(nodes.visitasList,'Editar modelo').onclick();
btn(nodes.visitasList,'Visualizar formulário').onclick();
const preview=find(nodes.visitasList,e=>e.className?.split(' ').includes('visitas-preview'));
assert.equal(preview.hidden,false);
for(const type of ['date','time','url','checkbox','file']) assert.ok(find(preview,e=>e.type===type),type);
assert.equal(find(preview,e=>e.type==='file').disabled,true);
assert.ok(texts(preview).includes('Dia *'));
assert.ok(texts(preview).includes('Outro'));
console.log('OK — Prévia isolada exibe datas, horários, links, checklist, Outro e seleção de anexos.');
