# SoftGestão — painéis privados

## Fluxo pensado para o dia a dia
- **/admin/** → Hoje: ações rápidas, indicadores, situação dos projetos, funil comercial, tarefas urgentes, cobranças vencidas e chamados. Demais áreas no menu.
- **/cliente/** → Hoje: projetos, próximos passos, prazos, pagamentos e suporte.
- O administrador atualiza dados uma vez; o cliente vê somente os próprios registros. Não há dados demonstrativos nem login fictício.
- Cadastro de clientes não cria automaticamente uma conta de autenticação.

## Ativação (ainda não realizada)
1. Criar um projeto Supabase exclusivo SoftGestão na organização indicada pela proprietária, sem contratar serviços adicionais sem autorização.
2. Revisar e aplicar a migration de `supabase/migrations`. Não aplicar nas bases de outros negócios.
3. Desativar cadastro público e configurar confirmação/entrega de e-mail, política de senhas e MFA para administração antes de disponibilizar credenciais reais. Criar a primeira conta no Auth, com senha definida pela proprietária; associar o UUID verificado em `sg_members` por SQL administrativo (role 'admin', client_id null).
4. Para um cliente: cadastrar no painel; criar/convidar seu usuário pelo Auth; associar o UUID desse usuário ao UUID do cliente correto em `sg_members` (role 'client'). Conferir identidade e vínculo; não compartilhar senhas. O acesso pode ser revogado desativando o cliente ou removendo o vínculo no banco.
5. Configurar somente a URL e chave publicável de projeto em `portal/config.js`. Nunca usar service_role ou chave secreta no repositório.
6. Testar login, isolamento entre dois clientes, rejeição de usuário sem vínculo, impossibilidade de modificar role, e visibilidade de projetos, cobranças e chamados. Verificar alterações pelo admin, sessão expirada, logout e desativação de cliente. Aplicar controles de auditoria, backups e privacidade.
7. Após testes de segurança e validação, publicar a versão; manter as rotas privadas fora do sitemap.

O painel não processa pagamentos nem emite cobranças bancárias: registra valores, prazos e situação informados pelo administrador. Contratos, arquivos, recorrências, auditoria avançada e convites automáticos são possíveis evoluções. A sessão é mantida apenas em memória, e não se grava conteúdo privado no navegador. A prévia sem backend exibe somente a página de acesso indisponível.
