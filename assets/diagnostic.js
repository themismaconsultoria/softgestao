(()=>{
  'use strict';
  const form=document.getElementById('diagnostic-form');
  const result=document.getElementById('diagnosis-results');
  if(!form||!result)return;
  const recommendations={
    gestao:{name:'Sistemas personalizados',url:'/solucoes/sistemas-personalizados/',reason:'Centralize informações e processos em um sistema adaptado à forma como sua operação funciona.',steps:['Mapear processos, cadastros e responsabilidades.','Priorizar os controles que mais impactam a rotina.','Definir a primeira entrega e indicadores.']},
    vendas:{name:'CRM personalizado',url:'/solucoes/crm-personalizado/',reason:'Organize contatos, oportunidades e etapas comerciais em um só ambiente.',steps:['Mapear o funil de vendas e os canais de entrada.','Definir dados, tarefas e lembretes essenciais.','Avaliar indicadores e integrações.']},
    automacao:{name:'Inteligência artificial e automações',url:'/solucoes/inteligencia-artificial/',reason:'Identifique rotinas repetitivas e avalie automações e IA com supervisão humana.',steps:['Listar tarefas recorrentes e fontes de dados.','Escolher um fluxo de menor risco para validar.','Planejar integrações, segurança e critérios de revisão.']},
    site:{name:'Criação de sites profissionais',url:'/solucoes/sites-profissionais/',reason:'Crie uma presença digital clara, responsiva e direcionada à captação de contatos.',steps:['Definir público, serviços e objetivos.','Organizar conteúdo e identidade visual.','Preparar páginas, contatos e SEO inicial.']},
    app:{name:'Desenvolvimento de aplicativos',url:'/solucoes/aplicativos/',reason:'Avalie o formato de aplicativo adequado às necessidades de clientes e equipes.',steps:['Definir público e jornadas essenciais.','Escolher entre app web, PWA ou aplicativo móvel.','Planejar uma entrega funcional por etapas.']},
    google:{name:'SEO e presença no Google',url:'/solucoes/seo-presenca-google/',reason:'Melhore a estrutura do site, a relevância do conteúdo e a compreensão dos resultados de busca.',steps:['Auditar páginas, rastreamento e presença atual.','Priorizar melhorias técnicas e conteúdo útil.','Acompanhar indicadores de busca e contato.']},
    redes:{name:'Gestão de redes sociais',url:'/solucoes/gestao-redes-sociais/',reason:'Planeje conteúdo consistente e vincule a presença digital aos objetivos da marca.',steps:['Definir canais, público e objetivos.','Organizar identidade e calendário editorial.','Estabelecer um fluxo de aprovação e métricas.']},
    atendimento:{name:'Sistemas para saúde e atendimento',url:'/solucoes/saude-e-atendimento/',reason:'Centralize agenda, histórico de clientes e atividades de atendimento.',steps:['Mapear agendamentos e a jornada do cliente.','Definir responsáveis e regras da operação.','Avaliar lembretes e integrações autorizadas.']},
    juridico:{name:'Programas LegalTech',url:'/solucoes/legaltech/',reason:'Organize documentos, prazos e tarefas do escritório mantendo a revisão profissional.',steps:['Mapear processos e controles de acesso.','Priorizar recursos de documentos, tarefas e prazos.','Validar integrações e protocolos de confidencialidade.']}
  };
  const context={
   manual:'Como hoje há atividades manuais, o melhor ponto de partida costuma ser um fluxo essencial e de fácil adoção.',
   sistema:'Como já existe um sistema, a avaliação deve considerar integrações, exportação dos dados e melhorias possíveis.',
   novo:'Como a operação está começando, priorize o indispensável e planeje a evolução em etapas.',
   digital:'Como já existe uma presença digital, avalie os canais atuais e concentre a melhoria nos pontos com maior impacto.'
  };
  const sectorContext={
   varejo:'No comércio, vale conferir a conexão entre estoque, vendas e atendimento.',
   servicos:'Em serviços, vale priorizar agenda, status de execução e comunicação com o cliente.',
   juridico:'Em escritórios, avalie confidencialidade, permissões e necessidade de revisão profissional.',
   saude:'Em saúde e atendimento, priorize organização da agenda e proteção dos dados dos clientes.',
   industria:'Em operações, mapeie as etapas, responsáveis, registros e pontos de controle.',
   outro:'Adapte as funcionalidades ao seu segmento e às regras reais da operação.'
  };
  const timingContext={breve:'Comece pelo levantamento dos requisitos essenciais.',mes:'Reserve tempo para organizar requisitos e informações antes de iniciar.',planejando:'Use os próximos passos para definir prioridades e preparar o escopo.'};
  function node(tag,txt,cls){
    const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;
  }
  function selected(name){const select=form.elements[name];return select.options[select.selectedIndex].text;}
  form.addEventListener('submit',e=>{
   e.preventDefault();
   if(!form.reportValidity())return;
   const {sector,goal,current,timing}=Object.fromEntries(new FormData(form));
   const rec=recommendations[goal];if(!rec||!context[current])return;
   const list=node('ol');rec.steps.forEach(s=>list.append(node('li',s)));
   const msg=['Olá! Fiz o diagnóstico gratuito da SoftGestão.','','Segmento: '+selected('sector'),'Necessidade: '+selected('goal'),'Cenário atual: '+selected('current'),'Prazo: '+selected('timing'),'Recomendação: '+rec.name,'','Gostaria de conversar sobre o projeto.'].join('\n');
   const more=node('a','Conhecer esta solução','btn btn-ghost');more.href=rec.url;
   const wa=node('a','Conversar sobre meu diagnóstico','btn btn-primary');wa.href='https://wa.me/5511977278197?text='+encodeURIComponent(msg);wa.target='_blank';wa.rel='noopener noreferrer';wa.dataset.conversion='diagnostico_whatsapp';
   result.replaceChildren(node('span','RECOMENDAÇÃO INICIAL','growth-kicker'),node('h2',rec.name),node('p',rec.reason),node('p',context[current]+' '+(sectorContext[sector]||'')+' '+(timingContext[timing]||'')),node('h3','Próximos passos'),list,more,wa,node('p','Recomendação orientativa. Escopo, valor e prazo serão avaliados com a equipe.','growth-note'));
   window.SoftGestaoMeasure?.event('diagnostico_concluido',{solution:goal});
   result.setAttribute('tabindex','-1');result.focus({preventScroll:true});result.scrollIntoView({behavior:'instant',block:'nearest'});
  });
})();
