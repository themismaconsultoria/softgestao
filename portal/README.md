# SoftGestão — painéis privados

- **/admin/**: administração de clientes, projetos, cobranças, suporte, comercial e agenda.
- **/cliente/**: apenas os projetos, pagamentos e chamados daquele cliente.
- Cadastre o cliente com nome e e-mail, selecione Gerenciar acesso e Liberar acesso. Copie os dados iniciais e entregue-os por um canal seguro. A senha é temporária e exige troca no primeiro acesso.
- Redefinir senha gera nova credencial inicial. Bloquear o cliente revoga acesso aos registros protegidos; reativar restaura o acesso.
- O painel não envia e-mail automaticamente nem processa pagamentos. Os valores e prazos são registros informados pelo administrador.

## Backend
O projeto Supabase exclusivo SoftGestão utiliza as migrations em `supabase/migrations` e a função `supabase/functions/client-access/index.ts`. A função autentica o usuário no Auth, verifica o papel no banco e usa a chave de serviço somente no servidor. A verificação JWT legada no gateway fica desativada porque a função valida o JWT do usuário diretamente no Auth. O cadastro público está desativado. O arquivo `portal/config.js` contém somente a URL e a chave publicável. Nunca adicionar chaves privadas ao repositório.
