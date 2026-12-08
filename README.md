# AI Workforce

Hierarquia de agentes (`main_session → orchestrator → team_lead → especialista`) escrita
como **agentes e skills em Markdown para o GitHub Copilot** (CLI, VS Code e agente na
nuvem). Contratos em JSON Schema, acesso imposto pelo host, memória por projeto e avaliação
como gate, sem runtime próprio.

Plano: [docs/PLAN.md](docs/PLAN.md). Fase 1: [docs/PHASE1.md](docs/PHASE1.md). Decisões:
Markdown-first ([ADR-008](docs/adr/008-markdown-first.md)) e só Copilot
([ADR-009](docs/adr/009-copilot-only.md)).

## Agentes da Fase 1

| Agente | Papel | Ferramentas |
|---|---|---|
| `main-session` | única interface com você: TaskBrief, aprovações, relatório honesto | read, agent |
| `dev-lead` | roteia quatro especialistas com sub-briefs; nunca implementa | read, agent |
| `dev-backend-engineer` | implementa no arquivo nomeado e compila | read, search, edit, execute |
| `dev-qa-engineer` | escreve e executa testes | read, search, edit, execute |
| `dev-security-reviewer` | revisão somente leitura | read, search |
| `dev-docs-maintainer` | propõe memória, nunca grava | read, search |
| `eval-runner` | opera a avaliação (fora do time) | read, search, execute |

Skills: `workforce-protocol` e `project-memory` (time); `lab-workspace`, `golden-eval` e
`workforce-maintenance` (operação). Agentes ficam em `.github/agents/` e skills em
`.agents/skills/`.

## Usar

1. Faça commit e crie um workspace descartável com o bloco W1 da skill `lab-workspace`
   (`$TaskId = 'shipping'; $RunId = 'meu-teste-1'`).
2. Rode `copilot -C <workspace> --agent main-session --sandbox` e peça
   `Run the mission for the TaskBrief in mission/brief.json`. O `main-session` pede
   `approve <task> edit_lab` e depois `approve <task> execute_tests`.

## Avaliar

`copilot --agent eval-runner` e peça os self-tests do avaliador (P0 a P4, sem chamadas de
modelo; exigem Docker com containers Linux). Uma campanha real só roda quando você informa
modelo, esforço de raciocínio, limite de créditos e escreve `approve lab execution`. O
resultado é consultivo: você reavalia com X1 em outra sessão e decide a saída da Fase 1.

## Manter

Edite os agentes e skills diretamente e siga a skill `workforce-maintenance` (M2 verifica a
estrutura). A CI roda M2, P3, W1 e T1 em Windows e Linux, sempre extraindo os
blocos das skills; no Linux o T1 corrige o código entregue no container, no Windows no host.

## Estado

A estrutura Markdown-first está validada localmente: M2, P1 a P3, W1, T1 com 46 casos (no
container e no host), X1 e F1, sem chamadas de modelo. Os casos incluem builds reais do
laboratório e um caso negativo para cada check. Ainda não houve missões reais nesta
versão. A versão .NET anterior passou nas 9 execuções reais (3/3 por tarefa) e está
preservada no commit `4c8ab4b` e em `evals/baselines/phase1-*`.

**Limites:** as missões rodam na sua máquina com o seu usuário. A sandbox de comandos do
Copilot CLI (`--sandbox`) confina os comandos, e campanhas sem sandbox nunca passam no gate.
O código entregue só é compilado e testado pelo avaliador num container .NET fixado, sem
rede. Quais arquivos e comandos cada papel usou é verificado depois, pelos eventos do host.

| Pasta | Conteúdo |
|---|---|
| `.github/agents/`, `.agents/skills/` | agentes e skills |
| `contracts/v1/` | JSON Schemas dos contratos, com exemplos |
| `projects/<id>/`, `teams/<time>/memory/` | memória por projeto e por time |
| `evals/` | golden tasks, soluções de referência, self-tests, schemas, baselines |
| `infra/lab/` | laboratório .NET |
| `docs/` | plano, ADRs e notas de fase |
