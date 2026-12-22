# Proposta de organização: Painéis de Operações e Central de Operações (22/12/2026)

Rascunho independente, sem alteração em produção nem publicação. Complemento pontual à BR-062 e BR-082, sujeito à revisão e aprovação.

**Destino único de visualização:** Minha Área → Operação → Painéis de Operações, para os oito dashboards já cadastrados: Budget x Tendência, Mix de Produtos, Hora Pico, Diferença de Quilos de Gelato, Monitoramento SmartPOS, Perda de Faturamento, Experiência do Cliente, Produtividade.

O catálogo-fonte de 96 referências, URLs, grupos, autenticação, permissões dos destinos e abertura com transição Conecta permanecem idênticos. A Central exibe 19 links de Operações, 88 links ao todo, e não repete os oito links externos para quem pode abrir a seção equivalente. A busca por um painel apresenta um único botão interno para Painéis de Operações, mantendo o termo quando a busca for compatível; a busca ampla abre todos os painéis. Quando não houver acesso autorizado ou a página equivalente estiver indisponível, a exibição legada é preservada para não remover acesso. As demais áreas e seus sete dashboards, inclusive o Looker Gestão de Cardápio de Delivery, permanecem na Central. Planilha e aplicativo Base Lojas continuam como links distintos; mover o portal Base Lojas para Consulta de lojas é assunto do PR #60. Cartão Delivery e Otter são assunto separado do PR #61. Relatórios internos permanecem distintos.

Apenas Scripts.html (renderização da Central e redirecionamento) e teste isolado dos links são alterados. Nenhum HTML de layout, backend, integração ou dados. Banco de Regras completo, teste da Central, teste de entrada da Minha Área, busca, clique interno, perfis sem acesso e contagem passaram localmente usando conteúdo proposto em memória. A validação visual autenticada acontecerá após autorização em homologação. As áreas de código alteradas não se sobrepõem ao PR #60 nem ao PR #61.

Não publicar ou mesclar este rascunho sem aprovação explícita.
