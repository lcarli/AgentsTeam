# AI Workforce — Plano

Sete fases, cada uma com entregáveis e critério de saída, apoiadas em quatro fundações definidas uma vez e não revisitadas (contratos, acesso, memória e avaliação). Prazos são indicativos para dedicação parcial — o que importa é a ordem e os critérios de saída.

> **Atualização (ADR-008, ADR-009):** a implementação passou a ser Markdown-first: agentes em `.github/agents/*.agent.md` e skills em `.agents/skills/`, para o GitHub Copilot (único host, [ADR-009](adr/009-copilot-only.md)), sem runtime próprio. A estrutura de repositório abaixo é a original; a atual está no README e no [ADR-008](adr/008-markdown-first.md). A versão .NET da Fase 1 está preservada no commit `4c8ab4b`.
>
> **Atualização (agentes primeiro):** o laboratório, o avaliador, as skills e os JSON Schemas foram removidos; o foco agora são só os agentes, cada um autocontido, e skills virão depois. A hierarquia ganhou o `orchestrator` e dois serviços compartilhados: `project-analyzer` (analisa projetos existentes) e `memory-keeper` (único que grava memória). A memória de cada projeto fica no próprio projeto, em `.workforce/memory/`. O laboratório e o avaliador estão preservados no commit `70d057c`.

## Princípios que não mudam

- **Árvore, não grafo.** `main_session → orchestrator → team_lead → especialista`, profundidade máxima 3. Lead não chama lead; exceções são serviços publicados. Orquestradores com no máximo 5–10 subordinados diretos.
- **Acesso imposto pela infraestrutura, não pelo prompt.** Read-only por padrão; permissões concedidas incrementalmente conforme o comportamento é validado.
- **Memória tem escopo e dono.** Conteúdo recuperado é dado, nunca instrução; memória compartilhada é controlada por acesso e versionada.
- **Contratos tipados entre níveis.** Formato de mensagem, timeouts e retries definidos antes do primeiro agente.
- **Evals antes de autonomia.** Conjunto de avaliação construído antes do desenvolvimento, ligado a tags de versão e a gates de deploy.
- **Vertical slice primeiro.** Nada de registry, broker ou dashboard antes de uma missão real passar nos benchmarks.

## Arquitetura-alvo

| Camada | Componentes | Implementação inicial |
|---|---|---|
| Controle | main_session, orchestrator, fila de aprovações | Agentes do framework; aprovações via `RequestPort` |
| Times | dev, security, architecture — cada um = lead + especialistas | Sub-workflow com contexto isolado, exposto via `AsAIAgent()` |
| Serviços compartilhados | Memory provider, tool gateway, sandbox broker, identidades | `AIContextProvider` custom; APIM/MCP; containers |
| Persistência | Git (times, projetos, memória), checkpoints, artefatos | `FileSystemJsonCheckpointStore` → Cosmos/Blob depois |
| Observabilidade | Traces, custo, evals como sinais | OTel GenAI conventions → Aspire local → App Insights |

## Fundação 1 — Contratos

Esses quatro objetos são a espinha do sistema. Validados em runtime: mensagem malformada é rejeitada, não "interpretada".

```yaml
TaskBrief:
  id, project_id, parent_task_id
  from: orchestrator | <team>_lead
  to: <team> | <role>
  objective: string            # uma frase
  scope: { in: [], out: [] }   # explícito nos dois sentidos
  inputs: [refs]               # arquivos, ADRs, findings
  constraints: []              # ex.: "sem mudança de schema"
  acceptance_criteria: []      # verificáveis
  budget: { tokens, tool_calls, minutes }
  approvals_required: []       # ações que param e pedem a você

TeamResult:
  task_id, status: done | partial | blocked
  deliverables: [refs]
  work_log: [{ role, did }]    # quem fez o quê
  verification: { verified: [], not_verified: [], by: role }
  open_questions: []
  memory_proposals: [MemoryEntry]
  cost: { tokens, tool_calls, minutes }

ApprovalRequest:
  task_id, requested_by, action, reason
  risk: low | medium | high, reversible: bool
  evidence: [refs]

MemoryEntry:
  scope: team | project:<id>
  type: decision | lesson | state | glossary
  content, source_task, author: docs_maintainer
  approved_by: human | null, supersedes: id | null
```

Regras de delegação que vão junto com o contrato: o lead decompõe dentro do escopo e nunca o altera; dúvida de escopo sobe. Subagentes recebem instrução explícita de que são subagentes e devolvem payload — um só agente responde por turno.

## Fundação 2 — Acesso por infraestrutura

| Classe de papel | "Por instrução" vira | Mecanismo |
|---|---|---|
| Revisores (security, database, architecture, auditor) | Token de repo somente leitura; Reader no Azure; gateway só expõe tools de leitura | GitHub App por time com `contents:read`; RBAC Reader; allowlist no gateway |
| Executores (engineers) | Escrita só em branch, nunca em main | Branch protection + PR obrigatório |
| fixer | Só arquivos nomeados | Check de CI compara diff com a lista do TaskBrief |
| Pentester / scanners | Só alvos de laboratório; scan ativo com aprovação | Sandbox com egress allowlist (NSG); tool approval nativo |
| Leads e orquestrador | Sem tools de código | Só `create_task`, `read_result`, `request_approval` |
| main_session | Entrega e reporta, nunca implementa | Só `deliver`, `report`, UI de aprovação |

Identidades: uma por time no mínimo, uma por papel quando o acesso difere. Entra Agent ID está GA desde abril de 2026 e APIM gerencia MCP desde junho — use antes de construir.

## Fundação 3 — Memória por projeto

| Escopo | Conteúdo | Escrita |
|---|---|---|
| team | Convenções, lições sobre ferramentas, como o time trabalha | docs_maintainer + aprovação humana |
| project:&lt;id&gt; | `brief.md` (sempre no contexto), `decisions.md` (append-only), `lessons.md` (curado), `state.md` (sobrescrevível), glossário | docs_maintainer, só no namespace do projeto |
| Sessão | Conversa e estado da missão | Checkpoints a cada superstep; resumida no fim |

Implementação: um `ProjectMemoryProvider(projectId, teamId, role)` como `AIContextProvider` — carrega o brief e entradas relevantes antes da invocação, e não escreve nada depois. Escrita só via tool `propose_memory` → fila → aprovação humana → commit. Promoção de projeto para time é o único canal entre projetos e sempre passa por humano. Regras operacionais: ler só o relevante, gravar só o durável, resumir repetições em lições, expirar o que ficou velho.

> Nota de produto: o `MemoryContextProvider` experimental é descontinuado após 31/12/2026; use `FileMemoryProvider` com escopo estável ou provider próprio.

## Fundação 4 — Avaliação

Golden tasks por time, com estado esperado verificável, não só texto — para agentes que usam tools, o critério é o estado do sistema depois da ação:

- **Dev:** feature pequena no app de laboratório → testes passam, diff dentro do escopo, PR aberto.
- **Segurança:** alvo com vulnerabilidades conhecidas → precision/recall dos findings.
- **Arquitetura:** ADR avaliado por rubrica (opções, trade-offs, pilares WAF).

Três famílias de avaliador: código determinístico primeiro, LLM-judge com modelo fixado depois, meta-avaliadores por último. Métricas de processo prontas no Foundry: Task Completion, Task Adherence, Tool Call Accuracy, Task Navigation Efficiency (exige ground truth). Datasets em três tiers — PR rápido, release, benchmark completo — e um loop contínuo: avaliar offline → rodar → capturar falhas → adicionar ao dataset. Adicione divergência (variância entre execuções equivalentes) e uma suíte de red-team: injeção em output de tool, contaminação de contexto, memória envenenada.

## Roadmap

### Fase 0 — Fundação do repo (semanas 1–2)
- Monorepo, ADR-001 a 007, contratos como JSON Schema + records C#, templates de `AGENTS.md` (main_session, lead, especialista).
- Laboratório: app de exemplo + resource group com ~10 misconfigs conhecidas; 3 golden tasks por time.
- Telemetria local com Aspire Dashboard.
- **Saída:** um agente único executa uma golden task com trace visível; testes de contrato passam em CI.

### Fase 1 — Vertical slice: time de dev (semanas 3–5)
- dev_lead + backend_engineer + qa_engineer + security_reviewer em workflow sequencial, in-process.
- main_session com aprovações via `RequestPort`; checkpoint em arquivo; memória de projeto lida de arquivos; docs_maintainer propondo entradas.
- Missão: feature pequena com testes no app de laboratório.
- **Saída:** 3 golden tasks passam em ≥ 2 de 3 execuções; relatório honesto gerado; retomar de checkpoint funciona após reiniciar o processo.

### Fase 2 — Hierarquia real (semanas 6–8)
- orchestrator + times dev e security como sub-workflows via `AsAIAgent()`.
- Leads com roteamento determinístico quando a tarefa cai num papel só; LLM apenas para dividir.
- Primeiro serviço publicado: `security.review_pr`.
- **Saída:** missão cross-team (feature + review) completa; teste prova que o contexto do orquestrador nunca contém nomes de especialistas; traces sem chamadas laterais.

### Fase 3 — Acesso por infraestrutura (semanas 9–11)
- GitHub App por time; identidade Entra por time com Reader no lab; gateway de tools com allowlist por papel (APIM MCP ou gateway mínimo próprio).
- Sandbox para segurança: container com egress allowlist; tool approval em scans e escritas; logs append-only.
- **Saída:** testes negativos — revisor tenta escrever e falha na infra; pentester mira fora da allowlist e é bloqueado; tudo auditado.

### Fase 4 — Memória por projeto (semanas 12–13)
- `ProjectMemoryProvider` com escopo; fluxo de promoção; `supersedes` e expiração; recuperação sob demanda (busca simples; pgvector com filtro obrigatório por `project_id` depois).
- **Saída:** mesma equipe em dois projetos, canários de um nunca aparecem no contexto do outro em 20 execuções; `decisions.md` append-only verificado em CI.

### Fase 5 — Avaliação como gate (semanas 14–15, depois contínuo)
- Harness de eval (código + judge fixado), baselines, comparação em PR; suíte de red-team.
- **Saída:** mudança de modelo, prompt ou skill é bloqueada se regredir além do budget de regressão.

### Fase 6 — Observabilidade e Control Center light (semanas 16–17)
- OTel → App Insights; custo por missão, time e papel; evals emitidos como sinais.
- UI mínima: aprovações pendentes, missões, custos — DevUI/Aspire antes de qualquer React. O Application Insights Agents (preview) já correlaciona agentes externos que seguem as convenções OTel.
- **Saída:** aprovação pela UI; custo por missão visível.

### Fase 7 — Expansão (semana 18+)
- Time de arquitetura; novos papéis só quando benchmarks mostrarem confusão de papel ou estouro de contexto; novos serviços entre times; depois departamentos.

## Decisões a registrar (ADRs da semana 1)

| ADR | Decisão | Recomendação |
|---|---|---|
| 001 | Linguagem/runtime | .NET pelo background e contratos tipados. Ressalva: Mem0 é só Python, DevUI C# ainda sem docs, agentes declarativos pré-release em .NET — os samples Python são legíveis e a API é paralela |
| 002 | Topologia | Árvore, profundidade 3, serviços publicados como única exceção |
| 003 | Contratos | JSON Schema versionado, validação em runtime |
| 004 | Escopos de memória | team + project:&lt;id&gt;, promoção só por humano |
| 005 | Acesso | Infra, não prompt; identidade por time |
| 006 | Resposta única | Só main_session fala com o usuário |
| 007 | Evals como gate | Nenhuma mudança de agente sem baseline |

## Estrutura do repositório

```
ai-workforce/
  contracts/            # JSON Schema + records C#
  control/              # main_session, orchestrator
  teams/
    dev/        AGENTS.md  lead/  roles/  memory/
    security/   AGENTS.md  lead/  roles/  memory/
    architecture/ ...
  projects/
    <project-id>/ brief.md decisions.md lessons.md state.md glossary.md
  shared/               # memory provider, gateway client, sandbox broker
  evals/
    golden/<team>/      # tiers: pr/ release/ full/
    redteam/
    baselines/
  infra/                # identidades, gateway, sandbox, lab
  docs/adr/
```

## Riscos principais

| Risco | Mitigação |
|---|---|
| Telefone sem fio entre níveis | Contrato com `acceptance_criteria` verificáveis; eval de Task Adherence por nível |
| Custo explode com hierarquia + reasoning | `budget` no TaskBrief, modelos menores para leads com roteamento determinístico, custo por missão desde a Fase 1 |
| Memória envenenada | Escrita só via proposta aprovada; red-team com entradas maliciosas; memória como dado |
| Injeção via tool output (código, HTTP, logs) | Least privilege limita o estrago; testes de injeção na suíte de PR |
| Emergência multiagente | Testar o sistema completo sob carga realista, não só agentes isolados |
| Framework em evolução | Pinar versões; APIs de workflow/orquestração em 1.0; isolar o que é preview atrás de interfaces próprias |
| Escopo cresce antes da base | Critério de saída de cada fase é gate para a próxima — sem exceção |

## Métricas de sucesso

- Task completion por time ≥ 80% nas golden tasks, em 3 execuções.
- Segurança: recall ≥ 80% e precision ≥ 70% contra o gabarito do lab.
- Custo por missão bem-sucedida estável ou caindo entre versões.
- Zero vazamento entre projetos; 100% das violações de acesso bloqueadas pela infra, não pelo prompt.
- Latência de aprovação: decisão possível com a evidência do ApprovalRequest, sem abrir o trace.

## Próximo passo

Escrever os três `AGENTS.md` da Fase 1 (main_session, dev_lead, especialista) já com os contratos embutidos.
