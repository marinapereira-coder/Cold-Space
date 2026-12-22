/**
 * BACIO CONECTA V2 — ENTRADA DO WEB APP
 *
 * Duas implantações, mesmo projeto:
 * 1) Escritório: execute como "Usuário que acessa" e use a URL normal.
 * 2) Lojas: execute como "Eu" e compartilhe a URL acrescentando ?view=loja.
 *
 * Toda a lógica de dados continua em Supabase.gs + Features_V2.gs.
 */

const DOMINIO_PERMITIDO = 'bdil.com.br';

function doGet(e) {
  var view = String(
    e && e.parameter && e.parameter.view
      ? e.parameter.view
      : 'escritorio'
  ).trim().toLowerCase();

  var portalMode = view === 'loja' ? 'loja' : 'escritorio';

  var template = HtmlService.createTemplateFromFile('Index');

  template.portalMode = portalMode;
  // Apenas destinos internos conhecidos. O bootstrap e os endpoints continuam autorizando o acesso.
  var params = (e && e.parameter) || {};
  template.portalReportEntry = portalMode === 'escritorio' && params.secao === 'relatorios'
    ? { id: validaIdRelatorioConecta_(params.relatorio) }
    : null;
  template.portalWebAppUrl = conectaCanonicalWebAppUrl_(ScriptApp.getService().getUrl());

  return template
    .evaluate()
    .setTitle(
      portalMode === 'loja'
        ? 'Bacio Conecta — Lojas'
        : 'Bacio Conecta'
    )
    .addMetaTag(
      'viewport',
      'width=device-width, initial-scale=1.0'
    )
    .setXFrameOptionsMode(
      HtmlService.XFrameOptionsMode.ALLOWALL
    );
}


function comPainelCampanhasConecta_(bootstrap) {
  var props = PropertiesService.getScriptProperties();
  bootstrap.campanhasPortalUrl = validaUrlCampanhasConecta_(props.getProperty('CONECTA_CAMPANHAS_URL'));
  bootstrap.baseLojasPortalUrl = validaBaseLojasConecta_(props.getProperty('CONECTA_BASE_LOJAS_URL'));
  bootstrap.deliveryPromocoesUrl = validaUrlCampanhasConecta_(props.getProperty('CONECTA_DELIVERY_PROMOCOES_URL'));
  return bootstrap;
}


function validaBaseLojasConecta_(value) {
  var target = String(value || '').trim();
  return /^https:\/\/sites\.google\.com\/bdil\.com\.br\/base-lojas\/base-lojas$/.test(target) ? target : '';
}


function validaUrlCampanhasConecta_(value) {
  var url = conectaCanonicalWebAppUrl_(String(value || '').trim());
  return /^https:\/\/script\.google\.com\/a\/macros\/bdil\.com\.br\/s\/[a-zA-Z0-9_-]{30,}\/exec$/.test(url) ? url : '';
}

function conectaCanonicalWebAppUrl_(value) {
  // getUrl() pode devolver o formato corporativo legado /a/<domínio>/macros.
  // Canonicalizar só o host oficial, sem alterar a implantação ou exec/dev.
  return String(value || '').replace(
    /^https:\/\/script\.google\.com\/a\/([a-z0-9.-]+)\/macros\/s\//i,
    'https://script.google.com/a/macros/$1/s/'
  );
}


function validaIdRelatorioConecta_(value) {
  var id = String(value == null ? '' : value);
  return /^[a-z0-9_-]{1,96}$/i.test(id) ? id : '';
}


function include(nomeArquivo) {
  return HtmlService
    .createHtmlOutputFromFile(nomeArquivo)
    .getContent();
}


function validateAllowedDomain_(email) {

  email = String(email || '')
    .trim()
    .toLowerCase();

  if (!email) {

    throw new Error(
      'Não foi possível identificar seu e-mail corporativo. ' +
      'Acesse o Bacio Conecta com sua conta Google da empresa.'
    );

  }

  if (
    !email.endsWith(
      '@' + DOMINIO_PERMITIDO
    )
  ) {

    throw new Error(
      'Acesso permitido somente para contas corporativas @' +
      DOMINIO_PERMITIDO +
      '.'
    );

  }

  return true;
}


function getBootstrapData() {

  var email = String(
    Session
      .getActiveUser()
      .getEmail() || ''
  )
    .trim()
    .toLowerCase();

  validateAllowedDomain_(email);

  var props =
    PropertiesService
      .getScriptProperties();

  var demoMode = String(
    props.getProperty(
      'DEMO_MODE'
    ) || 'false'
  )
    .trim()
    .toLowerCase() === 'true';

  if (
    demoMode &&
    typeof getDemoBootstrap_ ===
      'function'
  ) {

    return getDemoBootstrap_(
      email
    );

  }

  if (
    typeof getRealBootstrap_ !==
    'function'
  ) {

    throw new Error(
      'A função getRealBootstrap_ não foi encontrada. ' +
      'Confira se o arquivo Supabase.gs está no mesmo projeto.'
    );

  }

  return comPainelCampanhasConecta_(getRealBootstrap_(email));
}


function testarBootstrap() {

  var dados =
    getBootstrapData();

  console.log(
    JSON.stringify(
      {
        ok: true,

        mode:
          dados &&
          dados.mode,

        user:
          dados &&
          dados.user

            ? {
                nome:
                  dados.user.nome,

                email:
                  dados.user.email,

                role:
                  dados.user.role ||
                  dados.user.perfil
              }

            : null,

        stores:
          dados &&
          Array.isArray(
            dados.stores
          )

            ? dados.stores.length

            : null,

        generatedAt:
          dados &&
          dados.generatedAt
      },
      null,
      2
    )
  );

  return dados;
}