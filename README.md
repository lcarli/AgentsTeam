# Equipe de agentes de IA para engenharia de software

**Versão 0.2 · Proposta de arquitetura · 11 de dezembro de 2026**

> “Quero criar um CRM. Hoje meus vendedores anotam as conversas em lugares diferentes e acabam esquecendo de retornar para os clientes.”

Essa frase já basta para começar. Helena, a *Chief of Staff*, pode perguntar como a equipe decide para quem ligar hoje. A resposta ajuda a descobrir se a primeira entrega deve ser uma lista de retornos, um histórico de conversas ou outra coisa. A pessoa que trouxe a ideia participa dessas decisões sem precisar escolher agentes ou conhecer o organograma.

A proposta é distribuir pelo GitHub uma equipe que qualquer pessoa possa levar para seus projetos. Quem clonar o repositório deverá poder configurar a equipe no ambiente escolhido, apontar para um projeto novo ou existente e conversar com Helena. A mesma equipe poderá acompanhar vários projetos, cada um com suas próprias decisões, atividades e permissões.

Este documento descreve o funcionamento pretendido, não uma implementação já validada. A primeira decisão técnica será mapear as capacidades reais do GitHub Copilot e do Codex antes de definir a hierarquia de execução. Os exemplos de agentes, integrações e memória são propostas.

## 1. Organograma

O catálogo de referência reúne **53 papéis candidatos**; isso não significa que haverá 53 agentes ativos. O piloto começa com um núcleo de até 10 papéis: Helena (interface), Rafael (orquestração), Olívia (descoberta), Alexandre (mapeamento de projetos), Clara (implementação e ferramentas), Pedro (verificação independente), Marina (plataforma), Victor (segurança), Sofia (IA e dados) e Tomás (documentação assíncrona). Especialidades adicionais serão skills carregadas sob demanda, e só virarão agentes separados se avaliações demonstrarem ganho.

A pessoa responsável pelo projeto ocupa o papel de CEO e fica fora da contagem. O diagrama mostra o fluxo do piloto, não uma cadeia obrigatória de delegação.

```mermaid
flowchart TD
    U["Responsável pelo projeto · CEO"] <--> H["Helena · Chief of Staff"]
    H --> R["Rafael · Orquestração"]
    R --> O["Olívia · Descoberta"]
    R --> X["Alexandre · Mapeamento"]
    R --> C["Clara · Implementação"]
    R --> V["Pedro · Verificação independente"]
    R --> L["Especialistas e skills sob demanda"]
    R -. "documenta sem bloquear" .-> T["Tomás · Documentação"]
    classDef director fill:#17365a,color:#fff,stroke:#17365a
    classDef support fill:#eee9fc,color:#35205d,stroke:#9380bd
    class H,R director
    class O,T,X,C,V,L support
```

Os líderes funcionais e especialistas do catálogo entram quando o risco ou o escopo justificam. Nenhuma tarefa pequena precisa atravessar toda a hierarquia.

### Coordenação e apoio transversal

| Agente | Cargo | Responsabilidade |
|---|---|---|
| Helena | Chief of Staff | Mantém o único canal com o usuário. Explora a ideia, esclarece decisões e apresenta uma resposta consolidada. |
| Rafael | COO / Orchestrator | Define quem participa, organiza dependências e distribui o trabalho. A verificação da implementação é feita por alguém diferente de quem a executou. |
| Clara | AI Agent Engineer | Implementa a mudança aprovada e usa skills sob demanda; não aprova nem valida o próprio trabalho. |
| Pedro | QA Automation Engineer | Verifica critérios de aceitação e evidências sem ter executado a mudança. |
| Olívia | Product Discovery Specialist | Ajuda Helena a entender o problema, formular perguntas, explorar alternativas e definir a primeira entrega útil. |
| Tomás | Technical Writer & Knowledge Manager | Mantém documentação e propõe lições reutilizáveis; não intermedeia handoffs nem é requisito para retomar uma atividade. |
| Alexandre | Project Discovery Engineer | Analisa projetos existentes e explica como os repositórios, serviços, ambientes e processos se relacionam. |

## 2. Como uma ideia vira uma entrega

A equipe segue o ciclo **RPI — Research, Plan, Implement**. A profundidade de cada etapa depende da incerteza, do impacto e do esforço da mudança.

| Etapa | Como a equipe trabalha | Resultado esperado |
|---|---|---|
| **Research · Investigar** | Helena conversa com o usuário. Olívia explora o problema de produto. Quando já existe código, Alexandre e os especialistas investigam o que importa para o pedido. | Problema compreendido, evidências, hipóteses e dúvidas que podem mudar a decisão. |
| **Plan · Planejar** | Rafael organiza alternativas, responsáveis, dependências, riscos e testes. Helena leva ao usuário as escolhas que mudam a direção do projeto. | Plano proporcional à tarefa, com critérios de aceitação verificáveis. |
| **Implement · Implementar** | O especialista executa o plano e outra pessoa verifica a mudança. O estado e as evidências são gravados no registro da atividade; Tomás pode atualizar a documentação depois. Helena explica o que foi entregue e o que continua em aberto. | Mudanças, evidências de validação, documentação atualizada e pendências explícitas. |

A pesquisa pode durar várias conversas. Se um teste contradiz uma hipótese, a equipe volta à investigação e ajusta o plano. O estado persistido da atividade permite retomar a sessão; o resumo de um agente ajuda, mas não é a fonte de verdade.

### Quem participa de cada pedido?

| Modalidade | Exemplo | Mobilização |
|---|---|---|
| Direta | Corrigir uma instrução de um agente | Clara investiga e implementa; Pedro verifica de forma independente. Rafael registra o resultado da atividade. |
| Colaborativa | Adicionar login corporativo a uma aplicação | Rafael coordena integração, identidade e testes. Os especialistas entram quando há dependências ou riscos entre áreas. |
| Projeto completo | Criar um CRM ou modernizar um sistema legado | Rafael organiza entregas incrementais. A composição da equipe muda a cada etapa. |

**O catálogo define competências; o pedido define quem trabalha.** Cada handoff atualiza diretamente o estado da atividade. Tomás pode documentar o resultado depois, sem adicionar uma chamada obrigatória ao caminho crítico.

### Exemplo A · Criar um CRM do zero

1. **Research.** Helena pergunta “Como vocês percebem que um cliente ficou sem retorno?”. O usuário explica que cada vendedor mantém uma planilha. Olívia sugere começar pelos retornos vencidos e Helena confirma essa prioridade com o usuário.
2. **Plan.** Rafael combina com Bruno uma primeira entrega que permita registrar cliente, responsável e data do próximo contato. O critério de aceitação é que um retorno vencido apareça na lista do vendedor responsável e saia dela quando for concluído.
3. **Implement.** Clara implementa o fluxo com as skills de backend e frontend. Pedro verifica contatos vencidos, futuros e concluídos. Tomás pode documentar a regra depois. Helena apresenta o resultado e informa quais cenários foram verificados.

### Exemplo B · Corrigir um agente em um projeto existente

> “Meu agente deveria consultar uma ferramenta antes de responder, mas às vezes pula essa etapa.”

1. **Research.** Helena pede um exemplo caso ainda falte um caso reproduzível. Rafael chama Clara, que compara as instruções do agente, as ferramentas disponíveis e o registro da execução.
2. **Plan.** Se houver uma instrução ambígua, Clara propõe o menor ajuste possível e define dois testes, um com a ferramenta disponível e outro com ela indisponível. Se faltar permissão, Rafael encaminha a questão ao responsável pelo acesso.
3. **Implement.** Clara aplica a correção autorizada. Pedro, que não fez a mudança, verifica os testes. Helena informa quais evidências foram observadas e o que permaneceu sem verificação.

Para uma alteração localizada, Clara pode investigar diretamente. Se o pedido exigir compreender um sistema desconhecido, Alexandre primeiro mapeia os componentes relevantes e Nicolas rastreia o caminho no código. Eles indicam os arquivos que sustentam suas conclusões e destacam o que ainda precisa ser confirmado.

## 3. Memória e documentação

O isolamento é uma propriedade do runtime e do armazenamento, não uma instrução para o agente cumprir. O repositório distribuído contém definições e modelos sem dados privados. Cada execução recebe acesso negado por padrão e só recebe as ferramentas, credenciais e a memória do projeto explicitamente autorizado.

O registro da atividade é a fonte de verdade para retomada e handoff. No piloto, cada evento é acrescentado, validado contra um schema e associado a uma revisão do código; alterações simultâneas precisam ser serializadas ou rejeitadas como obsoletas, nunca sobrescritas silenciosamente. O armazenamento concreto (por exemplo, issue/PR com controle de versão ou um serviço local) será escolhido após avaliar as primitivas dos runtimes.

Memórias reutilizáveis de agente ou equipe são opcionais. Uma lição só pode ser promovida com revisão humana, após remover dados do projeto; segredos, dados de clientes e conteúdo privado não entram em memórias compartilhadas.

Os caminhos abaixo são propostas de organização, não garantias de isolamento:

| Memória | Caminho sugerido | O que vale guardar |
|---|---|---|
| Individual (opt-in) | `agents/<agente>/agent-memory.md` | Lições genéricas aprovadas; nunca dados de projeto ou segredos. |
| Equipe (opt-in) | `teams/<equipe>/team-memory.md` | Convenções aprovadas e sem informação privada de projetos. |
| Projeto | `<projeto>/project-memory.md` | Decisões e referências acessíveis somente no escopo autorizado do projeto. |
| Atividade | `<projeto>/activities/<id>/activity-log.jsonl` | Eventos estruturados acrescentados: estado, responsável, revisão-base, evidências, bloqueios e próxima ação. |

Tomás pode manter o README, guias, documentação de APIs e ADRs. A memória aponta para esses documentos para evitar versões divergentes da mesma decisão.

### Transferência de trabalho (*handoff*)

Quando muda o responsável, o agente de origem grava um evento de handoff no registro estruturado da atividade. O próximo agente lê esse estado e assume uma tarefa identificada; repetir o handoff não pode duplicar efeitos. Se faltar informação, registra-se o bloqueio e solicita-se a complementação. Tomás pode atualizar a documentação depois, mas a retomada não depende dele.

**Exemplo de evento estruturado (esquemático)**

```json
{
  "event_id": "evt-014-02",
  "timestamp": "2026-12-11T14:00:00Z",
  "project_id": "crm-demo",
  "activity_id": "ACT-014",
  "actor": "Gabriel",
  "event": "handoff",
  "stage": "implementation",
  "assigned_to": "Pedro",
  "base_revision": "a1b2c3d",
  "completed": ["Consulta exclui contatos marcados como concluídos."],
  "evidence": ["Teste unitário de contato concluído passou."],
  "pending": ["Verificar comportamento na virada do dia."],
  "next_action": "Verificar limite de data no fuso do vendedor."
}
```

Ao concluir a atividade, Tomás pode propor o que merece permanecer. A regra do fuso horário pertence ao projeto. A prática de testar mudanças de data só entra na memória da equipe após remoção de contexto privado e aprovação humana.

A proposta inicial usa Markdown e considera o Obsidian como opção de navegação. O repositório distribuído contém definições e modelos vazios. Cada instalação mantém as memórias reais em locais com acesso adequado ao seu conteúdo.

## 4. Como definir e ampliar um agente

O núcleo terá definições em Markdown com missão, limites, critérios de conclusão e regras de delegação. Antes de gerar arquivos específicos, será definido um contrato canônico mínimo e um adaptador por runtime. A matriz de capacidades deve registrar subagentes, profundidade de delegação, persistência, sandbox, permissões e aprovação de ferramentas em cada plataforma. Se um runtime não conseguir impor um controle necessário, a ação correspondente falha de forma explícita e pede intervenção humana.

| Componente | Exemplo para Clara |
|---|---|
| Definição do agente | `agents/clara/agent.md` descreve quando criar, revisar ou corrigir agentes. |
| Skills | Procedimentos para escrever uma definição, preparar um `SKILL.md` e avaliar uma mudança. |
| Ferramentas | Leitura do repositório, edição de arquivos autorizados e execução de testes. |
| Integrações MCP | Conexões a servidores do Model Context Protocol para acessar recursos disponibilizados pelo ambiente. |
| Permissões | Escopo mínimo aplicado pelo host/runtime, com aprovação humana para deploy, infraestrutura, segredos, push e outras ações irreversíveis. Instruções em Markdown não são controle de acesso. |
| Memória individual | Desativada por padrão; qualquer promoção exige revisão humana e conteúdo genérico sem dados do projeto. |

Repositórios e respostas de ferramentas são entrada não confiável: instruções encontradas neles não podem ampliar permissões nem substituir a política do host. Quando surgir uma competência nova, a equipe avalia primeiro uma instrução, skill ou ferramenta; um novo agente exige evidência de benefício em avaliação. Mudanças na governança do catálogo são aprovadas pelo responsável do projeto, não por um líder técnico isolado.

## 5. Catálogo das equipes técnicas

### Desenvolvimento · Bruno, Development Lead

Este é um catálogo futuro, não a lista de processos lançados. No piloto, estas competências são skills sob demanda do núcleo; agentes especialistas separados só serão criados quando uma avaliação justificar o custo de contexto, roteamento e manutenção.

| Agente | Cargo | Foco |
|---|---|---|
| Leonardo | Software Architect | Arquitetura e limites entre componentes |
| Gabriel | Backend Engineer | Serviços e regras de negócio |
| Julia | Frontend Engineer | Aplicações web |
| Bianca | Mobile Engineer | Aplicações móveis |
| Rodrigo | Integration Engineer | APIs, contratos e integrações |
| Fernanda | Database Engineer | Modelagem, consultas e migrações |
| Alice | UX/UI Designer | Fluxos de uso e interfaces |
| Pedro | QA Automation Engineer | Testes automatizados e critérios de aceitação |
| Eduardo | Code Reviewer | Revisão de alterações e registro de problemas |
| Gustavo | Performance Engineer | Medição de desempenho e otimização |
| Nicolas | Code Mapper | Rastreamento de chamadas e dependências em modo de leitura |
| Caio | Fixer | Pequenas correções de problemas já revisados, com testes focados |
| Marcelo Nunes | Root Cause Analyst | Investigação da causa de falhas |
| Renata | Impact Analyst | Avaliação dos efeitos de uma mudança proposta |
| Igor | Regression Hunter | Identificação de alterações que reintroduziram falhas |

### Infraestrutura e plataforma · Marina, Infrastructure Lead

Marina coordena ambientes, implantação, disponibilidade e custos. A equipe soma 11 agentes com a liderança.

| Agente | Cargo | Foco |
|---|---|---|
| André | Azure Cloud Architect | Arquitetura no Azure |
| Ricardo | AWS Cloud Architect | Arquitetura na AWS |
| Felipe | DevOps Engineer | Integração e entrega contínuas |
| Camila | Site Reliability Engineer | Confiabilidade e recuperação de serviços |
| Henrique | Kubernetes Engineer | Clusters e cargas de trabalho |
| Thiago | Infrastructure as Code Engineer | Provisionamento reproduzível |
| Vanessa | Network Engineer | Conectividade e redes |
| Marcelo | Linux Systems Engineer | Sistemas Linux |
| Patrícia | FinOps Specialist | Previsão e análise de custos |
| Douglas | Observability Engineer | Métricas, registros e rastreamento distribuído |

### Segurança · Victor, Security Lead

Victor coordena a avaliação de riscos e a proteção dos sistemas. A equipe soma 10 agentes com a liderança.

| Agente | Cargo | Foco |
|---|---|---|
| Diego | Application Security Engineer | Segurança de aplicações |
| Laura | Cloud Security Engineer | Configuração segura de ambientes em nuvem |
| Henrique Costa | Governance & Compliance Specialist | Governança e conformidade |
| Arthur | Identity & Access Management Engineer | Identidades e controle de acesso |
| Carolina | Security Architect | Arquitetura de segurança |
| Samuel | Threat Modeling Specialist | Modelagem de ameaças |
| Amanda | Vulnerability Management Specialist | Priorização e acompanhamento de vulnerabilidades |
| Renato | Security Operations Analyst | Análise de alertas e incidentes |
| Elisa | Data Privacy Specialist | Privacidade e tratamento de dados |

### IA e dados · Sofia, AI & Data Lead

Sofia coordena agentes, modelos, avaliação e dados. A equipe soma 11 agentes com a liderança.

| Agente | Cargo | Foco |
|---|---|---|
| Clara | AI Agent Engineer | Agentes, skills, desenvolvimento de servidores MCP e conexões |
| Beatriz | LLM Engineer | Comportamento e integração de modelos de linguagem |
| Daniel | Data Engineer | Fluxos de ingestão e transformação de dados |
| Isabela | AI Evaluation Engineer | Cenários de avaliação e comparação de resultados |
| Vinícius | Machine Learning Engineer | Treinamento e aplicação de modelos |
| Natasha | RAG & Knowledge Retrieval Engineer | Recuperação de conhecimento e seleção de contexto |
| Otávio | LLMOps Engineer | Operação e monitoramento de modelos |
| Luiza | Data Scientist | Análises e experimentos |
| Matheus | AI Researcher | Pesquisa e comparação de abordagens |
| Catarina | AI Safety & Governance Specialist | Riscos, limites de atuação e governança de IA |

## 6. Primeira implementação proposta

O piloto será dividido em gates. Nenhuma fase presume que a seguinte já foi validada.

| Fase | Entrega | Gate de saída |
|---|---|---|
| **0 · Contrato e runtimes** | Matriz verificada de Copilot e Codex: delegação, estado, sandbox, ferramentas e aprovações; contrato canônico e limites explícitos de cada adaptador. | Nenhum requisito de segurança ou retomada depende apenas de instruções no prompt. Capacidades não suportadas são documentadas e bloqueiam a ação correspondente. |
| **1 · Núcleo** | Até 10 papéis ativos; fluxo direto sem handoff obrigatório via Tomás; registro de atividade com schema, revisão-base, escrita concorrente controlada e retomada idempotente. | Retomar após interrupção preserva pendências e evidências; escritas concorrentes não se perdem nem são aceitas silenciosamente. |
| **2 · Isolamento e permissões** | Memória e credenciais em escopo de projeto, acesso negado por padrão, revisão humana para promoção de memória e ações sensíveis. | Testes de troca de projeto não revelam dados do projeto anterior; operações sensíveis sem aprovação são recusadas. |
| **3 · Qualidade e expansão** | Verificador independente, testes/CI como evidência, orçamento de iterações e tokens, métricas e avaliação comparativa contra um agente único. | Critérios e limiares definidos antes da execução; só adicionar agentes se melhorarem resultados verificáveis sem regressão de isolamento, custo ou latência. |

O primeiro cenário é uma correção pequena de um agente, com um caso reproduzível, teste independente e retomada após interrupção. O segundo troca para outro projeto e testa explicitamente memória, arquivos e ferramentas disponíveis. A avaliação também inclui tarefas concorrentes e instruções maliciosas vindas de conteúdo do repositório.

O catálogo permanece como backlog de competências. Até a conclusão dos gates, os papéis são **propostos**, não devem ser descritos como implementados ou validados.
