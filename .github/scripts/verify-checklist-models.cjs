const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=(f)=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8');
const id='12345678-1234-1234-1234-123456789abc';
const second='abcdef12-1234-1234-1234-123456789abc';
let auth=true,current={},tasks=[],model={id,revision:2,name:'Equipamentos',items:[['tablet','Tablet ligado?','Verifique a conexão.']]};
let outputs=[];
const ctx=vm.createContext({
 Session:{getActiveUser:()=>({getEmail:()=>auth?'teste@empresa.invalid':'outra@empresa.invalid'})},
 Utilities:{getUuid:()=>id},
 prop_:(key)=>key==='CONECTA_VISITAS_ENABLED'?'true':'teste@empresa.invalid',
 getCurrentAuthContext_:()=>({email:'teste@empresa.invalid',user:{role:'admin',ativo:true}}),
 roleOf_:u=>u.role,
 supabaseRequest_:(url,method,data)=>{
   tasks.push({url,method,data});
   if(url.includes('conecta_checklist_models')){
     if(method==='get')return url.includes('revision=eq.1')?[]:[model];
     return [{...model,revision:data.revision||1,name:data.name,items:data.items}];
   }
   if(method==='get')return [{payload:current}];
   outputs.push(data.payload);
   return [{id,revision:data.revision||1}];
 }
});
new vm.Script(read('VisitasBackend.js')).runInContext(ctx);
const form={date:'2026-12-09',storeCode:'9999',storeName:'Teste',owner:'Teste',priority:'alta',status:'sugerida'};
auth=false;
assert.throws(()=>ctx.getConectaChecklistModels(),/restrita/);
assert.throws(()=>ctx.saveConectaChecklistModel(null,null,{name:'Teste',items:[['','Pergunta','']]}),/restrita/);
assert.equal(tasks.length,0);
auth=true;
assert.equal(ctx.getConectaChecklistModels()[0].name,'Equipamentos');
assert.match(tasks.at(-1).url,/application=eq\.visitas/);
const created=ctx.saveConectaChecklistModel(null,null,{name:'Teste',items:[['','Pergunta','']]});
assert.match(created.items[0][0],/^q_[a-f0-9]+$/);
assert.equal(tasks.at(-1).data.application,'visitas');
assert.equal(ctx.saveConectaChecklistModel(id,2,{name:'Teste',items:[['tablet','Outra pergunta','']]}).revision,3);
assert.throws(()=>ctx.saveConectaChecklistModel(id,2,{name:'Teste',items:[['tablet','P',''],['tablet','S','']]}),/duplicadas/);
ctx.saveConectaVisita(null,null,{...form,checklistAssociation:{id,revision:2},checklist:{tablet:'ok',forged:'ok'}});
assert.equal(outputs[0].checklistModel.items[0][1],'Tablet ligado?');
assert.equal(outputs[0].checklist.tablet,'ok');
assert.ok(!Object.hasOwn(outputs[0].checklist,'forged'));
current=outputs[0];
model={...model,revision:3,items:[['nova','Revisão nova','']]};
const ms=tasks.length;
ctx.saveConectaVisita(id,1,{...form});
assert.equal(outputs.at(-1).checklistModel.revision,2);
assert.equal(outputs.at(-1).checklist.tablet,'ok');
assert.ok(!tasks.slice(ms).some(t=>t.url.includes('checklist_models')));
assert.throws(()=>ctx.saveConectaVisita(id,1,{...form,checklistAssociation:{id,revision:3}}),/já tem respostas/);
current={checklist:{embalagens:'ok'}};
assert.throws(()=>ctx.saveConectaVisita(id,1,{...form,checklistAssociation:{id:second,revision:1}}),/já tem respostas/);
current={};
assert.throws(()=>ctx.saveConectaVisita(id,1,{...form,checklistAssociation:{id,revision:1}}),/versão atual/);
const sql=read('docs/conecta-checklist-models.sql');
assert.match(sql,/enable row level security/);
assert.match(sql,/revoke all .* from public, anon, authenticated, service_role/i);
assert.match(read('Index.html'),/id="visitasView_modelos"/);
assert.match(read('Visitas.html'),/\.visitas-checklist,\.visitas-template-editor\) \.label\{\s*text-transform:none/);
console.log('OK — modelos privados, associação por revisão, respostas antigas e leitura sem caixa alta.');
