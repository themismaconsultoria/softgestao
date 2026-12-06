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
