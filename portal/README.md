# SoftGestão — painéis privados

- **/admin/**: administração de clientes, projetos, cobranças, suporte, comercial e agenda.
- **/cliente/**: apenas os projetos, pagamentos e chamados daquele cliente.
- Cadastre o cliente com nome e e-mail, selecione Gerenciar acesso e Liberar acesso. Copie os dados iniciais e entregue-os por um canal seguro. A senha é temporária e exige troca no primeiro acesso.
- Redefinir senha gera nova credencial inicial. Bloquear o cliente revoga acesso aos registros protegidos; reativar restaura o acesso.
- O painel não envia e-mail automaticamente nem processa pagamentos. Os valores e prazos são registros informados pelo administrador.

## Backend
O projeto Supabase exclusivo SoftGestão utiliza as migrations em `supabase/migrations` e a função `supabase/functions/client-access/index.ts`. A função autentica o usuário no Auth, verifica o papel no banco e usa a chave de serviço somente no servidor. A verificação JWT legada no gateway fica desativada porque a função valida o JWT do usuário diretamente no Auth. O cadastro público está desativado. O arquivo `portal/config.js` contém somente a URL e a chave publicável. Nunca adicionar chaves privadas ao repositório.

## Gestão ampliada (requer migration 20261204_management)
- Comercial: Kanban com mudança explícita de etapa; propostas independentes de cliente contratado.
- Propostas: selecione Gerar PDF e Salvar como PDF na janela de impressão; não há disparo de mensagens.
- Contratos: cadastro administrativo de situação, prazos e valor. Não é assinatura digital.
- Financeiro: receitas e despesas registradas; relatórios por mês de vencimento, não por data de liquidação bancária.
- Mensalidades: botão Gerar cobrança registra o vencimento selecionado e atualiza o próximo mês, evitando duplicidade na transação. Não realiza débito nem emissão bancária.
- Documentos: bucket privado, PDF/Office/JPG/PNG até 6 MB; autorização por cliente (com bloqueio e troca inicial de senha), sem URLs públicas.
- Agenda e pendências: consolidação de prazos dos módulos. Sem envio automático de alertas.
- Prévia do cliente: apenas dados selecionados, modo leitura administrativo, sem simulação de identidade do cliente.


## Produtos SaaS — SoftGestão Connect
- Aba exclusiva de administradores; usa o login existente. O Connect segue em ambiente privado e banco próprio.
- A migration `20261206_saas_catalog.sql` cria apenas a tabela de rascunhos comerciais com RLS administrativa, sem dados de assinantes, contatos ou campanhas. Aplique no projeto institucional indicado em `portal/config.js` antes de usar o catálogo. O portal lida com indisponibilidade sem impedir acesso aos outros módulos.
- Planos são rascunhos internos e podem ser editados/arquivados. Nenhum preço é lançado ao público, nenhuma cobrança ou conta é criada. Não há números simulados de assinantes ou faturamento.
- Próximo marco: API autenticada servidor a servidor com o Connect para gestão de assinantes, licenças e indicadores; não colocar tokens privados neste repositório.

## SoftGestão Admin no celular — PWA e Web Push
- O manifesto e o service worker têm escopo **/admin/**. A área do cliente não registra o worker, não recebe notificações e não é instalável por este manifesto. Não existe cache de páginas, sessões ou dados. O aplicativo requer conexão. O Admin conserva apenas o refresh token rotativo no armazenamento local do aparelho pessoal, revalida usuário e papel no servidor e renova o JWT em memória; não armazena senha, JWT de acesso nem dados administrativos. Sair remove a credencial local e tenta revogar a sessão atual. A sessão pode expirar ou ser revogada pelo Auth, ou desaparecer se o armazenamento for apagado. O cliente mantém o fluxo anterior. Por ser hospedagem estática, a credencial persistente é acessível a código JavaScript da mesma origem; manter a CSP e evitar scripts não confiáveis na origem.
- Android (Chrome): menu → Instalar aplicativo/Adicionar à tela inicial. iPhone (iOS 16.4+): Safari → Compartilhar → Adicionar à Tela de Início. Abra o ícone, entre no painel, escolha Alertas, toque em Ativar notificações e autorize. Após ativar, toque em Enviar notificação de teste. A confirmação significa aceitação pelo serviço de push, não prova de exibição. Teste somente no próprio aparelho.
- Permissão é voluntária. Após ativação os alertas podem chegar com painel fechado ou após sair do login. Desativar neste aparelho revoga o envio. O aviso na tela bloqueada contém somente a categoria, sem valores, nomes, contatos ou detalhes. O push é best effort: aceitação pelo provedor não garante a exibição pelo sistema do aparelho; o histórico mantém os eventos recebidos de forma durável.
- A função `admin-alerts` valida o JWT no Auth e o papel administrativo atual; usa chave de serviço exclusivamente dentro do servidor. A migração `20261206_admin_alerts.sql` cria eventos, leituras por administrador, inscrições por dispositivo e fila de entrega, sem alterar as tabelas anteriores. A API protege as chaves dos aparelhos.
- Eventos são únicos por (source,event_key); fila por (evento,aparelho). Falhas transitórias são tentadas novamente até 5 vezes, com backoff. Um push pode ser aceito mais de uma vez em falhas de rede ambíguas; o service worker usa tag estável para reduzir duplicatas. Dispositivos revogados/inválidos são desativados ou cancelados. Não exibir serviços de push como se houvesse integração antes de configurar.
- **Ativação no projeto institucional correto:** aplicar migrations do catálogo e alertas; executar testes transacionais em homologação; gerar par VAPID P-256 (por exemplo, com `web-push generate-vapid-keys` em ambiente autorizado) e segredo aleatório robusto, com pelo menos 32 caracteres. Configurar `SG_VAPID_PUBLIC_KEY`, `SG_VAPID_PRIVATE_KEY`, `SG_VAPID_SUBJECT` (mailto de contato da empresa) e `SG_ALERT_EVENT_SECRET` no Secrets da Edge Function. Não expor segredo/chave privada em GitHub ou navegador. Deploy da função `admin-alerts` com validação JWT legada do gateway desativada (a função faz autenticação própria). Testar instalação e inscrição em Android e iPhone reais; enviar somente teste explícito ao administrador.
- Ativar fila de retentativas com `supabase/setup/admin_alerts_retry.sql` após configurar Vault, pg_cron e pg_net e confirmar limites/custos. Agendamento `sg-admin-push-retries` ativado no banco institucional: a cada minuto, só chama a função quando houver itens pendentes. Monitorar itens failed, leases vencidos e conectividade. Se necessário, validar a integração com o provedor em homologação antes de publicar.
- **Integração de produtos:** os servidores autorizados enviam POST JSON para `/functions/v1/admin-alerts` com cabeçalho `X-SG-Event-Secret` e sem Origin (não chamar no navegador).
  - Compra: somente após webhook de pagamento autenticado, confirmação/validação no provedor e gravação definitiva do pagamento. Usar ID imutável do evento confirmado; não criar evento por checkout iniciado ou dados enviados pelo cliente.
  - Problema: somente evento operacional detectado e persistido (falha de integração, erro de fila, indisponibilidade confirmada), com ID de incidente estável. Não transmitir log bruto, PII ou credenciais. Agrupar repetições do mesmo incidente pelo mesmo ID.
  - Formato: `{"action":"ingest","source":"connect","event_key":"<id-imutável>","kind":"purchase","title":"Compra confirmada","detail":"Pagamento confirmado pelo provedor"}`. Para problema use `kind:"incident"`. O mesmo formato funciona para futuros produtos, com source distinto.
  - HTTP 202 confirma gravação do evento, não necessariamente a entrega no celular. Se a chamada falhar, reenviar com o mesmo event_key; integrar com outbox de cada produto.
- **Ainda não conectado** a eventos reais de compra e incidentes do produto Connect: o protótipo atual não tem checkout real, o checkout e a integração dos produtores de eventos ainda não foram implementados. O código está preparado para a futura conexão, sem criar cobranças ou alertas reais.

### Registro de ativação institucional — 05/12/2026 (horário de Brasília)
- Migrations de catálogo e alertas aplicadas após teste combinado de isolamento em transação revertida (PASS). Nenhum registro sintético persistiu.
- Segredos VAPID e de ingestão armazenados exclusivamente no projeto institucional; função `admin-alerts` publicada com autenticação própria. Teste HTTP sem sessão: 401; processamento autorizado da fila: 200, configured=true e fila vazia.
- Vault com nomes de segredos do agendador, extensões pg_cron/pg_net e job de retentativas ativo. Sem upgrade, cobrança ou envio real.
- Pendente: inscrever o aparelho real e homologar a notificação de teste; ligar os eventos confirmados do checkout e do monitoramento dos produtos.

## Integração de indicadores do Connect — somente leitura
- A função `connect-overview` valida o JWT e o papel atual de administrador no projeto institucional, consulta somente a URL fixa do Connect e permite apenas GET/OPTIONS. Não copia dados individuais nem modifica o produto.
- Ativação: publicar a função no projeto institucional com validação JWT própria; configurar `SG_CONNECT_OVERVIEW_SECRET` (igual ao segredo do Site) e `SG_CONNECT_SITE_ACCESS_TOKEN` (credencial privada de serviço do Sites), apenas no servidor. Não colocar no frontend, logs, GitHub ou mensagens. Usar credencial exclusiva para leitura; não reutilizar a chave de alertas.
- Sem os segredos ou sem resposta válida, a aba Produtos SaaS exibe indisponibilidade. Só apresenta contagens reais após consulta válida. Receita, assinaturas e envios reais ainda não existem como métricas integradas.
