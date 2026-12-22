/**
 * BACIO CONECTA V2 — FUNCIONALIDADES COMPLEMENTARES
 *
 * Este arquivo trabalha JUNTO com:
 * - Code.gs V2
 * - Supabase.gs atual
 *
 * Não coloque chaves secretas no HTML.
 * Toda autenticação administrativa do Supabase Auth acontece aqui, no servidor.
 */

/* ======================================================================
 * ENTRADA / AUTENTICAÇÃO HÍBRIDA
 * ====================================================================== */

function getEntryBootstrap(portalMode) {
  var mode = String(portalMode || 'escritorio').trim().toLowerCase();

  if (mode === 'loja') {
    return {
      authenticated: false,
      mode: 'store'
    };
  }

  return {
    authenticated: true,
    mode: 'corporate',
    bootstrap: getBootstrapData()
  };
}


function storeLogin(email, password) {
  email = String(email || '').trim().toLowerCase();
  password = String(password || '');

  if (!email || !password) {
    throw new Error('Informe o e-mail e a senha.');
  }

  var session = supabaseAuthRequestV2_(
    '/auth/v1/token?grant_type=password',
    'post',
    {
      email: email,
      password: password
    }
  );

  if (!session || !session.access_token) {
    throw new Error('Não foi possível iniciar a sessão da loja.');
  }

  var bootstrap = getStoreBootstrap(session.access_token);

  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token || '',
    expiresIn: session.expires_in || 0,
    bootstrap: bootstrap
  };
}


function storeRefreshSession(refreshToken) {
  refreshToken = String(refreshToken || '').trim();

  if (!refreshToken) {
    throw new Error('Sessão expirada. Entre novamente.');
  }

  var session = supabaseAuthRequestV2_(
    '/auth/v1/token?grant_type=refresh_token',
    'post',
    {
      refresh_token: refreshToken
    }
  );

  if (!session || !session.access_token) {
    throw new Error('Não foi possível renovar a sessão.');
  }

  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token || refreshToken,
    expiresIn: session.expires_in || 0,
    bootstrap: getStoreBootstrap(session.access_token)
  };
}


function storeChangePassword(accessToken, newPassword) {
  newPassword = String(newPassword || '');

  if (newPassword.length < 8) {
    throw new Error('A nova senha deve ter pelo menos 8 caracteres.');
  }

  var ctx = getStoreAuthContext_(accessToken);

  supabaseAuthRequestV2_(
    '/auth/v1/user',
    'put',
    {
      password: newPassword
    },
    accessToken
  );

  var usuariosTable = table_('TABLE_USUARIOS', 'bacio_usuarios');

  supabaseRequest_(
    '/rest/v1/' + usuariosTable +
      '?id=eq.' + encodeURIComponent(String(ctx.user.id)),
    'patch',
    {
      force_password_change: false,
      updated_at: new Date().toISOString()
    },
    'return=minimal'
  );

  return { ok: true };
}


function getStoreBootstrap(accessToken) {
  var ctx = getStoreAuthContext_(accessToken);
  var role=roleOf_(ctx.user);
  var data = (isDepartmentUser_(ctx.user)||role==='consultor'||role==='regional')
    ? getRealBootstrap_(ctx.email,ctx) : buildStoreBootstrapV2_(ctx);
  return comPainelCampanhasConecta_(data);
}


// Sinal leve e restrito ao último aviso da própria loja, sem dados de outras unidades.
function getStoreLiveSignal(accessToken) {
 var ctx=getStoreAuthContext_(accessToken);
 if(roleOf_(ctx.user)!=='loja')throw new Error('Disponível somente para o acesso de loja.');
 var rows=supabaseRequest_('/rest/v1/'+table_('TABLE_NOTIFICACOES','bacio_notificacoes')+
  '?select=id&usuario_email=eq.'+encodeURIComponent(String(ctx.email))+
  '&order=created_at.desc&limit=1','get')||[];
 return {latestNotificationId:rows.length?String(rows[0].id||''):''};
}

function getStoreAuthContext_(accessToken) {
  accessToken = String(accessToken || '').trim();

  if (!accessToken) {
    throw new Error('Sessão da loja não encontrada. Entre novamente.');
  }

  var authUser = supabaseAuthRequestV2_(
    '/auth/v1/user',
    'get',
    null,
    accessToken
  );

  if (!authUser || !authUser.id || !authUser.email) {
    throw new Error('Sessão da loja inválida. Entre novamente.');
  }

  var email = String(authUser.email || '').trim().toLowerCase();
  var usuariosTable = table_('TABLE_USUARIOS', 'bacio_usuarios');

  var rows = safeSupabaseSelect_(
    '/rest/v1/' + usuariosTable +
      '?select=*&auth_user_id=eq.' + encodeURIComponent(String(authUser.id)) +
      '&limit=1',
    []
  );

  if (!rows.length) {
    rows = safeSupabaseSelect_(
      '/rest/v1/' + usuariosTable +
        '?select=*&email=eq.' + encodeURIComponent(email) +
        '&limit=1',
      []
    );
  }

  if (!rows.length) {
    throw new Error('Este login ainda não está vinculado a uma loja no Bacio Conecta.');
  }

  var user = rows[0];

  if (user.ativo === false) {
    throw new Error('Este acesso está desativado.');
  }

  var passwordRole=roleOf_(user);
  if (['loja','consultor','regional'].indexOf(passwordRole)<0 && !isDepartmentUser_(user)) {
    throw new Error('Este perfil ainda não está habilitado para login por senha.');
  }
  if (roleOf_(user) === 'loja' && !user.loja_id) {
    throw new Error('Este login não possui uma loja vinculada.');
  }

  if (!user.auth_user_id) {
    supabaseRequest_(
      '/rest/v1/' + usuariosTable +
        '?id=eq.' + encodeURIComponent(String(user.id)),
      'patch',
      {
        auth_user_id: String(authUser.id),
        auth_provider: 'password',
        updated_at: new Date().toISOString()
      },
      'return=minimal'
    );

    user.auth_user_id = String(authUser.id);
    user.auth_provider = 'password';
  }

  return {
    email: email,
    user: user,
    authUser: authUser,
    accessToken: accessToken
  };
}


function supabaseAuthRequestV2_(path, method, payload, bearerToken) {
  var baseUrl = prop_('SUPABASE_URL', '').replace(/\/$/, '');
  var secretKey =
    prop_('SUPABASE_SECRET_KEY', '') ||
    prop_('SUPABASE_SERVICE_ROLE_KEY', '');

  if (!baseUrl || !secretKey) {
    throw new Error('Supabase não configurado nas Propriedades do script.');
  }

  var headers = {
    apikey: secretKey,
    Authorization: 'Bearer ' + (bearerToken || secretKey),
    'Content-Type': 'application/json'
  };

  var options = {
    method: method || 'get',
    headers: headers,
    muteHttpExceptions: true
  };

  if (payload !== undefined && payload !== null) {
    options.payload = JSON.stringify(payload);
  }

  var response = UrlFetchApp.fetch(baseUrl + path, options);
  var code = response.getResponseCode();
  var text = response.getContentText();

  if (code < 200 || code >= 300) {
    var message = authErrorMessageV2_(code, text);
    throw new Error(message);
  }

  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch (err) {
    return text;
  }
}


function authErrorMessageV2_(code, text) {
  var msg = '';

  try {
    var parsed = JSON.parse(text || '{}');
    msg = parsed.msg || parsed.message || parsed.error_description || parsed.error || '';
  } catch (e) {
    msg = String(text || '');
  }

  var lower = String(msg || '').toLowerCase();

  if (
    code === 400 &&
    (
      lower.indexOf('invalid login') >= 0 ||
      lower.indexOf('invalid credentials') >= 0
    )
  ) {
    return 'E-mail ou senha inválidos.';
  }

  if (lower.indexOf('email not confirmed') >= 0) {
    return 'Este e-mail ainda não foi confirmado.';
  }

  if (code === 401) {
    return 'Sessão inválida ou expirada. Entre novamente.';
  }

  return 'Supabase Auth (' + code + '): ' + (msg || 'falha na autenticação');
}


function buildStoreBootstrapV2_(ctx) {
  var user = ctx.user;
  var email = ctx.email;

  var demandasTable = table_('TABLE_DEMANDAS', 'bacio_demandas');
  var respostasTable = table_('TABLE_RESPOSTAS', 'bacio_demanda_respostas');
  var notificacoesTable = table_('TABLE_NOTIFICACOES', 'bacio_notificacoes');

  var lojas = getVisibleStores_(user);

  var visibleLojaIds = lojas.map(function (l) {
    return String(l.id);
  });

  if (!visibleLojaIds.length) {
    throw new Error(
      'A loja vinculada a este acesso não está ativa ou não foi encontrada.'
    );
  }

  var demandas = safeSupabaseSelect_(
    '/rest/v1/' +
      demandasTable +
      '?select=*&ativa=eq.true&order=created_at.desc',
    []
  ).filter(function (d) {

    if (!demandaVisivelNoEscopo_(d, visibleLojaIds)) {
      return false;
    }

    return (
      String(d.status || 'active').toLowerCase() !==
      'draft'
    );

  });

  var respostas = safeSupabaseSelect_(
    '/rest/v1/' +
      respostasTable +
      '?select=*&order=created_at.desc&limit=5000',
    []
  ).filter(function (r) {

    return (
      visibleLojaIds.indexOf(
        String(r.loja_id || '')
      ) >= 0
    );

  });

  var notifications = safeSupabaseSelect_(
    '/rest/v1/' +
      notificacoesTable +
      '?select=*&usuario_email=eq.' +
      encodeURIComponent(email) +
      '&order=created_at.desc&limit=50',
    []
  );

  var tasks =
    buildTasks_(
      demandas,
      respostas,
      lojas,
      'loja',
      user
    );

  var campaigns =
    buildCampaigns_(
      demandas,
      tasks
    );

  var announcements =
    attachStoreComunicadosLeiturasV2_(buildStoreCorrectionNotices_(demandas,respostas,lojas).concat(buildAnnouncements_(demandas)),String((lojas[0]||{}).id||''));

  var managementItems =
    buildManagementItems_(
      demandas,
      respostas,
      lojas,
      'loja'
    );

  var currentLoja =
    lojas[0] ||
    null;

  var city =
    currentLoja
      ? (
          currentLoja.cidade ||
          currentLoja.nome ||
          ''
        )
      : '';

  return {
    mode: 'live',
    authMode: 'store',
    generatedAt: new Date().toISOString(),

    user: {
      id: user.id,

      nome:
        user.nome ||
        v2NiceNameFromEmail_(email),

      email: email,

      role: 'loja',

      lojaId:
        user.loja_id ||
        null,

      regionalId:
        user.regional_id ||
        null,

      consultorId:
        user.consultor_id ||
        null,

      forcePasswordChange:
        user.force_password_change === true,

      contexto:
        currentLoja
          ? (
              (
                currentLoja.codigo
                  ? currentLoja.codigo + ' · '
                  : ''
              ) +
              currentLoja.nome
            )
          : 'Loja'
    },

    stores:
      lojas.map(
        mapStoreV2_
      ),

    weather: {
      city: city,
      temp: '',
      condition: ''
    },

    summary: {
      pending:
        tasks.filter(
          function (t) {
            return t.status !== 'success';
          }
        ).length,

      dueToday:
        tasks.filter(
          function (t) {
            return (
              t.isDueToday &&
              t.status !== 'success'
            );
          }
        ).length,

      campaigns:
        campaigns.length,

      unread:
        notifications.filter(
          function (n) {
            return !(
              n.lida ||
              n.read
            );
          }
        ).length
    },

    tasks: tasks,

    campaigns: campaigns,

    managementItems:
      managementItems,

    announcements:
      announcements,

    notifications: mapConectaNotificationsByType_(notifications,demandas)
  };
}


function mapStoreV2_(l) {
  var extras =
    parseJsonObject_(
      l.dados_extras
    );

  return {
    id: String(l.id),

    codigo:
      l.codigo ||
      '',

    nome:
      l.nome ||
      '',

    email:
      l.email ||
      '',

    cidade:
      l.cidade ||
      '',

    regionalId:
      l.regional_id ||
      null,

    consultorId:
      l.consultor_id ||
      null,

    regional:
      extras.regional ||
      '',

    consultor:
      extras.consultor ||
      '',

    estado:
      extras.estado ||
      '',

    formato:
      extras.formato ||
      '',

    delivery:
      extras.delivery ||
      '',

    endereco:
      extras.endereco ||
      ''
  };
}


function v2NiceNameFromEmail_(email) {
  var base =
    String(email || '')
      .split('@')[0] ||
    'Loja';

  return base
    .replace(
      /[._-]+/g,
      ' '
    )
    .split(' ')
    .filter(Boolean)
    .map(
      function (part) {

        return (
          part.charAt(0).toUpperCase() +
          part.slice(1).toLowerCase()
        );

      }
    )
    .join(' ');
}


/* ======================================================================
 * DETALHES E RESPOSTAS — PORTAL DA LOJA
 * ====================================================================== */

function getStoreDemandDetail(
  accessToken,
  demandaId
) {

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  return getDemandDetailForStoreV2_(
    ctx,
    demandaId
  );
}


// A loja de homologação não tem linha no Excel original. Criamos uma linha
// VIRTUAL por aba, usando somente os cabeçalhos e regras de edição da importação.
// Nenhum valor ou identificação de qualquer loja real é copiado e o arquivo original
// e import_meta permanecem imutáveis.
function conectaTestSheetSectionsV2_(demand,store) {
  if(!store || !isConectaTestStoreId_(store.id) || !isConectaTestDemand_(demand))return [];
  var meta=normalizeJsonObject_(demand.import_meta);
  if(String(demand.model_source||'')!=='spreadsheet' || !meta.perStore)return [];
  var layouts=Array.isArray(meta.sheetLayouts)?meta.sheetLayouts:[];
  return layouts.map(function(layout,index){
    var headers=Array.isArray(layout.headerRows)?layout.headerRows:[];
    var width=Math.max(Number(layout.width)||0,headers.reduce(function(n,row){
      return Math.max(n,Array.isArray(row)?row.length:0);
    },0));
    if(!width)return null;
    var cells=Array.from({length:width},function(){return '';});
    cells[0]='LOJA TESTE - HOMOLOGAÇÃO';
    return {
      sheet:String(layout.sheet||'Planilha de teste'),
      store:'LOJA TESTE - HOMOLOGAÇÃO',
      code:'TESTE',
      sourceRow:90000+index,
      rowCells:cells,
      sheetHeaders:headers,
      hiddenColumns:Array.isArray(layout.hiddenColumns)?layout.hiddenColumns:[],
      columnWidths:Array.isArray(layout.columnWidths)?layout.columnWidths:[],
      fields:[]
    };
  }).filter(Boolean);
}

function getDemandDetailForStoreV2_(
  ctx,
  demandaId
) {

  if (!demandaId) {

    throw new Error(
      'Campanha/demanda não informada.'
    );

  }

  var user =
    ctx.user;

  var lojas =
    getVisibleStores_(
      user
    );

  var visibleLojaIds =
    lojas.map(
      function (l) {
        return String(l.id);
      }
    );

  var demandasTable =
    table_(
      'TABLE_DEMANDAS',
      'bacio_demandas'
    );

  var respostasTable =
    table_(
      'TABLE_RESPOSTAS',
      'bacio_demanda_respostas'
    );

  var rows =
    supabaseRequest_(
      '/rest/v1/' +
        demandasTable +
        '?select=*&id=eq.' +
        encodeURIComponent(
          String(demandaId)
        ) +
        '&ativa=eq.true&limit=1',
      'get'
    ) || [];

  if (!rows.length) {

    throw new Error(
      'Campanha/demanda não encontrada.'
    );

  }

  var demanda =
    rows[0];

  if (
    !demandaVisivelNoEscopo_(
      demanda,
      visibleLojaIds
    )
  ) {

    throw new Error(
      'Esta campanha/demanda não está disponível para sua loja.'
    );

  }

  if (
    String(
      demanda.status ||
      'active'
    )
    .toLowerCase() ===
    'draft'
  ) {

    throw new Error(
      'Este item ainda está em rascunho.'
    );

  }

  var targetIds =
    getTargetStoreIds_(
      demanda,
      visibleLojaIds
    );

  var targetStores =
    lojas.filter(
      function (l) {

        return (
          targetIds.indexOf(
            String(l.id)
          ) >= 0
        );

      }
    );

  var respostas =
    supabaseRequest_(
      '/rest/v1/' +
        respostasTable +
        '?select=*&demanda_id=eq.' +
        encodeURIComponent(
          String(demandaId)
        ) +
        '&order=created_at.desc',
      'get'
    ) || [];

  respostas =
    respostas.filter(
      function (r) {

        return (
          targetIds.indexOf(
            String(
              r.loja_id ||
              ''
            )
          ) >= 0
        );

      }
    );

  var latest =
    latestResponsesByStore_(
      demandaId,
      respostas
    );

  var lojaId =
    String(
      user.loja_id ||
      ''
    );

  var myResponse =
    latest[lojaId] ||
    null;

  var answered =
    myResponse
      ? 1
      : 0;

  var total =
    targetStores.length;

  return {
    id:
      String(
        demanda.id
      ),

    title:
      demanda.titulo ||
      '',

    description:
      demanda.descricao ||
      '',

    type:
      String(
        demanda.tipo ||
        'demanda'
      )
      .toLowerCase(),

    inicioEm:
      demanda.inicio_em ||
      '',

    publicadaEm:
      demanda.publicada_em ||
      '',

    deadline:
      demanda.prazo_sla ||
      '',

    deadlineLabel:
      formatDeadline_(
        demanda.prazo_sla
          ? new Date(
              demanda.prazo_sla
            )
          : null
      ),

    encerramentoEm:
      demanda.encerramento_em ||
      '',

    publishStatus:
      String(
        demanda.status ||
        'active'
      )
      .toLowerCase(),

    cronograma:
      normalizeJsonObject_(
        demanda.cronograma
      ),

    timeline:
      timelineInfo_(
        demanda,
        answered,
        total,
        new Date()
      ),

    responseRequired:
      demanda.resposta_obrigatoria !==
      false,

    modelSource:
      demanda.model_source ||
      'manual',

    modelFields: (function(){
      var all=normalizeObjectArray_(demanda.model_fields);
      var importMeta=normalizeJsonObject_(demanda.import_meta);
      if(!importMeta.perStore)return all;
      var codes=targetStores.map(function(loja){
        var m=String(loja.codigo||loja.nome||'').match(/(?:LJ\s*)?0*(\d{1,5})(?:\b|$)/i);
        return m?('0000'+m[1]).slice(-4):'';
      }).filter(Boolean);
      var sections=[];
      codes.forEach(function(code){sections=sections.concat(importMeta.perStore[code]||[]);});
      var names=sections.map(function(sec){return String(sec.sheet||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');});
      return all.filter(function(field){
        var id=String(field.id||'');
        if(id.indexOf('import_')!==0)return true;
        return names.some(function(name){return id.indexOf('import_'+name+'_')===0;});
      });
    })(),

    importMeta: (function(){
      var raw=normalizeJsonObject_(demanda.import_meta);
      if(!raw.perStore)return raw;
      var selected=[];
      targetStores.forEach(function(loja){
        var m=String(loja.codigo||loja.nome||'').match(/(?:LJ\s*)?0*(\d{1,5})(?:\b|$)/i);
        if(!m)return;
        var code=('0000'+m[1]).slice(-4);
        if(raw.perStore[code])selected=selected.concat(raw.perStore[code]);
      });
      if(!selected.length && targetStores.length===1){
        selected=conectaTestSheetSectionsV2_(demanda,targetStores[0]);
      }
      return {version:raw.version,fileName:raw.fileName,storeSections:selected,
        sheets:raw.sheets||[],editableColumns:raw.editableColumns||null};
    })(),

    lojaIds:
      normalizeArray_(
        demanda.loja_ids
      ),

    totalStores:
      total,

    answeredCount:
      answered,

    pendingCount:
      myResponse
        ? 0
        : total,

    progress:
      myResponse
        ? 100
        : 0,

    stores:
      targetStores.map(
        function (loja) {

          return {
            id:
              String(
                loja.id
              ),

            codigo:
              loja.codigo ||
              '',

            nome:
              loja.nome ||
              '',

            cidade:
              loja.cidade ||
              '',

            responded:
              Boolean(
                myResponse
              ),

            responseId:
              myResponse
                ? myResponse.id
                : null,

            respondedAt:
              myResponse
                ? myResponse.created_at
                : null,

            respondedBy:
              myResponse
                ? myResponse.usuario_email
                : null,

            status:
              myResponse
                ? (
                    myResponse.status ||
                    'respondido'
                  )
                : 'pendente'
          };

        }
      ),

    myResponse:
      myResponse
        ? {
            id:
              myResponse.id,

            status:
              myResponse.status ||
              'respondido',

            answers:
              normalizeJsonObject_(
                myResponse.resposta_json
              ),

            observacao:
              myResponse.observacao ||
              '',

            createdAt:
              myResponse.created_at ||
              '',

            userEmail:
              myResponse.usuario_email ||
              '',
            feedback:
              ['ajuste_necessario','reprovada'].indexOf(String(myResponse.status||''))>=0 ?
                getResponseCorrectionFeedback_(demandaId,lojaId,myResponse.id) : ''
          }
        : null,

    role:
      'loja'
  };
}


function submitStoreDemandResponse(
  accessToken,
  input
) {

  input =
    input ||
    {};

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  var user =
    ctx.user;

  if (!input.demandaId) {

    throw new Error(
      'Demanda não informada.'
    );

  }

  var lojaId =
    String(
      user.loja_id ||
      ''
    );

  var detail =
    getDemandDetailForStoreV2_(
      ctx,
      input.demandaId
    );

  if (
    !detail.stores.some(
      function (s) {

        return (
          String(s.id) ===
          lojaId
        );

      }
    )
  ) {

    throw new Error(
      'Sua loja não faz parte desta campanha/demanda.'
    );

  }

  // Verifica que só células designadas à loja foram preenchidas.
  validateSheetCellAnswers_(input.answers||{},detail);
  validateCustomModelAnswers_(input.answers||{},detail);
  validateMultipleChoiceAnswers_(input.answers||{},detail);
  assertStoreResponseResubmissionAllowed_(input.demandaId,lojaId);

  var respostasTable =
    table_(
      'TABLE_RESPOSTAS',
      'bacio_demanda_respostas'
    );

  var payload = {
    demanda_id:
      String(
        input.demandaId
      ),

    loja_id:
      lojaId,

    usuario_email:
      ctx.email,

    status:
      'respondido',

    resposta_json:
      input.answers ||
      {},

    observacao:
      input.observacao ||
      '',

    created_at:
      new Date()
      .toISOString()
  };

  var inserted =
    supabaseRequest_(
      '/rest/v1/' +
        respostasTable,
      'post',
      payload,
      'return=representation'
    );

  notifyManagementV2_(
    'Nova resposta recebida',

    (
      detail.title ||
      'Demanda'
    ) +
    ' · ' +
    storeLabelByIdV2_(
      lojaId
    ),

    lojaId,
    String(input.demandaId),
    inserted&&inserted[0]&&inserted[0].id?String(inserted[0].id):''
  );

  return {
    ok: true,

    row:
      inserted &&
      inserted[0]
        ? inserted[0]
        : null
  };
}


/* ======================================================================
 * RESPOSTAS / AVALIAÇÃO DA ENTREGA
 * ====================================================================== */

function getResponsesWorkspace() {
  var auth =
    getCurrentAuthContext_();

  var user =
    auth.user;

  if (
    roleOf_(user) ===
    'loja'
  ) {

    throw new Error(
      'Esta área é destinada aos perfis de gestão.'
    );

  }

  return buildResponsesWorkspaceV2_(
    user
  );
}


// Retorna SOMENTE as linhas da loja que entregou a resposta; nunca expõe
// a planilha global ou outras lojas no payload da avaliação.
function responseSheetPreviewV2_(d,store) {
  var meta=normalizeJsonObject_(d.import_meta);
  if(!meta.perStore||!store)return null;
  var raw=String(store.codigo||store.nome||'').match(/(?:LJ\s*)?0*(\d{1,5})(?:\b|$)/i);
  var code=raw?('0000'+String(Number(raw[1]))).slice(-4):'';
  var sections=code?meta.perStore[code]||[]:[];
  if(!sections.length)sections=conectaTestSheetSectionsV2_(d,store);
  if(!sections.length)return null;
  return {
    version:meta.version||0,
    fileName:meta.fileName||'Planilha importada',
    sheets:(meta.sheets||[]).map(function(sh){return {sheet:sh.sheet};}),
    editableColumns:meta.editableColumns||null,
    storeSections:sections
  };
}

function buildResponsesWorkspaceV2_(
  user
) {

  var visibleStores =
    getVisibleStores_(
      user
    );

  var visibleIds = {};
  var storeMap = {};

  visibleStores.forEach(
    function (s) {

      var id =
        String(s.id);

      visibleIds[id] =
        true;

      storeMap[id] =
        s;

    }
  );

  var respostasTable =
    table_(
      'TABLE_RESPOSTAS',
      'bacio_demanda_respostas'
    );

  var demandasTable =
    table_(
      'TABLE_DEMANDAS',
      'bacio_demandas'
    );

  var avaliacoesTable =
    'bacio_avaliacoes';

  var respostas =
    safeSupabaseSelect_(
      '/rest/v1/' +
        respostasTable +
        '?select=*&order=created_at.desc&limit=10000',
      []
    )
    .filter(
      function (r) {

        return Boolean(
          visibleIds[
            String(
              r.loja_id ||
              ''
            )
          ]
        );

      }
    );

  var demandas =
    safeSupabaseSelect_(
      '/rest/v1/' +
        demandasTable +
        '?select=*&ativa=eq.true&order=created_at.desc&limit=3000',
      []
    ).filter(function(d){return d.ativa===true;});

  var avaliacoes =
    safeSupabaseSelect_(
      '/rest/v1/' +
        avaliacoesTable +
        '?select=*&order=updated_at.desc&limit=10000',
      []
    );

  if(isDepartmentUser_(user)){
    demandas=demandas.filter(function(d){return mayReadDepartmentDemand_(user,d)&&String(d.status||'active').toLowerCase()!=='draft';});
    var allowedDemandIds={};
    demandas.forEach(function(d){allowedDemandIds[String(d.id)]=true;});
    var allStores=safeSupabaseSelect_('/rest/v1/'+table_('TABLE_LOJAS','bacio_lojas')+'?select=*&ativa=eq.true&limit=5000',[]);
    allStores.forEach(function(store){storeMap[String(store.id)]=store;});
    respostas=respostas.concat(safeSupabaseSelect_('/rest/v1/'+respostasTable+'?select=*&order=created_at.desc&limit=10000',[]).filter(function(response){
      return !!allowedDemandIds[String(response.demanda_id)]&&!respostas.some(function(existing){return String(existing.id)===String(response.id);});
    }));
    respostas=respostas.filter(function(response){return !!allowedDemandIds[String(response.demanda_id)];});
  }

  var demandMap = {};

  demandas.forEach(
    function (d) {

      demandMap[
        String(d.id)
      ] = d;

    }
  );

  // Registros de demandas inativadas são mantidos no banco para auditoria,
  // mas não aparecem no workspace ativo de Respostas nem em seus indicadores.
  respostas = respostas.filter(function(r){
    return !!demandMap[String(r.demanda_id||'')];
  });
  avaliacoes = avaliacoes.filter(function(a){
    return !!demandMap[String(a.demanda_id||'')];
  });

  var evaluationMap = {};

  avaliacoes.forEach(
    function (a) {

      evaluationMap[
        String(
          a.demanda_id
        ) +
        '|' +
        String(
          a.loja_id
        )
      ] = a;

    }
  );

  var latest = {};
  var firstDeliveryByDemandStore = {};

  respostas.forEach(function(r){
    var key=String(r.demanda_id||'')+'|'+String(r.loja_id||'');
    var at=String(r.created_at||'');
    if(at&&(!firstDeliveryByDemandStore[key]||at<firstDeliveryByDemandStore[key])){
      firstDeliveryByDemandStore[key]=at;
    }
  });

  respostas.forEach(
    function (r) {

      var key =
        String(
          r.demanda_id ||
          ''
        ) +
        '|' +
        String(
          r.loja_id ||
          ''
        );

      if (!latest[key]) {
        latest[key] = r;
      }

    }
  );

  // Detectar o reenvio de uma correção sem alterar a situação persistida
  // (respondido) nem a lista de avaliações. A resposta anterior mais recente
  // deve ter sido devolvida como ajuste necessário ou reprovada.
  var previousResponseByKey = {};
  respostas.forEach(function(r){
    var key=String(r.demanda_id||'')+'|'+String(r.loja_id||'');
    var newest=latest[key];
    if(!newest || String(r.id)===String(newest.id))return;
    if(String(r.created_at||'')>=String(newest.created_at||''))return;
    if(!previousResponseByKey[key]||
      String(r.created_at||'')>String(previousResponseByKey[key].created_at||'')){
      previousResponseByKey[key]=r;
    }
  });

  var items =
    Object.keys(
      latest
    )
    .map(
      function (key) {

        var r =
          latest[key];

        var d =
          demandMap[
            String(
              r.demanda_id
            )
          ] || {};

        var store =
          storeMap[
            String(
              r.loja_id
            )
          ] || {};

        var evaluation =
          evaluationMap[key] && String(evaluationMap[key].resposta_id||'')===String(r.id) ? evaluationMap[key] : null;

        var previous=previousResponseByKey[key];
        var isCorrectionResubmission = !evaluation &&
          String(r.status||'respondido').toLowerCase()==='respondido' &&
          !!previous &&
          ['ajuste_necessario','reprovada'].indexOf(String(previous.status||'').toLowerCase())>=0;

        return {
          responseId:
            String(
              r.id
            ),

          demandaId:
            String(
              r.demanda_id ||
              ''
            ),

          demandaTitle:
            d.titulo ||
            'Demanda',

          demandaType:
            d.tipo ||
            'demanda',

          storeId:
            String(
              r.loja_id ||
              ''
            ),

          storeName:
            store.nome ||
            '',

          storeLabel:
            storeLabelV2_(
              store
            ),

          userEmail:
            r.usuario_email ||
            '',

          status:
            evaluation
              ? String(
                  evaluation.status ||
                  'respondido'
                )
              : String(
                  r.status ||
                  'respondido'
                ),

          // Somente visual: manter status oficial "respondido" no banco.
          displayStatus:
            isCorrectionResubmission ? 'conferir_ajuste' :
              (evaluation ? String(evaluation.status||'respondido') : String(r.status||'respondido')),

          isCorrectionResubmission:
            Boolean(isCorrectionResubmission),

          answers:
            normalizeJsonObject_(
              r.resposta_json
            ),

          observacao:
            r.observacao ||
            '',

          createdAt:
            r.created_at ||
            '',

          // O SLA usa a PRIMEIRA resposta, conforme evaluateDemandDelivery.
          firstResponseAt:firstDeliveryByDemandStore[key]||r.created_at||'',

          submittedSheet:responseSheetPreviewV2_(d,store),

          deadline:
            d.prazo_sla ||
            '',

          modelFields:
            normalizeObjectArray_(
              d.model_fields
            ),

          evaluation:
            evaluation
              ? mapEvaluationRowV2_(
                  evaluation,
                  d,
                  store
                )
              : null
        };

      }
    );

  items.sort(
    function (a, b) {

      return String(
        b.createdAt ||
        ''
      )
      .localeCompare(
        String(
          a.createdAt ||
          ''
        )
      );

    }
  );

  // Manter resposta fictícia avaliável, mas fora dos indicadores reais.
  var operationalItems=items.filter(function(item){return !isConectaTestStoreId_(item.storeId);});
  var ratedItems=operationalItems.filter(function(item){return item.evaluation&&Number(item.evaluation.stars)>=1&&Number(item.evaluation.stars)<=5;});
  // SLA de resposta é calculado mesmo quando a avaliação ainda está pendente.
  // Sempre usa a primeira entrega e exclui demandas sem prazo ou data válida.
  var slaItems=operationalItems.map(function(item){
    var first=new Date(item.firstResponseAt||''),limit=new Date(item.deadline||'');
    if(!item.firstResponseAt||!item.deadline||!isFinite(first.getTime())||!isFinite(limit.getTime()))return null;
    return first.getTime()<=limit.getTime();
  }).filter(function(result){return result!==null;});
  return {
    items:
      items,

    stats: {
      averageStars:ratedItems.length?Math.round(10*ratedItems.reduce(function(sum,item){return sum+Number(item.evaluation.stars);},0)/ratedItems.length)/10:null,
      slaRate:slaItems.length?Math.round(100*slaItems.filter(function(onTime){return onTime===true;}).length/slaItems.length):null,
      total:
        operationalItems.length,

      aprovadas:
        operationalItems.filter(
          function (i) {
            return (
              i.status ===
              'aprovada'
            );
          }
        ).length,

      aguardando:
        operationalItems.filter(
          function (i) {
            return (
              i.status ===
              'respondido'
            );
          }
        ).length,

      ajuste:
        operationalItems.filter(
          function (i) {
            return (
              i.status ===
              'ajuste_necessario'
            );
          }
        ).length,

      reprovadas:
        operationalItems.filter(
          function (i) {
            return (
              i.status ===
              'reprovada'
            );
          }
        ).length
    }
  };
}


function evaluateDemandDelivery(
  input
) {

  input =
    input ||
    {};

  var auth =
    getCurrentAuthContext_();

  var user =
    auth.user;

  if (
    roleOf_(user) ===
    'loja'
  ) {

    throw new Error(
      'Lojas não podem avaliar entregas.'
    );

  }

  var responseId =
    String(
      input.responseId ||
      ''
    )
    .trim();

  var demandaId =
    String(
      input.demandaId ||
      ''
    )
    .trim();

  var lojaId =
    String(
      input.lojaId ||
      ''
    )
    .trim();

  var status =
    String(
      input.status ||
      ''
    )
    .trim()
    .toLowerCase();

  // Sem nota é NULL, não zero. Aprovada exige uma avaliação por estrelas;
  // ajustes e reprovações podem voltar à loja só com o feedback.
  var rawStars = input.stars;
  var stars = rawStars===null||rawStars===undefined||
    rawStars===''||Number(rawStars)===0 ? null : Number(rawStars);

  var comment =
    String(
      input.comment ||
      ''
    )
    .trim();

  if (
    !responseId ||
    !demandaId ||
    !lojaId
  ) {

    throw new Error(
      'Resposta, demanda ou loja não informada.'
    );

  }

  if (
    [
      'aprovada',
      'ajuste_necessario',
      'reprovada'
    ]
    .indexOf(
      status
    ) < 0
  ) {

    throw new Error(
      'Selecione um resultado válido.'
    );

  }

  if (
    (status === 'aprovada' && stars === null) ||
    (stars !== null &&
      (stars < 1 || stars > 5 || Math.floor(stars) !== stars ||
        !isFinite(stars)))
  ) {
    throw new Error(
      status === 'aprovada' ?
        'Para aprovar, selecione uma nota de 1 a 5 estrelas.' :
        'Quando informada, a nota deve ser de 1 a 5 estrelas.'
    );
  }

  var visibleIds =
    getVisibleStores_(
      user
    )
    .map(
      function (s) {
        return String(s.id);
      }
    );

  if (
    visibleIds.indexOf(
      lojaId
    ) < 0
  ) {

    throw new Error(
      'Você não tem acesso a esta loja.'
    );

  }

  var respostasTable =
    table_(
      'TABLE_RESPOSTAS',
      'bacio_demanda_respostas'
    );

  var demandasTable =
    table_(
      'TABLE_DEMANDAS',
      'bacio_demandas'
    );

  var responseRows =
    supabaseRequest_(
      '/rest/v1/' +
        respostasTable +
        '?select=*&id=eq.' +
        encodeURIComponent(
          responseId
        ) +
        '&limit=1',
      'get'
    ) || [];

  if (!responseRows.length) {

    throw new Error(
      'Resposta não encontrada.'
    );

  }

  var response =
    responseRows[0];

  if (
    String(
      response.demanda_id
    ) !==
    demandaId ||
    String(
      response.loja_id
    ) !==
    lojaId
  ) {

    throw new Error(
      'A resposta não corresponde à demanda/loja informada.'
    );

  }

  var demandRows =
    supabaseRequest_(
      '/rest/v1/' +
        demandasTable +
        '?select=*&id=eq.' +
        encodeURIComponent(
          demandaId
        ) +
        '&ativa=eq.true&limit=1',
      'get'
    ) || [];

  if (!demandRows.length) {

    throw new Error(
      'Esta solicitação foi excluída ou não está disponível para avaliação.'
    );

  }

  var demand =
    demandRows[0];
  if(demand.ativa===false){
    throw new Error('Esta solicitação foi excluída ou não está disponível para avaliação.');
  }

  var allResponses =
    supabaseRequest_(
      '/rest/v1/' +
        respostasTable +
        '?select=*&demanda_id=eq.' +
        encodeURIComponent(
          demandaId
        ) +
        '&loja_id=eq.' +
        encodeURIComponent(
          lojaId
        ) +
        '&order=created_at.asc',
      'get'
    ) || [];

  if(allResponses.length && String(allResponses[allResponses.length-1].id)!==responseId){
    throw new Error('Esta resposta foi substituída por uma correção. Avalie a versão mais recente.');
  }

  var firstDeliveryRaw =
    allResponses.length
      ? allResponses[0].created_at
      : response.created_at;

  var firstDelivery =
    firstDeliveryRaw
      ? new Date(
          firstDeliveryRaw
        )
      : null;

  var deadline =
    demand.prazo_sla
      ? new Date(
          demand.prazo_sla
        )
      : null;

  var slaMet =
    null;

  if (
    firstDelivery &&
    !isNaN(
      firstDelivery.getTime()
    ) &&
    deadline &&
    !isNaN(
      deadline.getTime()
    )
  ) {

    slaMet =
      firstDelivery.getTime() <=
      deadline.getTime();

  }

  var now =
    new Date()
    .toISOString();

  var payload = {
    resposta_id:
      responseId,

    demanda_id:
      demandaId,

    loja_id:
      lojaId,

    status:
      status,

    estrelas:
      stars,

    sla_cumprido:
      slaMet,

    primeira_entrega_em:
      firstDeliveryRaw ||
      response.created_at ||
      now,

    prazo_sla:
      demand.prazo_sla ||
      null,

    comentario:
      comment ||
      null,

    avaliador_email:
      auth.email,

    avaliador_nome:
      user.nome ||
      v2NiceNameFromEmail_(
        auth.email
      ),

    updated_at:
      now
  };

  var saved =
    supabaseRequest_(
      '/rest/v1/bacio_avaliacoes?on_conflict=demanda_id,loja_id',
      'post',
      payload,
      'resolution=merge-duplicates,return=representation'
    );

  supabaseRequest_(
    '/rest/v1/' +
      respostasTable +
      '?id=eq.' +
      encodeURIComponent(
        responseId
      ),
    'patch',
    {
      status:
        status
    },
    'return=minimal'
  );

  notifyStoreUsersV2_(
    lojaId,

    evaluationTitleV2_(
      status
    ),

    evaluationMessageV2_(
      demand.titulo ||
      'Demanda',

      status,

      stars,

      comment,

      slaMet
    ) + (status==='ajuste_necessario'||status==='reprovada' ?
      ' [[bacio-demand:'+demandaId+']]' : '')
  );

  return {
    ok:
      true,

    slaCumprido:
      slaMet,

    evaluation:
      saved &&
      saved[0]
        ? saved[0]
        : payload
  };
}


function getEvaluationWorkspace() {
  var auth =
    getCurrentAuthContext_();

  var user =
    auth.user;

  return buildEvaluationWorkspaceV2_(
    user
  );
}


function getStoreEvaluationWorkspace(
  accessToken
) {

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  return buildEvaluationWorkspaceV2_(
    ctx.user
  );
}


function buildEvaluationWorkspaceV2_(
  user
) {

  var visibleStores =
    getVisibleStores_(
      user
    );

  var visibleIds = {};
  var storeMap = {};

  var includeTestHistory = roleOf_(user) === 'admin';
  visibleStores.filter(function (store) {
    return includeTestHistory || !isConectaTestStoreId_(store.id);
  }).forEach(
    function (s) {

      visibleIds[
        String(
          s.id
        )
      ] = true;

      storeMap[
        String(
          s.id
        )
      ] = s;

    }
  );

  var evals =
    safeSupabaseSelect_(
      '/rest/v1/bacio_avaliacoes?select=*&order=updated_at.desc&limit=10000',
      []
    )
    .filter(
      function (a) {

        return Boolean(
          visibleIds[
            String(
              a.loja_id ||
              ''
            )
          ]
        );

      }
    );

  var demandas =
    safeSupabaseSelect_(
      '/rest/v1/' +
        table_(
          'TABLE_DEMANDAS',
          'bacio_demandas'
        ) +
        '?select=id,titulo,ativa&ativa=eq.true&limit=5000',
      []
    ).filter(function(d){return d.ativa===true;});

  var demandMap = {};

  demandas.forEach(
    function (d) {

      demandMap[
        String(
          d.id
        )
      ] = d;

    }
  );

  // Avaliações de solicitações excluídas permanecem arquivadas no Supabase,
  // mas não participam das listas, médias, SLA ou indicadores operacionais.
  evals = evals.filter(function(a){
    return !!demandMap[String(a.demanda_id||'')];
  });

  var items =
    evals.map(
      function (a) {

        return mapEvaluationRowV2_(
          a,

          demandMap[
            String(
              a.demanda_id
            )
          ] || {},

          storeMap[
            String(
              a.loja_id
            )
          ] || {}
        );

      }
    );

  // Avaliações de homologação continuam no histórico, mas não entram em rankings/médias.
  var operationalEvaluations=items.filter(function(i){return !isConectaTestStoreId_(i.storeId);});
  var grouped = {};

  visibleStores.forEach(
    function (s) {

      grouped[
        String(
          s.id
        )
      ] = [];

    }
  );

  operationalEvaluations.forEach(
    function (i) {

      if (
        !grouped[
          i.storeId
        ]
      ) {

        grouped[
          i.storeId
        ] = [];

      }

      grouped[
        i.storeId
      ]
      .push(i);

    }
  );

  var stores =
    Object.keys(
      grouped
    )
    .map(
      function (storeId) {

        var list =
          grouped[
            storeId
          ];

        if (!list.length) {
          return null;
        }

        var store =
          storeMap[
            storeId
          ] || {};

        // Não computar devoluções sem estrelas como nota zero.
        var rated = list.filter(function(i){
          return i.stars !== null && i.stars >= 1 && i.stars <= 5;
        });
        var starTotal = rated.reduce(function(sum,i){return sum+i.stars;},0);

        var slaKnown =
          list.filter(
            function (i) {

              return (
                i.slaMet === true ||
                i.slaMet === false
              );

            }
          );

        var slaOk =
          slaKnown.filter(
            function (i) {

              return (
                i.slaMet ===
                true
              );

            }
          ).length;

        return {
          storeId:
            storeId,

          storeLabel:
            storeLabelV2_(
              store
            ),

          total:
            list.length,

          avgStars: rated.length ? roundOneV2_(starTotal/rated.length) : null,

          slaRate:
            slaKnown.length
              ? Math.round(
                  (
                    slaOk /
                    slaKnown.length
                  ) *
                  100
                )
              : null,

          approved:
            list.filter(
              function (i) {

                return (
                  i.status ===
                  'aprovada'
                );

              }
            ).length,

          adjustment:
            list.filter(
              function (i) {

                return (
                  i.status ===
                  'ajuste_necessario'
                );

              }
            ).length,

          rejected:
            list.filter(
              function (i) {

                return (
                  i.status ===
                  'reprovada'
                );

              }
            ).length
        };

      }
    )
    .filter(Boolean)
    .sort(
      function (a, b) {

        return a.storeLabel
          .localeCompare(
            b.storeLabel
          );

      }
    );

  var ratedItems = operationalEvaluations.filter(function(i){
    return i.stars !== null && i.stars >= 1 && i.stars <= 5;
  });
  var totalStars = ratedItems.reduce(function(sum,i){return sum+i.stars;},0);

  var slaItems =
    operationalEvaluations.filter(
      function (i) {

        return (
          i.slaMet === true ||
          i.slaMet === false
        );

      }
    );

  var slaOkAll =
    slaItems.filter(
      function (i) {

        return (
          i.slaMet ===
          true
        );

      }
    ).length;

  return {
    items:
      items,

    stores:
      stores,

    summary: {
      total:
        operationalEvaluations.length,

      avgStars: ratedItems.length ?
        roundOneV2_(totalStars/ratedItems.length) : null,

      slaRate:
        slaItems.length
          ? Math.round(
              (
                slaOkAll /
                slaItems.length
              ) *
              100
            )
          : null,

      approved:
        operationalEvaluations.filter(
          function (i) {

            return (
              i.status ===
              'aprovada'
            );

          }
        ).length
    }
  };
}


function mapEvaluationRowV2_(
  a,
  demand,
  store
) {

  return {
    id:
      String(
        a.id ||
        ''
      ),

    responseId:
      String(
        a.resposta_id ||
        ''
      ),

    demandId:
      String(
        a.demanda_id ||
        ''
      ),

    demandTitle:
      demand.titulo ||
      'Demanda',

    storeId:
      String(
        a.loja_id ||
        ''
      ),

    storeLabel:
      storeLabelV2_(
        store
      ),

    stars: a.estrelas == null ? null : Number(a.estrelas),

    slaMet:
      a.sla_cumprido === null ||
      a.sla_cumprido === undefined
        ? null
        : Boolean(
            a.sla_cumprido
          ),

    firstDeliveryAt:
      a.primeira_entrega_em ||
      '',

    deadline:
      a.prazo_sla ||
      '',

    status:
      a.status ||
      'aprovada',

    comment:
      a.comentario ||
      '',

    evaluatorEmail:
      a.avaliador_email ||
      '',

    evaluatorName:
      a.avaliador_nome ||
      '',

    evaluatedAt:
      a.updated_at ||
      a.created_at ||
      ''
  };
}


function evaluationTitleV2_(
  status
) {

  if (
    status ===
    'aprovada'
  ) {

    return (
      'Entrega aprovada'
    );

  }

  if (
    status ===
    'ajuste_necessario'
  ) {

    return (
      'Ajuste solicitado'
    );

  }

  return (
    'Entrega reprovada'
  );
}


function evaluationMessageV2_(
  title,
  status,
  stars,
  comment,
  slaMet
) {

  var result =
    status ===
    'aprovada'

      ? 'Sua entrega foi aprovada.'

      : status ===
        'ajuste_necessario'

        ? 'O escritório solicitou um ajuste na sua entrega. Status: Aguardando correção. Use Revisar resposta para reenviar.'

        : 'Sua entrega foi reprovada e precisa de revisão. Status: Aguardando correção. Use Revisar resposta para reenviar.';

  var slaText =
    slaMet === true

      ? ' SLA cumprido.'

      : slaMet === false

        ? ' SLA não cumprido.'

        : '';

  var commentText =
    comment
      ? (
          ' Comentário: ' +
          comment
        )
      : '';

  return (
    String(
      title ||
      'Demanda'
    ) +
    ' · ' +
    result +
    (stars == null ? '' : ' Nota: ' + stars + '/5.') +
    slaText +
    commentText
  );
}


function roundOneV2_(
  value
) {

  return (
    Math.round(
      Number(
        value ||
        0
      ) *
      10
    ) /
    10
  );
}


/* ======================================================================
 * CALENDÁRIO
 * ====================================================================== */

function getCalendarWorkspace() {
  var auth =
    getCurrentAuthContext_();

  return buildCalendarWorkspaceV2_(
    auth.user
  );
}


function getStoreCalendarWorkspace(
  accessToken
) {

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  return buildCalendarWorkspaceV2_(
    ctx.user
  );
}


function buildCalendarWorkspaceV2_(
  user
) {

  var role =
    roleOf_(
      user
    );

  var stores =
    getVisibleStores_(
      user
    );

  var visibleIds =
    stores.map(
      function (s) {
        return String(s.id);
      }
    );

  var manualEvents =
    safeSupabaseSelect_(
      '/rest/v1/bacio_calendario_eventos?select=*&ativa=eq.true&order=inicio_em.asc&limit=5000',
      []
    )
    .filter(
      function (event) {

        return calendarEventVisibleV2_(
          event,
          user,
          stores
        );

      }
    )
    .map(
      function (event) {

        return {
          id:
            String(
              event.id
            ),

          source:
            'manual',

          type:
            event.tipo ||
            'outro',

          title:
            event.titulo ||
            'Evento',

          description:
            event.descricao ||
            '',

          start:
            event.inicio_em ||
            '',

          end:
            event.fim_em ||
            '',

          allDay:
            event.dia_inteiro ===
            true,

          scopeType:
            event.escopo_tipo ||
            'todos',

          scopeIds:
            normalizeArray_(
              event.escopo_ids
            ),

          reminders:
            normalizeObjectArray_(
              event.lembretes
            ),

          canDelete:
            role ===
            'admin'
        };

      }
    );

  var demandas =
    safeSupabaseSelect_(
      '/rest/v1/' +
        table_(
          'TABLE_DEMANDAS',
          'bacio_demandas'
        ) +
        '?select=*&ativa=eq.true&order=created_at.desc&limit=5000',
      []
    )
    .filter(
      function (d) {

        if (
          String(
            d.status ||
            'active'
          )
          .toLowerCase() ===
          'draft'
        ) {

          return false;

        }

        return demandaVisivelNoEscopo_(
          d,
          visibleIds
        );

      }
    );

  var demandEvents = [];

  demandas.forEach(
    function (d) {

      var due =
        d.prazo_sla ||
        '';

      var start =
        d.inicio_em ||
        '';

      if (due) {

        demandEvents.push(
          {
            id:
              'demanda-prazo-' +
              String(
                d.id
              ),

            source:
              'demanda',

            type:
              'demanda',

            title:
              'Prazo · ' +
              (
                d.titulo ||
                'Demanda'
              ),

            description:
              d.descricao ||
              '',

            start:
              due,

            end:
              '',

            allDay:
              false,

            demandId:
              String(
                d.id
              ),

            eventKind:
              'deadline'
          }
        );

      }

      else if (start) {

        demandEvents.push(
          {
            id:
              'demanda-inicio-' +
              String(
                d.id
              ),

            source:
              'demanda',

            type:
              'demanda',

            title:
              d.titulo ||
              'Demanda',

            description:
              d.descricao ||
              '',

            start:
              start,

            end:
              '',

            allDay:
              false,

            demandId:
              String(
                d.id
              ),

            eventKind:
              'start'
          }
        );

      }

    }
  );

  var events =
    manualEvents.concat(
      demandEvents
    );

  events.sort(
    function (a, b) {

      return String(
        a.start ||
        ''
      )
      .localeCompare(
        String(
          b.start ||
          ''
        )
      );

    }
  );

  return {
    events:
      events,

    generatedAt:
      new Date()
      .toISOString()
  };
}


function calendarEventVisibleV2_(
  event,
  user,
  visibleStores
) {

  var role =
    roleOf_(
      user
    );

  var scope =
    String(
      event.escopo_tipo ||
      'todos'
    )
    .toLowerCase();

  var ids =
    normalizeArray_(
      event.escopo_ids
    );

  if (
    role ===
    'admin'
  ) {

    return true;

  }

  if (
    scope ===
      'todos' ||
    !ids.length
  ) {

    return true;

  }

  if (
    role ===
    'loja'
  ) {

    var lojaId =
      String(
        user.loja_id ||
        ''
      );

    var loja =
      visibleStores[0] ||
      {};

    if (
      scope ===
      'lojas'
    ) {

      return (
        ids.indexOf(
          lojaId
        ) >= 0
      );

    }

    if (
      scope ===
      'regional'
    ) {

      return (
        ids.indexOf(
          String(
            loja.regional_id ||
            ''
          )
        ) >= 0
      );

    }

    if (
      scope ===
      'consultor'
    ) {

      return (
        ids.indexOf(
          String(
            loja.consultor_id ||
            ''
          )
        ) >= 0
      );

    }

    return false;
  }

  if (
    scope ===
    'lojas'
  ) {

    return visibleStores.some(
      function (s) {

        return (
          ids.indexOf(
            String(s.id)
          ) >= 0
        );

      }
    );

  }

  if (
    scope ===
    'regional'
  ) {

    return visibleStores.some(
      function (s) {

        return (
          ids.indexOf(
            String(
              s.regional_id ||
              ''
            )
          ) >= 0
        );

      }
    );

  }

  if (
    scope ===
    'consultor'
  ) {

    return visibleStores.some(
      function (s) {

        return (
          ids.indexOf(
            String(
              s.consultor_id ||
              ''
            )
          ) >= 0
        );

      }
    );

  }

  return false;
}


function saveCalendarEvent(
  input
) {

  input =
    input ||
    {};

  var auth =
    requireAdmin_();

  var title =
    String(
      input.title ||
      ''
    )
    .trim();

  var type =
    String(
      input.type ||
      'outro'
    )
    .trim()
    .toLowerCase();

  var start =
    String(
      input.start ||
      ''
    )
    .trim();

  var end =
    String(
      input.end ||
      ''
    )
    .trim();

  var scopeType =
    String(
      input.scopeType ||
      'todos'
    )
    .trim()
    .toLowerCase();

  var scopeIds =
    Array.isArray(
      input.scopeIds
    )
      ? input.scopeIds.map(
          String
        )
      : [];

  if (
    !title ||
    !start
  ) {

    throw new Error(
      'Informe o título e o início do evento.'
    );

  }

  if (
    [
      'todos',
      'regional',
      'consultor',
      'lojas'
    ]
    .indexOf(
      scopeType
    ) < 0
  ) {

    throw new Error(
      'Público do evento inválido.'
    );

  }

  if (
    scopeType !==
      'todos' &&
    !scopeIds.length
  ) {

    throw new Error(
      'Selecione pelo menos um item do público.'
    );

  }

  var startDate =
    new Date(
      start
    );

  var endDate =
    end
      ? new Date(
          end
        )
      : null;

  if (
    isNaN(
      startDate.getTime()
    )
  ) {

    throw new Error(
      'Data de início inválida.'
    );

  }

  if (
    endDate &&
    !isNaN(
      endDate.getTime()
    ) &&
    endDate.getTime() <
    startDate.getTime()
  ) {

    throw new Error(
      'O fim não pode ser anterior ao início.'
    );

  }

  var payload = {
    titulo:
      title,

    descricao:
      String(
        input.description ||
        ''
      )
      .trim() ||
      null,

    tipo:
      type,

    inicio_em:
      startDate
      .toISOString(),

    fim_em:
      endDate &&
      !isNaN(
        endDate.getTime()
      )
        ? endDate.toISOString()
        : null,

    dia_inteiro:
      input.allDay ===
      true,

    escopo_tipo:
      scopeType,

    escopo_ids:
      scopeIds,

    lembretes:
      Array.isArray(
        input.reminders
      )
        ? input.reminders
        : [],

    created_by:
      auth.email,

    ativa:
      true,

    updated_at:
      new Date()
      .toISOString()
  };

  var inserted =
    supabaseRequest_(
      '/rest/v1/bacio_calendario_eventos',
      'post',
      payload,
      'return=representation'
    );

  return {
    ok:
      true,

    row:
      inserted &&
      inserted[0]
        ? inserted[0]
        : null
  };
}


function deleteCalendarEvent(
  eventId
) {

  requireAdmin_();

  if (!eventId) {

    throw new Error(
      'Evento não informado.'
    );

  }

  supabaseRequest_(
    '/rest/v1/bacio_calendario_eventos?id=eq.' +
      encodeURIComponent(
        String(
          eventId
        )
      ),
    'patch',
    {
      ativa:
        false,

      updated_at:
        new Date()
        .toISOString()
    },
    'return=minimal'
  );

  return {
    ok:
      true
  };
}


/* ======================================================================
 * CHAT — ESCRITÓRIO / LOJAS
 * ====================================================================== */

function getChatWorkspace() {
  var auth=getCurrentAuthContext_();
  return buildChatWorkspaceV2_(auth.user,false);
}

// Confere o papel no cadastro real (não depende de uma cópia antiga do bootstrap).
// As funções de gestão mantêm sua própria verificação requireAdmin_ no servidor.
function getConectaCurrentCapabilities() {
  var auth=getCurrentAuthContext_();
  var role=roleOf_(auth.user);
  return {role:role,isAdmin:role==='admin',active:auth.user.ativo!==false,
    directoryVersion:'2026-10-31-repair'};
}


function getStoreChatWorkspace(
  accessToken
) {

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  return buildChatWorkspaceV2_(
    ctx.user,
    true
  );
}


function getChatVisibleStoresV2_(user) {
  var role=roleOf_(user);
  // Administradores e departamentos usam o diretório completo da base de lojas,
  // independente das demandas; outras funções preservam seus escopos existentes.
  if(role==='admin'||isDepartmentUser_(user)){
    return supabaseRequest_('/rest/v1/'+table_('TABLE_LOJAS','bacio_lojas')+
      '?select=*&ativa=eq.true&order=nome.asc&limit=5000','get')||[];
  }
  return getVisibleStores_(user);
}

function chatPeopleDirectoryV2_(user) {
  var own=String(user.email||'').trim().toLowerCase();
  // Não esconder falhas na consulta: a interface mostra um erro em vez de "0 contatos".
  var users=supabaseRequest_('/rest/v1/'+table_('TABLE_USUARIOS','bacio_usuarios')+
    '?select=email,nome,role,ativo&ativo=eq.true&limit=5000','get')||[];
  var labels={
    admin:'Administração',consultor:'Consultor',regional:'Regional',
    marketing:'Marketing',rh:'RH',qualidade:'Qualidade',
    treinamento:'Treinamento',comercial:'Comercial',growth:'Growth',
    ti:'TI',departamento:'Departamento'
  };
  return users.filter(function(u){
    var addr=String(u.email||'').trim().toLowerCase();
    return u.ativo!==false&&roleOf_(u)!=='loja'&&addr&&addr!==own&&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr);
  }).map(function(u){
    var email=String(u.email).trim().toLowerCase(),role=roleOf_(u);
    return {id:'pessoa:'+email,email:email,
      title:u.nome||email.split('@')[0],
      subtitle:labels[role]||'ADM'};
  }).sort(function(a,b){return a.title.localeCompare(b.title,'pt-BR');});
}

function buildChatWorkspaceV2_(user,storeMode) {
  var stores=getChatVisibleStoresV2_(user);
  var isStore=roleOf_(user)==='loja';
  var storeContacts=stores.map(function(store){
    var extras=parseJsonObject_(store.dados_extras);
    var name=String(store.nome||'').trim();
    // A base já traz títulos como "LJ 0006 - SHOP PATIO PAULISTA"; evitar prefixo "6 ·".
    var title=name.toUpperCase().indexOf('LJ ')===0?name:storeLabelV2_(store);
    return {id:'geral:'+String(store.id),storeId:String(store.id),
      title:title,
      subtitle:isStore?'Conversa com o escritório':
        [extras.consultor||'',extras.regional||'',store.email||''].filter(Boolean).join(' · ')||'Conversa com a loja'};
  }).sort(function(a,b){return a.title.localeCompare(b.title,'pt-BR');});
  // Somente conversas gerais na lista: históricos de demandas permanecem no banco.
  var threads=storeContacts.map(function(store){
    return {id:store.id,storeId:store.storeId,demandId:'',
      title:store.title,subtitle:store.subtitle};
  });
  var people=chatPeopleDirectoryV2_(user);
  return {threads:threads,storeContacts:storeContacts,
    peopleContacts:people,version:'chat-directory-2026-10-31b',
    role:roleOf_(user),storeCount:storeContacts.length,admCount:people.length,
    emptyReason:stores.length?'':'Nenhuma loja disponível para este perfil.'};
}


function getChatMessages(
  input
) {

  input =
    input ||
    {};

  var auth =
    getCurrentAuthContext_();

  var user =
    auth.user;

  validateChatContextV2_(
    user,
    input.storeId,
    input.demandId
  );

  return readChatMessagesV2_(
    String(
      input.storeId ||
      ''
    ),
    String(
      input.demandId ||
      ''
    )
  );
}


function getStoreChatMessages(
  accessToken,
  input
) {

  input =
    input ||
    {};

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  var storeId=String(roleOf_(ctx.user)==='loja'?(ctx.user.loja_id||''):(input.storeId||''));

  var demandId =
    String(
      input.demandId ||
      ''
    );

  validateChatContextV2_(
    ctx.user,
    storeId,
    demandId
  );

  return readChatMessagesV2_(
    storeId,
    demandId
  );
}


function readChatMessagesV2_(
  storeId,
  demandId
) {

  var chatTable =
    table_(
      'TABLE_CHAT',
      'bacio_chat_mensagens'
    );

  var path =
    '/rest/v1/' +
    chatTable +
    '?select=*&conversa_loja_id=eq.' +
    encodeURIComponent(
      storeId
    );

  if (demandId) {

    path +=
      '&demanda_id=eq.' +
      encodeURIComponent(
        demandId
      );

  }
  else {

    path +=
      '&demanda_id=is.null';

  }

  path +=
    '&order=created_at.asc&limit=1000';

  var rows =
    safeSupabaseSelect_(
      path,
      []
    );

  return rows.map(
    function (r) {

      return {
        id:
          String(
            r.id ||
            ''
          ),

        email:
          r.usuario_email ||
          '',

        name:
          r.usuario_nome ||
          '',

        role:
          r.role ||
          '',

        storeId:
          r.conversa_loja_id ||
          r.loja_id ||
          '',

        demandId:
          r.demanda_id ||
          '',

        message:
          r.mensagem ||
          '',

        createdAt:
          r.created_at ||
          ''
      };

    }
  );
}


function sendContextChatMessage(
  input
) {

  input =
    input ||
    {};

  var auth =
    getCurrentAuthContext_();

  var user =
    auth.user;

  validateChatContextV2_(
    user,
    input.storeId,
    input.demandId
  );

  return insertChatMessageV2_(
    auth.email,

    user.nome ||
    v2NiceNameFromEmail_(
      auth.email
    ),

    roleOf_(
      user
    ),

    user.loja_id ||
    null,

    String(
      input.storeId ||
      ''
    ),

    String(
      input.demandId ||
      ''
    ),

    input.message
  );
}


function sendStoreContextChatMessage(
  accessToken,
  input
) {

  input =
    input ||
    {};

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  var storeId=String(roleOf_(ctx.user)==='loja'?(ctx.user.loja_id||''):(input.storeId||''));

  var demandId =
    String(
      input.demandId ||
      ''
    );

  validateChatContextV2_(
    ctx.user,
    storeId,
    demandId
  );

  return insertChatMessageV2_(
    ctx.email,

    ctx.user.nome ||
    v2NiceNameFromEmail_(
      ctx.email
    ),

    'loja',

    storeId,

    storeId,

    demandId,

    input.message
  );
}


function insertChatMessageV2_(
  email,
  name,
  role,
  senderStoreId,
  conversationStoreId,
  demandId,
  message
) {

  message =
    String(
      message ||
      ''
    )
    .trim();

  if (!message) {

    throw new Error(
      'Digite uma mensagem.'
    );

  }

  if (!conversationStoreId) {

    throw new Error(
      'Loja da conversa não informada.'
    );

  }

  var chatTable =
    table_(
      'TABLE_CHAT',
      'bacio_chat_mensagens'
    );

  var payload = {
    usuario_email:
      email,

    usuario_nome:
      name,

    role:
      role,

    loja_id:
      senderStoreId ||
      null,

    conversa_loja_id:
      conversationStoreId,

    demanda_id:
      demandId ||
      null,

    mensagem:
      message,

    created_at:
      new Date()
      .toISOString()
  };

  var inserted =
    supabaseRequest_(
      '/rest/v1/' +
        chatTable,
      'post',
      payload,
      'return=representation'
    );

  return {
    ok:
      true,

    row:
      inserted &&
      inserted[0]
        ? inserted[0]
        : null
  };
}


function validateChatContextV2_(
  user,
  storeId,
  demandId
) {

  storeId =
    String(
      storeId ||
      ''
    )
    .trim();

  demandId =
    String(
      demandId ||
      ''
    )
    .trim();

  if (!storeId) {

    throw new Error(
      'Loja da conversa não informada.'
    );

  }

  var visibleStores =
    getChatVisibleStoresV2_(user);

  var visibleIds =
    visibleStores.map(
      function (s) {

        return String(
          s.id
        );

      }
    );

  if (
    visibleIds.indexOf(
      storeId
    ) < 0
  ) {

    throw new Error(
      'Você não tem acesso a esta conversa.'
    );

  }

  if (!demandId) {

    return true;

  }

  var demandasTable =
    table_(
      'TABLE_DEMANDAS',
      'bacio_demandas'
    );

  var rows =
    supabaseRequest_(
      '/rest/v1/' +
        demandasTable +
        '?select=*&id=eq.' +
        encodeURIComponent(
          demandId
        ) +
        '&ativa=eq.true&limit=1',
      'get'
    ) || [];

  if (!rows.length) {

    throw new Error(
      'Demanda da conversa não encontrada.'
    );

  }

  var demand =
    rows[0];

  var targets =
    getTargetStoreIds_(
      demand,
      visibleIds
    );

  if (
    targets.indexOf(
      storeId
    ) < 0
  ) {

    throw new Error(
      'Esta loja não faz parte desta demanda.'
    );

  }

  return true;
}


/* ======================================================================
 * USUÁRIOS & ACESSOS DAS LOJAS
 * ====================================================================== */

// Token-authenticated request operations; never trust client-supplied role or department.
function getPasswordDemandDetail(token,id) {
 var ctx=getStoreAuthContext_(token);
 if(!isDepartmentUser_(ctx.user)&&['consultor','regional'].indexOf(roleOf_(ctx.user))<0)throw new Error('Acesso não permitido.');
 return getDemandDetail(id,ctx);
}
function savePasswordDepartmentDemand(token,input) {
 var ctx=getStoreAuthContext_(token);
 if(!isDepartmentUser_(ctx.user))throw new Error('Acesso não permitido.');
 return saveDemand(input,ctx);
}
function getPasswordResponsesWorkspace(token) {
 var ctx=getStoreAuthContext_(token);
 if(!isDepartmentUser_(ctx.user)&&['consultor','regional'].indexOf(roleOf_(ctx.user))<0)throw new Error('Acesso não permitido.');
 return buildResponsesWorkspaceV2_(ctx.user);
}

// The master store base contains the names of consultants and regional managers.
// Known emails are linked only to existing accounts; no email is guessed.
function buildOperationsAccessDirectory_(stores,users){
 var directory={consultores:[],regionais:[]};
 var byRole={consultor:{},regional:{}};
 (users||[]).forEach(function(user){
  var role=roleOf_(user);
  if(!byRole[role])return;
  var key=operationDirectoryKey_(role==='consultor'?user.consultor_id:user.regional_id);
  if(key&&user.ativo!==false)byRole[role][key]=String(user.email||'');
 });
 var seen={consultor:{},regional:{}};
 (stores||[]).forEach(function(store){
  if(store.ativa===false)return;
  var extras=parseJsonObject_(store.dados_extras);
  [['consultor','consultores'],['regional','regionais']].forEach(function(pair){
   var role=pair[0],name=String(extras[role]||'').trim(),key=operationDirectoryKey_(name);
   if(!key||['encerrado','nao definido','não definido','-'].indexOf(key)>=0||seen[role][key])return;
   seen[role][key]=true;
   directory[pair[1]].push({nome:name,scopeId:name,email:byRole[role][key]||''});
  });
 });
 Object.keys(directory).forEach(function(key){
  directory[key].sort(function(a,b){return a.nome.localeCompare(b.nome,'pt-BR');});
 });
 return directory;
}

function getStoreAccessWorkspace() {
  requireAdmin_();

  var usuariosTable =
    table_(
      'TABLE_USUARIOS',
      'bacio_usuarios'
    );

  var lojasTable =
    table_(
      'TABLE_LOJAS',
      'bacio_lojas'
    );

  var users =
    safeSupabaseSelect_(
      '/rest/v1/' +
        usuariosTable +
        '?select=*&order=created_at.desc&limit=5000',
      []
    );

  var stores =
    safeSupabaseSelect_(
      '/rest/v1/' +
        lojasTable +
        '?select=*&order=nome.asc&limit=5000',
      []
    );

  var storeMap = {};

  stores.forEach(
    function (s) {

      storeMap[
        String(
          s.id
        )
      ] = s;

    }
  );

  return {
    directory: buildOperationsAccessDirectory_(stores,users),
    items:
      users.map(
        function (u) {

          var store =
            storeMap[
              String(
                u.loja_id ||
                ''
              )
            ] || {};

          return {
            id:
              String(
                u.id
              ),

            email:
              u.email ||
              '',

            nome:
              u.nome ||
              '',

            role:
              u.role ||
              'loja',

            lojaId:
              u.loja_id ||
              '',

            lojaCodigo:
              store.codigo ||
              '',

            lojaNome:
              store.nome ||
              '',
            departamento: ['admin','loja','consultor','regional'].indexOf(roleOf_(u))>=0?'Operações':(isDepartmentUser_(u)?departmentOfUser_(u):''),
            scopeName: roleOf_(u)==='consultor' ? u.consultor_id||'' : (roleOf_(u)==='regional'?u.regional_id||'':''),

            ativo:
              u.ativo !==
              false,

            authUserId:
              u.auth_user_id ||
              '',

            authProvider:
              u.auth_provider ||
              '',

            forcePasswordChange:
              u.force_password_change ===
              true,

            createdAt:
              u.created_at ||
              ''
          };

        }
      )
  };
}



// Envio de convite sem modificar permissões, credenciais ou o cadastro.
// Somente um administrador autenticado pode enviar ou reenviar.
function bacioInvitationEscape_(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
  });
}

function bacioInvitationPortalUrl_(passwordLogin) {
  var props = PropertiesService.getScriptProperties();
  var defaultUrl = String(props.getProperty('BACIO_CONECTA_URL') || '').trim();
  var officeUrl = String(props.getProperty('BACIO_CONECTA_URL_ESCRITORIO') || defaultUrl).trim();
  var passwordUrl = String(props.getProperty('BACIO_CONECTA_URL_LOJA') || '').trim();

  // A mesma URL do projeto suporta a tela de login com senha via ?view=loja.
  // Uma implantação específica pode ser configurada com BACIO_CONECTA_URL_LOJA.
  if (!passwordUrl && defaultUrl) {
    var cleanUrl = defaultUrl.replace(/([?&])view=loja(?=&|$)/i, '$1').replace(/[?&]$/, '');
    passwordUrl = cleanUrl + (cleanUrl.indexOf('?') >= 0 ? '&' : '?') + 'view=loja';
  }
  var url = passwordLogin ? passwordUrl : officeUrl;
  if (!/^https:\/\/script\.google\.com\/(?:a\/[^/]+\/)?macros\/s\/[^/?#\s]+\/exec(?:[?#][^\s]*)?$/i.test(url)) {
    throw new Error(passwordLogin
      ? 'Configure BACIO_CONECTA_URL_LOJA ou BACIO_CONECTA_URL com o endereço publicado do portal para enviar convites.'
      : 'Configure BACIO_CONECTA_URL_ESCRITORIO ou BACIO_CONECTA_URL com o endereço corporativo publicado para enviar convites.');
  }
  if (!passwordLogin && /(?:[?&])view=loja(?:&|$)/i.test(url)) {
    throw new Error('O convite corporativo precisa da URL de Escritório, sem view=loja.');
  }
  return url;
}

function sendConectaAccessInvitation(input) {
  requireAdmin_();
  input = input || {};
  var userId = String(input.userId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(userId)) {
    throw new Error('Selecione um usuário cadastrado para enviar o convite.');
  }

  var users = supabaseRequest_(
    '/rest/v1/' + table_('TABLE_USUARIOS', 'bacio_usuarios') +
    '?select=id,nome,email,role,ativo,auth_provider,auth_user_id,force_password_change&id=eq.' +
    encodeURIComponent(userId) + '&limit=1',
    'get'
  ) || [];
  if (!users.length) throw new Error('O usuário não foi encontrado no cadastro.');
  var user = users[0];
  if (user.ativo === false) throw new Error('Ative este usuário antes de enviar um convite.');
  var email = String(user.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('O usuário não possui um e-mail válido para convite.');
  }

  var role = roleOf_(user);
  var provider = String(user.auth_provider || '').trim().toLowerCase();
  var googleLogin = provider === 'google' ||
    ((role === 'admin' || isDepartmentUser_(user)) && !user.auth_user_id);
  if (googleLogin) {
    validateAllowedDomain_(email);
  } else if (!user.auth_user_id) {
    throw new Error('Este cadastro ainda não possui login com senha vinculado. Conclua a criação do acesso antes de convidar.');
  }

  var portalUrl = bacioInvitationPortalUrl_(!googleLogin);
  var name = String(user.nome || email.split('@')[0] || 'colaborador(a)').trim();
  var profileLabels = {
    admin:'Administrativo', loja:'Loja', consultor:'Consultor', regional:'Regional',
    marketing:'Marketing', rh:'RH', qualidade:'Qualidade',
    treinamento:'Treinamento', comercial:'Comercial', growth:'Growth', ti:'TI'
  };
  var profile = profileLabels[role] || 'Colaborador(a)';
  var instruction = googleLogin
    ? 'Acesse com sua conta Google corporativa. Não é necessário cadastrar outra senha.'
    : 'Acesse com este e-mail e a senha temporária fornecida pelo administrador por um canal seguro. No primeiro acesso, você deverá trocar a senha.';
  var subject = 'Convite de acesso | Bacio Conecta';
  var plain = 'Olá, ' + name + '!\n\n' +
    'Seu acesso ao Bacio Conecta foi cadastrado.\n' +
    'Perfil: ' + profile + '\nLogin: ' + email + '\n\n' +
    'Acesse o portal: ' + portalUrl + '\n\n' + instruction + '\n\n' +
    'Se você não reconhece este convite, entre em contato com a equipe responsável.\n\n' +
    'Equipe Bacio Conecta';
  var html = '<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f7f3ee;font-family:Arial,sans-serif;color:#4c3529">' +
    '<div style="max-width:560px;margin:auto;padding:30px;background:#fff;border:1px solid #ebddd2;border-radius:16px">' +
    '<div style="font-size:11px;letter-spacing:1.8px;text-transform:uppercase;color:#a17b61">Acesso ao portal</div>' +
    '<h1 style="margin:10px 0 18px;font-size:28px;color:#5a3827">Bacio Conecta</h1>' +
    '<p>Olá, <strong>' + bacioInvitationEscape_(name) + '</strong>!</p>' +
    '<p>Seu acesso ao Bacio Conecta foi cadastrado. Use os dados abaixo para entrar:</p>' +
    '<p><strong>Perfil:</strong> ' + bacioInvitationEscape_(profile) + '<br><strong>Login:</strong> ' + bacioInvitationEscape_(email) + '</p>' +
    '<p style="margin:26px 0"><a href="' + bacioInvitationEscape_(portalUrl) + '" style="background:#69432f;color:white;text-decoration:none;padding:13px 22px;border-radius:9px;font-weight:bold">Acessar Bacio Conecta</a></p>' +
    '<p style="font-size:13px;line-height:1.6">' + bacioInvitationEscape_(instruction) + '</p>' +
    '<p style="font-size:12px;color:#745b4c">Se o botão não abrir, copie este endereço:<br><a href="' + bacioInvitationEscape_(portalUrl) + '">' + bacioInvitationEscape_(portalUrl) + '</a></p>' +
    '<p style="border-top:1px solid #eadfd6;margin-top:25px;padding-top:18px;font-size:12px;color:#745b4c">Se você não reconhece este convite, fale com a equipe responsável.<br>Equipe Bacio Conecta</p></div></body></html>';

  // Nenhuma senha, token ou chave secreta é incluída no e-mail.
  MailApp.sendEmail({to:email,subject:subject,body:plain,htmlBody:html,name:'Bacio Conecta'});
  return {ok:true,email:email,sentAt:new Date().toISOString()};
}


function createStoreAccess(
  input
) {

  input =
    input ||
    {};

  requireAdmin_();

  var lojaId =
    String(
      input.lojaId ||
      ''
    )
    .trim();

  var email =
    String(
      input.email ||
      ''
    )
    .trim()
    .toLowerCase();

  var password =
    String(
      input.password ||
      ''
    );

  if (
    !lojaId ||
    !email ||
    password.length <
    8
  ) {

    throw new Error(
      'Informe loja, e-mail e uma senha com pelo menos 8 caracteres.'
    );

  }

  var lojasTable =
    table_(
      'TABLE_LOJAS',
      'bacio_lojas'
    );

  var usuariosTable =
    table_(
      'TABLE_USUARIOS',
      'bacio_usuarios'
    );

  var stores =
    supabaseRequest_(
      '/rest/v1/' +
        lojasTable +
        '?select=*&id=eq.' +
        encodeURIComponent(
          lojaId
        ) +
        '&limit=1',
      'get'
    ) || [];

  if (!stores.length) {

    throw new Error(
      'Loja não encontrada.'
    );

  }

  var existing =
    safeSupabaseSelect_(
      '/rest/v1/' +
        usuariosTable +
        '?select=*&email=eq.' +
        encodeURIComponent(
          email
        ) +
        '&limit=1',
      []
    );

  if (existing.length && roleOf_(existing[0]) !== 'loja') {
    throw new Error('Este e-mail já pertence a outro perfil. Nenhum acesso foi alterado.');
  }

  if (
    existing.length &&
    existing[0].auth_user_id
  ) {

    throw new Error(
      'Já existe um acesso Auth cadastrado para este e-mail.'
    );

  }

  var store =
    stores[0];

  var created =
    supabaseAuthRequestV2_(
      '/auth/v1/admin/users',
      'post',
      {
        email:
          email,

        password:
          password,

        email_confirm:
          true,

        user_metadata: {
          nome:
            store.nome ||
            'Loja',

          loja_id:
            lojaId,

          origem:
            'bacio_conecta'
        }
      }
    );

  var createdUser =
    created &&
    created.user
      ? created.user
      : created;

  if (
    !createdUser ||
    !createdUser.id
  ) {

    throw new Error(
      'O usuário de autenticação não foi criado.'
    );

  }

  var now =
    new Date()
    .toISOString();

  var payload = {
    email:
      email,

    nome:
      store.nome ||
      'Loja',

    role:
      'loja',

    loja_id:
      lojaId,

    regional_id:
      store.regional_id ||
      null,

    consultor_id:
      store.consultor_id ||
      null,

    ativo:
      true,

    auth_user_id:
      String(
        createdUser.id
      ),

    auth_provider:
      'password',

    force_password_change:
      true,

    updated_at:
      now
  };

  if (!existing.length) {

    payload.created_at =
      now;

  }

  var saved =
    supabaseRequest_(
      '/rest/v1/' +
        usuariosTable +
        '?on_conflict=email',
      'post',
      payload,
      'resolution=merge-duplicates,return=representation'
    );

  return {
    ok:
      true,

    authUserId:
      String(
        createdUser.id
      ),

    user:
      saved &&
      saved[0]
        ? saved[0]
        : payload
  };
}


function createUnifiedAccess(input) {
 input=input||{};
 requireAdmin_();
 var role=String(input.role||'').toLowerCase();
 if(role==='loja')return createStoreAccess(input);
 // Consultants and regionals use existing store-master names as scope IDs.
 // Validate on the server to prevent choosing arbitrary / elevated scopes.
 if(role==='consultor'||role==='regional'){
  var scopeName=String(input.scopeId||'').trim();
  var email=String(input.email||'').trim().toLowerCase();
  var password=String(input.password||'');
  if(!scopeName||!email||password.length<8)throw new Error('Selecione a pessoa e informe e-mail e senha temporária (mínimo de 8 caracteres).');
  validateAllowedDomain_(email);
  var usuariosTable=table_('TABLE_USUARIOS','bacio_usuarios');
  var lojaTable=table_('TABLE_LOJAS','bacio_lojas');
  var known=supabaseRequest_('/rest/v1/'+lojaTable+'?select=dados_extras,ativa,consultor_id,regional_id&limit=5000','get')||[];
  if(!known.some(function(store){return store.ativa!==false && operationScopeMatchesStore_(store,role,scopeName);}))
   throw new Error('Pessoa não encontrada na base de lojas. Atualize a base antes de criar o acesso.');
  var existing=supabaseRequest_('/rest/v1/'+usuariosTable+'?select=id&email=eq.'+encodeURIComponent(email)+'&limit=1','get')||[];
  if(existing.length)throw new Error('Este e-mail já possui cadastro. Nenhum acesso foi alterado.');
  var created=supabaseAuthRequestV2_('/auth/v1/admin/users','post',{
   email:email,password:password,email_confirm:true,
   user_metadata:{nome:scopeName,origem:'bacio_conecta'}
  });
  var authUser=created&&created.user?created.user:created;
  if(!authUser||!authUser.id)throw new Error('Falha ao criar a autenticação.');
  var now=new Date().toISOString();
  var payload={
   email:email,nome:scopeName,role:role,ativo:true,
   auth_user_id:String(authUser.id),auth_provider:'password',force_password_change:true,
   updated_at:now
  };
  if(role==='consultor')payload.consultor_id=scopeName;
  if(role==='regional')payload.regional_id=scopeName;
  var inserted=supabaseRequest_('/rest/v1/'+usuariosTable,'post',payload,'return=representation');
  return {ok:true,user:inserted&&inserted[0]||payload};
 }
 // Office administrators use the existing corporate Google sign-in.
 // Never create a separate password credential or elevate an existing profile silently.
 if(role==='admin'){
  var adminEmail=String(input.email||'').trim().toLowerCase();
  var adminName=String(input.nome||'').trim();
  if(!adminEmail||!adminName)throw new Error('Informe nome e e-mail corporativo.');
  validateAllowedDomain_(adminEmail);
  var adminTable=table_('TABLE_USUARIOS','bacio_usuarios');
  var adminExisting=supabaseRequest_(
   '/rest/v1/'+adminTable+'?select=id,role&email=eq.'+encodeURIComponent(adminEmail)+'&limit=1','get'
  )||[];
  if(adminExisting.length)throw new Error('Este e-mail já possui um cadastro. Verifique o perfil antes de alterar o acesso.');
  var adminPayload={
   email:adminEmail,nome:adminName,role:'admin',ativo:true,
   auth_provider:'google',force_password_change:false,updated_at:new Date().toISOString()
  };
  var adminSaved=supabaseRequest_('/rest/v1/'+adminTable,'post',adminPayload,'return=representation');
  return {ok:true,user:adminSaved&&adminSaved[0]||adminPayload};
 }
 var allowed=['marketing','rh','qualidade','treinamento','comercial','growth','ti'];
 if(allowed.indexOf(role)<0)throw new Error('Selecione um perfil permitido.');
 var email=String(input.email||'').trim().toLowerCase();
 var name=String(input.nome||'').trim();
 var password=String(input.password||'');
 if(!name||!email||password.length<8)throw new Error('Informe nome, e-mail e senha temporária com 8 caracteres.');
 var table=table_('TABLE_USUARIOS','bacio_usuarios');
 var rows=safeSupabaseSelect_('/rest/v1/'+table+'?select=*&email=eq.'+encodeURIComponent(email)+'&limit=1',[]);
 if(rows.length && (rows[0].auth_user_id || !isDepartmentUser_(rows[0])))throw new Error('E-mail já vinculado a outro acesso; nenhum cadastro foi alterado.');
 var created=supabaseAuthRequestV2_('/auth/v1/admin/users','post',{
  email:email,password:password,email_confirm:true,
  user_metadata:{nome:name,origem:'bacio_conecta'}
 });
 var authUser=created&&created.user?created.user:created;
 if(!authUser||!authUser.id)throw new Error('Não foi possível criar a autenticação.');
 var now=new Date().toISOString();
 var payload={email:email,nome:name,role:role,ativo:true,auth_user_id:String(authUser.id),
 auth_provider:'password',force_password_change:true,updated_at:now};
 return {ok:true,user:supabaseRequest_('/rest/v1/'+table+'?on_conflict=email','post',payload,'resolution=merge-duplicates,return=representation')};
}

function resetStoreAccessPassword(
  input
) {

  input =
    input ||
    {};

  requireAdmin_();

  var authUserId =
    String(
      input.authUserId ||
      ''
    )
    .trim();

  var password =
    String(
      input.password ||
      ''
    );

  if (
    !authUserId ||
    password.length <
    8
  ) {

    throw new Error(
      'Informe o usuário e uma senha com pelo menos 8 caracteres.'
    );

  }

  supabaseAuthRequestV2_(
    '/auth/v1/admin/users/' +
      encodeURIComponent(
        authUserId
      ),
    'put',
    {
      password:
        password
    }
  );

  var usuariosTable =
    table_(
      'TABLE_USUARIOS',
      'bacio_usuarios'
    );

  supabaseRequest_(
    '/rest/v1/' +
      usuariosTable +
      '?auth_user_id=eq.' +
      encodeURIComponent(
        authUserId
      ),
    'patch',
    {
      force_password_change:
        true,

      updated_at:
        new Date()
        .toISOString()
    },
    'return=minimal'
  );

  return {
    ok:
      true
  };
}


function setStoreAccessActive(
  input
) {

  input =
    input ||
    {};

  requireAdmin_();

  var userId =
    String(
      input.userId ||
      ''
    )
    .trim();

  var ativo =
    input.ativo ===
    true;

  if (!userId) {

    throw new Error(
      'Acesso não informado.'
    );

  }

  var usuariosTable =
    table_(
      'TABLE_USUARIOS',
      'bacio_usuarios'
    );

  supabaseRequest_(
    '/rest/v1/' +
      usuariosTable +
      '?id=eq.' +
      encodeURIComponent(
        userId
      ),
    'patch',
    {
      ativo:
        ativo,

      updated_at:
        new Date()
        .toISOString()
    },
    'return=minimal'
  );

  return {
    ok:
      true,

    ativo:
      ativo
  };
}


/* ======================================================================
 * COMUNICADOS
 * ====================================================================== */

function saveAnnouncement(
  input
) {

  input =
    input ||
    {};

  requireAdmin_();

  var title =
    String(
      input.title ||
      ''
    )
    .trim();

  if (!title) {

    throw new Error(
      'Informe um título.'
    );

  }

  return saveDemand(
    {
      title:
        title,

      description:
        String(
          input.message ||
          ''
        )
        .trim(),

      type:
        'comunicado',

      publishStatus:
        'active',

      responseRequired:
        false,

      lojaIds:
        Array.isArray(
          input.lojaIds
        )
          ? input.lojaIds
          : [],

      modelSource:
        'manual',

      modelFields:
        [],

      importMeta:
        null,

      cronograma: {
        lembretes: []
      },

      startAt:
        null,

      deadline:
        null,

      endAt:
        null
    }
  );
}


/* ======================================================================
 * LOJA MANUAL / IMPORTAÇÃO COMPLETA
 * ====================================================================== */

function saveStoreManual(
  input
) {

  input =
    input ||
    {};

  requireAdmin_();

  var nome =
    String(
      input.nome ||
      ''
    )
    .trim();

  var codigo =
    String(
      input.codigo ||
      ''
    )
    .trim();

  if (
    !nome ||
    !codigo
  ) {

    throw new Error(
      'Informe código e nome da loja.'
    );

  }

  var id =
    criarIdLoja_(
      codigo,
      nome
    );

  if (!id) {

    throw new Error(
      'Não foi possível gerar o ID da loja.'
    );

  }

  var table =
    table_(
      'TABLE_LOJAS',
      'bacio_lojas'
    );

  var now =
    new Date()
    .toISOString();

  var payload = {
    id:
      id,

    codigo:
      codigo,

    nome:
      nome,

    email:
      String(
        input.email ||
        ''
      )
      .trim() ||
      null,

    cidade:
      String(
        input.cidade ||
        ''
      )
      .trim() ||
      null,

    regional_id:
      String(
        input.regionalId ||
        input.regional ||
        ''
      )
      .trim() ||
      null,

    consultor_id:
      String(
        input.consultorId ||
        input.consultor ||
        ''
      )
      .trim() ||
      null,

    ativa:
      true,

    updated_at:
      now,

    dados_extras: {
      regional:
        String(
          input.regional ||
          ''
        )
        .trim(),

      consultor:
        String(
          input.consultor ||
          ''
        )
        .trim(),

      estado:
        String(
          input.estado ||
          ''
        )
        .trim(),

      formato:
        String(
          input.formato ||
          ''
        )
        .trim(),

      delivery:
        String(
          input.delivery ||
          ''
        )
        .trim(),

      endereco:
        String(
          input.endereco ||
          ''
        )
        .trim()
    }
  };

  var inserted =
    supabaseRequest_(
      '/rest/v1/' +
        table +
        '?on_conflict=id',
      'post',
      payload,
      'resolution=merge-duplicates,return=representation'
    );

  return {
    ok:
      true,

    row:
      inserted &&
      inserted[0]
        ? inserted[0]
        : null
  };
}


function importStoreBaseComplete(
  input
) {

  requireAdmin_();

  var result =
    importarBaseLojas(
      input ||
      {}
    );

  syncStoreScopeIdsFromExtrasV2_();

  return result;
}


function syncStoreScopeIdsFromExtrasV2_() {
  var table =
    table_(
      'TABLE_LOJAS',
      'bacio_lojas'
    );

  var rows =
    safeSupabaseSelect_(
      '/rest/v1/' +
        table +
        '?select=id,regional_id,consultor_id,dados_extras&limit=5000',
      []
    );

  var updated =
    0;

  rows.forEach(
    function (row) {

      var extras =
        parseJsonObject_(
          row.dados_extras
        );

      var regional =
        String(
          extras.regional ||
          ''
        )
        .trim();

      var consultor =
        String(
          extras.consultor ||
          ''
        )
        .trim();

      var patch = {};

      if (
        regional &&
        String(
          row.regional_id ||
          ''
        ) !==
        regional
      ) {

        patch.regional_id =
          regional;

      }

      if (
        consultor &&
        String(
          row.consultor_id ||
          ''
        ) !==
        consultor
      ) {

        patch.consultor_id =
          consultor;

      }

      if (
        !Object.keys(
          patch
        ).length
      ) {

        return;

      }

      patch.updated_at =
        new Date()
        .toISOString();

      supabaseRequest_(
        '/rest/v1/' +
          table +
          '?id=eq.' +
          encodeURIComponent(
            String(
              row.id
            )
          ),
        'patch',
        patch,
        'return=minimal'
      );

      updated++;

    }
  );

  return updated;
}


/* ======================================================================
 * NOTIFICAÇÕES
 * ====================================================================== */

function markAllNotificationsRead() {
  var auth =
    getCurrentAuthContext_();

  return markAllNotificationsForEmailV2_(
    auth.email
  );
}


function markStoreNotificationRead(
  accessToken,
  notificationId
) {

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  if (!notificationId) {

    throw new Error(
      'Notificação não informada.'
    );

  }

  var table =
    table_(
      'TABLE_NOTIFICACOES',
      'bacio_notificacoes'
    );

  supabaseRequest_(
    '/rest/v1/' +
      table +
      '?id=eq.' +
      encodeURIComponent(
        String(
          notificationId
        )
      ) +
      '&usuario_email=eq.' +
      encodeURIComponent(
        ctx.email
      ),
    'patch',
    {
      lida:
        true
    },
    'return=minimal'
  );

  return {
    ok:
      true
  };
}


function markAllStoreNotificationsRead(
  accessToken
) {

  var ctx =
    getStoreAuthContext_(
      accessToken
    );

  return markAllNotificationsForEmailV2_(
    ctx.email
  );
}


function markAllNotificationsForEmailV2_(
  email
) {

  var table =
    table_(
      'TABLE_NOTIFICACOES',
      'bacio_notificacoes'
    );

  supabaseRequest_(
    '/rest/v1/' +
      table +
      '?usuario_email=eq.' +
      encodeURIComponent(
        String(
          email
        )
      ) +
      '&lida=eq.false',
    'patch',
    {
      lida:
        true
    },
    'return=minimal'
  );

  return {
    ok:
      true
  };
}


function createTestNotification() {
  var auth =
    requireAdmin_();

  var table =
    table_(
      'TABLE_NOTIFICACOES',
      'bacio_notificacoes'
    );

  var inserted =
    supabaseRequest_(
      '/rest/v1/' +
        table,
      'post',
      {
        usuario_email:
          auth.email,

        titulo:
          'Teste do Bacio Conecta',

        mensagem:
          'O painel de notificações está conectado ao Supabase.',

        lida:
          false,

        created_at:
          new Date()
          .toISOString()
      },
      'return=representation'
    );

  return {
    ok:
      true,

    row:
      inserted &&
      inserted[0]
        ? inserted[0]
        : null
  };
}


function notifyStoreUsersV2_(
  storeId,
  title,
  message
) {

  if (!storeId) {
    return 0;
  }

  var usersTable =
    table_(
      'TABLE_USUARIOS',
      'bacio_usuarios'
    );

  var notificationsTable =
    table_(
      'TABLE_NOTIFICACOES',
      'bacio_notificacoes'
    );

  var users =
    safeSupabaseSelect_(
      '/rest/v1/' +
        usersTable +
        '?select=*&ativo=eq.true&role=eq.loja&loja_id=eq.' +
        encodeURIComponent(
          String(
            storeId
          )
        ),
      []
    );

  if (!users.length) {
    return 0;
  }

  var now =
    new Date()
    .toISOString();

  var payload =
    users.map(
      function (u) {

        return {
          usuario_email:
            u.email,

          titulo:
            String(
              title ||
              'Bacio Conecta'
            ),

          mensagem:
            String(
              message ||
              ''
            ),

          lida:
            false,

          created_at:
            now
        };

      }
    );

  supabaseRequest_(
    '/rest/v1/' +
      notificationsTable,
    'post',
    payload,
    'return=minimal'
  );

  return payload.length;
}


function notifyManagementV2_(
  title,
  message,
  storeId,
  demandId,
  responseId
) {

  var usersTable =
    table_(
      'TABLE_USUARIOS',
      'bacio_usuarios'
    );

  var notificationsTable =
    table_(
      'TABLE_NOTIFICACOES',
      'bacio_notificacoes'
    );

  var ownerDepartment='';
  if(demandId){
    var demandRows=safeSupabaseSelect_('/rest/v1/'+table_('TABLE_DEMANDAS','bacio_demandas')+
      '?select=id,cronograma&id=eq.'+encodeURIComponent(String(demandId))+'&limit=1',[]);
    if(demandRows.length)ownerDepartment=departmentOfDemand_(demandRows[0]);
  }

  var users =
    safeSupabaseSelect_(
      '/rest/v1/' +
        usersTable +
        '?select=*&ativo=eq.true&limit=5000',
      []
    )
    .filter(
      function (u) {

        var role =
          roleOf_(
            u
          );

        // Uma resposta enviada pela loja gera aviso somente para a gestão.
        // Nunca notificar a própria loja de que ela mesma respondeu.
        if (role === 'loja') {
          return false;
        }

        if(isDepartmentUser_(u)){
          return !!ownerDepartment && departmentOfUser_(u)===ownerDepartment;
        }

        if (
          role ===
          'admin'
        ) {

          return true;

        }

        if (!storeId) {

          return (
            role !==
            'loja'
          );

        }

        var stores =
          getVisibleStores_(
            u
          );

        return stores.some(
          function (s) {

            return (
              String(
                s.id
              ) ===
              String(
                storeId
              )
            );

          }
        );

      }
    );

  if (!users.length) {
    return 0;
  }

  if(String(title)==='Nova resposta recebida'&&
     /^[a-z0-9-]{1,80}$/i.test(String(responseId||''))&&
     /^[a-z0-9-]{1,80}$/i.test(String(demandId||''))){
    // O aviso aponta à ENTREGA exata, e não só à solicitação original.
    message=String(message||'')+' [[bacio-demand:'+demandId+']] [[bacio-response:'+responseId+']]';
  }

  var now =
    new Date()
    .toISOString();

  var payload =
    users.map(
      function (u) {

        return {
          usuario_email:
            u.email,

          titulo:
            String(
              title ||
              'Bacio Conecta'
            ),

          mensagem:
            String(
              message ||
              ''
            ),

          lida:
            false,

          created_at:
            now
        };

      }
    );

  supabaseRequest_(
    '/rest/v1/' +
      notificationsTable,
    'post',
    payload,
    'return=minimal'
  );

  return payload.length;
}


/* ======================================================================
 * ROBÔ DE LEMBRETES
 * Execute instalarGatilhoLembretes() UMA VEZ depois da instalação.
 * ====================================================================== */

function instalarGatilhoLembretes() {
  requireAdmin_();

  removeReminderTriggersV2_();

  ScriptApp
    .newTrigger(
      'processAutomaticNotifications'
    )
    .timeBased()
    .everyMinutes(15)
    .create();

  return {
    ok:
      true,

    mensagem:
      'Gatilho instalado para executar a cada 15 minutos.'
  };
}


function removerGatilhoLembretes() {
  requireAdmin_();

  return {
    ok:
      true,

    removidos:
      removeReminderTriggersV2_()
  };
}


function removeReminderTriggersV2_() {
  var removed =
    0;

  ScriptApp
    .getProjectTriggers()
    .forEach(
      function (trigger) {

        if (
          trigger
          .getHandlerFunction() ===
          'processAutomaticNotifications'
        ) {

          ScriptApp.deleteTrigger(
            trigger
          );

          removed++;

        }

      }
    );

  return removed;
}


function processAutomaticNotifications() {
  var demandasTable =
    table_(
      'TABLE_DEMANDAS',
      'bacio_demandas'
    );

  var respostasTable =
    table_(
      'TABLE_RESPOSTAS',
      'bacio_demanda_respostas'
    );

  var usersTable =
    table_(
      'TABLE_USUARIOS',
      'bacio_usuarios'
    );

  var lojasTable =
    table_(
      'TABLE_LOJAS',
      'bacio_lojas'
    );

  var notificationsTable =
    table_(
      'TABLE_NOTIFICACOES',
      'bacio_notificacoes'
    );

  var demandas =
    safeSupabaseSelect_(
      '/rest/v1/' +
        demandasTable +
        '?select=*&ativa=eq.true&order=created_at.desc&limit=3000',
      []
    );

  var respostas =
    safeSupabaseSelect_(
      '/rest/v1/' +
        respostasTable +
        '?select=*&order=created_at.desc&limit=10000',
      []
    );

  var users =
    safeSupabaseSelect_(
      '/rest/v1/' +
        usersTable +
        '?select=*&ativo=eq.true&role=eq.loja&limit=5000',
      []
    );

  var lojas =
    safeSupabaseSelect_(
      '/rest/v1/' +
        lojasTable +
        '?select=id&ativa=eq.true&limit=5000',
      []
    );

  var allStoreIds =
    lojas.filter(function(l){return !isConectaTestStoreId_(l.id);}).map(
      function (l) {
        return String(l.id);
      }
    );

  var now =
    new Date();

  var created =
    0;

  demandas.forEach(
    function (d) {

      var savedStatus =
        String(
          d.status ||
          'active'
        )
        .toLowerCase();

      if (
        savedStatus ===
          'draft' ||
        savedStatus ===
          'closed'
      ) {

        return;

      }
      // Publicação de comunicados já é notificada no momento de salvar.
      // Não duplicar avisos nem executar cobranças de resposta/SLA.
      if(String(d.tipo||'').toLowerCase()==='comunicado')return;


      var targetIds =
        normalizeArray_(
          d.loja_ids
        );

      if (!targetIds.length) {

        targetIds =
          allStoreIds.slice();

      }

      var targetMap = {};

      targetIds.forEach(
        function (id) {

          targetMap[
            String(id)
          ] = true;

        }
      );

      var latest = {};

      respostas.forEach(
        function (r) {

          if (
            String(
              r.demanda_id ||
              ''
            ) !==
            String(
              d.id
            )
          ) {

            return;

          }

          var sid =
            String(
              r.loja_id ||
              ''
            );

          if (
            sid &&
            !latest[sid]
          ) {

            latest[sid] =
              r;

          }

        }
      );

      var cron =
        normalizeJsonObject_(
          d.cronograma
        );

      var markers =
        normalizeJsonObject_(
          cron.notificacoes_processadas
        );

      var reminders =
        Array.isArray(
          cron.lembretes
        )
          ? cron.lembretes
          : [];

      var publishedAt =
        validDateV2_(
          d.publicada_em
        );

      var deadline =
        validDateV2_(
          d.prazo_sla
        );

      var endAt =
        validDateV2_(
          d.encerramento_em
        );

      var event =
        null;

      var title =
        '';

      var message =
        '';

      var onlyPending =
        true;

      if (
        publishedAt &&
        publishedAt.getTime() <=
        now.getTime() &&
        !markers.publicacao
      ) {

        event =
          'publicacao';

        title =
          String(
            d.tipo ||
            ''
          )
          .toLowerCase() ===
          'campanha'

            ? 'Nova campanha'

            : String(
                d.tipo ||
                ''
              )
              .toLowerCase() ===
              'comunicado'

              ? 'Novo comunicado'

              : 'Nova demanda';

        message =
          d.titulo ||
          'Novo conteúdo disponível no Bacio Conecta.';

        onlyPending =
          false;

      }

      if (
        !event &&
        deadline
      ) {

        var diffMinutes =
          Math.round(
            (
              deadline.getTime() -
              now.getTime()
            ) /
            60000
          );

        if (
          reminderEnabledV2_(
            reminders,
            '24h_antes'
          ) &&
          diffMinutes >
          120 &&
          diffMinutes <=
          1440 &&
          !markers.aviso_24h
        ) {

          event =
            'aviso_24h';

          title =
            'Prazo se aproximando';

          message =
            (
              d.titulo ||
              'Demanda'
            ) +
            ' vence em menos de 24 horas.';

        }

        else if (
          reminderEnabledV2_(
            reminders,
            '2h_antes'
          ) &&
          diffMinutes >
          0 &&
          diffMinutes <=
          120 &&
          !markers.aviso_2h
        ) {

          event =
            'aviso_2h';

          title =
            'Prazo próximo';

          message =
            (
              d.titulo ||
              'Demanda'
            ) +
            ' vence em menos de 2 horas.';

        }

        else if (
          reminderEnabledV2_(
            reminders,
            'vencimento'
          ) &&
          diffMinutes <=
          0 &&
          diffMinutes >=
          -90 &&
          !markers.vencimento
        ) {

          event =
            'vencimento';

          title =
            'Prazo encerrado';

          message =
            'O prazo de ' +
            (
              d.titulo ||
              'uma demanda'
            ) +
            ' chegou ao fim.';

        }

        else if (
          diffMinutes <
          -90 &&
          (
            !endAt ||
            endAt.getTime() >
            now.getTime()
          ) &&
          !markers.atraso
        ) {

          event =
            'atraso';

          title =
            'Pendência em atraso';

          message =
            (
              d.titulo ||
              'Demanda'
            ) +
            ' está em atraso e ainda precisa de resposta.';

        }

      }

      if (!event) {
        return;
      }

      var recipients =
        users.filter(
          function (u) {

            var sid =
              String(
                u.loja_id ||
                ''
              );

            if (
              !targetMap[sid]
            ) {

              return false;

            }

            if (
              !onlyPending
            ) {

              return true;

            }

            return (
              !responseCountsAsCompleteV2_(
                latest[sid]
              )
            );

          }
        );

      if (
        recipients.length
      ) {

        var payload =
          recipients.map(
            function (u) {

              return {
                usuario_email:
                  u.email,

                titulo:
                  title,

                mensagem:
                  message,

                lida:
                  false,

                created_at:
                  now.toISOString()
              };

            }
          );

        supabaseRequest_(
          '/rest/v1/' +
            notificationsTable,
          'post',
          payload,
          'return=minimal'
        );

        created +=
          payload.length;

      }

      markers[event] =
        now.toISOString();

      cron.notificacoes_processadas =
        markers;

      supabaseRequest_(
        '/rest/v1/' +
          demandasTable +
          '?id=eq.' +
          encodeURIComponent(
            String(
              d.id
            )
          ),
        'patch',
        {
          cronograma:
            cron,

          updated_at:
            now.toISOString()
        },
        'return=minimal'
      );

    }
  );

  processCalendarNotificationsV2_(
    now
  );

  return {
    ok:
      true,

    notificacoesCriadas:
      created,

    executadoEm:
      now.toISOString()
  };
}


function processCalendarNotificationsV2_(
  now
) {

  now =
    now ||
    new Date();

  var events =
    safeSupabaseSelect_(
      '/rest/v1/bacio_calendario_eventos?select=*&ativa=eq.true&order=inicio_em.asc&limit=5000',
      []
    );

  var stores =
    safeSupabaseSelect_(
      '/rest/v1/' +
        table_(
          'TABLE_LOJAS',
          'bacio_lojas'
        ) +
        '?select=*&ativa=eq.true&limit=5000',
      []
    ).filter(function(store){return !isConectaTestStoreId_(store.id);});

  var users =
    safeSupabaseSelect_(
      '/rest/v1/' +
        table_(
          'TABLE_USUARIOS',
          'bacio_usuarios'
        ) +
        '?select=*&ativo=eq.true&role=eq.loja&limit=5000',
      []
    );

  var notificationTable =
    table_(
      'TABLE_NOTIFICACOES',
      'bacio_notificacoes'
    );

  events.forEach(
    function (event) {

      var start =
        validDateV2_(
          event.inicio_em
        );

      if (!start) {
        return;
      }

      var diffMinutes =
        Math.round(
          (
            start.getTime() -
            now.getTime()
          ) /
          60000
        );

      var reminders =
        normalizeObjectArray_(
          event.lembretes
        );

      var changed =
        false;

      var notifyType =
        '';

      var notifyTitle =
        '';

      reminders.forEach(
        function (r) {

          if (
            !r ||
            r.ativo === false ||
            r.enviado_em
          ) {

            return;

          }

          if (
            r.tipo ===
              '24h_antes' &&
            diffMinutes >
              120 &&
            diffMinutes <=
              1440 &&
            !notifyType
          ) {

            notifyType =
              '24h_antes';

            notifyTitle =
              'Evento amanhã';

            r.enviado_em =
              now.toISOString();

            changed =
              true;

          }

          if (
            r.tipo ===
              '2h_antes' &&
            diffMinutes >
              0 &&
            diffMinutes <=
              120 &&
            !notifyType
          ) {

            notifyType =
              '2h_antes';

            notifyTitle =
              'Evento em breve';

            r.enviado_em =
              now.toISOString();

            changed =
              true;

          }

        }
      );

      if (!notifyType) {
        return;
      }

      var eligibleStoreIds =
        stores
        .filter(
          function (store) {

            return calendarEventVisibleV2_(
              event,
              {
                role:
                  'loja',

                loja_id:
                  store.id
              },
              [
                store
              ]
            );

          }
        )
        .map(
          function (store) {

            return String(
              store.id
            );

          }
        );

      var recipients =
        users.filter(
          function (u) {

            return (
              eligibleStoreIds.indexOf(
                String(
                  u.loja_id ||
                  ''
                )
              ) >= 0
            );

          }
        );

      if (
        recipients.length
      ) {

        var payload =
          recipients.map(
            function (u) {

              return {
                usuario_email:
                  u.email,

                titulo:
                  notifyTitle,

                mensagem:
                  event.titulo ||
                  'Evento do calendário',

                lida:
                  false,

                created_at:
                  now.toISOString()
              };

            }
          );

        supabaseRequest_(
          '/rest/v1/' +
            notificationTable,
          'post',
          payload,
          'return=minimal'
        );

      }

      if (
        changed
      ) {

        supabaseRequest_(
          '/rest/v1/bacio_calendario_eventos?id=eq.' +
            encodeURIComponent(
              String(
                event.id
              )
            ),
          'patch',
          {
            lembretes:
              reminders,

            updated_at:
              now.toISOString()
          },
          'return=minimal'
        );

      }

    }
  );
}


function reminderEnabledV2_(
  reminders,
  type
) {

  return (
    reminders ||
    []
  )
  .some(
    function (r) {

      if (
        typeof r ===
        'string'
      ) {

        return (
          r ===
          type
        );

      }

      return (
        String(
          (
            r ||
            {}
          ).tipo ||
          ''
        ) ===
        type &&
        r.ativo !==
        false
      );

    }
  );
}


function responseCountsAsCompleteV2_(
  row
) {

  if (!row) {
    return false;
  }

  var status =
    String(
      row.status ||
      'respondido'
    )
    .toLowerCase();

  return (
    status !==
      'ajuste_necessario' &&
    status !==
      'reprovada'
  );
}


function validDateV2_(
  value
) {

  if (!value) {
    return null;
  }

  var d =
    new Date(
      value
    );

  return isNaN(
    d.getTime()
  )
    ? null
    : d;
}


/* ======================================================================
 * HELPERS
 * ====================================================================== */

function storeLabelV2_(
  store
) {

  store =
    store ||
    {};

  var code =
    String(
      store.codigo ||
      ''
    )
    .trim();

  var name =
    String(
      store.nome ||
      store.id ||
      'Loja'
    )
    .trim();

  return (
    (
      code
        ? code + ' · '
        : ''
    ) +
    name
  );
}


function storeLabelByIdV2_(
  storeId
) {

  var rows =
    safeSupabaseSelect_(
      '/rest/v1/' +
        table_(
          'TABLE_LOJAS',
          'bacio_lojas'
        ) +
        '?select=*&id=eq.' +
        encodeURIComponent(
          String(
            storeId
          )
        ) +
        '&limit=1',
      []
    );

  return rows.length
    ? storeLabelV2_(
        rows[0]
      )
    : String(
        storeId ||
        'Loja'
      );
}
/* Chat direto: contatos cadastrados, sem usar o contexto da loja. */
function chatDirectRecipientV2_(user,recipientEmail){
  var email=String(recipientEmail||'').trim().toLowerCase();
  if(!email||email===String(user.email||'').trim().toLowerCase())throw new Error('Escolha outro contato.');
  var allowed=chatPeopleDirectoryV2_(user).some(function(p){return p.email===email;});
  if(!allowed)throw new Error('Contato indisponível para este perfil.');
  return email;
}
function chatDirectKeyV2_(first,second){
  return [String(first||'').trim().toLowerCase(),String(second||'').trim().toLowerCase()].sort().join('|');
}
function readChatDirectMessagesV2_(user,email,recipient){
  var to=chatDirectRecipientV2_(user,recipient);
  var key=chatDirectKeyV2_(email,to);
  var rows=supabaseRequest_('/rest/v1/'+table_('TABLE_CHAT','bacio_chat_mensagens')+
    '?select=*&conversa_usuario_chave=eq.'+encodeURIComponent(key)+'&order=created_at.asc&limit=500','get')||[];
  return rows.map(function(r){
    return {id:String(r.id||''),email:r.usuario_email||'',name:r.usuario_nome||'',
      role:r.role||'',message:r.mensagem||'',createdAt:r.created_at||''};
  });
}
function getChatDirectMessages(input){
  var auth=getCurrentAuthContext_();
  return readChatDirectMessagesV2_(auth.user,auth.email,(input||{}).recipientEmail);
}
function getStoreChatDirectMessages(token,input){
  var ctx=getStoreAuthContext_(token);
  return readChatDirectMessagesV2_(ctx.user,ctx.email,(input||{}).recipientEmail);
}
function writeChatDirectMessageV2_(user,email,recipient,message){
  var to=chatDirectRecipientV2_(user,recipient);
  var text=String(message||'').trim();
  if(!text)throw new Error('Digite uma mensagem.');
  if(text.length>4000)throw new Error('A mensagem excede 4.000 caracteres.');
  var key=chatDirectKeyV2_(email,to);
  var rows=supabaseRequest_('/rest/v1/'+table_('TABLE_CHAT','bacio_chat_mensagens'),'post',{
    usuario_email:String(email).trim().toLowerCase(),
    usuario_nome:user.nome||v2NiceNameFromEmail_(email),
    role:roleOf_(user),
    loja_id:user.loja_id||null,
    conversa_loja_id:null,
    demanda_id:null,
    destinatario_email:to,
    conversa_usuario_chave:key,
    mensagem:text,
    created_at:new Date().toISOString()
  },'return=representation');
  return {ok:true,row:rows&&rows[0]||null};
}
function sendChatDirectMessage(input){
  var auth=getCurrentAuthContext_(),v=input||{};
  return writeChatDirectMessageV2_(auth.user,auth.email,v.recipientEmail,v.message);
}
function sendStoreChatDirectMessage(token,input){
  var ctx=getStoreAuthContext_(token),v=input||{};
  return writeChatDirectMessageV2_(ctx.user,ctx.email,v.recipientEmail,v.message);
}


// Relatórios de avaliações por demanda — somente a administração.
// A homologação é entregue em seção própria, sem integrar os KPIs oficiais.
// Busca apenas demandas ativas e não altera qualquer resposta ou avaliação.
function getDemandReportsWorkspace() {
  var auth=getCurrentAuthContext_();
  if(roleOf_(auth.user)!=='admin')throw new Error('Relatórios disponíveis apenas para administradores.');
  return buildDemandReportsWorkspaceV2_(auth.user);
}
function buildDemandReportsWorkspaceV2_(user) {
  if(roleOf_(user)!=='admin')throw new Error('Perfil não autorizado para relatórios.');
  var stores=getVisibleStores_(user),storeById={},visible={};
  stores.forEach(function(store){
    var id=String(store.id);
    visible[id]=true;
    storeById[id]=store;
  });
  var demands=safeSupabaseSelect_('/rest/v1/'+table_('TABLE_DEMANDAS','bacio_demandas')+
    '?select=id,titulo,descricao,tipo,status,ativa,loja_ids,model_source,model_fields,created_at,prazo_sla,publicada_em,inicio_em,encerramento_em,cronograma&ativa=eq.true&order=created_at.desc&limit=5000',[])
    .filter(function(d){return d.ativa===true &&
       String(d.status||'active').toLowerCase()!=='draft' &&
       String(d.tipo||'demanda').toLowerCase()!=='comunicado';});
  var demandById={};
  demands.forEach(function(d){demandById[String(d.id)]=d;});
  var rawEvals=safeSupabaseSelect_('/rest/v1/bacio_avaliacoes?select=*&order=updated_at.desc&limit=10000',[])
    .filter(function(a){
      var d=demandById[String(a.demanda_id)];
      return !!d && !!visible[String(a.loja_id)] &&
        isConectaTestStoreId_(a.loja_id)===isConectaTestDemand_(d);
    });
  var rawResponses=safeSupabaseSelect_('/rest/v1/'+table_('TABLE_RESPOSTAS','bacio_demanda_respostas')+
    '?select=id,demanda_id,loja_id,usuario_email,status,resposta_json,observacao,created_at&order=created_at.desc&limit=10000',[])
    .filter(function(r){
      var d=demandById[String(r.demanda_id)];
      return !!d && !!visible[String(r.loja_id)] &&
        isConectaTestStoreId_(r.loja_id)===isConectaTestDemand_(d);
    });
  var latestReportResponseByStore={};
  rawResponses.forEach(function(r){
    var key=String(r.demanda_id)+'|'+String(r.loja_id);
    if(!latestReportResponseByStore[key]||
       String(r.created_at||'')>String(latestReportResponseByStore[key].created_at||''))
      latestReportResponseByStore[key]=r;
  });
  var historyByKey={};
  rawResponses.forEach(function(r){
    var key=String(r.demanda_id)+'|'+String(r.loja_id);
    if(!historyByKey[key])historyByKey[key]=[];
    historyByKey[key].push({responseId:String(r.id),status:String(r.status||'respondido'),
      sentAt:r.created_at||''});
  });
  var evaluationsByDemand={};
  rawEvals.forEach(function(a){
    var id=String(a.demanda_id),key=id+'|'+String(a.loja_id);
    var item=mapEvaluationRowV2_(a,demandById[id],storeById[String(a.loja_id)]||{});
    // Só a avaliação correspondente à sua resposta fica associada àquela versão.
    var history=historyByKey[key]||[];
    item.responseHistory=history.map(function(h){return {
      responseId:h.responseId,status:h.status,sentAt:h.sentAt,
      evaluatedHere:String(item.responseId)===String(h.responseId)
    };});
    if(!evaluationsByDemand[id])evaluationsByDemand[id]=[];
    evaluationsByDemand[id].push(item);
  });
  // Demandas publicadas sem resposta permanecem visíveis no relatório.
  var groups=demands.map(function(d){
    var id=String(d.id),rows=evaluationsByDemand[id]||[];
    var historyKeys=Object.keys(historyByKey).filter(function(key){return key.indexOf(id+'|')===0;});
    var assessed={},responseStores={};
    rows.forEach(function(i){assessed[String(i.storeId)]=true;});
    historyKeys.forEach(function(key){responseStores[key.slice(id.length+1)]=true;});
    var rated=rows.filter(function(i){return i.stars!=null&&i.stars>=1&&i.stars<=5;});
    var sla=rows.filter(function(i){return i.slaMet===true||i.slaMet===false;});
    var targetIds=getTargetStoreIds_(d,stores.map(function(s){return String(s.id);}));
    var schedule=normalizeJsonObject_(d.cronograma);
    var modelFields=normalizeObjectArray_(d.model_fields||[]);
    var gridField=String(d.model_source||'')==='grid'?
      modelFields.find(function(f){return f.type==='grid';}):null;
    var gridRows=[];
    if(gridField){
      var prefix='gridcell_'+String(gridField.id)+'_';
      Object.keys(latestReportResponseByStore).forEach(function(key){
        if(key.indexOf(id+'|')!==0)return;
        var response=latestReportResponseByStore[key],store=storeById[String(response.loja_id)];
        if(!store)return;
        var answers=normalizeJsonObject_(response.resposta_json),rowIndexes={};
        Object.keys(answers).forEach(function(cell){
          if(cell.indexOf(prefix)!==0)return;
          var indexes=cell.slice(prefix.length).split('_');
          var ri=Number(indexes[0]),ci=Number(indexes[1]);
          if(indexes.length!==2||!/^[0-9]+$/.test(indexes[0])||!/^[0-9]+$/.test(indexes[1])||
             !Number.isInteger(ri)||ri<0||ri>=50||!Number.isInteger(ci)||
             ci<0||ci>=(gridField.columns||[]).length)return;
          if(String(answers[cell]||'').trim())rowIndexes[ri]=true;
        });
        Object.keys(rowIndexes).sort(function(a,b){return Number(a)-Number(b);}).forEach(function(index){
          var ri=Number(index),storeLabel=(store.codigo?String(store.codigo)+' · ':'')+
            String(store.nome||'Loja');
          gridRows.push({
            storeId:String(store.id),storeName:storeLabel,storeCode:String(store.codigo||''),
            storeEmail:String(response.usuario_email||''),sentAt:response.created_at||'',
            status:String(response.status||'respondido'),rowNumber:ri+1,
            itemLabel:(gridField.rows||[])[ri]||'',
            values:(gridField.columns||[]).map(function(col,ci){
              var value=answers[prefix+ri+'_'+ci];
              return value==null?'':String(value);
            })
          });
        });
      });
    }
    gridRows.sort(function(a,b){return a.storeName.localeCompare(b.storeName)||a.rowNumber-b.rowNumber;});
    return {
      id:id,title:String(d.titulo||'Demanda'),type:String(d.tipo||'demanda'),
      department:String(schedule.departamentoSolicitante||'Operações'),
      requestCategory:String(schedule.tipoSolicitacao||d.tipo||'Demanda'),
      description:String(d.descricao||''),
      publishStatus:String(d.status||'active'),
      publishedAt:d.publicada_em||'',startsAt:d.inicio_em||'',
      deadline:d.prazo_sla||'',closesAt:d.encerramento_em||'',
      isHomologacao:isConectaTestDemand_(d),createdAt:d.created_at||'',
      modelSource:String(d.model_source||'manual'),
      gridTitle:gridField?String(gridField.label||'Planilha'):'',
      gridColumns:gridField?(gridField.columns||[]).map(function(col){return String(col.label||'');}):[],
      gridHasFixedRows:!!(gridField&&(gridField.rows||[]).length),
      gridRows:gridRows,
      totalStores:targetIds.length,respondedStores:Object.keys(responseStores).length,
      assessedStores:Object.keys(assessed).length,total:rows.length,
      approved:rows.filter(function(i){return i.status==='aprovada';}).length,
      adjustment:rows.filter(function(i){return i.status==='ajuste_necessario';}).length,
      rejected:rows.filter(function(i){return i.status==='reprovada';}).length,
      avgStars:rated.length?roundOneV2_(rated.reduce(function(sum,i){return sum+i.stars;},0)/rated.length):null,
      slaRate:sla.length?Math.round(100*sla.filter(function(i){return i.slaMet===true;}).length/sla.length):null,
      items:rows.sort(function(a,b){return String(b.evaluatedAt||'').localeCompare(String(a.evaluatedAt||''));})
    };
  });
  return {generatedAt:new Date().toISOString(),groups:groups};
}


/* BR-053 — Comunicado: confirmação explícita por loja, independente do sino. */
function confirmaLeituraComunicadoV2_(user,email,comunicadoId) {
  if(roleOf_(user)!=='loja')throw new Error('A confirmação de leitura é exclusiva da loja.');
  var lojaId=String(user.loja_id||user.lojaId||'');
  if(!lojaId)throw new Error('Loja do usuário não identificada.');
  var id=String(comunicadoId||'');
  if(!/^[a-f0-9-]{36}$/i.test(id))throw new Error('Comunicado inválido.');
  var demand=safeSupabaseSelect_('/rest/v1/'+table_('TABLE_DEMANDAS','bacio_demandas')+
    '?select=id,tipo,status,ativa,loja_ids&id=eq.'+encodeURIComponent(id)+'&limit=1',[])[0];
  if(!demand||String(demand.tipo)!=='comunicado'||demand.ativa===false||
    String(demand.status)!=='active')throw new Error('Comunicado não disponível.');
  var scope=getVisibleStores_(user).map(function(store){return String(store.id);});
  if(scope.indexOf(lojaId)<0||!demandaVisivelNoEscopo_(demand,[lojaId]))
    throw new Error('A loja não é destinatária deste comunicado.');
  var path='/rest/v1/bacio_comunicados_leituras';
  var existing=safeSupabaseSelect_(path+'?select=comunicado_id&comunicado_id=eq.'+
    encodeURIComponent(id)+'&loja_id=eq.'+encodeURIComponent(lojaId)+'&limit=1',[]);
  if(!existing.length)supabaseRequest_(path,'post',[{
    comunicado_id:id,loja_id:lojaId,lido_por:String(email||'').toLowerCase(),lido_em:new Date().toISOString()
  }],'return=minimal');
  return {ok:true,comunicadoId:id,lojaId:lojaId};
}
function confirmStoreAnnouncementRead(accessToken,comunicadoId) {
  var ctx=getStoreAuthContext_(accessToken);
  return confirmaLeituraComunicadoV2_(ctx.user,ctx.email,comunicadoId);
}
function confirmAnnouncementRead(comunicadoId) {
  var auth=getCurrentAuthContext_();
  return confirmaLeituraComunicadoV2_(auth.user,auth.email,comunicadoId);
}
function getAnnouncementReadOverview(comunicadoId) {
  var auth=requireAdmin_();
  var id=String(comunicadoId||'');
  if(!/^[a-f0-9-]{36}$/i.test(id))throw new Error('Comunicado inválido.');
  var demand=safeSupabaseSelect_('/rest/v1/'+table_('TABLE_DEMANDAS','bacio_demandas')+
    '?select=*&id=eq.'+encodeURIComponent(id)+'&limit=1',[])[0];
  if(!demand||String(demand.tipo)!=='comunicado')throw new Error('Comunicado não encontrado.');
  var allStores=safeSupabaseSelect_('/rest/v1/'+table_('TABLE_LOJAS','bacio_lojas')+
    '?select=id,codigo,nome,ativa&limit=5000',[]);
  var targetIds=getTargetStoreIds_(demand,allStores.map(function(store){return String(store.id);}));
  var target={};targetIds.forEach(function(storeId){target[String(storeId)]=true;});
  var receipts=safeSupabaseSelect_('/rest/v1/bacio_comunicados_leituras?select=loja_id,lido_por,lido_em&comunicado_id=eq.'+
    encodeURIComponent(id)+'&limit=5000',[]);
  var read={};receipts.forEach(function(item){read[String(item.loja_id)]=item;});
  var rows=allStores.filter(function(store){return !!target[String(store.id)]&&store.ativa!==false;})
    .map(function(store){var item=read[String(store.id)]||null;return {
      lojaId:String(store.id),loja:String((store.codigo||'')+' '+(store.nome||'' )).trim(),
      lido:!!item,lidoEm:item?item.lido_em:null,lidoPor:item?item.lido_por:null
    };}).sort(function(a,b){return a.loja.localeCompare(b.loja);});
  return {total:rows.length,lidas:rows.filter(function(row){return row.lido;}).length,lojas:rows};
}
function attachStoreComunicadosLeiturasV2_(announcements,storeId) {
  var id=String(storeId||'');
  if(!id)return announcements;
  var rows=safeSupabaseSelect_('/rest/v1/bacio_comunicados_leituras?select=comunicado_id,lido_em&loja_id=eq.'+
    encodeURIComponent(id)+'&limit=5000',[]);
  var read={};rows.forEach(function(row){read[String(row.comunicado_id)]=row.lido_em;});
  return (announcements||[]).map(function(item){
    if(item.requiresCorrection||!item.isComunicado)return item;
    item.readConfirmed=!!read[String(item.id)];
    item.readAt=read[String(item.id)]||null;
    return item;
  });
}


/* Edição administrativa de comunicado sem construtor de demandas ou SLA. */
function editAnnouncement(input){
  requireAdmin_();
  input=input||{};
  var id=String(input.id||''),title=String(input.title||'').trim(),
      message=String(input.message||'').trim();
  if(!/^[a-f0-9-]{36}$/i.test(id))throw new Error('Comunicado inválido.');
  if(!title||!message)throw new Error('Informe título e mensagem.');
  var existing=safeSupabaseSelect_('/rest/v1/'+table_('TABLE_DEMANDAS','bacio_demandas')+
    '?select=*&id=eq.'+encodeURIComponent(id)+'&limit=1',[])[0];
  if(!existing||String(existing.tipo)!=='comunicado'||existing.ativa===false)
    throw new Error('Comunicado não encontrado.');
  var result=supabaseRequest_('/rest/v1/'+table_('TABLE_DEMANDAS','bacio_demandas')+
    '?id=eq.'+encodeURIComponent(id),'patch',
    {titulo:title,descricao:message,updated_at:new Date().toISOString()},'return=minimal');
  // Edição não altera destinatários, leituras, status nem gera novo aviso.
  return {ok:true,id:id};
}
