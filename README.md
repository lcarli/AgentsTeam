# AI Workforce

Hierarquia de agentes (`main_session → orchestrator → team_lead → especialista`) escrita
como **agentes e skills em Markdown para o GitHub Copilot** (CLI, VS Code e agente na
nuvem). Contratos em JSON Schema, acesso imposto pelo host, memória por projeto e avaliação
como gate, sem runtime próprio.

Plano: [docs/PLAN.md](docs/PLAN.md). Fase 1: [docs/PHASE1.md](docs/PHASE1.md). Decisões:
Markdown-first ([ADR-008](docs/adr/008-markdown-first.md)), só Copilot
([ADR-009](docs/adr/009-copilot-only.md)) e loop engineering
([ADR-010](docs/adr/010-loop-engineering.md)).

## Agentes da Fase 1

| Agente | Papel | Ferramentas |
|---|---|---|
| `main-session` | única interface com você: TaskBrief, aprovações, relatório honesto | read, agent |
| `dev-lead` | conduz o loop maker/checker com sub-briefs e findings tipados; nunca implementa | read, agent |
| `dev-backend-engineer` | implementa no arquivo nomeado e compila | read, search, edit, execute |
| `dev-qa-engineer` | escreve e executa testes; aponta defeitos como findings | read, search, edit, execute |
| `dev-security-reviewer` | revisão somente leitura, findings bloqueantes ou consultivos | read, search |
| `dev-docs-maintainer` | propõe memória, nunca grava | read, search |
| `eval-runner` | opera a avaliação (fora do time) | read, search, execute |

Skills: `workforce-protocol` e `project-memory` (time); `lab-workspace`, `golden-eval` e
`workforce-maintenance` (operação). Agentes ficam em `.github/agents/` e skills em
`.agents/skills/`.

## O loop do time

O `dev-lead` roda backend → QA → segurança. Se QA ou segurança devolvem `repair_needed` com
findings bloqueantes tipados (cada um com dono, arquivo e evidência), há **uma** rodada de
correção: o backend corrige os findings dele, o QA corrige os dele ou só reexecuta os testes,
e a segurança revisa de novo. Depois o `dev-docs-maintainer` propõe memória, uma vez. Um
segundo `repair_needed` termina em `partial/rounds_exhausted`; uma correção que não muda
nada, em `partial/no_progress`; um finding fora do escopo, em `blocked/scope`. Cada
especialista recebe um décimo do orçamento da missão, e o `main-session` repassa o resultado
do lead sem alterar.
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
limite precisa cobrir uma missão que use todo o orçamento de tokens (de algumas centenas a
cerca de mil créditos nos modelos de ponta); o R1 mostra uma estimativa pela taxa da sonda,
já com a reserva de 10% em que o CLI desliga as ferramentas (em geral acima do custo de uma
missão longa, mas sem garantia), e recusa um limite abaixo de um sexto dessa estimativa. O
resultado é consultivo: você reavalia com X1 em outra sessão e decide a saída da Fase 1.

## Manter

Edite os agentes e skills diretamente e siga a skill `workforce-maintenance` (M2 verifica a
estrutura e fixa as ferramentas de cada agente). Os self-tests do avaliador são gerados pelo
bloco M3 de `evals/golden/dev/selftest-generator.md`, a partir das mesmas regras do
`dev-lead`. A CI roda M2, M3 (só compara), P3, W1 e T1 em Windows e Linux, sempre extraindo
os blocos; no Linux o T1 corrige o código entregue no container, no Windows no host.

## Estado

A estrutura Markdown-first está validada localmente, sem chamadas de modelo: M2, M3, P1 a
P3, W1, T1 com 115 casos (no container e no host), X1 e F1. Os casos incluem builds reais do
laboratório, as três formas de rodada de correção, as paradas honestas (`rounds_exhausted`,
`no_progress`, `scope`), os formatos de evento vistos em sessões reais do Copilot e casos
negativos para cada check. Três modelos (Opus 5.5, Neon 4 e Astra 6.2) revisaram o desenho
e, em três rodadas e uma confirmação, a implementação do loop; as correções estão
aplicadas (ADR-010). Os
orçamentos (10.000.000 tokens, 300 chamadas de ferramenta e 60 minutos por missão; um décimo
para cada especialista) foram calibrados com as sessões do Copilot gravadas nesta máquina.
Ainda não houve missões reais nesta versão, então o loop ainda não foi observado ao vivo. A
versão .NET anterior passou nas 9 execuções reais (3/3 por tarefa) e está preservada no
commit `4c8ab4b` e em `evals/baselines/phase1-*`.
**Limites:** as missões rodam na sua máquina com o seu usuário. A sandbox de comandos do
Copilot CLI (`--sandbox`) confina os comandos, e campanhas sem sandbox nunca passam no gate.
O código entregue só é compilado e testado pelo avaliador num container .NET fixado, sem
rede. Quais arquivos e comandos cada papel usou é verificado depois, pelos eventos do host.

| Pasta | Conteúdo |
|---|---|
| `.github/agents/`, `.agents/skills/` | agentes e skills |
| `contracts/v2/` | JSON Schemas dos contratos, com exemplos (`v1` só para evidências antigas) |
| `projects/<id>/`, `teams/<time>/memory/` | memória por projeto e por time |
| `evals/` | golden tasks, soluções de referência, self-tests, schemas, baselines |
| `infra/lab/` | laboratório .NET |
| `docs/` | plano, ADRs e notas de fase |
