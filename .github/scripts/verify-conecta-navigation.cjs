'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const read=(name)=>fs.readFileSync(path.join(__dirname,'../..',name),'utf8');
const index=read('Index.html'),styles=read('Styles.html'),src=read('Scripts.html'),code=read('Code.js');
const callbacks=[];
const node=()=>({style:{},value:'',textContent:'',innerHTML:'',hidden:false});
const nodes=new Map();
const getElementById=(id)=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
const ctx={URL,window:{addEventListener(){}},document:{getElementById},google:{script:{run:{
 withSuccessHandler(fn){callbacks.push(fn);return this;},withFailureHandler(){return this;},getConectaCurrentCapabilities(){}
}}}};
vm.createContext(ctx);
vm.runInContext(src.replace(/^\s*<script>\s*/i,'').replace(/\s*<\/script>\s*$/i,''),ctx);
const base='https://script.google.com/a/macros/bdil.com.br/s/DEPLOYMENT/exec';
assert.equal(ctx.conectaReportLaunchUrl_(base,'abc-123'),base+'?secao=relatorios&relatorio=abc-123');
assert.equal(ctx.conectaReportLaunchUrl_('https://script.google.com/macros/s/DEV/dev?view=loja#x','123'),
 'https://script.google.com/macros/s/DEV/dev?secao=relatorios&relatorio=123');
for(const url of ['javascript:alert(1)','https://script.google.com.example.com/macros/s/DEV/exec','https://script.google.com@exemplo.com/macros/s/DEV/exec',
 'https://script.google.com:444/macros/s/DEV/exec','https://script.google.com/a/macros/bdil.com.br/profile','https://u@script.google.com/macros/s/DEV/exec']){
 assert.equal(ctx.conectaReportLaunchUrl_(url,'1'),'');
}
for(const key of ['../admin','x&view=loja','"><script>','a'.repeat(97),''])assert.equal(ctx.conectaReportLaunchUrl_(base,key),'');
const list=[{id:'a',title:'Operação Sudeste',department:'Logística'},{id:'b',title:'Vendas',requestCategory:'Conferência'},{id:'c',title:'Operação Sul',department:'Marketing'}];
assert.equal(ctx.conectaFilterReports_(list,'operacao','Logística').map(r=>r.id).join(','),'a');
assert.equal(ctx.conectaFilterReports_(list,'conferencia','Operações').map(r=>r.id).join(','),'b');
assert.equal(ctx.conectaFilterReports_(list,'operacao','Growth').length,0);
const pageRequests=[];
const alerts=[];
ctx.syncNavigationFoldVisibility_=()=>{};
ctx.showPage=(page)=>pageRequests.push(page);
ctx.showToast=(message)=>alerts.push(message);
ctx.AUTH_MODE='corporate';
ctx.window.CONECTA_REPORT_ENTRY={id:'d-1'};
ctx.syncVerifiedPortalRole_();callbacks.shift()({active:true,role:'admin',isAdmin:true});
assert.equal(ctx.REPORTS_SELECTED,'d-1');
assert.equal(pageRequests.at(-1),'relatorios');
assert.equal(ctx.window.CONECTA_REPORT_ENTRY,null);
ctx.window.CONECTA_REPORT_ENTRY={id:'d-2'};
ctx.syncVerifiedPortalRole_();callbacks.shift()({active:true,role:'consultor',isAdmin:false});
assert.equal(pageRequests.length,1);
assert.equal(nodes.get('accessNavBtn').style.display,'none');
assert.equal(nodes.get('reportsNavBtn').style.display,'none');
assert.equal(alerts.length,1);
ctx.AUTH_MODE='store';ctx.window.CONECTA_REPORT_ENTRY={id:'d-3'};
ctx.syncVerifiedPortalRole_();callbacks.shift()({active:true,role:'admin',isAdmin:true});
assert.equal(pageRequests.length,1);
ctx.AUTH_MODE='corporate';ctx.window.CONECTA_REPORT_ENTRY={id:'d-4'};
ctx.syncVerifiedPortalRole_();callbacks.shift()({active:false});
assert.equal(ctx.window.CONECTA_REPORT_ENTRY,null);
assert.equal(nodes.get('loading').style.display,'none');
assert.equal(pageRequests.length,1);
const out={};
const legacyUrl='https://script.google.com/a/bdil.com.br/macros/s/DEPLOYMENT/exec';
const server={PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},ScriptApp:{getService:()=>({getUrl:()=>legacyUrl})},HtmlService:{XFrameOptionsMode:{ALLOWALL:'allow'},createTemplateFromFile:()=>out}};
out.evaluate=()=>({setTitle(){return this},addMetaTag(){return this},setXFrameOptionsMode(){return this}});
vm.runInNewContext(code,server);
server.doGet({parameter:{secao:'relatorios',relatorio:'d-1'}});
assert.equal(out.portalReportEntry.id,'d-1');
assert.equal(out.portalWebAppUrl,base);
assert.equal(ctx.conectaReportLaunchUrl_(out.portalWebAppUrl,'d-1'),base+'?secao=relatorios&relatorio=d-1');
assert.equal(server.conectaCanonicalWebAppUrl_('https://script.google.com/a/bdil.com.br/macros/s/DEV/dev'),
 'https://script.google.com/a/macros/bdil.com.br/s/DEV/dev');
assert.equal(server.conectaCanonicalWebAppUrl_(base),base);
assert.equal(server.conectaCanonicalWebAppUrl_('https://other.example/a/bdil.com.br/macros/s/q/exec'),'https://other.example/a/bdil.com.br/macros/s/q/exec');
server.doGet({parameter:{secao:'relatorios',relatorio:'</script>'}});
assert.equal(out.portalReportEntry.id,'');
server.doGet({parameter:{view:'loja',secao:'relatorios',relatorio:'d-1'}});
assert.equal(out.portalReportEntry,null);
server.doGet({parameter:{secao:'acessos',relatorio:'d-1'}});
assert.equal(out.portalReportEntry,null);
assert.ok(index.includes('id="conectaDirectNavigation"')&&index.includes('id="reportDepartmentFilter"'));
assert.ok(index.includes('Abrindo Relatórios no Conecta')&&index.includes('conecta-loading-cone'));
assert.ok(styles.includes('body.dark-mode .app-shell .conecta-module-hero'));
assert.ok(src.includes("return;}\n  if(page==='relatorios'&&CURRENT_ROLE!=='admin'"));
assert.ok(read('Features_V2.js').includes("if(roleOf_(auth.user)!=='admin')throw new Error('Relatórios disponíveis apenas para administradores.');"));
console.log('OK — BR-076: catálogo de relatórios, tema do Conecta, rota própria e controle de acesso.');
